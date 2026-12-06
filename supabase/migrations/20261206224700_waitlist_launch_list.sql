-- The launch email needs two addresses for each person on the list.
--
--   leave_url        the "remove this address" page, printed as a link in the email
--   unsubscribe_url  what goes in the email's List-Unsubscribe header, so that the Unsubscribe
--                    button of a mail app removes the address in one step
--
-- `unsubscribe_url` is empty until `function_url` is set in waitlist.config.
create or replace view waitlist.launch_list with (security_invoker = true) as
  select g.email,
         'https://www.millenniumresearch.ai/yolo/leave/?t=' || g.leave_token as leave_url,
         g.confirm_status,
         g.created_at,
         g.source,
         g.utm_source,
         (select nullif(btrim(c.value), '') from waitlist.config c where c.key = 'function_url')
           || '?leave=' || g.leave_token as unsubscribe_url
    from waitlist.signups g
   order by g.id;
