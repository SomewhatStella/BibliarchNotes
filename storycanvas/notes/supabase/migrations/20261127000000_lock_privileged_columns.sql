-- Security fix: stop people from granting themselves admin rights or story access.
-- Paste the whole file into Supabase → SQL Editor → Run. Safe to run more than once.
-- Changes no data. Only adds two checks that run before a row is written.
--
-- Found 2026-11-26:
--   * profiles: "Users can update own profile" (and the insert policy) let a signed-in user
--     write any column of their own row, including is_admin, so anyone could make
--     themselves an admin and read every user's email and all feedback.
--   * story_collaborators: "Users can update their own collaboration" let an invited person
--     change any column of their own row: role (viewer → editor/owner) or even story_id
--     (move the invite onto someone else's story and get into it).
-- The app only ever changes username/email (profiles) and accepted_at (accepting an invite),
-- so those stay allowed. Admins, story owners and the database itself are unaffected.
begin;

create or replace function public.guard_profile_privileges()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Only requests from the website (signed-in or anonymous users) are checked.
  if coalesce(auth.role(), '') not in ('authenticated', 'anon') or public.is_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.is_admin := false;
    return new;
  end if;
  if new.is_admin is distinct from old.is_admin
     or new.id is distinct from old.id
     or to_jsonb(new) -> 'classification' is distinct from to_jsonb(old) -> 'classification' then
    raise exception 'Only an admin can change that' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists guard_profile_privileges on public.profiles;
create trigger guard_profile_privileges
  before insert or update on public.profiles
  for each row execute function public.guard_profile_privileges();

create or replace function public.guard_collaborator_changes()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') not in ('authenticated', 'anon') then
    return new;
  end if;
  -- The story's owner may change roles as before.
  if exists (select 1 from public.stories s where s.id = old.story_id and s.user_id = auth.uid()) then
    if new.story_id is distinct from old.story_id then
      raise exception 'A collaborator can''t be moved to another story' using errcode = '42501';
    end if;
    return new;
  end if;
  -- Everyone else (the invited person) may only accept the invite.
  if new.story_id is distinct from old.story_id
     or new.user_id is distinct from old.user_id
     or new.role is distinct from old.role
     or new.invited_by is distinct from old.invited_by
     or new.invited_at is distinct from old.invited_at
     or new.id is distinct from old.id then
    raise exception 'Only the story''s owner can change that' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists guard_collaborator_changes on public.story_collaborators;
create trigger guard_collaborator_changes
  before update on public.story_collaborators
  for each row execute function public.guard_collaborator_changes();

commit;

-- Check afterwards (should list exactly the people you expect):
--   select id, username, email from public.profiles where is_admin;
--   select c.story_id, c.user_id, c.role from public.story_collaborators c
--     join public.stories s on s.id = c.story_id where c.role not in ('editor', 'viewer');
