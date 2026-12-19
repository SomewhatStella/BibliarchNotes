// Run against the staged website bundle, offline, in a disposable browser.
// Use a real IndexedDB quota failure, without touching a writer's library.
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {activityFixture,testOwner} from './activity-fixture.mjs';
const browser=await chromium.launch(),fixture=activityFixture();
const origin='https://bibliarch.invalid',url=origin+'/oc-studio/index.html';
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const errors=[];
async function device(){
  const p=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844}});
  p.setDefaultTimeout(10000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==origin)return r.abort();
    if(u.pathname.startsWith('/api/'))return fixture.handle(r);
    if(u.pathname.startsWith('/oc-studio/'))return r.fulfill({path:'public'+u.pathname});
    return r.abort();
  });
  return p;
}
async function sync(p){
  await button(p,'Account sync · On device').click();
  await button(p,'Sync now').click();
  await button(p,'Done').click();
  await button(p,'Account sync · Synced').waitFor();
}
try{
  const p=await device();
  const cdp=await p.context().newCDPSession(p);
  await cdp.send('Storage.overrideQuotaForOrigin',{origin,quotaSize:250000});
  await p.goto(url);
  await button(p,'New character').click();
  await p.locator('.name-input').fill('Juniper');
  await sync(p);
  const profile=p.url();
  await p.getByRole('tab',{name:'Notes and quotes'}).click();
  const note=p.locator('.notes-area');
  const data=await p.evaluate(()=>Array.from({length:4},()=>Array.from(crypto.getRandomValues(new Uint32Array(16384))).join(' ')).join(' '));
  await note.evaluate((el,value)=>{
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,value);
    el.dispatchEvent(new Event('input',{bubbles:true}));
  },data);
  await button(p,'Account sync · Unsaved').waitFor();
  await p.getByRole('alert').filter({hasText:'Unsaved changes'}).waitFor();
  assert.equal((await note.inputValue())===data,true);
  await p.locator('.name-input').fill('Juniper Rose');
  await p.locator('a.crumb').click();
  await button(p,'New character').waitFor();
  await button(p,'Account sync · Unsaved').click();
  assert.ok(await button(p,'Sync now').isDisabled());
  await button(p,'Done').click();
  const copy=p.waitForEvent('download');
  await button(p,'Download draft').click();
  assert.ok((await readFile(await (await copy).path(),'utf8')).includes(data));
  const open=()=>p.getByRole('link',{name:'Open draft'}).click();
  await open();
  assert.equal((await note.inputValue())===data,true);
  assert.equal(await p.locator('.name-input').inputValue(),'Juniper Rose');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const dialogs=[];
  p.on('dialog',async d=>{dialogs.push(d.type());await d.accept();});
  fixture.owner='20000000-1111-1111-1111-111111111111';
  await p.goto(url+'?other');
  await button(p,'New character').waitFor();
  assert.ok(dialogs.includes('beforeunload'));
  assert.equal(await p.locator('.profile-warning').count(),0);
  fixture.owner=testOwner;
  await p.goto(url+'?back');
  await open();
  assert.equal((await note.inputValue())===data,true);
  await cdp.send('Storage.overrideQuotaForOrigin',{origin});
  await button(p,'Retry').click();
  await sync(p);
  assert.equal(await p.locator('.profile-warning').count(),0);
  assert.equal(await p.evaluate(()=>Object.keys(sessionStorage).some(k=>k.includes('profile-draft:'))),false);
  const remote=await device();
  await remote.goto(profile);
  await remote.getByRole('tab',{name:'Notes and quotes'}).click();
  assert.equal((await remote.locator('.notes-area').inputValue())===data,true);
  assert.equal(await remote.locator('.name-input').inputValue(),'Juniper Rose');
  // If session storage is full too, leaving the profile must still keep
  // the latest draft in memory. Discard must leave the prior save intact.
  {
    fixture.owner='20000000-1111-1111-1111-111111111111';
    const p=await device();
    const cdp=await p.context().newCDPSession(p);
    await cdp.send('Storage.overrideQuotaForOrigin',{origin,quotaSize:250000});
    await p.goto(url);
    await button(p,'New character').click();
    await p.locator('.name-input').fill('Rowan');
    await sync(p);
    await p.getByRole('tab',{name:'Notes and quotes'}).click();
    const note=p.locator('.notes-area');
    p.on('dialog',async d=>{dialogs.push(d.type());await d.accept();});
    await p.evaluate(()=>{
      const set=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,value){
        if(key.includes('profile-draft:'))throw new DOMException('Storage full','QuotaExceededError');
        return set.call(this,key,value);
      };
    });
    await note.evaluate((el,value)=>{
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,value);
      el.dispatchEvent(new Event('input',{bubbles:true}));
    },data);
    await button(p,'Account sync · Unsaved').waitFor();
    await p.locator('.name-input').fill('X'.repeat(100));
    await p.locator('a.crumb').click();
    await button(p,'New character').waitFor();
    await p.getByRole('link',{name:'Open draft'}).click();
    assert.equal((await note.inputValue())===data,true);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await button(p,'Discard edits').click();
    await button(p,'Account sync · Synced').waitFor();
    assert.equal(dialogs.at(-1),'confirm');
    assert.equal(await note.inputValue(),'');
    assert.equal(await p.locator('.name-input').inputValue(),'Rowan');
  }
  assert.deepEqual(errors,[]);
  console.log('Passed quota failure, navigation, download, unload warning, scoped reload recovery, retry, second-browser restore, full session storage and safe discard.');
}finally{await browser.close();}
