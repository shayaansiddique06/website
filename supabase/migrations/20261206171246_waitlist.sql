-- YOLO waitlist.
--
-- Signups, per-network limits, and the bookkeeping for the confirmation and owner-alert emails.
-- Everything lives in a private schema that the Data API does not expose. The only way in is
-- through the public.waitlist_* functions at the bottom, and only the project's secret key
-- (the service_role) may call them. The website never talks to the database directly: it posts
-- to the `waitlist` Edge Function, which calls these functions.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

create schema if not exists waitlist;
revoke all on schema waitlist from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- tables
-- ---------------------------------------------------------------------------------------------

create table waitlist.signups (
  id                   bigint      generated always as identity primary key,
  email                text        not null check (char_length(email) between 3 and 254),
  email_key            text        generated always as (lower(email)) stored unique,
  created_at           timestamptz not null default now(),
  -- where the signup came from; all optional
  source               text,
  ref_host             text,
  utm_source           text,
  utm_medium           text,
  utm_campaign         text,
  -- the secret in the "remove this address" link
  leave_token          uuid        not null default gen_random_uuid() unique,
  -- confirmation email
  confirm_status       text        not null default 'pending'
                                   check (confirm_status in ('pending', 'sent', 'dead')),
  confirm_attempts     integer     not null default 0,
  confirm_next_at      timestamptz not null default now(),
  confirm_locked_until timestamptz,
  confirm_last_try_at  timestamptz,
  confirm_sent_at      timestamptz,
  confirm_provider_id  text,
  confirm_error        text,
  -- set once the owner has been told about this signup
  alerted_at           timestamptz
);
comment on table waitlist.signups is 'One row per address on the YOLO waitlist. Removing yourself deletes the row.';

create index signups_confirm_due_idx on waitlist.signups (confirm_next_at) where confirm_status = 'pending';
create index signups_unalerted_idx   on waitlist.signups (id) where alerted_at is null;
create index signups_last_try_idx    on waitlist.signups (confirm_last_try_at);

-- Fixed-window counters. `bucket` holds a salted hash of the visitor's network address, never the address.
create table waitlist.rate_limits (
  bucket       text        not null,
  window_start timestamptz not null,
  hits         integer     not null default 0,
  primary key (bucket, window_start)
);

-- Plain settings. Secrets are not kept here: they live in Vault.
create table waitlist.config (
  key   text primary key,
  value text not null,
  note  text
);

-- Single row of sending state.
create table waitlist.state (
  id                 integer     primary key default 1 check (id = 1),
  last_alert_at      timestamptz,
  alert_locked_until timestamptz,
  alert_retry_at     timestamptz,
  alert_fails        integer     not null default 0,
  alert_error        text,
  -- sending is paused until this time (for example while the sending domain is unverified)
  hold_until         timestamptz,
  hold_reason        text,
  -- how many alerts have gone out on which UTC day (there is a daily cap)
  alert_day          date,
  alert_day_count    integer     not null default 0
);
insert into waitlist.state (id) values (1);

alter table waitlist.signups     enable row level security;
alter table waitlist.rate_limits enable row level security;
alter table waitlist.config      enable row level security;
alter table waitlist.state       enable row level security;

insert into waitlist.config (key, value, note) values
  ('from',                   'YOLO <yolo@millenniumresearch.ai>',   'Sender of the confirmation and alert emails'),
  ('reply_to',               '',                                    'Where replies to the confirmation go. Empty means no reply-to'),
  ('notify_to',              '',                                    'Who is told about new signups. Empty means no alerts'),
  ('reply_question',         'Which coding agent do you run most?', 'One question asked in the confirmation email, answered by replying. Empty means none'),
  ('postal_address',         '',                                    'Postal address printed at the foot of the confirmation email. Empty means none'),
  ('function_url',           '',                                    'Full URL of the waitlist Edge Function, called by the scheduler'),
  ('extra_origins',          '',                                    'Other origins allowed to post signups (a preview deployment, a local server), separated by spaces or commas'),
  ('ip_per_10min',           '10',                                  'Signup attempts allowed per network per 10 minutes'),
  ('ip_per_day',             '50',                                  'Signup attempts allowed per network per day'),
  ('max_signups_per_hour',   '3000',                                'Circuit breaker on all signup attempts per hour'),
  ('max_confirm_per_hour',   '60',                                  'Confirmation emails attempted per hour, at most'),
  ('alert_min_interval_min', '15',                                  'Minimum minutes between owner alerts; signups in between are batched'),
  ('alert_max_per_day',      '12',                                  'Owner alerts per UTC day, at most; later signups are in the next day''s first alert'),
  ('confirm_max_age_days',   '30',                                  'An unsent confirmation is abandoned after this many days');

-- Secrets generated here never leave the database except to the Edge Function.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'waitlist_ip_salt') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'waitlist_ip_salt',
      'Salt for hashing visitor network addresses in the waitlist rate limiter');
  end if;
  if not exists (select 1 from vault.secrets where name = 'waitlist_cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'waitlist_cron_secret',
      'Shared secret the scheduler sends to the waitlist Edge Function');
  end if;
end $$;
-- The Resend key is stored separately, by hand, so it is never committed:
--   select vault.create_secret('<re_...>', 'waitlist_resend_api_key', 'Resend sending key for the YOLO waitlist');

-- ---------------------------------------------------------------------------------------------
-- helpers (private)
-- ---------------------------------------------------------------------------------------------

create function waitlist.cfg_text(p_key text, p_default text)
returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce((select c.value from waitlist.config c where c.key = p_key), p_default);
$$;

create function waitlist.cfg_int(p_key text, p_default integer)
returns integer
language plpgsql stable security definer set search_path = ''
as $$
declare
  v text := (select c.value from waitlist.config c where c.key = p_key);
begin
  if v is null or v !~ '^[0-9]{1,9}$' then
    return p_default;
  end if;
  return v::integer;
end;
$$;

-- Decides whether an owner alert is due and, if so, locks it and returns what to put in it.
-- Alerts share the sending quota with confirmations, so there is a cap per UTC day: on a busy
-- day the owner hears a dozen times and everyone who joined still gets a confirmation.
create function waitlist.alert_claim()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_now     timestamptz := now();
  v_today   date        := (now() at time zone 'UTC')::date;
  v_gap     interval    := make_interval(mins => waitlist.cfg_int('alert_min_interval_min', 15));
  v_cap     integer     := waitlist.cfg_int('alert_max_per_day', 12);
  v_used    integer;
  v_through bigint;
  v_count   integer;
  v_total   integer;
  v_rows    jsonb;
begin
  if waitlist.cfg_text('notify_to', '') = '' then
    return null;
  end if;

  update waitlist.state s
     set alert_locked_until = v_now + interval '2 minutes'
   where s.id = 1
     and (s.hold_until is null or s.hold_until <= v_now)
     and (s.alert_locked_until is null or s.alert_locked_until < v_now)
     and (s.alert_retry_at is null or s.alert_retry_at <= v_now)
     and (s.last_alert_at is null or s.last_alert_at <= v_now - v_gap)
     and v_cap > 0
     and (s.alert_day is distinct from v_today or s.alert_day_count < v_cap)
     and exists (select 1 from waitlist.signups g where g.alerted_at is null)
  returning case when s.alert_day = v_today then s.alert_day_count else 0 end into v_used;
  if not found then
    return null;
  end if;

  select max(g.id), count(*) into v_through, v_count
    from waitlist.signups g where g.alerted_at is null;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]'::jsonb) into v_rows
    from (
      select g.id, g.email, g.created_at, g.source, g.ref_host, g.utm_source, g.utm_medium, g.utm_campaign
        from waitlist.signups g
       where g.alerted_at is null and g.id <= v_through
       order by g.id
       limit 50
    ) x;

  select count(*) into v_total from waitlist.signups;

  return jsonb_build_object('through_id', v_through, 'count', v_count, 'total', v_total, 'signups', v_rows,
                            'last_today', v_used + 1 >= v_cap);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- the API (service_role only)
-- ---------------------------------------------------------------------------------------------

-- Add an address. Returns
--   {"status": "invalid" | "rate_limited" | "busy" | "already"}
--   {"status": "joined", "send": bool, "signup": {"id", "email", "token"}, "alert": {...} | null}
-- "send" true means the caller has been handed the confirmation to send right now.
create function public.waitlist_join(p_email text, p_ip_hash text default '', p_meta jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_email  text        := btrim(coalesce(p_email, ''));
  v_now    timestamptz := now();
  v_hits   integer;
  v_row    waitlist.signups%rowtype;
  v_recent integer;
  v_hold   timestamptz;
  v_send   boolean     := false;
begin
  if char_length(v_email) not between 3 and 254 or position('@' in v_email) < 2 then
    return jsonb_build_object('status', 'invalid');
  end if;

  if coalesce(p_ip_hash, '') <> '' then
    insert into waitlist.rate_limits as r (bucket, window_start, hits)
    values ('ip10:' || p_ip_hash, date_bin(interval '10 minutes', v_now, timestamptz '2000-01-01 00:00:00+00'), 1)
    on conflict (bucket, window_start) do update set hits = r.hits + 1
    returning r.hits into v_hits;
    if v_hits > waitlist.cfg_int('ip_per_10min', 10) then
      return jsonb_build_object('status', 'rate_limited');
    end if;

    insert into waitlist.rate_limits as r (bucket, window_start, hits)
    values ('ipd:' || p_ip_hash, date_trunc('day', v_now, 'UTC'), 1)
    on conflict (bucket, window_start) do update set hits = r.hits + 1
    returning r.hits into v_hits;
    if v_hits > waitlist.cfg_int('ip_per_day', 50) then
      return jsonb_build_object('status', 'rate_limited');
    end if;
  end if;

  insert into waitlist.rate_limits as r (bucket, window_start, hits)
  values ('all:hour', date_trunc('hour', v_now, 'UTC'), 1)
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning r.hits into v_hits;
  if v_hits > waitlist.cfg_int('max_signups_per_hour', 3000) then
    return jsonb_build_object('status', 'busy');
  end if;

  insert into waitlist.signups (email, source, ref_host, utm_source, utm_medium, utm_campaign)
  values (
    v_email,
    nullif(left(p_meta ->> 'source', 40), ''),
    nullif(left(p_meta ->> 'ref_host', 120), ''),
    nullif(left(p_meta ->> 'utm_source', 80), ''),
    nullif(left(p_meta ->> 'utm_medium', 80), ''),
    nullif(left(p_meta ->> 'utm_campaign', 120), '')
  )
  on conflict (email_key) do nothing
  returning * into v_row;

  if not found then
    return jsonb_build_object('status', 'already');
  end if;

  -- Hand the confirmation to the caller unless sending is on hold or the hourly cap is used up.
  -- In either case the row stays pending and the scheduler sends it later.
  select s.hold_until into v_hold from waitlist.state s where s.id = 1;
  select count(*) into v_recent
    from waitlist.signups g where g.confirm_last_try_at > v_now - interval '1 hour';
  if (v_hold is null or v_hold <= v_now) and v_recent < waitlist.cfg_int('max_confirm_per_hour', 60) then
    update waitlist.signups g
       set confirm_attempts     = g.confirm_attempts + 1,
           confirm_last_try_at  = v_now,
           confirm_locked_until = v_now + interval '2 minutes'
     where g.id = v_row.id;
    v_send := true;
  end if;

  return jsonb_build_object(
    'status', 'joined',
    'send',   v_send,
    'signup', jsonb_build_object('id', v_row.id, 'email', v_row.email, 'token', v_row.leave_token),
    'alert',  waitlist.alert_claim()
  );
end;
$$;

-- Hand out confirmations that are due, plus the owner alert if one is due. Used by the scheduler.
create function public.waitlist_claim(p_limit integer default 20)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_now    timestamptz := now();
  v_hold   timestamptz;
  v_recent integer;
  v_room   integer;
  v_rows   jsonb := '[]'::jsonb;
begin
  -- give up on confirmations nobody could deliver in time
  update waitlist.signups g
     set confirm_status = 'dead', confirm_error = coalesce(g.confirm_error, 'expired before it could be sent')
   where g.confirm_status = 'pending'
     and g.created_at < v_now - make_interval(days => waitlist.cfg_int('confirm_max_age_days', 30));

  select s.hold_until into v_hold from waitlist.state s where s.id = 1;
  if v_hold is not null and v_hold > v_now then
    return jsonb_build_object('confirms', v_rows, 'alert', null, 'hold_until', v_hold);
  end if;

  select count(*) into v_recent
    from waitlist.signups g where g.confirm_last_try_at > v_now - interval '1 hour';
  v_room := least(greatest(coalesce(p_limit, 20), 0), 50,
                  greatest(waitlist.cfg_int('max_confirm_per_hour', 60) - v_recent, 0));

  if v_room > 0 then
    with due as (
      select g.id
        from waitlist.signups g
       where g.confirm_status = 'pending'
         and g.confirm_next_at <= v_now
         and (g.confirm_locked_until is null or g.confirm_locked_until < v_now)
       order by g.id
       limit v_room
       for update skip locked
    ), claimed as (
      update waitlist.signups g
         set confirm_attempts     = g.confirm_attempts + 1,
             confirm_last_try_at  = v_now,
             confirm_locked_until = v_now + interval '2 minutes'
        from due
       where g.id = due.id
      returning g.id, g.email, g.leave_token
    )
    select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'email', c.email, 'token', c.leave_token) order by c.id), '[]'::jsonb)
      into v_rows
      from claimed c;
  end if;

  return jsonb_build_object('confirms', v_rows, 'alert', waitlist.alert_claim(), 'hold_until', null);
end;
$$;

-- Record what happened to the emails handed out by waitlist_join / waitlist_claim.
--   p_confirms: [{"id": 1, "outcome": "sent" | "retry" | "hold" | "dead", "provider_id": "...", "error": "..."}]
--   p_alert:    {"through_id": 12, "outcome": "sent" | "retry" | "hold", "error": "..."} or null
--   p_hold:     {"minutes": 20, "reason": "..."} or null: pause all sending for a while
create function public.waitlist_report(p_confirms jsonb default '[]'::jsonb, p_alert jsonb default null, p_hold jsonb default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_now     timestamptz := now();
  v_today   date        := (now() at time zone 'UTC')::date;
  r         record;
  v_any_ok  boolean := false;
  v_outcome text;
begin
  for r in
    select * from jsonb_to_recordset(coalesce(p_confirms, '[]'::jsonb))
      as t(id bigint, outcome text, provider_id text, error text)
  loop
    if r.outcome = 'sent' then
      v_any_ok := true;
      update waitlist.signups g
         set confirm_status = 'sent', confirm_sent_at = v_now, confirm_provider_id = left(r.provider_id, 80),
             confirm_locked_until = null, confirm_error = null
       where g.id = r.id;
    elsif r.outcome = 'dead' then
      update waitlist.signups g
         set confirm_status = 'dead', confirm_locked_until = null, confirm_error = left(r.error, 500)
       where g.id = r.id and g.confirm_status = 'pending';
    elsif r.outcome = 'hold' then
      -- nothing was wrong with this address: give the attempt back and try again shortly
      update waitlist.signups g
         set confirm_attempts = greatest(g.confirm_attempts - 1, 0), confirm_locked_until = null,
             confirm_error = left(r.error, 500), confirm_next_at = v_now + interval '10 minutes'
       where g.id = r.id and g.confirm_status = 'pending';
    else
      update waitlist.signups g
         set confirm_status = case when g.confirm_attempts >= 12 then 'dead' else 'pending' end,
             confirm_locked_until = null, confirm_error = left(r.error, 500),
             confirm_next_at = v_now + least(interval '15 minutes' * power(2, greatest(g.confirm_attempts - 1, 0)), interval '6 hours')
       where g.id = r.id and g.confirm_status = 'pending';
    end if;
  end loop;

  if p_alert is not null then
    v_outcome := p_alert ->> 'outcome';
    if v_outcome = 'sent' then
      v_any_ok := true;
      update waitlist.signups g set alerted_at = v_now
       where g.alerted_at is null and g.id <= (p_alert ->> 'through_id')::bigint;
      update waitlist.state s
         set last_alert_at = v_now, alert_locked_until = null, alert_fails = 0, alert_retry_at = null, alert_error = null,
             alert_day_count = case when s.alert_day = v_today then s.alert_day_count + 1 else 1 end,
             alert_day = v_today
       where s.id = 1;
    elsif v_outcome = 'hold' then
      update waitlist.state s
         set alert_locked_until = null, alert_error = left(p_alert ->> 'error', 500)
       where s.id = 1;
    else
      update waitlist.state s
         set alert_locked_until = null, alert_fails = s.alert_fails + 1, alert_error = left(p_alert ->> 'error', 500),
             alert_retry_at = v_now + least(interval '15 minutes' * power(2, least(s.alert_fails, 6)), interval '6 hours')
       where s.id = 1;
    end if;
  end if;

  if p_hold is not null then
    update waitlist.state s
       set hold_until  = v_now + make_interval(mins => least(greatest(coalesce(round((p_hold ->> 'minutes')::numeric)::integer, 20), 1), 1440)),
           hold_reason = left(p_hold ->> 'reason', 500)
     where s.id = 1;
  elsif v_any_ok then
    update waitlist.state s set hold_until = null, hold_reason = null where s.id = 1 and s.hold_until is not null;
  end if;
end;
$$;

-- Remove an address using the token from its confirmation email. True if a row was deleted.
create function public.waitlist_leave(p_token uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_id bigint;
begin
  delete from waitlist.signups g where g.leave_token = p_token returning g.id into v_id;
  return v_id is not null;
end;
$$;

-- Settings and secrets for the Edge Function.
create function public.waitlist_runtime()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'config',         (select coalesce(jsonb_object_agg(c.key, c.value), '{}'::jsonb) from waitlist.config c),
    'resend_api_key', (select d.decrypted_secret from vault.decrypted_secrets d where d.name = 'waitlist_resend_api_key'),
    'ip_salt',        (select d.decrypted_secret from vault.decrypted_secrets d where d.name = 'waitlist_ip_salt'),
    'cron_secret',    (select d.decrypted_secret from vault.decrypted_secrets d where d.name = 'waitlist_cron_secret')
  );
$$;

-- Lock every function down: nobody but the secret key may run them.
revoke all on function waitlist.cfg_text(text, text)                   from public, anon, authenticated;
revoke all on function waitlist.cfg_int(text, integer)                 from public, anon, authenticated;
revoke all on function waitlist.alert_claim()                          from public, anon, authenticated;
revoke all on function public.waitlist_join(text, text, jsonb)         from public, anon, authenticated;
revoke all on function public.waitlist_claim(integer)                  from public, anon, authenticated;
revoke all on function public.waitlist_report(jsonb, jsonb, jsonb)     from public, anon, authenticated;
revoke all on function public.waitlist_leave(uuid)                     from public, anon, authenticated;
revoke all on function public.waitlist_runtime()                       from public, anon, authenticated;
grant execute on function public.waitlist_join(text, text, jsonb)      to service_role;
grant execute on function public.waitlist_claim(integer)               to service_role;
grant execute on function public.waitlist_report(jsonb, jsonb, jsonb)  to service_role;
grant execute on function public.waitlist_leave(uuid)                  to service_role;
grant execute on function public.waitlist_runtime()                    to service_role;

-- The list for the launch email: export this. `leave_url` is each person's own "remove this
-- address" link, which the launch email must carry. `confirm_status` is 'dead' for the few
-- addresses the mail service refused outright.
create view waitlist.launch_list with (security_invoker = true) as
  select g.email,
         'https://www.millenniumresearch.ai/yolo/leave/?t=' || g.leave_token as leave_url,
         g.confirm_status,
         g.created_at,
         g.source,
         g.utm_source
    from waitlist.signups g
   order by g.id;

-- ---------------------------------------------------------------------------------------------
-- schedule
-- ---------------------------------------------------------------------------------------------

-- Every 10 minutes: ask the Edge Function to send anything still unsent (retries, batched alerts).
select cron.schedule(
  'waitlist-flush',
  '*/10 * * * *',
  $job$
  select net.http_post(
    url     := waitlist.cfg_text('function_url', ''),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-waitlist-cron', (select d.decrypted_secret from vault.decrypted_secrets d where d.name = 'waitlist_cron_secret')
    ),
    body    := jsonb_build_object('action', 'flush'),
    timeout_milliseconds := 25000
  )
  where waitlist.cfg_text('function_url', '') <> '';
  $job$
);

-- Nightly: forget old rate-limit counters.
select cron.schedule(
  'waitlist-housekeeping',
  '17 3 * * *',
  $job$ delete from waitlist.rate_limits where window_start < now() - interval '2 days'; $job$
);
