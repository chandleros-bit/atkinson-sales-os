-- Updog specs Release 1 #6: the New from loans queue on Partners. Agents on
-- Arive loans are already added as partners on every Partners load
-- (sync_partner_profiles, 0067), so the queue is a review step:
--   reviewed_at  the LO looked at this agent (Keep or Ignore)
--   hidden       Ignore: kept as a row so the sync doesn't add the agent back,
--                but left off the Partners lists
-- The Who sent these? queue needs no change: it writes loan_parties (0095).
-- v_partners selects p.*, which is expanded when a view is created, so it is
-- recreated (same body as 0073) to pick up the new columns. Safe to run again.

alter table public.partner_profiles add column if not exists reviewed_at timestamptz;
alter table public.partner_profiles add column if not exists hidden boolean not null default false;

drop view if exists public.v_partners;
create view public.v_partners with (security_invoker = true) as
select p.*,
       c.external_id as fub_id,
       nullif(greatest(coalesce(c.last_touch_at, '-infinity'), coalesce(c.last_activity_at, '-infinity')), '-infinity') as last_touch_at,
       coalesce(l.loans_sent, 0) as loans_sent,
       coalesce(l.loans_funded, 0) as loans_funded
from public.partner_profiles p
left join public.contacts c on c.id = p.contact_id
left join lateral (
  select count(*) as loans_sent,
         count(*) filter (where x.funded_on is not null) as loans_funded
  from public.loans x
  where x.business_id = 'bay'
    and (
      (p.email is not null and lower(p.email) in (lower(x.buyer_agent_email), lower(x.seller_agent_email)))
      or (public.phone10(p.phone) is not null
          and public.phone10(p.phone) in (public.phone10(x.buyer_agent_phone), public.phone10(x.seller_agent_phone)))
      or lower(p.name) in (lower(trim(x.buyer_agent_name)), lower(trim(x.seller_agent_name)))
    )
) l on true;

grant select on public.v_partners to authenticated;
