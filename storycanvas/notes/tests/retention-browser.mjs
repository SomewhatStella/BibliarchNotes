// The real Dashboard with a mocked Supabase: streak chip + popover, milestone toast, Continue card and
// today's prompt, in light and dark, at 375px and desktop. Screenshots go to tests/artifacts/retention.
import {build} from 'esbuild';import {chromium} from 'playwright';import {createServer} from 'node:http';import {readFileSync,mkdirSync} from 'node:fs';import {execFileSync} from 'node:child_process';import assert from 'node:assert/strict';
const dir='tests/artifacts/retention';mkdirSync(dir,{recursive:true});
const client=`
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago'}).format(new Date());
const day=n=>{const d=new Date(today+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-n);return d.toISOString().slice(0,10);};
const stories=Array.from({length:4},(_,i)=>({id:String(i),title:i===2?'The Lantern Keeper':'Story '+i,updated_at:'2026-01-0'+(i+1),bio:'',user_id:'fixture'}));
const q=r=>{const p=new Proxy(function(){},{get:(t,k)=>k==='then'?(a,b)=>Promise.resolve(r).then(a,b):()=>p,apply:()=>p});return p;};
const c={auth:{getSession:async()=>({data:{session:{user:{id:'fixture'}}}}),getUser:async()=>({data:{user:{id:'fixture'}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 rpc:async fn=>fn==='my_streak'?{data:{current:7,best:12,today:true,total_days:31,recent:[0,1,2,3,4,5,6,9,10,13,20].map(day)},error:null}:{data:null,error:null},
 from:t=>q(t==='stories'?{data:stories,count:4,error:null}:t==='profiles'?{data:{is_admin:false,username:'Stella'},error:null}:{data:[],count:1,error:null})};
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
await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch();
try{for(const theme of ['light','dark'])for(const width of [375,1280]){
 const p=await browser.newPage({viewport:{width,height:820},colorScheme:theme});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(`http://127.0.0.1:${server.address().port}/?theme=${theme}`);
 await p.locator('.streak-chip-btn').waitFor();assert.equal((await p.locator('.streak-chip-btn').textContent()).trim(),'7 days');
 await p.getByText('Continue where you left off').waitFor();await p.getByText('Today’s prompt').waitFor();
 await p.locator('.streak-toast').waitFor();assert.match(await p.locator('.streak-toast').textContent(),/7-day streak/);
 await p.waitForTimeout(400);await p.screenshot({path:`${dir}/${theme}-${width}.png`});
 await p.locator('.streak-toast button').click();await p.locator('.streak-chip-btn').click();
 await p.getByText('Come back tomorrow to make it 8 days.').waitFor();
 assert.equal(await p.locator('.streak-cal span.is-on').count(),11);
 const box=await p.locator('.streak-pop').boundingBox();assert.ok(box.x>=0&&box.x+box.width<=width,'popover on screen');
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no sideways scroll');
 await p.screenshot({path:`${dir}/${theme}-${width}-popover.png`});
 assert.deepEqual(errors,[]);await p.close();
}console.log('PASS streak chip, popover, toast, Continue card and prompt in light/dark at 375px and 1280px');}finally{await browser.close();await new Promise(r=>server.close(r));}
