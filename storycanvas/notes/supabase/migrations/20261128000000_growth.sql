-- Signups, streaks and opt-in reminder emails.
-- Paste the whole file into Supabase → SQL Editor → Run. Safe to run more than once.
-- Additive: one new table, new functions, a replaced new-user trigger function and one daily job.
-- No existing rows are changed or deleted.
--
-- 1. New accounts get a username even when they sign up with Google (which has no username
--    field): made from their name or email, with digits added if it's taken. Password signups
--    keep the username they typed (a taken one still fails the signup, as before).
-- 2. email_preferences: whether someone agreed to reminder emails. Off unless they tick the box.
--    Only reachable through the functions below (an unsubscribe token must stay private).
-- 3. my_streak(): the signed-in person's run of days on Bibliarch (from daily_activity).
-- 4. send_reminder_emails(): once a day, emails people who opted in and haven't been back for
--    4+ days, at most once a week, through Resend. It does nothing until a Resend API key is
--    saved in Vault as 'resend_api_key' (see the bottom of this file).
begin;

create extension if not exists pg_net;
create extension if not exists pg_cron;

-- ── 2. Email preferences ────────────────────────────────────────────────────────────────────
create table if not exists public.email_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reminders boolean not null default false,
  changed_at timestamptz not null default now(),
  last_reminder_at timestamptz,
  reminders_sent integer not null default 0,
  token uuid not null default gen_random_uuid() unique
);
alter table public.email_preferences enable row level security;
revoke all on public.email_preferences from anon, authenticated;

create or replace function public.get_email_reminders() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select reminders from public.email_preferences where user_id = auth.uid()), false);
$$;
revoke all on function public.get_email_reminders() from public, anon;
grant execute on function public.get_email_reminders() to authenticated;

create or replace function public.set_email_reminders(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  insert into public.email_preferences (user_id, reminders) values (auth.uid(), coalesce(p_on, false))
  on conflict (user_id) do update
    set reminders = excluded.reminders,
        changed_at = case when public.email_preferences.reminders is distinct from excluded.reminders
                          then now() else public.email_preferences.changed_at end;
end $$;
revoke all on function public.set_email_reminders(boolean) from public, anon;
grant execute on function public.set_email_reminders(boolean) to authenticated;

-- The link in every email. Works without signing in; only ever turns reminders off.
create or replace function public.unsubscribe_email(p_token uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.email_preferences set reminders = false, changed_at = now()
   where token = p_token and reminders;
  return exists (select 1 from public.email_preferences where token = p_token);
end $$;
revoke all on function public.unsubscribe_email(uuid) from public;
grant execute on function public.unsubscribe_email(uuid) to anon, authenticated;

-- ── 1. New-user trigger ─────────────────────────────────────────────────────────────────────
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  name text := nullif(btrim(meta ->> 'username'), '');
  base text;
  tries integer := 0;
begin
  if name is null then
    base := lower(regexp_replace(coalesce(nullif(meta ->> 'full_name', ''), nullif(meta ->> 'name', ''),
                                          split_part(coalesce(new.email, ''), '@', 1)), '[^a-zA-Z0-9_]+', '', 'g'));
    base := left(coalesce(base, ''), 16);
    if length(base) < 3 then base := 'writer' || base; end if;
    name := base;
    while exists (select 1 from public.profiles p where lower(p.username) = lower(name)) and tries < 25 loop
      name := base || (1000 + floor(random() * 9000))::int;
      tries := tries + 1;
    end loop;
  end if;
  insert into public.profiles (id, email, username) values (new.id, new.email, name);
  insert into public.email_preferences (user_id, reminders)
  values (new.id, coalesce(meta ->> 'email_reminders', '') = 'true')
  on conflict (user_id) do nothing;
  return new;
end $$;

-- ── 3. Streak ───────────────────────────────────────────────────────────────────────────────
-- current: consecutive days up to today (or up to yesterday, if they haven't been on yet today).
create or replace function public.my_streak() returns jsonb
language sql stable security definer set search_path = '' as $$
  with d as (select day from public.daily_activity where user_id = auth.uid()),
  t as (select (now() at time zone 'America/Chicago')::date as today),
  g as (select day, day - (row_number() over (order by day))::int as grp from d),
  runs as (select max(day) as last_day, count(*)::int as n from g group by grp)
  select jsonb_build_object(
    'current', coalesce((select n from runs, t where last_day >= t.today - 1 order by last_day desc limit 1), 0),
    'best', coalesce((select max(n) from runs), 0),
    'today', exists (select 1 from d, t where d.day = t.today),
    'total_days', (select count(*) from d),
    'recent', coalesce((select jsonb_agg(d.day order by d.day) from d, t where d.day > t.today - 28), '[]'::jsonb)
  );
$$;
revoke all on function public.my_streak() from public, anon;
grant execute on function public.my_streak() to authenticated;

-- ── 4. Reminder emails ──────────────────────────────────────────────────────────────────────
create or replace function public.send_reminder_emails() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  api_key text;
  sender text;
  today date := (now() at time zone 'America/Chicago')::date;
  r record;
  sent integer := 0;
  safe_name text;
  html text;
begin
  select decrypted_secret into api_key from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  if api_key is null or api_key = '' then return 0; end if;
  select coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'reminder_from' limit 1),
                  'Bibliarch <hello@bibliarch.com>') into sender;

  for r in
    select u.id, u.email, p.username, e.token,
           coalesce((select max(a.day) from public.daily_activity a where a.user_id = u.id),
                    (u.created_at at time zone 'America/Chicago')::date) as last_day,
           exists (select 1 from public.books_projects b where b.owner_id = u.id) as uses_books
      from public.email_preferences e
      join auth.users u on u.id = e.user_id
      left join public.profiles p on p.id = u.id
     where e.reminders
       and u.email is not null
       and u.deleted_at is null
       and (u.banned_until is null or u.banned_until < now())
       and u.created_at < now() - interval '2 days'
       and (e.last_reminder_at is null or e.last_reminder_at < now() - interval '7 days')
     order by e.last_reminder_at nulls first
  loop
    -- Away 4–60 days, and back at least once since the last reminder (or never reminded).
    continue when r.last_day > today - 4 or r.last_day < today - 60;
    continue when exists (select 1 from public.email_preferences e2 where e2.user_id = r.id
                           and e2.last_reminder_at is not null
                           and (e2.last_reminder_at at time zone 'America/Chicago')::date >= r.last_day
                           and e2.reminders_sent >= 2);
    exit when sent >= 90; -- Resend's free plan allows 100 a day.
    safe_name := replace(replace(replace(coalesce(nullif(r.username, ''), 'there'), '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
    html := '<div style="font-family:Georgia,serif;max-width:520px;margin:auto;color:#2b2416;line-height:1.6">'
         || '<p>Hi ' || safe_name || ',</p>'
         || '<p>It''s been ' || (today - r.last_day) || ' days since you last opened Bibliarch. Your '
         || case when r.uses_books then 'book is' else 'story is' end
         || ' right where you left it.</p>'
         || '<p>Even ten minutes today keeps the momentum going.</p>'
         || '<p><a href="https://bibliarch.com/' || case when r.uses_books then 'books' else 'notes/dashboard' end
         || '?utm_source=reminder_email" style="display:inline-block;background:#593e60;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Pick up where you left off</a></p>'
         || '<p style="font-size:12px;color:#8a7f6e;margin-top:32px">You''re getting this because you asked for reminders when you signed up. '
         || '<a href="https://bibliarch.com/unsubscribe?token=' || r.token || '" style="color:#8a7f6e">Stop these emails</a>.</p></div>';
    perform net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || api_key, 'Content-Type', 'application/json'),
      body := jsonb_build_object(
        'from', sender,
        'to', jsonb_build_array(r.email),
        'subject', case when r.uses_books then 'Your book is waiting for you' else 'Your story is waiting for you' end,
        'html', html,
        'headers', jsonb_build_object(
          'List-Unsubscribe', '<https://bibliarch.com/api/unsubscribe?token=' || r.token || '>',
          'List-Unsubscribe-Post', 'List-Unsubscribe=One-Click'))
    );
    update public.email_preferences
       set last_reminder_at = now(),
           reminders_sent = case when last_reminder_at is not null
                                  and (last_reminder_at at time zone 'America/Chicago')::date >= r.last_day
                                 then reminders_sent + 1 else 1 end
     where user_id = r.id;
    sent := sent + 1;
  end loop;
  return sent;
end $$;
revoke all on function public.send_reminder_emails() from public, anon, authenticated;

-- Every day at 16:00 UTC (10am Central).
select cron.unschedule(jobid) from cron.job where jobname = 'bibliarch-reminder-emails';
select cron.schedule('bibliarch-reminder-emails', '0 16 * * *', 'select public.send_reminder_emails()');

-- Admin overview: how many people opted in, and how many reminders went out.
create or replace function public.admin_email_summary() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return jsonb_build_object(
    'opted_in', (select count(*) from public.email_preferences where reminders),
    'reminded_last_7d', (select count(*) from public.email_preferences where last_reminder_at > now() - interval '7 days'),
    'sending', exists (select 1 from vault.decrypted_secrets where name = 'resend_api_key'));
end $$;
revoke all on function public.admin_email_summary() from public, anon;
grant execute on function public.admin_email_summary() to authenticated;

commit;

-- To turn the emails on (once bibliarch.com is verified in Resend):
--   select vault.create_secret('re_xxxxxxxx', 'resend_api_key');
--   -- optional: select vault.create_secret('Bibliarch <hello@bibliarch.com>', 'reminder_from');
-- Test by hand: select public.send_reminder_emails();
