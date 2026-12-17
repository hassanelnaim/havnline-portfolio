-- =========================================================
-- 005: Verified calls
--   * Salespeople call from their own phones through one shared HavnLine number.
--   * Twilio reports whether the restaurant answered and for how long.
--   * A lead only counts as "contacted" after an answered call of 30+ seconds.
--   * Salespeople can't log calls by hand or edit call counts themselves.
-- Run after 004. Safe to run more than once.
-- =========================================================

-- What happened on the restaurant's side of each call
alter table public.calls add column if not exists lead_status text;
alter table public.calls add column if not exists lead_duration_seconds integer;
alter table public.calls add column if not exists verified boolean not null default false;
create index if not exists calls_business_verified_idx on public.calls (business_id, salesperson_id) where verified;

-- Seconds a call has to last, after the restaurant answers, to count as a real contact.
create or replace function public.contact_min_seconds() returns integer language sql immutable as $$ select 30 $$;

-- ---------------------------------------------------------
-- Salesperson edits to a business. Call counts and "last contacted" now come
-- only from Twilio. Moving a lead from untouched to a talked-to stage needs a
-- verified call by that salesperson.
-- ---------------------------------------------------------
create or replace function public.businesses_guard_salesperson()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  presale constant text[] := array['new_lead','contacted','interested','demo','trial','not_interested','bad_fit','no_response'];
  untouched constant text[] := array['new_lead','no_response','bad_fit'];
  talked constant text[] := array['contacted','interested','demo','trial','not_interested'];
  allowed constant text[] := array['status','next_followup','trial_start','trial_end','contact_name',
                                   'slow_start','slow_end','slow_days','updated_at'];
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
    if old.status::text = any(untouched) and new.status::text = any(talked)
       and not exists (select 1 from public.calls c where c.business_id = new.id and c.salesperson_id = auth.uid() and c.verified) then
      raise exception 'Call them first. A lead counts as contacted after a HavnLine call they answer that lasts at least % seconds.', public.contact_min_seconds()
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists businesses_guard_salesperson on public.businesses;
create trigger businesses_guard_salesperson
  before update on public.businesses
  for each row execute function public.businesses_guard_salesperson();

-- ---------------------------------------------------------
-- Activity: salespeople write notes, status changes and follow-ups.
-- Call entries come only from Twilio.
-- ---------------------------------------------------------
drop policy if exists "Salespeople can log activity on their businesses" on public.activity_log;
create policy "Salespeople can log activity on their businesses"
  on public.activity_log for insert
  with check (
    salesperson_id = auth.uid()
    and type <> 'call'
    and public.is_active_user()
    and exists (select 1 from public.businesses b where b.id = business_id and b.assigned_to = auth.uid())
  );
