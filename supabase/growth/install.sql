-- One-time, opt-in database setup for Ploy. Not an automatic migration.
-- Requires the existing waitlist schema. No changes to signup or mail behavior.
begin;

create table if not exists waitlist.growth_snapshot (
  singleton boolean primary key default true check (singleton),
  cutoff timestamptz not null,
  standings jsonb not null
);
create table if not exists waitlist.growth_exclusions (
  signup_id bigint primary key references waitlist.signups(id) on delete cascade
);
alter table waitlist.growth_snapshot enable row level security;
alter table waitlist.growth_exclusions enable row level security;
revoke all on waitlist.growth_snapshot, waitlist.growth_exclusions from public, anon, authenticated;

-- The existing generated email_key is unique. Read accepted, still-present
-- signups once, at the same cutoff as the cumulative social metrics.
create or replace function public.growth_replace(
  p_start timestamptz, p_cutoff timestamptz, p_rows jsonb
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_rows jsonb;
begin
  if p_start is null or p_cutoff is null or p_start >= p_cutoff or p_cutoff > now()
     or date_trunc('second', p_cutoff) <> p_cutoff
     or p_rows is null or jsonb_typeof(p_rows) <> 'array'
     or jsonb_array_length(p_rows) not between 1 and 25 then
    raise exception 'Invalid challenge snapshot';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_rows) r(alias text, campaign text, likes numeric, views numeric)
    where r.alias is null or r.alias !~ '^[A-Za-z]{2,12}$'
       or r.campaign is null or r.campaign !~ '^[A-Za-z0-9_.:-]{1,120}$'
       or r.likes is null or r.likes not between 0 and 999999999 or trunc(r.likes) <> r.likes
       or r.views is null or r.views not between 0 and 999999999 or trunc(r.views) <> r.views
  ) or exists (
    select 1 from jsonb_to_recordset(p_rows) r(alias text, campaign text)
    having count(distinct r.alias) <> count(*) or count(distinct r.campaign) <> count(*)
  ) then
    raise exception 'Invalid challenge metrics';
  end if;

  with eligible as (
    select s.utm_campaign as campaign, count(*) as signups
    from waitlist.signups s
    where s.created_at >= p_start and s.created_at < p_cutoff
      and s.source = 'yolo' and s.utm_source = 'gtm_trial' and s.utm_medium = 'organic_social'
      and s.confirm_status <> 'dead'
      and not exists (select 1 from waitlist.growth_exclusions x where x.signup_id = s.id)
    group by s.utm_campaign
  )
  select jsonb_agg(jsonb_build_object(
    'alias', r.alias, 'signups', coalesce(e.signups,0), 'likes', r.likes, 'views', r.views
  ) order by r.alias)
  into v_rows
  from jsonb_to_recordset(p_rows) r(alias text, campaign text, likes bigint, views bigint)
  left join eligible e on e.campaign = r.campaign;

  -- A retry, replay, or older concurrent run cannot replace a newer snapshot.
  insert into waitlist.growth_snapshot as current_board (singleton,cutoff,standings)
    values (true,p_cutoff,v_rows)
    on conflict (singleton) do update set cutoff=excluded.cutoff, standings=excluded.standings
    where current_board.cutoff < excluded.cutoff;
  return found;
end;
$$;

create or replace function public.growth_read()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'asOf', to_char(cutoff at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'rows', standings
  ) from waitlist.growth_snapshot where singleton;
$$;
revoke all on function public.growth_replace(timestamptz,timestamptz,jsonb) from public, anon, authenticated;
revoke all on function public.growth_read() from public, anon, authenticated;
grant execute on function public.growth_replace(timestamptz,timestamptz,jsonb) to service_role;
grant execute on function public.growth_read() to service_role;
commit;
