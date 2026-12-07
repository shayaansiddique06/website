-- A confirmation that has not been sent is no longer given up on after 30 days.
--
-- Sending can stop for a long time for a reason that has nothing to do with the people who
-- joined, such as the sending domain waiting for its DNS records. Each of them is still owed the
-- one confirmation the page promises, however late it goes out. A confirmation is still given up
-- on after twelve failed tries. To bring a time limit back, set a number of days here.
update waitlist.config set value = '0' where key = 'confirm_max_age_days';
