-- Early warning for the admin page: catches a runaway client or server loop before it takes the
-- site down (as on 2026-11-26 and 2026-12-07). Paste the whole file into Supabase → SQL Editor → Run.
-- Safe to run more than once. Changes no user data: it only adds a table of server counters.
--
-- Every 15 minutes a sample of the database's own counters is kept (transactions committed and
-- rolled back, files and bytes in Storage). admin_system_health() compares now with those samples
-- and names anything unusual:
--   * transactions being thrown away fast (the 2026-12-07 retry loop ran ~1,200 a second),
--   * Storage growing fast (Books saved 1 GB of copies a day before it was fixed),
--   * many queries running at once, or one running for minutes.
-- Samples older than 60 days are dropped; they are server statistics, not anyone's work.
begin;

create table if not exists public.system_health_samples (
  at timestamptz primary key default now(),
  commits bigint not null,
  rollbacks bigint not null,
  storage_bytes bigint not null,
  storage_files bigint not null
);
alter table public.system_health_samples enable row level security;
revoke all on public.system_health_samples from anon, authenticated;

create or replace function public.take_health_sample() returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.system_health_samples (commits, rollbacks, storage_bytes, storage_files)
  select d.xact_commit, d.xact_rollback,
         (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o),
         (select count(*) from storage.objects)
    from pg_stat_database d where d.datname = current_database()
  on conflict (at) do nothing;
  delete from public.system_health_samples where at < now() - interval '60 days';
end $$;
revoke all on function public.take_health_sample() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'bibliarch-health-sample';
select cron.schedule('bibliarch-health-sample', '*/15 * * * *', 'select public.take_health_sample()');
select public.take_health_sample();

create or replace function public.admin_system_health() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d record; last record; day_ago record;
  secs numeric; rb numeric := 0; cm numeric := 0;
  bytes bigint; growth bigint := null;
  active int; longest numeric;
  warnings jsonb := '[]'::jsonb;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  select xact_commit, xact_rollback into d from pg_stat_database where datname = current_database();
  select * into last from public.system_health_samples order by at desc limit 1;
  select * into day_ago from public.system_health_samples where at <= now() - interval '23 hours' order by at desc limit 1;
  bytes := (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o);
  if last.at is not null then
    secs := greatest(extract(epoch from now() - last.at), 1);
    -- Counters restart from zero when the database restarts; never report a negative rate.
    rb := greatest(d.xact_rollback - last.rollbacks, 0) / secs;
    cm := greatest(d.xact_commit - last.commits, 0) / secs;
  end if;
  if day_ago.at is not null then growth := bytes - day_ago.storage_bytes; end if;
  select count(*), coalesce(max(extract(epoch from now() - query_start)), 0) into active, longest
    from pg_stat_activity
   where backend_type = 'client backend' and state = 'active' and pid <> pg_backend_pid();

  if rb > 20 then
    warnings := warnings || jsonb_build_object('kind', 'rollbacks',
      'text', format('The database is throwing away about %s transactions a second (normal is under 1). Something is failing over and over: a request being retried in a loop.', round(rb)));
  end if;
  if growth is not null and growth > 2 * 1024 ^ 3 then
    warnings := warnings || jsonb_build_object('kind', 'storage',
      'text', format('Storage grew by %s in the last day. Something is saving far more than usual.', pg_size_pretty(growth)));
  end if;
  if active >= 15 then
    warnings := warnings || jsonb_build_object('kind', 'busy',
      'text', format('%s database queries are running at the same moment. The site may feel slow.', active));
  end if;
  if longest > 120 then
    warnings := warnings || jsonb_build_object('kind', 'slow',
      'text', format('One database query has been running for %s minutes.', round(longest / 60)));
  end if;

  return jsonb_build_object(
    'checked_at', now(),
    'sampled_at', last.at,
    'rollbacks_per_sec', round(rb, 1),
    'commits_per_sec', round(cm, 1),
    'storage_bytes', bytes,
    'storage_growth_24h', growth,
    'active_queries', active,
    'longest_query_s', round(longest),
    'warnings', warnings);
end $$;
revoke all on function public.admin_system_health() from public, anon;
grant execute on function public.admin_system_health() to authenticated;

commit;
