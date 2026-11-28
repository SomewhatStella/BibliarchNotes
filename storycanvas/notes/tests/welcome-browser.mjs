// The welcome tour on the real Dashboard with a mocked Supabase: a brand-new account walks every step,
// in light and dark, at 375px and desktop; a regular writer never sees it. Screenshots: tests/artifacts/welcome.
import {build} from 'esbuild';import {chromium} from 'playwright';import {createServer} from 'node:http';import {readFileSync,mkdirSync} from 'node:fs';import {execFileSync} from 'node:child_process';import assert from 'node:assert/strict';
const dir='tests/artifacts/welcome';mkdirSync(dir,{recursive:true});
const client=`
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago'}).format(new Date());
const day=n=>{const d=new Date(today+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-n);return d.toISOString().slice(0,10);};
const n=Number(new URLSearchParams(location.search).get('stories')||0);const fresh=new URLSearchParams(location.search).get('fresh')==='1';
const stories=Array.from({length:n},(_,i)=>({id:String(i),title:i===2?'The Lantern Keeper':'Story '+i,updated_at:'2026-01-0'+(i+1),bio:'',user_id:'fixture'}));
const q=r=>{const p=new Proxy(function(){},{get:(t,k)=>k==='then'?(a,b)=>Promise.resolve(r).then(a,b):()=>p,apply:()=>p});return p;};
const c={auth:{getSession:async()=>({data:{session:{user:{id:'fixture',created_at:fresh?new Date().toISOString():'2026-01-02T10:00:00Z'}}}}),getUser:async()=>({data:{user:{id:'fixture'}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 rpc:async fn=>fn==='my_streak'?{data:fresh?{current:1,best:1,today:true,total_days:1,recent:[day(0)]}:{current:2,best:5,today:true,total_days:31,recent:[0,1,4].map(day)},error:null}:{data:null,error:null},
 from:t=>q(t==='stories'?{data:stories,count:n,error:null}:t==='profiles'?{data:{is_admin:false,username:'Stella'},error:null}:{data:[],count:1,error:null})};
export const createClient=()=>c;`;
const mocks={
 'next/navigation':'export const useRouter=()=>({push:()=>{},refresh:()=>{}});export const usePathname=()=>"/dashboard";export const useSearchParams=()=>new URLSearchParams();',
 'next/link':'import React from "react";export default function Link(p){return React.createElement("a",p)}',
 '@/lib/supabase/client':client,
 '@/lib/auth/actions':'export const signOut=()=>{};',
 '@/lib/collaboration':'export const getMyInvitations=async()=>[];export const acceptInvitation=async()=>{};export const declineInvitation=async()=>{};export const leaveCollaboration=async()=>{};',
};
await build({entryPoints:['tests/retention-fixture.tsx'],bundle:true,outfile:`${dir}/fixture.js`,jsx:'automatic',alias:{'@':'./src'},define:{'process.env.NODE_ENV':'"development"'},plugins:[{name:'mock',setup(b){b.onResolve({filter:/.*/},a=>mocks[a.path]?{path:a.path,namespace:'mock'}:undefined);b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path],loader:'js',resolveDir:process.cwd()}));}}]});
execFileSync(process.execPath,['node_modules/tailwindcss/lib/cli.js','-i','src/app/globals.css','-o',`${dir}/tw.css`],{stdio:'pipe'});
const css=readFileSync(`${dir}/tw.css`,'utf8')+readFileSync('src/app/site-theme.css','utf8')+readFileSync('src/app/retention.css','utf8');
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url.startsWith('/fixture.js')?'text/javascript':req.url==='/fixture.css'?'text/css':'text/html');res.end(req.url==='/fixture.js'?readFileSync(dir+'/fixture.js'):req.url==='/fixture.css'?css:'<!doctype html><meta name="viewport" content="width=device-width"><script>document.documentElement.setAttribute("data-ui-theme",new URLSearchParams(location.search).get("theme"))</script><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script>');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
try{
 for(const theme of ['light','dark'])for(const width of [375,1280])for(const n of [0,3]){
  const p=await browser.newPage({viewport:{width,height:820},colorScheme:theme});const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(`http://127.0.0.1:${server.address().port}/?theme=${theme}&fresh=1&stories=${n}`);
  const card=p.locator('.welcome-tour-card');await card.waitFor({timeout:5000});
  const total=Number((await card.locator('.welcome-tour-head p').textContent()).split(' of ')[1]);
  const titles=[];
  for(let i=0;i<total;i++){
   titles.push((await card.locator('h2').textContent()).trim());
   await p.waitForTimeout(250);
   const b=await card.boundingBox();assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=width&&b.y+b.height<=820,`card on screen: ${titles.at(-1)}`);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no sideways scroll');
   await p.screenshot({path:`${dir}/${theme}-${width}-${n}-${i+1}.png`});
   await card.locator('.retention-btn.is-primary').click();
  }
  await card.waitFor({state:'detached'});
  assert.equal(titles[0],'Welcome to Bibliarch!');assert.equal(titles.at(-1),'You’re all set');
  if(n)assert.ok(titles.includes('Pick up where you left off')&&titles.includes('A prompt every day'),titles.join('|'));
  else assert.ok(titles.includes('Start a story')&&!titles.includes('Pick up where you left off'),titles.join('|'));
  // Seen: a reload doesn't show it again.
  await p.reload();await p.waitForTimeout(1600);assert.equal(await p.locator('.welcome-tour-card').count(),0,'shown once');
  assert.deepEqual(errors,[]);await p.close();
  if(theme==='light'&&width===1280)console.log(`  ${n} stories: ${titles.join(' → ')}`);
 }
 const p=await browser.newPage({viewport:{width:1280,height:820}});
 await p.goto(`http://127.0.0.1:${server.address().port}/?stories=3`);await p.locator('.streak-chip-btn').waitFor();await p.waitForTimeout(1600);
 assert.equal(await p.locator('.welcome-tour-card').count(),0,'regular writer sees no tour');await p.close();
 console.log('PASS welcome tour: new account walks every step (light/dark, 375px/1280px, with and without stories), shown once; regular writers never see it');
}finally{await browser.close();await new Promise(r=>server.close(r));}
