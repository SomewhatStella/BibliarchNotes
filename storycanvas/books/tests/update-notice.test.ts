// "Bibliarch was updated": a tab left open for weeks finds out a newer build is live, offers a
// reload, and reloads by itself in the background only when the app confirms everything is saved.
// (A Notes tab from before 2026-11-12 kept re-saving whole boards every 3 seconds for a week.)
import {it,expect} from 'vitest';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {isNewerBuild} from '../src/UpdateNotice';

it('is the same file in Books and Notes',()=>{
 expect(readFileSync('src/UpdateNotice.tsx','utf8')).toBe(readFileSync('../notes/src/components/UpdateNotice.tsx','utf8'));
});

it('only counts a different real build as newer',()=>{
 expect(isNewerBuild('aaa','bbb')).toBe(true);
 expect(isNewerBuild('aaa','aaa')).toBe(false);
 expect(isNewerBuild('dev','bbb')).toBe(false);
 expect(isNewerBuild('','bbb')).toBe(false);
 expect(isNewerBuild('aaa','dev')).toBe(false);
 expect(isNewerBuild('aaa','')).toBe(false);
 expect(isNewerBuild('aaa',undefined)).toBe(false);
});

it('offers a reload when a newer build is live, and reloads a hidden tab only when saved',async()=>{
 const out=await build({entryPoints:['tests/fixtures/update-notice.tsx'],bundle:true,write:false,jsx:'automatic',format:'iife',define:{'process.env.NODE_ENV':'"development"','process.env.NEXT_PUBLIC_BUILD_ID':'""'}});
 const js=out.outputFiles[0].text;let live='aaa',asked=0;
 const server=createServer((req,res)=>{
  if(req.url==='/api/version'){asked++;res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({build:live}));}
  res.setHeader('Content-Type',req.url==='/a.js'?'text/javascript':'text/html');res.end(req.url==='/a.js'?js:'<div id="root"></div><script src="/a.js"></script>');
 });
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',()=>r()));
 const base=`http://127.0.0.1:${(server.address() as any).port}/`;
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 const hide=(page:any)=>page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'});document.dispatchEvent(new Event('visibilitychange'));});
 // Steps the page clock; stops quietly if the page reloads meanwhile (that's what some steps wait for).
 const settle=async(page:any,ms:number)=>{try{for(let t=0;t<ms;t+=500){await page.clock.runFor(500);await page.evaluate(()=>new Promise(r=>setTimeout(r,0)));}}catch(e:any){if(!/context was destroyed|navigation/i.test(String(e?.message)))throw e;}};
 try{
  // Same build live: nothing shown.
  const page=await browser.newPage();await page.clock.install();await page.goto(base+'?prepare=saved');
  await settle(page,31_000);expect(asked).toBe(1);expect(await page.locator('[role=status]').count()).toBe(0);
  // A newer build goes live: the next check (10 minutes later) shows the notice.
  live='bbb';await settle(page,10*60_000);
  await page.getByText('Bibliarch was updated. Reload to get the newest version.').waitFor();
  // Hidden for a minute with everything saved: it reloads by itself.
  let loads=0;page.on('load',()=>loads++);
  await hide(page);await settle(page,61_000);
  for(let i=0;i<20&&!loads;i++)await page.waitForTimeout(100);
  expect(loads).toBe(1);
  await page.close();

  // Something unsaved: no reload in the background, and the button says why instead of reloading.
  const p2=await browser.newPage();await p2.clock.install();await p2.goto(base+'?prepare=unsaved');
  await settle(p2,31_000);await p2.getByText('Bibliarch was updated.',{exact:false}).waitFor();
  let loads2=0;p2.on('load',()=>loads2++);
  await hide(p2);await settle(p2,61_000);await p2.waitForTimeout(300);
  expect(await p2.evaluate(()=>(window as any).prepared)).toBe(1);expect(loads2).toBe(0);
  await p2.getByRole('button',{name:'Reload'}).click();await settle(p2,1000);
  await p2.getByText('some changes haven’t saved yet',{exact:false}).waitFor();expect(loads2).toBe(0);
  await p2.close();

  // No save check given (Books): never reloads by itself; the button reloads.
  const p3=await browser.newPage();await p3.clock.install();await p3.goto(base);
  await settle(p3,31_000);await p3.getByText('Bibliarch was updated.',{exact:false}).waitFor();
  let loads3=0;p3.on('load',()=>loads3++);
  await hide(p3);await settle(p3,5*60_000);await p3.waitForTimeout(300);expect(loads3).toBe(0);
  await p3.getByRole('button',{name:'Reload'}).click();for(let i=0;i<20&&!loads3;i++)await p3.waitForTimeout(100);expect(loads3).toBe(1);
 }finally{await browser.close();server.close();}
});
