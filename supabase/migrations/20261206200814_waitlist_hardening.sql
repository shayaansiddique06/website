-- YOLO waitlist, second file. Run after the first.
--
-- 1. A confirmation that was given up on (too old, or failed too often) is now 'skipped'.
--    'dead' is kept for addresses the mail service refused, so everyone else stays on the
--    launch list even if their confirmation never went out.
-- 2. The hourly breaker is read before anything is written, and a wider network block
--    (an IPv4 /24, an IPv6 /48) gets its own counter. One sender with many addresses can then
--    neither close the form for everyone nor fill the counters table.
-- 3. A message the mail service has refused goes to the back of the queue, so it cannot keep
--    everything queued behind it from being tried.
-- 4. The nightly job also trims the scheduler's own run log.
-- 5. Functions created later start closed to the public API roles.

alter table waitlist.signups drop constraint signups_confirm_status_check;
alter table waitlist.signups add constraint signups_confirm_status_check
  check (confirm_status in ('pending', 'sent', 'dead', 'skipped'));

-- The first version marked every confirmation it gave up on as 'dead'. Move those over, and
-- keep 'dead' for the addresses the mail service refused.
update waitlist.signups
   set confirm_status = 'skipped'
 where confirm_status = 'dead'
   and coalesce(confirm_error, '') !~* '^4(00|22) .*(invalid\W+to\M|`to`)';

alter table waitlist.signups add column confirm_refusals integer not null default 0;
comment on column waitlist.signups.confirm_refusals is
  'Times the mail service has said a definite no to this confirmation (nothing went out)';

insert into waitlist.config (key, value, note) values
  ('wide_per_10min', '30', 'Signup attempts allowed per wider network block (an IPv4 /24, an IPv6 /48) per 10 minutes')
on conflict (key) do nothing;

update waitlist.config
   set note = 'An unsent confirmation is given up on after this many days; 0 means never. The address stays on the list'
 where key = 'confirm_max_age_days';

-- Times in the owner alert are printed as UTC, whatever the database's own time zone is.
alter function waitlist.alert_claim() set timezone = 'UTC';

-- Add an address. Returns
--   {"status": "invalid" | "rate_limited" | "busy" | "already"}
--   {"status": "joined", "send": bool, "signup": {"id", "email", "token", "refusals"}, "alert": {...} | null}
-- "send" true means the caller has been handed the confirmation to send right now.
-- p_meta may carry "net_wide": a hash of the wider network block, made the same way as p_ip_hash.
create or replace function public.waitlist_join(p_email text, p_ip_hash text default '', p_meta jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_email  text        := btrim(coalesce(p_email, ''));
  v_now    timestamptz := now();
  v_wide   text        := left(coalesce(p_meta ->> 'net_wide', ''), 64);
  v_hits   integer;
  v_row    waitlist.signups%rowtype;
  v_recent integer;
  v_hold   timestamptz;
  v_send   boolean     := false;
begin
  if char_length(v_email) not between 3 and 254 or position('@' in v_email) < 2 then
    return jsonb_build_object('status', 'invalid');
  end if;

  -- Once the hourly breaker has tripped, turn everyone away without writing anything.
  if coalesce((select r.hits from waitlist.rate_limits r
                where r.bucket = 'all:hour' and r.window_start = date_trunc('hour', v_now, 'UTC')), 0)
     >= waitlist.cfg_int('max_signups_per_hour', 3000) then
    return jsonb_build_object('status', 'busy');
  end if;

  if v_wide <> '' then
    insert into waitlist.rate_limits as r (bucket, window_start, hits)
    values ('w10:' || v_wide, date_bin(interval '10 minutes', v_now, timestamptz '2000-01-01 00:00:00+00'), 1)
    on conflict (bucket, window_start) do update set hits = r.hits + 1
    returning r.hits into v_hits;
    if v_hits > waitlist.cfg_int('wide_per_10min', 30) then
      return jsonb_build_object('status', 'rate_limited');
    end if;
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
    'signup', jsonb_build_object('id', v_row.id, 'email', v_row.email, 'token', v_row.leave_token, 'refusals', 0),
    'alert',  waitlist.alert_claim()
  );
end;
$$;

-- Hand out confirmations that are due, plus the owner alert if one is due. Used by the scheduler.
create or replace function public.waitlist_claim(p_limit integer default 20)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_now    timestamptz := now();
  v_days   integer     := waitlist.cfg_int('confirm_max_age_days', 30);
  v_hold   timestamptz;
  v_recent integer;
  v_room   integer;
  v_rows   jsonb := '[]'::jsonb;
begin
  -- Stop trying to confirm signups that are too old. They stay on the list.
  if v_days > 0 then
    update waitlist.signups g
       set confirm_status = 'skipped', confirm_locked_until = null,
           confirm_error = left('not sent within ' || v_days || ' days' || coalesce('; last error: ' || g.confirm_error, ''), 500)
     where g.confirm_status = 'pending'
       and g.created_at < v_now - make_interval(days => v_days);
  end if;

  select s.hold_until into v_hold from waitlist.state s where s.id = 1;
  if v_hold is not null and v_hold > v_now then
    return jsonb_build_object('confirms', v_rows, 'alert', null, 'hold_until', v_hold);
  end if;

  select count(*) into v_recent
    from waitlist.signups g where g.confirm_last_try_at > v_now - interval '1 hour';
  v_room := least(greatest(coalesce(p_limit, 20), 0), 50,
                  greatest(waitlist.cfg_int('max_confirm_per_hour', 60) - v_recent, 0));

  if v_room > 0 then
    -- Oldest first, except that a message the mail service has refused waits behind the others.
    with due as (
      select g.id
        from waitlist.signups g
       where g.confirm_status = 'pending'
         and g.confirm_next_at <= v_now
         and (g.confirm_locked_until is null or g.confirm_locked_until < v_now)
       order by g.confirm_refusals, g.id
       limit v_room
       for update skip locked
    ), claimed as (
      update waitlist.signups g
         set confirm_attempts     = g.confirm_attempts + 1,
             confirm_last_try_at  = v_now,
             confirm_locked_until = v_now + interval '2 minutes'
        from due
       where g.id = due.id
      returning g.id, g.email, g.leave_token, g.confirm_refusals
    )
    select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'email', c.email, 'token', c.leave_token, 'refusals', c.confirm_refusals)
                              order by c.confirm_refusals, c.id), '[]'::jsonb)
      into v_rows
      from claimed c;
  end if;

  return jsonb_build_object('confirms', v_rows, 'alert', waitlist.alert_claim(), 'hold_until', null);
end;
$$;

-- Record what happened to the emails handed out by waitlist_join / waitlist_claim.
--   p_confirms: [{"id": 1, "outcome": "sent" | "retry" | "hold" | "dead", "provider_id": "...", "error": "...",
--                 "refused": true}]   refused: the mail service said a definite no to this message
--     sent   it went out
--     retry  it failed in a way that may pass: the try is used up, and the next one waits longer
--     hold   it was not sent because sending is paused: the try is given back
--     dead   the mail service will never accept this address
--   p_alert:    {"through_id": 12, "outcome": "sent" | "retry" | "hold", "error": "..."} or null
--   p_hold:     {"minutes": 20, "reason": "..."} or null: pause all sending for a while
create or replace function public.waitlist_report(p_confirms jsonb default '[]'::jsonb, p_alert jsonb default null, p_hold jsonb default null)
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
      as t(id bigint, outcome text, provider_id text, error text, refused boolean)
  loop
    if r.refused then
      update waitlist.signups g
         set confirm_refusals = g.confirm_refusals + 1
       where g.id = r.id and g.confirm_status = 'pending';
    end if;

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
      -- sending is paused, which says nothing about this address: give the try back
      update waitlist.signups g
         set confirm_attempts = greatest(g.confirm_attempts - 1, 0), confirm_locked_until = null,
             confirm_error = left(r.error, 500), confirm_next_at = v_now + interval '10 minutes'
       where g.id = r.id and g.confirm_status = 'pending';
    else
      -- a failure that may pass: wait longer each time, and stop after twelve tries
      update waitlist.signups g
         set confirm_status = case when g.confirm_attempts >= 12 then 'skipped' else 'pending' end,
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

-- `create or replace` keeps the grants, but say it again so this file stands on its own.
revoke all on function public.waitlist_join(text, text, jsonb)        from public, anon, authenticated;
revoke all on function public.waitlist_claim(integer)                 from public, anon, authenticated;
revoke all on function public.waitlist_report(jsonb, jsonb, jsonb)    from public, anon, authenticated;
grant execute on function public.waitlist_join(text, text, jsonb)     to service_role;
grant execute on function public.waitlist_claim(integer)              to service_role;
grant execute on function public.waitlist_report(jsonb, jsonb, jsonb) to service_role;

-- A function created from now on starts closed to the public API roles (anon, authenticated),
-- so a later change to one of the functions above cannot open it by accident.
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;

-- Nightly: forget old rate-limit counters and old entries in the scheduler's run log.
select cron.schedule(
  'waitlist-housekeeping',
  '17 3 * * *',
  $job$
  delete from waitlist.rate_limits where window_start < now() - interval '2 days';
  delete from cron.job_run_details where end_time < now() - interval '7 days';
  $job$
);
