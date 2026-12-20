import {it,expect} from 'vitest';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';

const cloud=`
let version=1;const remote={value:null};
export class CloudConflict extends Error{}
export class BooksCloudClient{
 constructor(){}
 async listProjects(){return [{id:'p',name:'Lib',owner_id:'u',version,updated_at:''}];}
 async loadProject(){return {id:'p',name:'Lib',owner_id:'u',version,updated_at:'',content:JSON.parse(JSON.stringify(window.initial))};}
 async syncProject(p,content,plan){window.uploads=(window.uploads||0)+1;version=p.version+1;return {...p,version,content,updated_at:new Date().toISOString()};}
 async versionPage(){return [{version:1,created_at:new Date().toISOString(),reason:'Daily checkpoint'}];}
 async versionContent(){return window.initial;}
}`;

it('keeps five-minute deadlines through typing, pagehide, hiding, reopening and idle time',async()=>{
 const out=await build({entryPoints:['tests/fixtures/cloud-throttle.tsx'],bundle:true,write:false,jsx:'automatic',format:'iife',
  define:{'process.env.NODE_ENV':'"development"','process.env.NEXT_PUBLIC_SUPABASE_URL':'""','process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY':'""'},
  plugins:[{name:'mock',setup(b){
   b.onResolve({filter:/^\.\/cloud$/},()=>({path:'cloud',namespace:'mock'}));
   b.onResolve({filter:/^\.\/shared-auth$/},()=>({path:'auth',namespace:'mock'}));
   b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:a.path==='cloud'?cloud:'export const sharedSession=async()=>null;',loader:'js'}));
  }}]});
 const js=out.outputFiles[0].text;
 const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/a.js'?'text/javascript':'text/html');res.end(req.url==='/a.js'?js:'<div id="root"></div><script src="/a.js"></script>');});
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',()=>r()));
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
  const page=await browser.newPage();
  await page.clock.install();
  // The account copy starts equal to the device's starter library, so connecting just links them.
  await page.goto(`http://127.0.0.1:${(server.address() as any).port}/`);
  await page.clock.runFor(500);
  // (waitForFunction can't poll while the page clock is paused, so step the clock instead.)
  for(let i=0;i<50&&await page.evaluate(()=>(window as any).status)!=='All changes saved';i++)await page.clock.runFor(100);
  expect(await page.evaluate(()=>(window as any).status)).toBe('All changes saved');
  const uploads=()=>page.evaluate(()=>(window as any).uploads||0);
  const edit=async()=>{await page.evaluate(()=>(window as any).edit());await page.clock.runFor(100);};
  await edit();
  for(let s=0;s<4;s++){await page.clock.fastForward(60000);await edit();}
  await page.evaluate(()=>(window as any).remount());
  await page.clock.runFor(300);
  await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('pagehide'));});
  await page.clock.runFor(100);
  expect(await uploads()).toBe(0);
  await page.clock.fastForward(61000);await page.clock.runFor(100);
  expect(await uploads()).toBe(1);
  await edit();
  await page.clock.fastForward(299000);
  expect(await uploads()).toBe(1);
  await page.clock.fastForward(2000);await page.clock.runFor(100);
  expect(await uploads()).toBe(2);
  await page.clock.fastForward(600000);
  expect(await uploads()).toBe(2);
  await page.evaluate(()=>(window as any).historyOpen());
  await page.getByRole('button',{name:/Daily checkpoint/}).click();
  await page.getByRole('button',{name:'Restore as a new book'}).click();
  expect(await page.evaluate(()=>(window as any).restored)).toBeTruthy();
 }finally{await browser.close();server.close();}
},60000);
