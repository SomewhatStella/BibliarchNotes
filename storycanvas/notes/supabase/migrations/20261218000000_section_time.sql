-- Old clients write 'books' for both the homepage and the editor. Reserve
-- that key for them forever. No rewriting, guessing or deleting old totals.
begin;
alter table public.daily_playtime drop constraint if exists daily_playtime_app_check;
alter table public.daily_playtime add constraint daily_playtime_app_check
  check(app in ('notes','books','book_editor','home','activities'));

create or replace function public.record_section_time(p_owner uuid,p_app text,p_seconds integer)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'America/Chicago')::date;
  last timestamptz;
  credit integer := least(p_seconds,180);
  section text := case when p_app='books' then 'book_editor' else p_app end;
begin
  if uid is null or uid is distinct from p_owner or p_app is null or
     p_app not in ('home','notes','books','activities') or coalesce(p_seconds,-1)<0 then return false; end if;
  -- Serialize simultaneous tabs. An open (zero seconds) should not consume
  -- another tab's time budget while it flushes on navigation.
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 17));
  select max(last_beat) into last from public.daily_playtime where user_id=uid and day=today and seconds>0;
  if last is not null then
    credit:=greatest(0,least(credit,round(extract(epoch from (now()-last)))::integer));
  end if;
  insert into public.daily_playtime (user_id,day,app,seconds,last_beat)
    values(uid,today,section,credit,now())
    on conflict(user_id,day,app) do update
      set seconds=public.daily_playtime.seconds+excluded.seconds,last_beat=excluded.last_beat
      where excluded.seconds>0;
  insert into public.daily_activity (user_id,day) values(uid,today) on conflict(user_id,day) do nothing;
  return true;
end $$;
revoke all on function public.record_section_time(uuid,text,integer) from public,anon;
grant execute on function public.record_section_time(uuid,text,integer) to authenticated;

create or replace function public.admin_section_time(p_days integer default 30)
returns table(day date,user_id uuid,app text,seconds integer)
language plpgsql stable security definer set search_path='' as $$
declare today date := (now() at time zone 'America/Chicago')::date;
begin
  if public.is_admin() is not true then raise exception 'Admins only'; end if;
  return query select p.day,p.user_id,
    case p.app when 'books' then 'legacy' when 'book_editor' then 'books' else p.app end,p.seconds
    from public.daily_playtime p
    where p.day between today-(greatest(1,least(coalesce(p_days,30),366))-1) and today
    order by p.day,p.user_id,p.app;
end $$;
revoke all on function public.admin_section_time(integer) from public,anon;
grant execute on function public.admin_section_time(integer) to authenticated;
commit;
