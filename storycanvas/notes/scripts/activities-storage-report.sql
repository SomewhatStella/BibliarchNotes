-- Run manually as a database administrator after the Activities migration.
-- Only aggregate counts leave the database. Includes retained uploads.
with by_account as (
  select split_part(name, '/', 1) as account,
         count(*) as parts,
         count(*) filter (where bytes is null) as unknown_parts,
         coalesce(sum(bytes), 0) as file_bytes
  from (
    select name, case when metadata->>'size' ~ '^[0-9]+$'
                      then (metadata->>'size')::numeric end as bytes
    from storage.objects
    where bucket_id = 'activity-files'
  ) files
  group by 1
)
select (select count(*) from public.activity_records) as records,
       pg_total_relation_size('public.activity_records') as table_and_index_bytes,
       count(*) as accounts_with_files,
       coalesce(sum(parts), 0) as stored_parts,
       coalesce(sum(unknown_parts), 0) as parts_missing_size,
       coalesce(sum(file_bytes), 0) as known_file_bytes,
       coalesce(max(file_bytes), 0) as largest_account_file_bytes
from by_account;
