// PostgREST automatically retries a request whose transaction fails with 40001
// (serialization_failure) or 40P01 (deadlock_detected). An app error raised with either code is
// therefore retried by the server forever: on 2026-12-07 one stale Books save re-ran ~1,200 times a
// second and held the database CPU at ~80%. Raise app errors with P0001 (or a PTxxx status) instead.
import {it,expect} from 'vitest';
import {readdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';

const dirs=['supabase','../notes/supabase/migrations'];
it('no database function raises an error PostgREST would retry forever',()=>{
 const bad:string[]=[];
 for(const dir of dirs)for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql'))){
  readFileSync(join(dir,f),'utf8').split('\n').forEach((line,i)=>{
   if(/using\s+errcode\s*=\s*'(40001|40P01)'/i.test(line)||/raise\s+(exception\s+)?(serialization_failure|deadlock_detected)/i.test(line))bad.push(`${dir}/${f}:${i+1}`);
  });
 }
 expect(bad).toEqual([]);
});
