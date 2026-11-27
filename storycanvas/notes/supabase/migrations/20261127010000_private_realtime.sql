-- Private Realtime channels for Notes, and a public view link that no longer hands out the story id.
-- Paste the whole file into Supabase → SQL Editor → Run. Safe to run more than once.
-- No table data is changed or deleted.
--
-- Why: the live-collaboration channels were public. Anyone holding the anon key (it ships in the
-- page) and a story id could join `canvas-collab:<storyId>:<board>`, watch every edit and send fake
-- "canvas-update" messages that collaborators' screens would apply. The public view link's
-- public_story() returned that story id to anyone with the link.
--
-- After this runs:
--   * Joining (receiving on) a Notes channel needs a signed-in user who owns the story or is an
--     accepted collaborator (viewer or editor).
--   * Sending broadcasts (canvas-update, node-lock/unlock, role-change, save-request, …) needs the
--     owner or an accepted *editor*. Viewers can still announce their own presence.
--   Realtime authorizes a channel when it is joined (per extension: broadcast / presence), not
--   per individual event, so per-event rules aren't attempted here.
--
-- ORDER: apply this migration BEFORE (or together with) deploying the client that subscribes with
-- `private: true`. Without these policies every private join is refused; that client then logs
-- once and shows "offline" for live updates (saving still works). Public channels used by older
-- clients are not affected by these policies.
--
-- Topics (see src/lib/realtime.ts):
--   canvas-collab:<storyId>:<canvasType>   story-coord:<storyId>   presence:<storyId>:<canvasType>
begin;

-- Same definition as 20261112000000_safety_net.sql (repeated so this file stands alone):
-- 'owner', the accepted collaborator's role, or null.
create or replace function public.notes_story_access(p_story uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from stories s where s.id = p_story and s.user_id = auth.uid()) then 'owner'
    else (
      select sc.role from story_collaborators sc
      where sc.story_id = p_story and sc.user_id = auth.uid() and sc.accepted_at is not null
      limit 1
    )
  end;
$$;
revoke all on function public.notes_story_access(uuid) from public;
grant execute on function public.notes_story_access(uuid) to authenticated;

-- The story id inside a Notes channel topic, or null for anything that isn't one.
create or replace function public.notes_realtime_story(p_topic text) returns uuid
language plpgsql immutable set search_path = '' as $$
declare
  kind text := split_part(coalesce(p_topic, ''), ':', 1);
  part text := split_part(coalesce(p_topic, ''), ':', 2);
begin
  if kind not in ('canvas-collab', 'story-coord', 'presence') then return null; end if;
  if part !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return null; end if;
  return part::uuid;
end $$;
revoke all on function public.notes_realtime_story(text) from public;
grant execute on function public.notes_realtime_story(text) to authenticated;

-- Receive: any member of the story.
drop policy if exists notes_realtime_receive on realtime.messages;
create policy notes_realtime_receive on realtime.messages for select to authenticated
  using (
    public.notes_realtime_story(realtime.topic()) is not null
    and public.notes_story_access(public.notes_realtime_story(realtime.topic())) is not null
  );

-- Send: broadcasts only from the owner or an editor; presence from any member.
drop policy if exists notes_realtime_send on realtime.messages;
create policy notes_realtime_send on realtime.messages for insert to authenticated
  with check (
    public.notes_realtime_story(realtime.topic()) is not null
    and (
      (realtime.messages.extension = 'broadcast'
        and public.notes_story_access(public.notes_realtime_story(realtime.topic())) in ('owner', 'editor'))
      or (realtime.messages.extension = 'presence'
        and public.notes_story_access(public.notes_realtime_story(realtime.topic())) is not null)
    )
  );

-- Public view link: identical to 20261114000000_public_links.sql except that the story's id
-- ('id', and each board's 'story_id') is no longer returned. The viewer never needed it.
create or replace function public.public_story(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'title', s.title,
    'author', (select p.username from public.profiles p where p.id = s.user_id),
    'canvases', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'canvas_type', c.canvas_type, 'nodes', c.nodes,
        'connections', c.connections, 'palette', c.palette, 'updated_at', c.updated_at))
      from public.canvas_data c where c.story_id = s.id), '[]'::jsonb)
  )
  from public.public_links l
  join public.stories s on s.id = l.story_id
  where length(coalesce(p_token, '')) >= 24 and l.token = p_token;
$$;
revoke all on function public.public_story(text) from public;
grant execute on function public.public_story(text) to anon, authenticated;

commit;
