-- Playtime for the admin page: how long signed-in people actively use Notes and Books each day.
-- Paste the whole file into Supabase → SQL Editor → Run. Safe to run more than once.
-- Additive only: one new table and two functions. Nothing existing is changed.
-- Run 20261113000000_daily_activity.sql first (it should already be in).
--
-- The apps count time only while a Bibliarch tab is on screen and the person has moved, typed,
-- tapped or scrolled in the last few minutes (notes/src/lib/playtime.ts, books/src/playtime.ts).
-- About once a minute they send the seconds to record_playtime. The database never credits more
-- than the real time since that person's previous report from ANY tab or app, so two open tabs,
-- Notes and Books side by side, or a replayed request can't count the same minute twice.
--
-- Days are counted in Central time (America/Chicago), like Daily active people.
begin;

create table if not exists public.daily_playtime (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  app text not null check (app in ('notes', 'books')),
  seconds integer not null default 0 check (seconds >= 0),
  last_beat timestamptz not null default now(),
  primary key (user_id, day, app)
);
create index if not exists daily_playtime_day_idx on public.daily_playtime (day);
-- No policies: nobody reads or writes the table directly, only through the functions below.
alter table public.daily_playtime enable row level security;
revoke all on public.daily_playtime from anon, authenticated;

-- Called by the apps for the signed-in person. Only ever adds to the caller's own time, for today.
create or replace function public.record_playtime(p_app text, p_seconds integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'America/Chicago')::date;
  last timestamptz;
  credit integer;
begin
  if uid is null or p_app is null or p_app not in ('notes', 'books') or coalesce(p_seconds, 0) <= 0 then
    return;
  end if;
  -- One report covers at most a few minutes (the apps send every minute and keep at most
  -- a couple of minutes if a send fails).
  credit := least(p_seconds, 180);
  -- Never more than the time since this person's last report today, from any tab or app.
  select max(p.last_beat) into last from public.daily_playtime p where p.user_id = uid and p.day = today;
  if last is not null then
    credit := least(credit, round(extract(epoch from (now() - last)))::integer);
  end if;
  if credit <= 0 then
    return;
  end if;
  insert into public.daily_playtime (user_id, day, app, seconds, last_beat)
  values (uid, today, p_app, credit, now())
  on conflict (user_id, day, app)
  do update set seconds = public.daily_playtime.seconds + excluded.seconds, last_beat = excluded.last_beat;
  -- Someone playing is also someone active today.
  if to_regclass('public.daily_activity') is not null then
    insert into public.daily_activity (user_id, day) values (uid, today)
    on conflict (user_id, day) do update set last_seen = now();
  end if;
end $$;
revoke all on function public.record_playtime(text, integer) from public, anon;
grant execute on function public.record_playtime(text, integer) to authenticated;

-- One row per (day, person, app) with playtime in the last p_days days (today included).
-- Admins only. The page adds these up into daily totals, averages and "who played the most".
drop function if exists public.admin_daily_playtime(integer);
create function public.admin_daily_playtime(p_days integer default 90)
returns table (day date, user_id uuid, app text, seconds integer)
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'America/Chicago')::date;
  first_day date;
begin
  if not public.is_admin() then
    raise exception 'Admins only';
  end if;
  first_day := today - (greatest(1, least(coalesce(p_days, 90), 3660)) - 1);
  return query
    select p.day, p.user_id, p.app, p.seconds
    from public.daily_playtime p
    where p.day between first_day and today and p.seconds > 0
    order by p.day, p.user_id, p.app;
end $$;
revoke all on function public.admin_daily_playtime(integer) from public, anon;
grant execute on function public.admin_daily_playtime(integer) to authenticated;

commit;
