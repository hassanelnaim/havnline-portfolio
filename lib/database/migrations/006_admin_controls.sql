-- =========================================================
-- 006: Admin controls
--   * app_settings: the team calling number, the verified-call rule,
--     the default commission, best-time defaults, backup phone.
--   * audit_log: every admin change, with who and when.
--   * Per-salesperson commission amount.
--   * Admin override of a call's "verified" result, with a reason.
--   * One-off bonus commissions.
-- Run after 005. Safe to run more than once.
-- =========================================================

-- ---------------------------------------------------------
-- Settings (one row per setting; only admins read or write)
-- ---------------------------------------------------------
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.app_settings enable row level security;
drop policy if exists "Admins manage settings" on public.app_settings;
create policy "Admins manage settings" on public.app_settings for all using (public.is_admin()) with check (public.is_admin());

-- The verified-call rule now reads the setting (30 seconds if unset).
create or replace function public.contact_min_seconds() returns integer
language sql stable security definer set search_path = public as $$
  select coalesce((select greatest(5, least(600, (value #>> '{}')::int)) from public.app_settings where key = 'contact_min_seconds'), 30)
$$;

-- ---------------------------------------------------------
-- Audit log of admin changes
-- ---------------------------------------------------------
create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  summary text not null,
  business_id uuid references public.businesses(id) on delete set null,
  salesperson_id uuid references public.profiles(id) on delete set null,
  details jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_log_created_idx on public.audit_log (created_at desc);
alter table public.audit_log enable row level security;
drop policy if exists "Admins read the audit log" on public.audit_log;
create policy "Admins read the audit log" on public.audit_log for select using (public.is_admin());
-- Written only by the server (service role); nobody edits or deletes entries.

-- ---------------------------------------------------------
-- Per-salesperson commission amount (overrides their rank's amount)
-- ---------------------------------------------------------
alter table public.profiles add column if not exists commission_override numeric(10, 2) check (commission_override is null or commission_override >= 0);

-- ---------------------------------------------------------
-- Admin override of a call's verified result
-- ---------------------------------------------------------
alter table public.calls add column if not exists auto_verified boolean;
alter table public.calls add column if not exists override_reason text check (override_reason is null or char_length(override_reason) <= 500);
alter table public.calls add column if not exists overridden_by uuid references public.profiles(id) on delete set null;
alter table public.calls add column if not exists overridden_at timestamptz;

-- ---------------------------------------------------------
-- Bonus commissions: commission_number 0, not tied to a business
-- ---------------------------------------------------------
alter table public.commissions alter column business_id drop not null;
alter table public.commissions add column if not exists note text check (note is null or char_length(note) <= 300);
alter table public.commissions drop constraint if exists commissions_commission_number_check;
alter table public.commissions add constraint commissions_commission_number_check check (commission_number in (0, 1, 2));
alter table public.commissions drop constraint if exists commissions_bonus_shape;
alter table public.commissions add constraint commissions_bonus_shape check ((commission_number = 0) = (business_id is null));
