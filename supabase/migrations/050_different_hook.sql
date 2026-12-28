-- 050: "Different hook" on a To Film card (Tait, 2026-12-28). Safe to re-run.
-- Run after 049.
--
-- The card shows the question first and only the best hook, inside View
-- script. A client can switch to another hook we already wrote for that
-- card (it becomes the card's hook, so the editor sees their pick), or ask
-- us for a new one. A request is kept in editor_brief.hookRequest =
-- { note, at, seen }: `seen` is every hook the card had when they asked, so
-- the request counts as answered as soon as the card gets a hook that isn't
-- in it. The card's status never changes.

create or replace function social_client_video_hook(
  p_video_id uuid, p_hook text default null, p_note text default null)
returns social_videos
language plpgsql
security definer
set search_path = public
as $$
declare
  v_client_id uuid := social_current_client_id();
  v_video social_videos;
  v_hook text := nullif(btrim(coalesce(p_hook, '')), '');
begin
  if v_client_id is null then
    raise exception 'Only a client login can do this.' using errcode = '42501';
  end if;
  select * into v_video from social_videos
    where id = p_video_id and client_id = v_client_id
      and (status <> 'concept_pending' or concept_approved_at is not null)
    for update;
  if not found then
    raise exception 'Video not found.' using errcode = 'P0002';
  end if;
  if v_video.status not in ('concept_pending', 'to_film', 'filmed') then
    raise exception 'This video is already filmed.' using errcode = '22023';
  end if;

  if v_hook is not null then
    -- Only a hook we wrote for this card.
    if not (coalesce(v_video.hook_options, '[]'::jsonb) @> jsonb_build_array(p_hook)) then
      raise exception 'That hook isn''t on this card.' using errcode = '22023';
    end if;
    update social_videos set hook = p_hook where id = p_video_id returning * into v_video;
  else
    update social_videos set editor_brief = coalesce(editor_brief, '{}'::jsonb) || jsonb_build_object('hookRequest',
        jsonb_build_object('note', left(btrim(coalesce(p_note, '')), 1000), 'at', now(),
          'seen', coalesce(hook_options, '[]'::jsonb) || case when hook is null then '[]'::jsonb else jsonb_build_array(hook) end))
      where id = p_video_id returning * into v_video;
  end if;
  return v_video;
end;
$$;

revoke all on function social_client_video_hook(uuid, text, text) from public, anon;
grant execute on function social_client_video_hook(uuid, text, text) to authenticated;
