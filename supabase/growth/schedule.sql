-- Opt in only AFTER configuring and testing the private collector.
-- Use a dedicated Vault secret matching the function's GROWTH_CRON_SECRET.
-- The destination is the same Supabase project as the configured waitlist.
do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'growth_cron_secret'
                 and length(decrypted_secret) >= 32)
     or waitlist.cfg_text('function_url','') !~ '^https://[a-z0-9]+\.supabase\.co/functions/v1/waitlist$' then
    raise exception 'Configure the dedicated growth secret and check the waitlist project URL';
  end if;
end;
$$;

select cron.schedule('growth-challenge-hourly', '5 * * * *', $job$
  select net.http_post(
    url := regexp_replace(waitlist.cfg_text('function_url',''), '/waitlist$', '/growth-challenge'),
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'x-growth-cron', (select decrypted_secret from vault.decrypted_secrets where name='growth_cron_secret')
    ),
    body := '{}'::jsonb, timeout_milliseconds := 45000
  )
  where waitlist.cfg_text('function_url','') ~ '^https://[a-z0-9]+\.supabase\.co/functions/v1/waitlist$';
$job$);

-- To pause this job without affecting any other scheduler task:
-- select cron.unschedule('growth-challenge-hourly');
