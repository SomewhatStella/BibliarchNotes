-- The sections (sub-boards) of a story, for "Add today's prompt to…" on the dashboard.
-- Paste the whole file into Supabase → SQL Editor → Run. Safe to run more than once. Changes no data.
--
-- A section is the main board plus every card that opens its own board: folders, characters,
-- locations and linked events (same rule as StoryBoard's openNode). Only names are returned, so
-- the dashboard never downloads a board's contents (some carry megabytes of images).
-- Owner or accepted editor only.
create or replace function public.story_sections(p_story uuid)
returns table (canvas_type text, label text, parent text, kind text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(public.notes_story_access(p_story), '') not in ('owner', 'editor') then
    raise exception 'No access to this story' using errcode = '42501';
  end if;
  return query
    select 'main'::text, null::text, null::text, 'main'::text
    union all
    select coalesce(nullif(n ->> 'linkedCanvasId', ''), (n ->> 'type') || '-canvas-' || (n ->> 'id')),
           left(coalesce(nullif(btrim(n ->> 'text'), ''), nullif(btrim(n ->> 'title'), ''), 'Untitled'), 120),
           c.canvas_type,
           n ->> 'type'
      from public.canvas_data c
      cross join lateral jsonb_array_elements(case when jsonb_typeof(c.nodes) = 'array' then c.nodes else '[]'::jsonb end) n
     where c.story_id = p_story
       and n ->> 'id' is not null
       and (n ->> 'type' in ('folder', 'character', 'location')
            or (n ->> 'type' = 'event' and coalesce(n ->> 'linkedCanvasId', '') <> ''));
end $$;
revoke all on function public.story_sections(uuid) from public, anon;
grant execute on function public.story_sections(uuid) to authenticated;
