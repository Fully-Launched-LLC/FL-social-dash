-- 047: the small-business portal (Tait, 2026-12-17). Safe to re-run. Run after 046.
--
-- The client portal's left side is now five tabs: To Film, To Review,
-- Ready to Post, Ideas, Content Calendar. The client posts their own
-- videos, and every client gets the Ideas tab. Three database changes:
--
-- 1. "Mark posted" for the client: a new client action 'mark_posted'
--    (ready_to_post -> posted) in social_client_video_action. The caption
--    they picked on Ready to Post is kept in editor_brief.postedCaption
--    (with postedAt), so the caption column stays the operator's (024).
--    Every other action is exactly as in 030.
-- 2. Drop a video, for every client, with a note: social_client_random_video
--    gets p_note, saved as editor_brief.clientNote (e.g. "I'd love to post
--    this on Saturday, January 31st"). The AI team reads clientNote to edit
--    and schedule the video. The personal-brand check (041) is gone.
-- 3. Write an idea, for every client: the "client users drop ideas" policy
--    on social_ideas no longer needs personal_brand. The video that
--    inspired the idea, if any, goes in social_ideas.links.

-- 1 ── client actions ───────────────────────────────────────────────────
create or replace function social_client_video_action(
  p_video_id uuid, p_action text, p_note text default null,
  p_caption text default null, p_on_screen_caption text default null)
returns social_videos
language plpgsql
security definer
set search_path = public
as $$
declare
  v_client_id uuid := social_current_client_id();
  v_video social_videos;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_caption text := nullif(btrim(coalesce(p_caption, '')), '');
  v_from text[];
  v_to text;
  v_needs_note boolean := false;
  v_filmed_by text := null;   -- null = either
begin
  if v_client_id is null then
    raise exception 'Only a client login can do this.' using errcode = '42501';
  end if;

  -- Same visibility rule as "client users read own visible videos" (001):
  -- an idea that's back with the owner doesn't exist for the client.
  select * into v_video from social_videos
    where id = p_video_id
      and client_id = v_client_id
      and (status <> 'concept_pending' or concept_approved_at is not null)
    for update;
  if not found then
    raise exception 'Video not found.' using errcode = 'P0002';
  end if;

  case p_action
    when 'approve_concept'         then v_from := array['concept_pending'];                     v_to := 'to_film';
    when 'request_concept_changes' then v_from := array['concept_pending'];                     v_to := 'scripting';       v_needs_note := true;
    when 'submit_footage'          then v_from := array['concept_pending','to_film','filmed'];  v_to := 'ready_to_edit';
    when 'mark_filmed'             then v_from := array['to_film'];                             v_to := 'filmed';          v_filmed_by := 'client';
    when 'mark_ready_to_edit'      then v_from := array['filmed'];                              v_to := 'ready_to_edit';   v_filmed_by := 'client';
    when 'reject'                  then v_from := array['concept_pending','to_film'];           v_to := 'rejected';        v_needs_note := true;
    when 'approve_final'           then v_from := array['client_review'];                       v_to := 'ready_to_post';
    when 'request_revisions'       then v_from := array['client_review'];                       v_to := 'with_editor';     v_needs_note := true;
    -- (047) the client posts their own videos, then marks them posted.
    when 'mark_posted'             then v_from := array['ready_to_post'];                       v_to := 'posted';
    else raise exception 'Unknown action "%".', p_action using errcode = '22023';
  end case;

  if not (v_video.status = any (v_from)) then
    raise exception 'Can''t % a video that''s currently %.', replace(p_action, '_', ' '), v_video.status using errcode = '22023';
  end if;
  if v_needs_note and v_note is null then
    raise exception 'A note is required for this.' using errcode = '22023';
  end if;
  -- (017) two rounds of changes per video, then approve or ask Tait.
  if p_action = 'request_revisions' and coalesce(v_video.client_revision_rounds, 0) >= social_client_revision_limit() then
    raise exception 'You''ve used both rounds of changes on this video. Approve it, or email Tait if something still needs fixing.' using errcode = '22023';
  end if;
  if v_filmed_by is not null and v_video.filmed_by is distinct from v_filmed_by then
    raise exception 'This step isn''t part of how this video gets filmed.' using errcode = '22023';
  end if;

  perform set_config('social.action', p_action, true);
  perform set_config('social.note', coalesce(v_note, ''), true);

  update social_videos set
    status = v_to,
    note = coalesce(v_note, note),
    -- Suggestions send the idea back to the owner: it has to be sent
    -- again before the client sees the rewrite.
    concept_approved_by = case when p_action = 'request_concept_changes' then null else concept_approved_by end,
    concept_approved_at = case when p_action = 'request_concept_changes' then null else concept_approved_at end,
    -- (030) Tait's timing: the edit is done 7 days before the post date.
    -- Footage on time keeps the post date; late footage (or no date) falls
    -- back to the 7 + 7 rule so the editor still gets a week.
    due_to_edit = case when p_action <> 'submit_footage' then due_to_edit
                       when post_date is not null and post_date - 7 >= current_date + 3 then post_date - 7
                       else current_date + 7 end,
    post_date = case when p_action <> 'submit_footage' then post_date
                     when post_date is not null and post_date - 7 >= current_date + 3 then post_date
                     else greatest(coalesce(post_date, current_date + 14), current_date + 14) end,
    -- (024) captions are the operator's: p_caption / p_on_screen_caption
    -- are ignored, except (047) on mark_posted, where the caption they
    -- picked is kept beside the operator's, in editor_brief.
    editor_brief = case when p_action = 'mark_posted'
                        then coalesce(editor_brief, '{}'::jsonb)
                             || jsonb_build_object('postedAt', now(), 'postedBy', 'client')
                             || case when v_caption is null then '{}'::jsonb else jsonb_build_object('postedCaption', v_caption) end
                        else editor_brief end,
    -- (017) count each round of changes the client sends
    client_revision_rounds = coalesce(client_revision_rounds, 0) + case when p_action = 'request_revisions' then 1 else 0 end
  where id = p_video_id
  returning * into v_video;

  return v_video;
end;
$$;

revoke all on function social_client_video_action(uuid, text, text, text, text) from public, anon;
grant execute on function social_client_video_action(uuid, text, text, text, text) to authenticated;

-- 2 ── drop a video, with a note ────────────────────────────────────────
-- The two-argument version (041) goes first: keeping both would make a
-- two-argument call ambiguous.
drop function if exists social_client_random_video(text, text);

create or replace function social_client_random_video(p_name text, p_storage_path text, p_note text default null)
returns social_videos
language plpgsql
security definer
set search_path = public
as $$
declare
  v_client_id uuid := social_current_client_id();
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_path text := nullif(btrim(coalesce(p_storage_path, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_brief jsonb := jsonb_build_object('source', 'random_dump');
  v_title text;
  v_video social_videos;
begin
  if v_client_id is null then
    raise exception 'Only a client login can do this.' using errcode = '42501';
  end if;
  if v_name is null or v_path is null then
    raise exception 'Upload the video first.' using errcode = '22023';
  end if;
  if v_path not like v_client_id::text || '/random/%' then
    raise exception 'That upload isn''t in your Ideas folder.' using errcode = '22023';
  end if;
  if v_note is not null then
    v_brief := v_brief || jsonb_build_object('clientNote', left(v_note, 2000));
  end if;

  -- "my clip.mov" -> "Random video: my clip"
  v_title := 'Random video: ' || left(regexp_replace(v_name, '\.[A-Za-z0-9]{1,5}$', ''), 80);

  perform set_config('social.action', 'random_video', true);
  perform set_config('social.note', coalesce(v_note, ''), true);
  insert into social_videos (client_id, title, status, content_type, filmed_by, platform,
                             concept_approved_at, editor_brief, due_to_edit, post_date)
  -- Personal brands post on LinkedIn too (041); local businesses on Instagram and Facebook.
  values (v_client_id, v_title, 'ready_to_edit', 'video', 'client',
          case when exists (select 1 from social_clients where id = v_client_id and personal_brand)
               then array['linkedin', 'facebook', 'instagram'] else array['instagram', 'facebook'] end,
          now(), v_brief, current_date + 7, current_date + 14)
  returning * into v_video;

  insert into social_footage (client_id, video_id, kind, name, storage_path, uploaded_by, uploaded_by_role)
  values (v_client_id, v_video.id, 'raw', v_name, v_path, auth.uid(), 'client');

  return v_video;
end;
$$;

revoke all on function social_client_random_video(text, text, text) from public, anon;
grant execute on function social_client_random_video(text, text, text) to authenticated;

-- 3 ── write an idea, every client ──────────────────────────────────────
drop policy if exists "client users drop ideas" on social_ideas;
create policy "client users drop ideas" on social_ideas
  for insert to authenticated
  with check (client_id = social_current_client_id() and source = 'client' and status = 'new'
    and video_id is null and plan_id is null and not starred);
