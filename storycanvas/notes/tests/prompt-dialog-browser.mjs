// The real Dashboard with a mocked Supabase: today's prompt → "Add to a story" dialog (story, then
// section tree from story_sections), the view-only refusal, Esc, the focus trap and the link it opens,
// in light and dark at 375px and desktop. Screenshots go to tests/artifacts/prompt-dialog.
import {build} from 'esbuild';import {chromium} from 'playwright';import {createServer} from 'node:http';import {readFileSync,mkdirSync} from 'node:fs';import {execFileSync} from 'node:child_process';import assert from 'node:assert/strict';
const dir='tests/artifacts/prompt-dialog';mkdirSync(dir,{recursive:true});
const client=`
const stories=[{id:'s-own',title:'The Lantern Keeper',updated_at:'2026-01-02',bio:'',user_id:'fixture'},{id:'s-view',title:'Shared with me (view only)',updated_at:'2026-01-01',bio:'',user_id:'other'}];
const rows=[{canvas_type:'main',label:null,parent:null,kind:'main'},{canvas_type:'folder-canvas-f1',label:'Act one',parent:'main',kind:'folder'},
 {canvas_type:'hero',label:'Mara Vell, the lantern keeper with a very long name that should be cut off',parent:'folder-canvas-f1',kind:'character'},
 {canvas_type:'location-canvas-l1',label:'The lighthouse',parent:'hero',kind:'location'},{canvas_type:'ev',label:'The storm',parent:'main',kind:'event'},
 {canvas_type:'orphan',label:'Unreachable',parent:'gone',kind:'folder'},{canvas_type:'folder-canvas-f1',label:'Dup',parent:'ev',kind:'folder'},
 ...Array.from({length:30},(_,i)=>({canvas_type:'folder-canvas-x'+i,label:'Chapter '+(i+1),parent:'main',kind:'folder'}))];
const q=r=>{const p=new Proxy(function(){},{get:(t,k)=>k==='then'?(a,b)=>Promise.resolve(r).then(a,b):()=>p,apply:()=>p});return p;};
const c={auth:{getSession:async()=>({data:{session:{user:{id:'fixture'}}}}),getUser:async()=>({data:{user:{id:'fixture'}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 rpc:async (fn,args)=>{if(fn==='story_sections'){await new Promise(r=>setTimeout(r,150));return args.p_story==='s-own'?{data:rows,error:null}:{data:null,error:{code:'42501',message:'No access to this story'}};}
  return fn==='my_streak'?{data:{current:2,best:2,today:true,total_days:2,recent:[]},error:null}:{data:null,error:null};},
 from:t=>q(t==='stories'?{data:stories,count:2,error:null}:t==='profiles'?{data:{is_admin:false,username:'Stella'},error:null}:{data:[],count:1,error:null})};
export const createClient=()=>c;`;
const mocks={
 'next/navigation':'export const useRouter=()=>({push:h=>{window.__pushed=h},replace:()=>{},refresh:()=>{}});export const usePathname=()=>"/dashboard";export const useSearchParams=()=>new URLSearchParams();',
 'next/link':'import React from "react";export default function Link(p){return React.createElement("a",p)}',
 '@/lib/supabase/client':client,
 '@/lib/auth/actions':'export const signOut=()=>{};',
 '@/lib/collaboration':'export const getMyInvitations=async()=>[];export const acceptInvitation=async()=>{};export const declineInvitation=async()=>{};export const leaveCollaboration=async()=>{};',
};
await build({entryPoints:['tests/retention-fixture.tsx'],bundle:true,outfile:`${dir}/fixture.js`,jsx:'automatic',alias:{'@':'./src'},define:{'process.env.NODE_ENV':'"development"'},plugins:[{name:'mock',setup(b){b.onResolve({filter:/.*/},a=>mocks[a.path]?{path:a.path,namespace:'mock'}:undefined);b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path],loader:'js',resolveDir:process.cwd()}));}}]});
execFileSync(process.execPath,['node_modules/tailwindcss/lib/cli.js','-i','src/app/globals.css','-o',`${dir}/tw.css`],{stdio:'pipe'});
const css=readFileSync(`${dir}/tw.css`,'utf8')+readFileSync('src/app/site-theme.css','utf8')+readFileSync('src/app/retention.css','utf8')+readFileSync('src/app/prompt-dialog.css','utf8');
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url.startsWith('/fixture.js')?'text/javascript':req.url==='/fixture.css'?'text/css':'text/html');res.end(req.url==='/fixture.js'?readFileSync(dir+'/fixture.js'):req.url==='/fixture.css'?css:'<!doctype html><meta name="viewport" content="width=device-width"><script>document.documentElement.setAttribute("data-ui-theme",new URLSearchParams(location.search).get("theme"))</script><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script>');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch();
try{for(const theme of ['light','dark'])for(const width of [375,1280]){
 const p=await browser.newPage({viewport:{width,height:740},colorScheme:theme});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(`http://127.0.0.1:${server.address().port}/?theme=${theme}`);
 const open=p.getByRole('button',{name:'Add to a story'});await open.waitFor();
 assert.equal(await p.getByText('Start a story with it').count(),0);assert.equal(await p.getByRole('button',{name:'Copy'}).count()>0||await p.getByText(/copy/i).count()>0,true,'Copy kept');
 await open.click();await p.getByRole('dialog',{name:'Add today’s prompt to a story'}).waitFor();const dlg=p.locator('.prompt-dialog');
 const inBox=async()=>{const b=await p.locator('.prompt-dialog').boundingBox();assert.ok(b.x>=0&&b.x+b.width<=width&&b.y>=0&&b.y+b.height<=740,'dialog on screen');assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no sideways scroll');};
 await inBox();assert.equal(await p.evaluate(()=>document.activeElement?.textContent),'The Lantern Keeper','focus moved into the dialog');
 await p.screenshot({path:`${dir}/${theme}-${width}-stories.png`});
 // Focus trap: Tab past the last control comes back to the first.
 for(let i=0;i<8;i++)await p.keyboard.press('Tab');assert.ok(await p.evaluate(()=>!!document.activeElement?.closest('.prompt-dialog')),'focus stays inside');
 await p.keyboard.press('Escape');await dlg.waitFor({state:'detached'});assert.equal(await p.evaluate(()=>document.activeElement?.textContent?.trim()),'Add to a story','focus back on the opener');
 // View-only story: the refusal, then another story.
 await open.click();await dlg.getByRole('button',{name:'Shared with me (view only)'}).click();
 await p.getByText('You can only view this story, so you can’t add to it.').waitFor();await inBox();
 await p.screenshot({path:`${dir}/${theme}-${width}-denied.png`});
 await dlg.getByRole('button',{name:'Pick another story'}).click();await dlg.getByRole('button',{name:'The Lantern Keeper',exact:true}).click();
 await p.getByText('Loading sections…').waitFor();
 await dlg.getByRole('button',{name:'Main board'}).waitFor();
 const labels=await p.locator('.prompt-dialog-list .prompt-dialog-label').allTextContents();
 assert.deepEqual(labels.slice(0,5),['Main board','Act one','Mara Vell, the lantern keeper with a very long name that should be cut off','The lighthouse','The storm']);
 assert.ok(!labels.includes('Unreachable')&&!labels.includes('Dup'));assert.equal(labels.length,35);
 const pad=await p.locator('.prompt-dialog-row').evaluateAll(els=>els.slice(0,4).map(e=>parseFloat(e.style.paddingLeft)));assert.ok(pad[0]<pad[1]&&pad[1]<pad[2]&&pad[2]<pad[3],'indented');
 const list=p.locator('.prompt-dialog-list');assert.ok(await list.evaluate(e=>e.scrollHeight>e.clientHeight&&getComputedStyle(e).overflowY==='auto'),'list scrolls');
 await inBox();await dlg.getByRole('button',{name:'The lighthouse'}).click();
 assert.equal(await dlg.getByRole('button',{name:'The lighthouse'}).getAttribute('aria-pressed'),'true');
 await p.screenshot({path:`${dir}/${theme}-${width}-sections.png`});
 await dlg.getByRole('button',{name:'Add prompt here'}).click();
 const pushed=await p.evaluate(()=>window.__pushed);const u=new URL(pushed,'http://x');
 assert.equal(u.pathname,'/story/s-own');assert.equal(u.searchParams.get('board'),'location-canvas-l1');assert.ok(u.searchParams.get('prompt').length>5);assert.ok(['Writing','Character','World'].includes(u.searchParams.get('promptKind')));
 assert.deepEqual(errors,[]);await p.close();
}console.log('PASS add-to-a-story dialog: stories, view-only refusal, section tree, Esc, focus trap, link; light/dark at 375px and 1280px');}finally{await browser.close();await new Promise(r=>server.close(r));}
