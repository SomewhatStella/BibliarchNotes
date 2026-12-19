// Disposable, in-memory Postgres only. No database URL or Bibliarch credentials.
// Install @electric-sql/pglite in a temporary folder and set NODE_PATH to its node_modules.
import {createRequire} from 'node:module';
const {PGlite}=createRequire(import.meta.url)('@electric-sql/pglite');
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const pg=new PGlite()
const a='10000000-1111-1111-1111-111111111111',b='20000000-1111-1111-1111-111111111111';
await pg.exec(`create role anon; create role authenticated; create schema auth; create schema storage;
create table auth.users(id uuid primary key); insert into auth.users values('${a}'),('${b}');
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
create function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('is_anonymous',current_setting('test.guest')::boolean)$$;
create function public.is_admin() returns boolean language sql as $$select current_setting('test.admin')::boolean$$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit integer);
create table storage.objects(name text,bucket_id text,metadata jsonb);
create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
create table public.daily_activity(user_id uuid,day date,last_seen timestamptz default now(),primary key(user_id,day));
set test.uid='${a}';set test.admin='true';set test.guest='false';
alter table storage.objects enable row level security;
grant usage on schema auth,storage to authenticated;
grant insert,select on storage.objects to authenticated;`);
const load=name=>pg.exec(readFileSync('supabase/migrations/'+name+'.sql','utf8'));
await load('20261120000000_playtime');
await pg.exec("select public.record_playtime('books',45)");
await pg.exec("insert into storage.buckets values ('activity-files','activity-files',true,2097152)");
await assert.rejects(load('20261218010000_activity_library'),/private activity-files bucket/);
await pg.exec("rollback; delete from storage.buckets where id='activity-files'");
for(let i=0;i<2;i++){
 await load('20261218000000_section_time');
 await load('20261218010000_activity_library');
}
for(const section of ['home','notes','books','activities'])await pg.query('select public.record_section_time($1,$2,0)',[a,section]);
const rows=(await pg.query('select * from public.admin_section_time(7)')).rows;
assert.deepEqual(rows.map(r=>r.app).sort(),['activities','books','home','legacy','notes']);
assert.equal(rows.find(r=>r.app==='legacy').seconds,45);
await pg.exec("set test.admin='false';set role authenticated;");
await assert.rejects(pg.query('select * from public.admin_section_time(7)'));
await assert.rejects(pg.query('select * from public.activity_records'));
const run=async(owner,since,changes)=>(await pg.query('select public.activity_exchange($1,$2,$3::jsonb) as response',[owner,since,JSON.stringify(changes)])).rows[0].response;
await assert.rejects(run(b,0,[]));
const putFile=(id)=>pg.query("insert into storage.objects(name,bucket_id) values($1,'activity-files')",[id+'/'+('a'.repeat(64))+'/0']);
await putFile(a);
await assert.rejects(putFile(b));
await pg.exec("set test.guest='true'");
await assert.rejects(putFile(a));
await assert.rejects(run(a,0,[]));
await pg.exec("set test.guest='false'");
assert.equal((await pg.query("select public.record_section_time($1,'books',10) as ok",[b])).rows[0].ok,false);
await assert.rejects(run(a,0,Array(25).fill({})));
const one={key:'characters:abc',ticket:a,base:0,payload:{data:'v1'}};
const create=await run(a,0,[one]);
assert.equal(create.rows.length,1);
const rev=create.rows[0].revision;
assert.equal((await run(a,rev,[one])).rows.length,0);
const stale=await run(a,0,[{...one,ticket:b}]);
assert.equal(stale.ack[0].conflict,true);
const update=await run(a,rev,[{...one,ticket:b,base:rev,payload:{data:'v2'}}]);
assert.equal(update.rows[0].payload.data,'v2');
await pg.exec(`set test.uid='${b}'`);
assert.equal((await run(b,0,[])).rows.length,0);
assert.equal((await pg.query('select * from storage.objects')).rows.length,0);
await pg.exec(`reset role;
  update storage.objects set metadata='{"size":1234}';
  insert into storage.objects(name,bucket_id,metadata) values
    ('other/part','elsewhere','{"size":99999}'),
    ('second/part','activity-files','{"size":"300"}'),
    ('second/incomplete','activity-files','{}');`);
const report=(await pg.query(readFileSync('scripts/activities-storage-report.sql','utf8'))).rows[0];
assert.equal(Number(report.records),1);
assert.equal(Number(report.accounts_with_files),2);
assert.equal(Number(report.stored_parts),3);
assert.equal(Number(report.parts_missing_size),1);
assert.equal(Number(report.known_file_bytes),1534);
assert.equal(Number(report.largest_account_file_bytes),1234);
console.log('Passed Postgres migrations twice, access control, time split, retry, stale write, update and account isolation.');
await pg.close();
