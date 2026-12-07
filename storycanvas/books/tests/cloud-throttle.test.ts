// While someone writes, the account copy is uploaded at most every 30 seconds (each upload stores a
// full copy of the library), and straight away when the tab is hidden.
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
 async saveProject(id,v,content){window.uploads=(window.uploads||0)+1;version=v+1;return {id,name:'Lib',owner_id:'u',version,updated_at:''};}
}`;

it('uploads to the account at most every 30 seconds while writing, and on leaving the tab',async()=>{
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
  // Typing with a pause every 2 seconds for 60 seconds: the old code uploaded ~30 times.
  for(let s=0;s<60;s+=2){await page.evaluate(()=>(window as any).edit());await page.clock.runFor(2000);}
  await page.clock.runFor(1500);
  const n=await uploads();
  expect(n).toBeGreaterThanOrEqual(2);expect(n).toBeLessThanOrEqual(3);
  // Last edit, then the writer switches tabs at once: uploaded straight away, no 30-second wait.
  await page.clock.runFor(31000);const before=await uploads();
  await page.evaluate(()=>(window as any).edit());await page.clock.runFor(100);
  await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
  await page.clock.runFor(100);
  expect(await uploads()).toBe(before+1);
 }finally{await browser.close();server.close();}
},60000);
