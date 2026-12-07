-- 043: Posting times + "Post this now" reminders (Tait, 2026-12-07). Safe to re-run. Run after 042.
--
-- "As soon as I approve a video, the system [adds] it to ... the place where
-- it was scheduled. Then I want you to message me the moment it's supposed to
-- be posted. If it's scheduled for 10 am on a Tuesday, I want you to send me
-- the message at 10 am on a Tuesday and say, 'Post this now.'"
--
-- A card's post slot is post_date + a time of day:
--   social_videos.post_time      this video's time (null = the client's time)
--   social_clients.post_time     the client's usual posting time
--   social_clients.post_timezone an IANA zone, e.g. America/New_York
-- Times are wall-clock in the client's zone, so 10:00 stays 10:00 across
-- daylight saving. The bridge on Tait's Mac (bridge/post_reminders.py) sends
-- the Telegram "Post this now" with the file, caption and trending sounds
-- for clients in POST_REMINDER_CLIENTS (bridge.env).
--
-- Operators already read and write every column of both tables (001's
-- operator policies), so no new policy is needed.

alter table social_videos add column if not exists post_time time;
alter table social_clients add column if not exists post_time time;
alter table social_clients add column if not exists post_timezone text;

-- Up to 21 posts a week (Tait, 2026-12-07: Fully Launched posts 3 reels a
-- day, every day). Over 7 means every day, ceil(n / 7) a day (cadencePerDay
-- in shell.js). Replaces 042's 1-7 check.
alter table social_clients add column if not exists posts_per_week int;   -- 042's column, in case
alter table social_clients drop constraint if exists social_clients_posts_per_week_range;
alter table social_clients add constraint social_clients_posts_per_week_range
  check (posts_per_week is null or posts_per_week between 1 and 21);

-- Tait Allen: 10:00 a.m. US Eastern (Tait, 2026-12-07). Only fills empty
-- values, so a re-run never overwrites a time changed later.
update social_clients set post_time = '10:00' where slug = 'tait-allen' and post_time is null;
update social_clients set post_timezone = 'America/New_York' where slug = 'tait-allen' and post_timezone is null;
