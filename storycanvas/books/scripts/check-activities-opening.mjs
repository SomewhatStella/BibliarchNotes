// Use the packaged entry point with an isolated account. No live requests.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {activityFixture} from './activity-fixture.mjs';

const browser=await chromium.launch();
const origin='https://bibliarch.invalid';
const fixture=activityFixture();
try {
  const page=await browser.newPage({serviceWorkers:'block',reducedMotion:'no-preference'});
  page.setDefaultTimeout(5500);
  let hold;
  await page.route('**/*',async r=>{
    const u=new URL(r.request().url());
    if(u.origin!==origin)return r.abort();
    if(u.pathname==='/api/books-owner' && hold)await hold;
    if(u.pathname.startsWith('/api/'))return fixture.handle(r);
    if(u.pathname.startsWith('/oc-studio/'))return r.fulfill({path:'public'+u.pathname});
    return r.abort();
  });
  await page.addInitScript(()=>{
    let first;
    new MutationObserver(()=>{
      const deck=document.querySelector('.activities-opening .activity-deck');
      if(deck && !first)first=performance.now();
      if(!deck && first && !window.deckDuration)window.deckDuration=performance.now()-first;
    }).observe(document,{childList:true,subtree:true});
  });
  const url=origin+'/oc-studio/index.html#/studios';
  for(const visit of ['first visit','repeat visit']){
    if(visit==='first visit')await page.goto(url);
    else await page.reload();
    await page.locator('.directory-card').first().waitFor();
    const ms=await page.evaluate(()=>window.deckDuration);
    console.log(visit,Math.round(ms),'ms of opening screen');
    assert.ok(ms>=650,'The cards should have time to fan out');
  }
  const release=Promise.withResolvers();
  hold=release.promise;
  await page.evaluate(()=>{
    window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
  });
  await page.locator('body > .activities-opening .activity-deck').waitFor();
  assert.equal(await page.locator('#root').isVisible(),false);
  release.resolve();
  await page.locator('.directory-card').first().waitFor();
  assert.equal(await page.locator('.activities-opening').count(),0);
  console.log('Restoring a tab hides private content behind the same deck until the session is verified.');
} finally {await browser.close();}

// Exercise the actual worker in isolation with a stale HTML cache entry.
const {runInNewContext}=await import('node:vm');
const {readFileSync}=await import('node:fs');
const events={};
let activated=false;
const cached=new Response('cached file');
const scope=origin+'/oc-studio/';
runInNewContext(readFileSync('public/oc-studio/sw.js','utf8'),{
  URL,
  self:{registration:{scope},location:{origin},addEventListener:(type,listener)=>events[type]=listener,
    skipWaiting:async()=>{activated=true;}},
  caches:{open:async()=>({match:async()=>cached})}
});
await new Promise(resolve=>events.install({waitUntil:resolve})||resolve());
assert.ok(activated,'Website updates should not wait for other tabs to close');
function intercept(path){
  let response;
  events.fetch({request:{method:'GET',url:scope+path},respondWith:value=>{response=value;}});
  return response;
}
for(const path of ['','index.html','index.html?test=1']){
  assert.equal(intercept(path),undefined,'Leave navigation to the browser for revalidation');
}
assert.equal(await intercept('art/cover-covers.svg'),cached);
console.log('Verified fresh entry navigation and cache reuse for artwork.');
