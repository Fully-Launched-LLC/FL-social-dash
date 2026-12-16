-- 045: Hide the Moodboard tab per client (Tait, 2026-12-15). Safe to re-run. Run after 044.
--
-- "takeaway the moodboard tab on the evercoat portal"
--
-- social_clients.hide_moodboard: when on, the client's portal has no
-- Moodboard tab (for them and for an operator viewing it). Set on the
-- operator's Clients → Edit. Operators already write every social_clients
-- column (001), so no new policy.

alter table social_clients add column if not exists hide_moodboard boolean not null default false;

update social_clients set hide_moodboard = true where slug = 'evercoat-painting';
