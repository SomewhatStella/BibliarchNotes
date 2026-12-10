// Brand-new visitors start on the homepage, and the homepage offers an account after a while.
import {it,expect} from 'vitest';
import {build,transformSync} from 'esbuild';
import {chromium,type Page} from 'playwright';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {firstVisitGateScript} from '../src/first-visit-gate';

it('is the same file in Books and Notes',()=>{
 expect(readFileSync('src/first-visit-gate.ts','utf8')).toBe(readFileSync('../notes/src/lib/first-visit-gate.ts','utf8'));
});

async function serve(pages:Record<string,string>){
 const server=createServer((req,res)=>{const path=(req.url||'/').split('?')[0];const body=pages[path]??pages['*'];res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':'text/html');res.end(body);});
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',()=>r()));
 return {server,base:`http://127.0.0.1:${(server.address() as any).port}`};
}

it('sends only brand-new outside arrivals on app screens to the homepage',async()=>{
 // The script as the browser gets it after a production build (minified), not the TypeScript source.
 const script=transformSync(firstVisitGateScript(['/books','/notes/signup']),{minify:true}).code;
 const page=(name:string)=>`<!doctype html><head><script>${script}</script></head><body><h1>${name}</h1></body>`;
 const {server,base}=await serve({'/':page('home'),'/books':page('books'),'/notes/signup':page('signup'),'/book-creator':page('article'),'*':page('other')});
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 // A real person's browser (automation is left alone on purpose, so the e2e suites still open /books).
 const open=async(path:string,{referer='https://www.google.com/',setup}:{referer?:string;setup?:(p:Page)=>Promise<void>}={})=>{
  const ctx=await browser.newContext();const p=await ctx.newPage();
  await p.addInitScript(()=>Object.defineProperty(Navigator.prototype,'webdriver',{get:()=>false}));
  if(setup){await p.goto(base+'/setup');await setup(p);}
  await p.goto(base+path,{referer});await p.waitForLoadState('load');await p.waitForTimeout(150);
  const result={path:new URL(p.url()).pathname+new URL(p.url()).search,h1:await p.textContent('h1'),hop:await p.evaluate(()=>sessionStorage.getItem('bibliarch.arrival.v1'))};
  await ctx.close();return result;
 };
 try{
  // New, from Google, on the editor or the sign-up screen: homepage, keeping campaign tags and the real source.
  const b=await open('/books?utm_source=tiktok');
  expect(b.path).toBe('/?utm_source=tiktok');expect(b.h1).toBe('home');expect(JSON.parse(b.hop!)).toEqual({host:'www.google.com',from:'/books'});
  expect((await open('/notes/signup')).h1).toBe('home');
  expect((await open('/books',{referer:''})).h1).toBe('home'); // typed in / bookmark, new browser
  // Articles and other pages are not gated.
  expect((await open('/book-creator')).h1).toBe('article');
  expect((await open('/notes/login')).h1).toBe('other');
  // Clicked from inside the site.
  expect((await open('/books',{referer:base+'/'})).h1).toBe('books');
  // A link with a purpose.
  expect((await open('/notes/signup?returnUrl=%2Fjoin%2Fabc')).h1).toBe('signup');
  // Returning browsers of every kind.
  expect((await open('/books',{setup:p=>p.evaluate(()=>localStorage.setItem('bibliarch.visitor.v1','8c1f3c4e-1b2a-4c3d-9e8f-0a1b2c3d4e5f'))})).h1).toBe('books');
  expect((await open('/books',{setup:p=>p.evaluate(()=>localStorage.setItem('bibliarch.guest-used.v1','1'))})).h1).toBe('books');
  expect((await open('/books',{setup:p=>p.evaluate(()=>localStorage.setItem('bibliarch.has-account.v1','1'))})).h1).toBe('books');
  expect((await open('/books',{setup:p=>p.evaluate(()=>{document.cookie='bibliarch_has_account=1; path=/';})})).h1).toBe('books');
  expect((await open('/books',{setup:p=>p.evaluate(()=>{document.cookie='sb-xmgfxmilnfeuqfflxzxz-auth-token.0=base64-abc; path=/';})})).h1).toBe('books');
  // Automated browsers (our own e2e tests) are left alone.
  const ctx=await browser.newContext();const p=await ctx.newPage();await p.goto(base+'/books',{referer:'https://www.google.com/'});expect(await p.textContent('h1')).toBe('books');await ctx.close();
 }finally{await browser.close();server.close();}
});

it('offers an account after 20 seconds on screen, and "Not now" hides it for a week',async()=>{
 const out=await build({entryPoints:['tests/fixtures/home-signup-prompt.tsx'],bundle:true,write:false,jsx:'automatic',format:'iife',define:{'process.env.NODE_ENV':'"development"'}});
 const {server,base}=await serve({'/a.js':out.outputFiles[0].text,'*':'<!doctype html><div id="root"></div><script src="/a.js"></script>'});
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 const step=async(p:Page,ms:number)=>{for(let t=0;t<ms;t+=1000)await p.clock.runFor(1000);};
 try{
  const ctx=await browser.newContext();const p=await ctx.newPage();await p.clock.install();await p.goto(base+'/');
  await step(p,18_000);expect(await p.locator('.home-signup-prompt').count()).toBe(0);
  await step(p,3_000);await p.getByRole('dialog',{name:'Make your free account'}).waitFor();
  expect(await p.getByRole('link',{name:'Create a free account'}).getAttribute('href')).toBe('/notes/signup');
  await p.getByRole('button',{name:'Not now'}).click();expect(await p.locator('.home-signup-prompt').count()).toBe(0);
  // Same week: not again.
  await p.reload();await step(p,40_000);expect(await p.locator('.home-signup-prompt').count()).toBe(0);
  // A week later: again.
  await p.clock.fastForward(8*86_400_000);await p.reload();await step(p,21_000);await p.locator('.home-signup-prompt').waitFor();
  await ctx.close();
  // Time with the tab in the background doesn't count.
  const c2=await browser.newContext();const p2=await c2.newPage();await p2.clock.install();await p2.goto(base+'/');
  await p2.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'});});
  await step(p2,60_000);expect(await p2.locator('.home-signup-prompt').count()).toBe(0);
  await p2.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'visible'});});
  await step(p2,21_000);await p2.locator('.home-signup-prompt').waitFor();await c2.close();
  // Signed in, or has had an account: never.
  for(const cookie of ['sb-x-auth-token=abc','bibliarch_has_account=1']){
   const c=await browser.newContext();const q=await c.newPage();await q.clock.install();await q.goto(base+'/');
   await q.evaluate(v=>{document.cookie=v+'; path=/';},cookie);await q.reload();await step(q,40_000);
   expect(await q.locator('.home-signup-prompt').count()).toBe(0);await c.close();
  }
 }finally{await browser.close();server.close();}
});
