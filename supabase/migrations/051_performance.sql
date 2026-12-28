-- 051: monthly performance (Tait, 2026-12-28). Safe to re-run. Runs on its
-- own: it doesn't matter whether 050 has been run yet.
--
-- "I just want to be able to see the performance tab, and then I want to be
-- able to summarize the performance tab and send them an email with it.
-- We'll do monthly performance tabs. Don't make anything automated yet."
--
-- One row per client per month, typed in on the operator dashboard's
-- Performance tab. Operators only: the client sees it when Tait sends the
-- email (api/send-performance.js). An empty number means "not filled in"
-- and is left out of the email; 0 is a real zero.
create table if not exists social_performance (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references social_clients(id) on delete cascade,
  month date not null check (extract(day from month) = 1),   -- the 1st of the month
  views bigint check (views >= 0),
  likes bigint check (likes >= 0),
  comments bigint check (comments >= 0),
  shares bigint check (shares >= 0),
  saves bigint check (saves >= 0),
  new_followers bigint,                       -- can go down
  sales numeric(14,2) check (sales >= 0),     -- dollars
  sales_note text,                            -- e.g. "12 new jobs"
  top_videos jsonb not null default '[]'::jsonb,   -- up to 3: { title, views, link }
  summary text,                               -- what the email says
  email_sent_at timestamptz,
  email_sent_to text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, month)
);
alter table social_performance enable row level security;
drop policy if exists "operators manage performance" on social_performance;
create policy "operators manage performance" on social_performance
  for all to authenticated
  using (social_is_operator()) with check (social_is_operator());
