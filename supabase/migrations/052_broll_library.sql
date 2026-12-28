-- 052: the B-roll library (Tait, 2026-12-28). Safe to re-run.
--
-- "I want you to create a library that will be stored in Google Drive, where
-- they have a bunch of B-roll, and the AI can organize them into certain
-- clips. The client can drop in B-roll at any time on the drive, and then me
-- and the editors can see everything."
--
-- The clips stay in Google Drive ("07 B-roll Library" in each client's
-- folder). This keeps what the bridge (bridge/broll.py) worked out about
-- each one, plus a small still picture, so it can be searched.
create table if not exists social_broll (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references social_clients(id) on delete cascade,
  drive_file_id text not null unique,
  file_name text not null,
  source text not null default 'library' check (source in ('library', 'card')),  -- dropped in the library, or filmed for a card
  video_id uuid references social_videos(id) on delete set null,                 -- the card, for source 'card'
  kind text not null default 'video' check (kind in ('video', 'photo')),
  seconds numeric(8,1),
  status text not null default 'new' check (status in ('new', 'ready', 'failed')),
  title text,
  description text,
  clip_group text,                               -- its folder in the library
  tags text[] not null default '{}',
  moments jsonb not null default '[]'::jsonb,    -- usable parts of a long clip: { from, to, what } in seconds
  thumb_path text,                               -- in the private 'broll' bucket
  removed_at timestamptz,                        -- no longer in Drive
  created_at timestamptz not null default now(),
  tagged_at timestamptz
);
create index if not exists social_broll_client_idx on social_broll(client_id, created_at desc);
alter table social_broll enable row level security;

drop policy if exists "operators manage broll" on social_broll;
create policy "operators manage broll" on social_broll
  for all to authenticated
  using (social_is_operator()) with check (social_is_operator());
-- "me and the editors can see everything": every active editor, every client.
drop policy if exists "active editors read broll" on social_broll;
create policy "active editors read broll" on social_broll
  for select to authenticated
  using (social_current_editor_id() is not null);

alter table social_drive_folder_links add column if not exists broll_library text;

-- Editors can't read social_drive_folder_links (021): just these links, and
-- the client names the library needs.
create or replace function social_broll_folders()
returns table (client_id uuid, client_name text, broll_library text)
language sql stable security definer set search_path = public
as $$
  select c.id, c.name, f.broll_library
  from social_clients c join social_drive_folder_links f on f.client_id = c.id
  where f.broll_library is not null
    and (social_is_operator() or social_current_editor_id() is not null)
  order by c.name;
$$;
revoke all on function social_broll_folders() from public, anon;
grant execute on function social_broll_folders() to authenticated;

-- The client's own link, for "Add B-roll any time" on To Film.
create or replace function social_client_broll_folder(p_client uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select f.broll_library from social_drive_folder_links f
  where f.client_id = p_client
    and (social_is_operator() or p_client = social_current_client_id());
$$;
revoke all on function social_client_broll_folder(uuid) from public, anon;
grant execute on function social_client_broll_folder(uuid) to authenticated;

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public) values ('broll', 'broll', false) on conflict (id) do nothing;
    execute 'drop policy if exists "broll stills: operators and editors read" on storage.objects';
    execute $p$create policy "broll stills: operators and editors read" on storage.objects
      for select to authenticated
      using (bucket_id = 'broll' and (social_is_operator() or social_current_editor_id() is not null))$p$;
  end if;
end $$;
