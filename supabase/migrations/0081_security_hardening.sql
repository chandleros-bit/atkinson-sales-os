-- Production audit 2026-12-03. Independent of 0080: safe to run at any time.

-- 1. A lender's portal URL is rendered as a link. The assistant can edit it, so
--    a javascript: value would run script in the owner's session when clicked.
--    Only web links from now on (reference_links.url already has this check).
--    The UI guards it too (src/lib/safeUrl.js).
alter table public.reference_lenders
  drop constraint if exists reference_lenders_portal_url_web;
alter table public.reference_lenders
  add constraint reference_lenders_portal_url_web
  check (portal_url is null or portal_url ~* '^https?://[^[:space:]]+$');

-- 2. Two SECURITY DEFINER trigger functions were executable by anon and
--    authenticated through /rest/v1/rpc. Postgres refuses to call a trigger
--    function directly, so this was never exploitable, but the grant has no
--    use: triggers fire without EXECUTE. Revoking clears the advisor warnings.
--    rls_auto_enable() (an event-trigger function made outside migrations)
--    may not exist in a fresh project, hence the guard.
revoke execute on function public.lead_ratings_snapshot() from public, anon, authenticated;

do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end $$;
