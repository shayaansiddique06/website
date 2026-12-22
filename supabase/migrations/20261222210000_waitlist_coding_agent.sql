-- The optional question asked after joining: "Which coding agent do you use most?"
--
-- The browser that joins makes a random key and sends it with the signup. The Edge Function stores
-- it with the new row, and the answer, sent afterwards, is matched by that key. An address that was
-- already on the list gets no key, so nobody can change an earlier answer by typing its address.
--
-- Run this before deploying the matching Edge Function. It can be run twice without harm, changes
-- no existing signup, and leaves waitlist_join, which stores signups, as it is.

alter table waitlist.signups
  add column if not exists answer_key   uuid,
  add column if not exists coding_agent text;
comment on column waitlist.signups.coding_agent is
  'Optional answer to "Which coding agent do you use most?". Empty: skipped, or joined before it was asked';

create unique index if not exists signups_answer_key_idx on waitlist.signups (answer_key) where answer_key is not null;

-- Called by the Edge Function right after waitlist_join has stored a new address. Writes once.
create or replace function public.waitlist_answer_key(p_id bigint, p_key uuid)
returns void
language sql security definer set search_path = ''
as $$
  update waitlist.signups g
     set answer_key = p_key
   where g.id = p_id
     and g.answer_key is null
     and g.coding_agent is null
     and g.created_at > now() - interval '10 minutes';
$$;

-- Keeps the answer and uses up the key. A key works once, for a day. Returns nothing either way.
create or replace function public.waitlist_answer(p_key uuid, p_agent text)
returns void
language sql security definer set search_path = ''
as $$
  update waitlist.signups g
     set coding_agent = p_agent,
         answer_key   = null
   where g.answer_key = p_key
     and g.created_at > now() - interval '1 day'
     and p_agent ~ '^[a-z0-9-]{1,32}$';
$$;

revoke all on function public.waitlist_answer_key(bigint, uuid) from public, anon, authenticated;
revoke all on function public.waitlist_answer(uuid, text)       from public, anon, authenticated;
grant execute on function public.waitlist_answer_key(bigint, uuid) to service_role;
grant execute on function public.waitlist_answer(uuid, text)       to service_role;
