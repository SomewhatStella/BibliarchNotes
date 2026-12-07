-- Stop the endless retry loop behind the 2026-12-07 CPU spike. Applied live on 2026-12-07.
-- Safe to run more than once. Changes no data.
--
-- books_save_project / books_delete_project reported a stale version with errcode 40001
-- (serialization_failure). PostgREST treats 40001 as temporary and retries the whole transaction
-- automatically, so one save from an out-of-date tab re-ran on the server ~1,200 times a second,
-- indefinitely (991M rolled-back transactions since stats were reset). P0001 is an ordinary error:
-- the request fails once and Books' client still recognises the 'version_conflict' message.
do $d$ declare r record; begin
  for r in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('books_save_project', 'books_delete_project') loop
    execute replace(pg_get_functiondef(r.oid), $q$errcode='40001'$q$, $q$errcode='P0001'$q$);
  end loop;
end $d$;
