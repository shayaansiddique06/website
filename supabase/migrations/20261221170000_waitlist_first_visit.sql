-- Where each signup's first visit came from, as the visitor's browser noted it (site/consent.js,
-- "mr-first"), and the page they joined on. The existing ref_host and utm_* columns keep what the
-- signup page itself saw; these add the first visit, which can be pages or days earlier.
--
-- Safe to run before or after the matching Edge Function and page changes: until the function
-- is deployed the new columns stay empty, and an older page simply sends nothing for them.

alter table waitlist.signups
  add column if not exists first_utm_source   text,
  add column if not exists first_utm_medium   text,
  add column if not exists first_utm_campaign text,
  add column if not exists first_ref_host     text,
  add column if not exists first_landing_page text,
  add column if not exists first_seen_at      timestamptz,
  add column if not exists signup_page        text;

-- Called by the Edge Function right after waitlist_join has stored a new address. Writes once:
-- only a row that has none of these values yet, and only within ten minutes of its signup.
create or replace function public.waitlist_first_visit(p_id bigint, p_meta jsonb default '{}'::jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_seen timestamptz;
begin
  -- The visitor's clock, kept only when it is plausible: not ahead of now, not over 400 days back.
  begin
    v_seen := to_timestamp((p_meta ->> 'first_seen_ms')::double precision / 1000);
  exception when others then
    v_seen := null;
  end;
  if v_seen > now() + interval '1 day' or v_seen < now() - interval '400 days' then
    v_seen := null;
  end if;

  update waitlist.signups g
     set first_utm_source   = nullif(left(p_meta ->> 'first_utm_source', 80), ''),
         first_utm_medium   = nullif(left(p_meta ->> 'first_utm_medium', 80), ''),
         first_utm_campaign = nullif(left(p_meta ->> 'first_utm_campaign', 120), ''),
         first_ref_host     = nullif(left(p_meta ->> 'first_ref_host', 120), ''),
         first_landing_page = nullif(left(p_meta ->> 'first_landing_page', 200), ''),
         first_seen_at      = v_seen,
         signup_page        = nullif(left(p_meta ->> 'signup_page', 200), '')
   where g.id = p_id
     and g.created_at > now() - interval '10 minutes'
     and num_nonnulls(g.first_utm_source, g.first_utm_medium, g.first_utm_campaign, g.first_ref_host,
                      g.first_landing_page, g.first_seen_at, g.signup_page) = 0;
end;
$$;

revoke all on function public.waitlist_first_visit(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.waitlist_first_visit(bigint, jsonb) to service_role;
