import {readFileSync} from 'node:fs';
import ts from 'typescript';
import assert from 'node:assert/strict';
import test from 'node:test';
function load(path){const exports={};new Function('exports',ts.transpile(readFileSync(path,'utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}))(exports);return exports;}
const R=load('src/lib/retention.ts');
const S=o=>({current:0,best:0,today:true,total_days:0,recent:[],...o});

test('streak copy: come back tomorrow, and kind after a break',()=>{
  assert.equal(R.streakCopy(S({current:3,best:3,total_days:3})).next,'Come back tomorrow to make it 4 days.');
  assert.equal(R.streakCopy(S({current:1,best:9,total_days:20})).headline,'New streak starts today');
  assert.equal(R.normalizeStreak({current:'x'}).current,0);
  assert.equal(R.normalizeStreak(null),null);
});
test('calendar is 28 days ending today',()=>{
  const cal=R.calendarDays('2026-11-27',['2026-11-27']);
  assert.equal(cal.length,28);assert.deepEqual(cal[27],{day:'2026-11-27',active:true,today:true});
});
test('milestones celebrate once each',()=>{
  assert.deepEqual(R.nextMilestone(7,[3]),{show:7,seen:[3,7]});
  assert.equal(R.nextMilestone(7,[3,7]).show,null);
});
test('prompt of the day is shared and cycles through all prompts',()=>{
  assert.ok(R.PROMPTS.length>=60);
  assert.deepEqual(R.promptForDay('2026-11-27'),R.promptForDay('2026-11-27'));
  const seen=new Set();let d='2026-01-01';
  for(let i=0;i<R.PROMPTS.length;i++){seen.add(R.promptForDay(d).text);d=R.addDays(d,1);}
  assert.equal(seen.size,R.PROMPTS.length);
});
test('badges and last-used links',()=>{
  const ids=R.badges({best:7,total_days:30},{stories:1}).filter(b=>b.earned).map(b=>b.id);
  assert.deepEqual(ids,['first-story','streak-7','days-30']);
  assert.equal(R.parseLastUsed(JSON.stringify({app:'notes',path:'//evil.example'})),null);
  assert.equal(R.parseLastUsed(JSON.stringify({app:'notes',path:'/notes/story/a',title:'T',at:2})).path,'/notes/story/a');
});
