# YOLO waitlist backend

The page at `/yolo/` collects email addresses. This folder is everything behind the form:
one Supabase Edge Function and six SQL files. Nothing here is served by the website.

## What happens when someone joins

1. The page posts the address to the `waitlist` Edge Function (`functions/waitlist/index.ts`).
2. The function checks where the request came from, the hidden bot field and the address,
   then calls `public.waitlist_join` in the database.
3. The database counts the attempt against that network's limits and stores the address in
   `waitlist.signups`. A second signup with the same address changes nothing.
4. The page gets the same answer either way, so it cannot be used to find out who is on the list.
5. After the answer, the function sends a confirmation to the new address and an alert to the
   owner, both through Resend. Anything that could not be sent is retried by a job that runs
   every ten minutes.

The page also sends where the visitor's first visit came from (a link's campaign tags, the linking
site, the first page seen, noted in the browser by `site/consent.js`) and the page they joined on.
Right after a new signup is stored, the function writes these once with `public.waitlist_first_visit`
into the `first_*` and `signup_page` columns (migration `20261221170000_waitlist_first_visit.sql`).

Once the address is saved, the page asks one optional question, "Which coding agent do you use
most?". The answer is stored in `coding_agent` on that signup (migration
`20261222210000_waitlist_coding_agent.sql`). It is empty when someone skipped it. Someone who was
already on the list sees the question too, but their answer is not stored: the page cannot say
that they had joined before. Removing an address removes its answer.

```sql
-- What people use
select coalesce(coding_agent, '(no answer)') as agent, count(*)
  from waitlist.signups where utm_source is distinct from 'release-qa' group by 1 order by 2 desc;
```

Every confirmation carries a "Remove this address" link. Following it deletes the row. The
Unsubscribe button that mail apps show next to the sender does the same, in one step.

## Where things are

| Thing | Where |
|---|---|
| The page | `yolo/index.html`, `yolo/leave/index.html` (built from `yolo-src/`) |
| The endpoint | Supabase project `yolo-waitlist`, Edge Function `waitlist` |
| The data | Same project, schema `waitlist` (not reachable through the Data API) |
| Email | Resend, sending domain `millenniumresearch.ai` |
| Schedule | `pg_cron` jobs `waitlist-flush` (every 10 minutes) and `waitlist-housekeeping` (nightly) |

## Settings

Plain settings are rows in `waitlist.config`. Change one in the Supabase SQL editor; the function
picks it up within a minute.

```sql
update waitlist.config set value = '30' where key = 'alert_min_interval_min';
```

| Key | What it does |
|---|---|
| `from` | Sender of every email |
| `reply_to` | Where replies to the confirmation go. Keep it set: the remove page tells people they can reply |
| `notify_to` | Who gets the new-signup alerts. Empty: no alerts |
| `postal_address` | Postal address printed at the foot of the confirmation. Empty: none. It is not added to the launch email: see below |
| `function_url` | Address of the Edge Function, used by the ten-minute job and by the launch list |
| `extra_origins` | Other origins allowed to post signups, for example a preview deployment |
| `ip_per_10min`, `ip_per_day` | Signup attempts allowed per network address |
| `wide_per_10min` | Signup attempts allowed per wider network block (an IPv4 /24, an IPv6 /48) |
| `max_signups_per_hour` | Stops all signups for the rest of the hour if something floods the form |
| `max_confirm_per_hour` | Confirmations sent per hour, at most |
| `alert_min_interval_min` | Signups closer together than this share one alert |
| `alert_max_per_day` | Alerts per day (UTC), at most. Later signups are in the next day's first alert |
| `confirm_max_age_days` | An unsent confirmation is given up on after this many days. 0, the setting here: never |

`reply_to`, `notify_to`, `function_url` and `extra_origins` are set in the live database only.
They are personal or specific to one deployment, so the SQL files leave them empty.

The confirmation omits the survey even if the database still has a `reply_question` setting.
The `reply_to` address remains in the email header.

Retries are recognised by exact content. To avoid sending a duplicate confirmation,
check that this query returns 0 before changing `from`, `reply_to`, `postal_address`
or the confirmation wording.

```sql
select count(*) from waitlist.signups where confirm_status = 'pending' and confirm_attempts > 0;
```

## Secrets

Three secrets live in Supabase Vault and nowhere else:

| Name | What it is |
|---|---|
| `waitlist_resend_api_key` | A Resend key that can only send, and only from the sending domain |
| `waitlist_cron_secret` | What the ten-minute job shows the function to prove it is the job |
| `waitlist_ip_salt` | Salt for hashing visitor network addresses. Only the hash is stored |

To replace one:

```sql
select vault.update_secret(
  (select id from vault.secrets where name = 'waitlist_resend_api_key'),
  're_...');
```

## Everyday jobs

```sql
-- Who joined, newest first
select email, created_at, utm_source, ref_host, confirm_status
  from waitlist.signups order by id desc;

-- Is sending paused, and why
select hold_until, hold_reason, alert_error from waitlist.state;

-- Start sending again now, without waiting for the pause to run out
update waitlist.state set hold_until = null, hold_reason = null;

-- Remove someone by hand
delete from waitlist.signups where email_key = lower('person@example.com');

-- Let a preview deployment use the form
update waitlist.config set value = 'https://example-preview.vercel.app' where key = 'extra_origins';
```

The alert email prints where a signup came from only when it looks like what the page sends: a
host name, and campaign tags made of letters, digits and `_ . + -`, up to 40 characters, with no
spaces. So tag your own links that way (`/yolo/?utm_source=hn&utm_campaign=launch`). Anything
else is stored as it came and shown in the alert as "(unusual value, see the table)", because
anyone can post text there, and the alert reaches you from your own sender.

`confirm_status` is `pending` until the confirmation has gone out, then `sent`. It is `skipped`
when sending was given up on (twelve failed tries, or `confirm_max_age_days`) and `dead` when the
mail service refused the address outright. Only `dead` addresses are left out of the launch email.

## Limits worth knowing

- Resend's free plan sends 100 emails a day. If more people than that join in one day, the
  remaining confirmations wait in the queue and go out on the following days. Owner alerts are
  capped per day so they cannot use up the allowance. A paid Resend plan removes the daily limit.
- Sending stops by itself when Resend refuses mail for a reason that affects everyone (an
  unverified domain, a bad key, an empty quota) and starts again when the reason is gone.
  Nobody is taken off the list while it is stopped, and the confirmations that could not go out
  are sent once it starts again, however long the stop was. That holds while
  `confirm_max_age_days` is 0. Give it a number of days and a confirmation that has waited
  longer is given up on, whether or not sending was stopped.
- The form is limited per network address, per wider network block and, as a last resort, per
  hour for everyone. The first two need the visitor's address as Supabase's edge reports it. If
  the function ever logs `no_network_limit`, that address is missing and only the hourly limit
  is working.
- Supabase pauses free projects that see very little activity for a week. The ten-minute job
  counts as activity. If the project is ever paused, restore it in the Supabase dashboard.

## Sending the launch email

Nothing in this folder sends the launch email. You write it and send it yourself, through the
same Resend account. It is the one message here that the rules for commercial email apply to in
full (CAN-SPAM in the US, CASL in Canada). This is a checklist, not legal advice.

Before you send it, check that no confirmation is still waiting:

```sql
select count(*) from waitlist.signups where confirm_status = 'pending';
```

It should print 0. After a long stop the waiting confirmations go out at `max_confirm_per_hour`
(60 as set up), and at most 100 a day on Resend's free plan, out of the same allowance as the
launch email. If the launch email goes out while some are still waiting, those people get it
first and then a confirmation telling them that one more email is on its way.

1. Write into the email itself who it is from and a real postal address. The `postal_address`
   setting does not do this for you: it only adds a line to confirmations.
2. Export the list:

   ```sql
   select email, leave_url, unsubscribe_url
     from waitlist.launch_list where confirm_status <> 'dead';
   ```

3. Each email must carry that person's own `leave_url` as a visible "remove this address" link.
4. Give each email these two headers, so that the Unsubscribe button of a mail app works. Put
   that person's `unsubscribe_url` between the angle brackets:

   ```
   List-Unsubscribe: <unsubscribe_url>
   List-Unsubscribe-Post: List-Unsubscribe=One-Click
   ```

5. Send from the same sender and through the same Resend account. Its suppression list already
   holds the addresses that bounced or complained about the confirmation, and skips them.
6. Export again right before each batch, so that nobody who has removed their address since the
   last export is mailed.
7. On the free plan, 100 a day is the ceiling. For a longer list, upgrade first, and send in
   batches over a few hours instead of all at once.
8. Keep the function and `/yolo/leave/` working for at least 60 days after the last launch
   email. The remove link and the Unsubscribe button in an email have to keep working after it
   is sent: US law asks for 30 days, Canada's for 60.

## When the waitlist is over

The addresses were collected to send one launch email. Once that is out and you no longer need
them, delete them. This can be done at any time, and the links in sent emails go on answering:

```sql
truncate waitlist.signups, waitlist.rate_limits;
```

The new-signup alerts in your mailbox list addresses too. Delete those emails as well.

To retire the backend, wait until 60 days after the last launch email (step 8 above). Then take
the form off the page, and delete the Supabase project and the `yolo-waitlist` API key in Resend.

## Changing things

The six SQL files in `migrations/` are the whole database side, as it is live. On a new
project, run them in order. The function has no dependencies. With the Supabase CLI:

```bash
supabase link --project-ref dhwpmfcxmvignksdsssk
```

```bash
supabase functions deploy waitlist
```

`config.toml` keeps the function public (`verify_jwt = false`). It has to stay that way: the
page calls it without a login.

The function's tests run against a fake database and a fake mail service, so they send nothing:

```bash
deno run --allow-net --allow-env --allow-run --allow-read supabase/tests/waitlist.ts supabase/functions/waitlist/index.ts
```

They do not run the SQL. Try a change to the SQL on a Supabase branch or a local stack before
applying it to the live project.

The second SQL file changes one default for the whole project: a function created from then on
cannot be called by the public API roles (`anon`, `authenticated`) until you grant it. Keep it
that way for anything named `waitlist_*`. `waitlist_runtime` returns the secrets.

If the page moves to another address, update `SITE`, `PAGE` and `ALLOWED_ORIGINS` at the top of
the function, the link in the `waitlist.launch_list` view, and the page's own canonical and
share-image addresses. Emails already sent keep the old remove link, so leave a redirect at
`/yolo/leave/` that passes the `?t=...` part on to the new address. If the Supabase project changes, update the endpoint in both pages: the
form's `action`, the script, and the Content-Security-Policy tag.

The two pages are built from the parts in `yolo-src/` (its README says how): change the words,
the look or the script there and run `python3 yolo-src/build.py`, rather than editing the built
files.

Each page carries one script, and the Content-Security-Policy tag in its `<head>` names that
script by a hash. Edit the script and the hash has to change with it, or browsers skip the script
and the form falls back to a plain page reload. The build does this for you. If you ever edit a
built page by hand, this prints the new value for it:

```bash
python3 -c "import re,base64,hashlib,sys;s=re.search(r'<script>(.*?)</script>',open(sys.argv[1],encoding='utf-8').read(),re.S).group(1);print('sha256-'+base64.b64encode(hashlib.sha256(s.encode()).digest()).decode())" yolo/index.html
```
