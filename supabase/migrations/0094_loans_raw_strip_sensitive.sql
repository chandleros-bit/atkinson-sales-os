-- Updog specs Release 1 #1: no SSN, birth date, credit, income, asset or
-- account-number columns in loans.raw. The import drops them from now on
-- (src/lib/ariveImport.js SENSITIVE_HEADER); this removes any already stored.
-- Same patterns as SENSITIVE_HEADER (\y is Postgres's word boundary).
-- On 2026-12-20 no stored row had such a key, so this is a safety net that
-- changes nothing today. Safe to run again.

create or replace function private.is_sensitive_raw_key(k text)
returns boolean
language sql
immutable
as $$
  select k ~* '\yssn\y|social\s*security|\ytax\s*id\y|\ytin\y|\yitin\y|\yein\y'
      or k ~* 'birth|\ydob\y'
      or k ~* 'credit|\yfico\y|\yscores?\y'
      or k ~* 'income|salary|\ywages?\y'
      or k ~* '\yassets?\y|bank\s*(account|balance)|account\s*(number|no\y|#)|\yrouting\y'
$$;

update public.loans l
set raw = (
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
  from jsonb_each(l.raw) e
  where not private.is_sensitive_raw_key(e.key)
)
where l.raw is not null
  and jsonb_typeof(l.raw) = 'object'
  and exists (select 1 from jsonb_object_keys(l.raw) k where private.is_sensitive_raw_key(k));
