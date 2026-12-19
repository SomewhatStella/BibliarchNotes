-- Run in a test project first. No access to Notes, Books or their revision history.
begin;
create table if not exists public.activity_records (
  owner uuid not null references auth.users(id) on delete cascade,
  key text not null,
  revision bigint generated always as identity,
  ticket uuid not null,
  payload jsonb not null,
  primary key(owner,key)
);
create unique index if not exists activity_revision on public.activity_records(owner, revision);
alter table public.activity_records enable row level security;
revoke all on public.activity_records from public,anon,authenticated;

-- Small records travel inline. Saved artwork and larger documents use an
-- immutable object in a private per-account path. Never use a service key.
insert into storage.buckets(id,name,public,file_size_limit)
values('activity-files','activity-files',false,2097152) on conflict(id) do nothing;
-- A pre-existing public bucket would bypass the account read policy.
-- Stop setup without changing an existing bucket or its contents.
do $$
begin
  if not exists (select 1 from storage.buckets where id='activity-files'
      and public is false and file_size_limit=2097152) then
    raise exception 'Activities requires a private activity-files bucket with a 2 MiB part limit';
  end if;
end $$;
drop policy if exists activity_files_read on storage.objects;
create policy activity_files_read on storage.objects for select to authenticated using (
 bucket_id='activity-files' and coalesce((select auth.jwt())->>'is_anonymous','false')<>'true'
 and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists activity_files_add on storage.objects;
create policy activity_files_add on storage.objects for insert to authenticated with check (
 bucket_id='activity-files' and coalesce((select auth.jwt())->>'is_anonymous','false')<>'true'
 and (storage.foldername(name))[1]=(select auth.uid())::text
 and name ~ '^[0-9a-f-]{36}/[0-9a-f]{64}/[0-9]{1,5}$');

-- Serialize revision allocation per owner. Missing local rows never mean delete.
-- Replays return the original revision, and stale writes get the account copy.
create or replace function public.activity_exchange(p_owner uuid,p_since bigint,p_changes jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  c jsonb;
  existing public.activity_records%rowtype;
  ack jsonb := '[]';
  result jsonb;
  rev bigint;
begin
  if uid is null or uid is distinct from p_owner or coalesce(auth.jwt()->>'is_anonymous','false')='true' then
    raise exception 'Account changed' using errcode='42501';
  end if;
  if p_since is null or p_since<0 or jsonb_typeof(p_changes) is distinct from 'array'
     or jsonb_array_length(p_changes)>24 or octet_length(p_changes::text)>1500000 then
    raise exception 'Invalid batch';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 41));
  for c in select value from jsonb_array_elements(p_changes) loop
    if coalesce(c->>'key','') !~ '^(characters|stories|docs|relations|events|items):.+$' or length(c->>'key')>525
       or coalesce((c->>'base')::bigint,-1)<0 or c->>'ticket' is null
       or jsonb_typeof(c->'payload') is distinct from 'object' or octet_length((c->'payload')::text)>48000 then
      raise exception 'Invalid change';
    end if;
    select * into existing from public.activity_records r where r.owner=uid and r.key=c->>'key';
    if existing.ticket=(c->>'ticket')::uuid then
      rev:=existing.revision;
    elsif coalesce(existing.revision,0)=(c->>'base')::bigint then
      insert into public.activity_records(owner,key,ticket,payload)
        values(uid,c->>'key',(c->>'ticket')::uuid,c->'payload')
        on conflict(owner,key) do update set ticket=excluded.ticket,payload=excluded.payload,revision=default
        returning revision into rev;
    else
      ack:=ack||jsonb_build_array(jsonb_build_object('key',c->>'key','conflict',true,'revision',existing.revision,'payload',existing.payload));
      continue;
    end if;
    ack:=ack||jsonb_build_array(jsonb_build_object('key',c->>'key','revision',rev));
  end loop;
  select jsonb_build_object('ack',ack,'rows',coalesce(jsonb_agg(to_jsonb(t) order by t.revision),'[]'::jsonb))
    into result from (select key,revision,ticket,payload from public.activity_records
      where owner=uid and revision>p_since order by revision limit 32) t;
  return result;
end $$;
revoke all on function public.activity_exchange(uuid,bigint,jsonb) from public, anon;
grant execute on function public.activity_exchange(uuid,bigint,jsonb) to authenticated;
commit;
