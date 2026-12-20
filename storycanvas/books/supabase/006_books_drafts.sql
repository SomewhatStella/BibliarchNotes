-- Apply before the Books client. No backfill, pruning, or changes to existing versions.
begin;
create or replace function public.books_snapshot_project() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  -- Preserve an uncheckpointed draft before a destructive edit. Never replace history.
  if tg_op='UPDATE' and new.content->>'protect'='true' then
    insert into public.books_project_versions(project_id,version,content,created_by)
      values(old.id,old.version,old.content,auth.uid()) on conflict do nothing;
  end if;
  if new.content->>'format' is distinct from 'books-draft-gzip-v1' then
    insert into public.books_project_versions(project_id,version,content,created_by)
      values(new.id,new.version,new.content,auth.uid());
  end if;
  return new;
end; $$;

-- Keep one compressed working copy in the existing private project row. Checkpoints
-- use the normal immutable Storage pointers. Return a small receipt, never the draft.
create or replace function public.books_sync_project(p_id uuid,p_expected_version bigint,p_content jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  project public.books_projects;
  remaining numeric;
begin
  if not public.books_project_access(p_id,true) then
    raise exception 'access_denied' using errcode='42501';
  end if;
  select * into project from public.books_projects where id=p_id for update;
  if not found or project.version is distinct from p_expected_version then
    raise exception 'version_conflict' using errcode='P0001';
  end if;
  remaining := extract(epoch from (project.updated_at + interval '5 minutes' - now()));
  if remaining>0 then
    return jsonb_build_object('retry_ms',ceil(remaining*1000));
  end if;
  if p_content->>'format'='books-draft-gzip-v1' then
    if coalesce(length(p_content->>'data'),0)=0 or p_content ? 'storage_path' then
      raise exception 'invalid_draft';
    end if;
  elsif coalesce(p_content->>'storage_path','') !~ ('^'||auth.uid()::text||'/[a-zA-Z0-9-]+[.]json$') then
    raise exception 'invalid_checkpoint';
  end if;
  project := public.books_save_project(p_id,p_expected_version,p_content);
  return jsonb_build_object('id',project.id,'version',project.version,'updated_at',project.updated_at);
end; $$;
revoke all on function public.books_sync_project(uuid,bigint,jsonb) from public, anon;
grant execute on function public.books_sync_project(uuid,bigint,jsonb) to authenticated;
commit;
