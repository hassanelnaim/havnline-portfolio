-- HavnLine Sales Portfolio — migration 002
-- Run this once in the Supabase SQL editor, after schema.sql.
-- Safe to run on a database that already has some of these tables or
-- columns: everything is "if not exists" / "drop policy if exists".
--
-- What it adds:
--   1. Calls (click-to-call, recordings, transcripts) and the
--      salesperson's own Twilio number.
--   2. Ranks, milestones and promotions (Progression).
--   3. Best time to call (slow hours) per business.
--   4. Security: deactivated salespeople lose access, and a salesperson
--      can only change the fields a salesperson is meant to change on
--      their own leads (not payment dates, assignment or commission
--      statuses, which decide what gets paid).

-- =========================================================
-- Profiles: Twilio number, current promotion
-- =========================================================
alter table public.profiles add column if not exists twilio_phone_number text;
alter table public.profiles add column if not exists twilio_phone_sid text;
alter table public.profiles add column if not exists current_promotion_id uuid;
create unique index if not exists idx_profiles_twilio_number on public.profiles(twilio_phone_number) where twilio_phone_number is not null;

-- Active, logged-in user of either role.
create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_active);
$$;

-- An admin who is still active.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and is_active);
$$;

-- =========================================================
-- Businesses: best time to call, and who may change what
-- =========================================================
alter table public.businesses add column if not exists slow_start time;
alter table public.businesses add column if not exists slow_end time;
alter table public.businesses add column if not exists slow_days smallint[]; -- 0 = Sunday … 6 = Saturday
alter table public.businesses add column if not exists timezone text;
alter table public.businesses drop constraint if exists businesses_notes_length;
alter table public.businesses add constraint businesses_notes_length check (notes is null or length(notes) <= 4000);

drop policy if exists "Salespeople can view their assigned businesses" on public.businesses;
create policy "Salespeople can view their assigned businesses"
  on public.businesses for select
  using (assigned_to = auth.uid() and public.is_active_user());

drop policy if exists "Salespeople can update their assigned businesses" on public.businesses;
create policy "Salespeople can update their assigned businesses"
  on public.businesses for update
  using (assigned_to = auth.uid() and public.is_active_user())
  with check (assigned_to = auth.uid());

-- A salesperson (anyone who isn't an admin and isn't the server's own
-- service key) may only move a lead through the pre-sale stages and
-- keep its call log, follow-up, trial dates, contact name and best time
-- to call up to date. Payment dates, commission statuses, assignment
-- and the lead's own details are admin-only: payment dates decide the
-- salesperson's rank, and the rank decides the commission amount.
create or replace function public.businesses_guard_salesperson()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  presale constant text[] := array['new_lead','contacted','interested','demo','trial','not_interested','bad_fit','no_response'];
  allowed constant text[] := array['status','last_contacted','next_followup','trial_start','trial_end','contact_name',
                                   'slow_start','slow_end','slow_days','call_attempts','updated_at'];
  changed text;
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;

  for changed in
    select key from jsonb_each(to_jsonb(new)) n
    where n.value is distinct from (to_jsonb(old) -> n.key)
  loop
    if not (changed = any(allowed)) then
      raise exception 'Only an admin can change % on a business.', changed using errcode = '42501';
    end if;
  end loop;

  if new.status is distinct from old.status then
    if not (old.status::text = any(presale)) or not (new.status::text = any(presale)) then
      raise exception 'Only an admin can move a business into or out of the customer and commission stages.' using errcode = '42501';
    end if;
  end if;

  if new.call_attempts is distinct from old.call_attempts and new.call_attempts <> old.call_attempts + 1 then
    raise exception 'Calls are counted one at a time.' using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists businesses_guard_salesperson on public.businesses;
create trigger businesses_guard_salesperson
  before update on public.businesses
  for each row execute function public.businesses_guard_salesperson();

-- =========================================================
-- Activity log: a salesperson logs as themselves only
-- =========================================================
alter table public.activity_log drop constraint if exists activity_log_content_length;
alter table public.activity_log add constraint activity_log_content_length check (content is null or length(content) <= 4000);

drop policy if exists "Salespeople can view activity on their businesses" on public.activity_log;
create policy "Salespeople can view activity on their businesses"
  on public.activity_log for select
  using (
    public.is_active_user()
    and exists (select 1 from public.businesses b where b.id = business_id and b.assigned_to = auth.uid())
  );

drop policy if exists "Salespeople can log activity on their businesses" on public.activity_log;
create policy "Salespeople can log activity on their businesses"
  on public.activity_log for insert
  with check (
    salesperson_id = auth.uid()
    and public.is_active_user()
    and exists (select 1 from public.businesses b where b.id = business_id and b.assigned_to = auth.uid())
  );

-- =========================================================
-- Commissions: a deactivated salesperson can't read them
-- =========================================================
drop policy if exists "Salespeople can view their own commissions" on public.commissions;
create policy "Salespeople can view their own commissions"
  on public.commissions for select
  using (salesperson_id = auth.uid() and public.is_active_user());

alter table public.commissions drop constraint if exists commissions_amount_not_negative;
alter table public.commissions add constraint commissions_amount_not_negative check (amount >= 0);

-- =========================================================
-- Calls
-- =========================================================
create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  salesperson_id uuid references public.profiles(id) on delete set null,
  twilio_call_sid text unique,
  status text not null default 'queued',
  duration_seconds int,
  recording_sid text,
  recording_url text,
  transcript_sid text,
  transcript_status text not null default 'not_started' check (transcript_status in ('not_started', 'processing', 'completed', 'failed')),
  transcript_text text,
  logged_at timestamptz, -- set once the finished call is counted on the business
  created_at timestamptz not null default now()
);
alter table public.calls add column if not exists logged_at timestamptz;
create index if not exists idx_calls_business on public.calls(business_id);
create index if not exists idx_calls_salesperson on public.calls(salesperson_id);
create index if not exists idx_calls_created on public.calls(created_at desc);

alter table public.calls enable row level security;

drop policy if exists "Admins have full access to calls" on public.calls;
create policy "Admins have full access to calls"
  on public.calls for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Salespeople can view their own calls" on public.calls;
create policy "Salespeople can view their own calls"
  on public.calls for select
  using (salesperson_id = auth.uid() and public.is_active_user());

-- =========================================================
-- Progression: ranks, milestones, promotions
-- =========================================================
create table if not exists public.ranks (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  min_businesses_sold int not null default 0 check (min_businesses_sold >= 0),
  badge_emoji text not null default '🏅',
  color text not null default '#2563EB',
  benefits text,
  commission_bonus_percent numeric(6, 2) not null default 0,
  commission_per_milestone numeric(10, 2) check (commission_per_milestone is null or commission_per_milestone >= 0),
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.milestones (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  icon text not null default '🎯',
  requirement_type text not null check (requirement_type in ('businesses_sold','active_businesses','commission_earned','sales_in_month','sales_in_week','consecutive_sales_weeks','customer_retention','revenue_generated','custom')),
  requirement_value numeric(12, 2) not null default 0,
  reward_type text not null check (reward_type in ('cash_bonus','commission_bonus','gift_card','merchandise','promotion','rank_advancement','recognition','special_badge')),
  reward_description text,
  reward_amount numeric(10, 2),
  is_active boolean not null default true,
  is_visible boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.salesperson_milestones (
  id uuid primary key default gen_random_uuid(),
  salesperson_id uuid not null references public.profiles(id) on delete cascade,
  milestone_id uuid not null references public.milestones(id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  reward_status text not null default 'pending' check (reward_status in ('pending', 'approved', 'paid')),
  reward_amount numeric(10, 2),
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  paid_at timestamptz,
  payment_reference text,
  unique (salesperson_id, milestone_id)
);

create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  required_businesses_sold int not null default 0,
  required_retention_percent numeric(5, 2),
  additional_requirements jsonb,
  benefits text,
  approval_type text not null default 'admin_approval' check (approval_type in ('automatic', 'admin_approval')),
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.salesperson_promotions (
  id uuid primary key default gen_random_uuid(),
  salesperson_id uuid not null references public.profiles(id) on delete cascade,
  promotion_id uuid not null references public.promotions(id) on delete cascade,
  status text not null default 'eligible' check (status in ('eligible', 'approved', 'denied')),
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.profiles(id) on delete set null,
  notes text,
  requirements_snapshot jsonb,
  unique (salesperson_id, promotion_id)
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_current_promotion_fk') then
    alter table public.profiles add constraint profiles_current_promotion_fk
      foreign key (current_promotion_id) references public.promotions(id) on delete set null;
  end if;
end $$;

alter table public.ranks enable row level security;
alter table public.milestones enable row level security;
alter table public.salesperson_milestones enable row level security;
alter table public.promotions enable row level security;
alter table public.salesperson_promotions enable row level security;

drop policy if exists "Admins manage ranks" on public.ranks;
create policy "Admins manage ranks" on public.ranks for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Team can read ranks" on public.ranks;
create policy "Team can read ranks" on public.ranks for select using (public.is_active_user());

drop policy if exists "Admins manage milestones" on public.milestones;
create policy "Admins manage milestones" on public.milestones for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Team can read visible milestones" on public.milestones;
create policy "Team can read visible milestones" on public.milestones for select using (public.is_active_user() and is_visible);

drop policy if exists "Admins manage unlocked milestones" on public.salesperson_milestones;
create policy "Admins manage unlocked milestones" on public.salesperson_milestones for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Salespeople read their unlocked milestones" on public.salesperson_milestones;
create policy "Salespeople read their unlocked milestones" on public.salesperson_milestones for select using (salesperson_id = auth.uid() and public.is_active_user());

drop policy if exists "Admins manage promotions" on public.promotions;
create policy "Admins manage promotions" on public.promotions for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Team can read promotions" on public.promotions;
create policy "Team can read promotions" on public.promotions for select using (public.is_active_user());

drop policy if exists "Admins manage salesperson promotions" on public.salesperson_promotions;
create policy "Admins manage salesperson promotions" on public.salesperson_promotions for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Salespeople read their promotions" on public.salesperson_promotions;
create policy "Salespeople read their promotions" on public.salesperson_promotions for select using (salesperson_id = auth.uid() and public.is_active_user());

-- =========================================================
-- Profiles: a deactivated user can't read even their own profile
-- through the app's normal client (the server checks it with the
-- service key and signs them out).
-- =========================================================
drop policy if exists "Users can read their own profile" on public.profiles;
create policy "Users can read their own profile"
  on public.profiles for select
  using (id = auth.uid());
