-- 042: Posts per week (Tait, 2026-11-30). Safe to re-run. Run after 041.
--
-- "I need to be able to have the calendar and see all the consistent content
-- that needs to go out." / "we want 5 posts per week for gradgig"
--
-- A client's posting target: how many videos go out a week. The operator's
-- Content Calendar → Posting plan turns it into posting slots on fixed
-- weekdays (5 = Monday to Friday; see CADENCE_DAYS in shell.js) and shows
-- each slot's video and stage, the empty slots, and the runway of
-- ready-to-post videos. The bridge's filming nudges read it too (fallback 5).
-- Null = no target (the client isn't on the Posting plan).
--
-- Operators already read and write every social_clients column (001's
-- operator policy), so no new policy is needed.

alter table social_clients add column if not exists posts_per_week int;

do $$ begin
  alter table social_clients add constraint social_clients_posts_per_week_range
    check (posts_per_week is null or posts_per_week between 1 and 7);
exception when duplicate_object then null; end $$;

-- Grad Gig: 5 a week (weekdays). Only sets it when it's still empty, so a
-- re-run never overwrites a target changed later on Clients → Edit.
update social_clients set posts_per_week = 5 where slug = 'grad-gig' and posts_per_week is null;
