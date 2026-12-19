import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const read = file => readFileSync(new URL(file,import.meta.url),'utf8');
const stats={};
new Function('exports',ts.transpileModule(read('../src/lib/sections.ts'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(stats);
const {groupSections,sectionReach,total}=stats;

test('earlier activity counts as Books with distinct accounts, zero-second opens and hidden users',()=>{
  const rows=[
    ['01','a','notes',999],['02','a','home',30],['03','a','home',0],
    ['03','a','books',120],['03','a','activities',10],['03','b','notes',45],
    ['03','b','legacy',15],['03','staff','books',300]
  ].map(([day,user_id,app,seconds])=>({day,user_id,app,seconds}));
  const include=id=>id!=='staff';
  const day=groupSections(rows,include).get('03');
  assert.equal(total(day),190);
  assert.equal(day.people.size,2);
  const reach=sectionReach(rows,'02','03',include);
  assert.equal(reach.multiple,2);
  assert.deepEqual(reach.seconds,{home:30,notes:45,books:135,activities:10});
  assert.deepEqual(reach.counts,{home:1,notes:1,books:2,activities:1});
  assert.equal(reach.today.home,1);
});
test('overlapping old and new Books visits add time without counting the person twice',()=>{
  const rows=[
    ['01','a','legacy',50],['02','a','books',80],['02','a','legacy',40],
    ['02','b','home',10],['02','b','legacy',0],['02','staff','legacy',90],
    ['03','a','home',5]
  ].map(([day,user_id,app,seconds])=>({day,user_id,app,seconds}));
  const include=id=>id!=='staff';
  const day=groupSections(rows,include).get('02');
  assert.equal(day.people.get('a').books,120);
  assert.equal(day.books,120);
  assert.equal(total(day),130);
  const reach=sectionReach(rows,'01','02',include);
  assert.deepEqual(reach.today,{home:1,notes:0,books:2,activities:0});
  assert.deepEqual(reach.counts,reach.today);
  assert.equal(reach.multiple,1);
  assert.equal(reach.seconds.books,170);
  assert.equal(reach.hasLegacy,true);
  assert.equal(sectionReach(rows,'03','03',include).hasLegacy,false);
});
test('both Next apps use the same section timer and account checks',()=>{
  for(const file of ['sectionClock.ts','playtime.ts'])
    assert.equal(read('../src/lib/'+file),read('../../books/src/'+file));
});
test('active time reports are bounded, stop when idle and do not repeat on a same-day reopen',async()=>{
  const clock={},storage=new Map(),calls=[],win=new EventTarget(),doc=new EventTarget();
  let time=Date.UTC(2026,11,18,18),tick;
  doc.visibilityState='visible';
  const code=ts.transpileModule(read('../src/lib/sectionClock.ts'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  new Function('exports','window','document','localStorage','setInterval','clearInterval','Date',code)(
    clock,win,doc,{getItem:key=>storage.get(key),setItem:(k,v)=>storage.set(k,v)},fn=>{tick=fn},()=>{},{now:()=>time});
  const start=()=>clock.startSectionClock('writer','activities',async seconds=>{calls.push(seconds);return true});
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  const stop=start();await settle();
  for(let i=0;i<180;i++){time+=5000;tick();await settle();}
  assert.deepEqual(calls,[0,180]);
  win.dispatchEvent(new Event('keydown'));time+=4000;
  doc.visibilityState='hidden';doc.dispatchEvent(new Event('visibilitychange'));await settle();
  assert.deepEqual(calls,[0,180,4]);
  stop();doc.visibilityState='visible';
  const again=start();await settle();again();
  assert.equal(calls.length,3);
});
