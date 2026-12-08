-- Stop Notes pages left open since before 2026-11-12 from writing over newer boards.
-- Paste the whole file into Supabase → SQL Editor → Run. Safe to run more than once.
-- Nothing is deleted: a copy an old page tries to save is kept in the board's version history.
--
-- Why: until 2026-11-12, Notes saved a board by upserting the WHOLE board
-- (POST /rest/v1/canvas_data?on_conflict=story_id,canvas_type). A tab opened back then and never
-- reloaded still runs that code. Its live-collaboration channel can't join any more (channels became
-- private on 2026-11-27), so it reconnects every few seconds, and every reconnect re-saves each board
-- it has open. One such tab sent 100,000+ saves between 2026-12-01 and 2026-12-07, and each one
-- replaced the server's board with the tab's copy, undoing anything changed elsewhere in between.
--
-- Today's Notes never updates a board that way: it uses PATCH with an updated_at check, and new
-- stories' template boards are inserted with ON CONFLICT DO NOTHING. So an UPDATE of canvas_data that
-- arrives as a PostgREST POST to /canvas_data can only come from an outdated page:
--   * same content as the server: the write is skipped (no new row version, no realtime event);
--   * different content: the server's board stays as it is, and the page's copy is added to the
--     board's version history (reason 'outdated tab') so it can be restored from Version history.
-- Those copies are not counted in, or removed by, the 20-version trim.
begin;

create or replace function public.canvas_data_outdated_upsert() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  last_copy record;
begin
  if coalesce(current_setting('request.method', true), '') <> 'POST'
     or coalesce(current_setting('request.path', true), '') not like '%/canvas_data' then
    return new;
  end if;
  if new.nodes is not distinct from old.nodes
     and new.connections is not distinct from old.connections
     and new.palette is not distinct from old.palette then
    return null;
  end if;
  select nodes, connections, palette into last_copy from canvas_snapshots
   where story_id = old.story_id and canvas_type = old.canvas_type and reason = 'outdated tab'
   order by created_at desc limit 1;
  if last_copy is null or last_copy.nodes is distinct from new.nodes
     or last_copy.connections is distinct from new.connections
     or last_copy.palette is distinct from new.palette then
    insert into canvas_snapshots (story_id, canvas_type, nodes, connections, palette, reason, created_by)
    values (old.story_id, old.canvas_type, coalesce(new.nodes, '[]'::jsonb), coalesce(new.connections, '[]'::jsonb), new.palette, 'outdated tab', auth.uid());
  end if;
  return old;
end $$;
revoke all on function public.canvas_data_outdated_upsert() from public, anon, authenticated;

drop trigger if exists canvas_data_outdated_upsert on public.canvas_data;
create trigger canvas_data_outdated_upsert before update on public.canvas_data
  for each row execute function public.canvas_data_outdated_upsert();

-- Version trim: keep 20 ordinary versions per board, and never trim the outdated-page copies.
create or replace function public.trim_canvas_snapshots() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.reason is not distinct from 'outdated tab' then return null; end if;
  delete from canvas_snapshots
  where story_id = new.story_id and canvas_type = new.canvas_type
    and reason is distinct from 'outdated tab'
    and id not in (
      select id from canvas_snapshots
      where story_id = new.story_id and canvas_type = new.canvas_type
        and reason is distinct from 'outdated tab'
      order by created_at desc
      limit 20
    );
  return null;
end $$;

commit;
