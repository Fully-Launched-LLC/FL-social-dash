-- 049: close the hole in 038's opt-out function. Safe to re-run. Run after 048.
--
-- social_set_client_review_opt_out checked
--   if not (social_is_operator() or p_client_id = social_current_client_id())
-- For any caller without a client login (signed out, an editor, any other
-- signed-in user) social_current_client_id() is NULL, so the comparison is
-- NULL, NOT NULL is NULL, and IF NULL doesn't raise: the check let them
-- through. 038 also never revoked EXECUTE from anon (Supabase grants it by
-- default), so anyone with a client's id could opt that client out, which
-- moves every video and carousel waiting for the client past their review
-- (gate 3). Confirmed 2026-12-21: a signed-out call with a made-up client
-- id returned 0 instead of an error.
--
-- Fix: the coalesce(..., false) pattern 008, 009 and 010 already use, and
-- only signed-in users may call it. Its one caller is the client portal
-- (client-portal.template.html, the Opt out box), used by the client's own
-- login or by an operator viewing their portal: both are `authenticated`.
-- Nothing in /api or the bridge calls it. The body is otherwise unchanged
-- from 038.
--
-- Also locks social_client_review_carousel (035) to signed-in users. Its
-- body already refuses anyone but the carousel's client (is distinct from),
-- so this is belt and braces; its one caller is the client portal too.

create or replace function social_set_client_review_opt_out(p_client_id uuid, p_opt_out boolean)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer := 0; m integer := 0;
begin
  -- coalesce: a login with no client has a NULL client id, and NULL = x is
  -- NULL (not false), which would slip past a plain NOT.
  if not (social_is_operator() or coalesce(social_current_client_id() = p_client_id, false)) then
    raise exception 'Not your account.';
  end if;
  update social_clients set skip_client_review = p_opt_out,
    skip_client_review_at = case when p_opt_out then now() else null end where id = p_client_id;
  if p_opt_out then
    update social_videos set status = 'ready_to_post' where client_id = p_client_id and status = 'client_review';
    get diagnostics n = row_count;
    update social_carousels set status = 'approved', client_approved_at = now(), approved_at = coalesce(approved_at, now())
      where client_id = p_client_id and status = 'client_review';
    get diagnostics m = row_count;
  end if;
  return n + m;
end $$;

revoke execute on function social_set_client_review_opt_out(uuid, boolean) from public, anon;
grant execute on function social_set_client_review_opt_out(uuid, boolean) to authenticated;

revoke execute on function social_client_review_carousel(uuid, boolean, jsonb) from public, anon;
grant execute on function social_client_review_carousel(uuid, boolean, jsonb) to authenticated;
