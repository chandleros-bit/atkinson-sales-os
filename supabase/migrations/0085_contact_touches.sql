-- Touch columns for every contact (pipeline quiet limits, spec 2026-12-10).
--
-- Quiet is measured from the last human touch. The board views
-- (v_active_pipeline, v_mpg_contacts) don't carry the touch columns, and
-- v_lead_signals (0040), which does, drops snoozed, nurture, partner and
-- older inactive leads, so those cards fell back to the stage date. This view
-- has the same three columns, computed exactly as v_lead_signals computes
-- them (0040: the `act` aggregate and crm_last_activity_at), for every
-- contact, with no filter. Bayway and MPG are both in contacts (business_id).
--
-- security_invoker: contacts and activities RLS apply to whoever reads it.
-- Re-runnable: create or replace, if not exists, and the grants are idempotent.

-- The aggregate below and a single contact's lookup (.eq('id', ...)) read
-- activities by contact_id; the only contact_id index so far is partial
-- (notes only, 0021). Named like 0082's indexes.
create index if not exists activities_contact_id_occurred_at_idx
  on public.activities (contact_id, occurred_at desc);

create or replace view public.v_contact_touches
with (security_invoker = on) as
select
  c.id,
  c.business_id,
  a.last_outbound_at,
  a.last_inbound_at,
  public.try_timestamptz(case c.business_id when 'bay' then c.raw->>'lastActivity' else c.raw->>'Last_Activity_Time' end)
    as crm_last_activity_at
from contacts c
left join (
  select
    contact_id,
    max(occurred_at) filter (
      where (type = 'call' and direction = 'outbound') or type in ('note', 'appointment')
    ) as last_outbound_at,
    max(occurred_at) filter (where type = 'call' and direction = 'inbound') as last_inbound_at
  from activities
  where contact_id is not null
  group by contact_id
) a on a.contact_id = c.id;

revoke all on public.v_contact_touches from anon;
grant select on public.v_contact_touches to authenticated;
