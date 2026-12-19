// Optional end-to-end check against a disposable local Supabase stack with
// email autoconfirm, the Activities migrations and the matching local site.
// Never load a project .env or accept a non-loopback destination.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {build} from 'esbuild';
import {chromium} from 'playwright';

function loopback(value){
  const url=new URL(value);
  assert.equal(url.origin,value);
  assert.equal(url.hostname,'127.0.0.1');
  assert.equal(url.protocol,'http:');
  return value;
}
const site=loopback(process.env.TEST_SITE);
const api=loopback(process.env.TEST_SUPABASE_URL);
const anon=process.env.TEST_SUPABASE_ANON_KEY;
assert.ok(anon);
const login=(await build({
  stdin:{contents:"import {createClient} from '../notes/src/lib/supabase/client';window.signInClient=createClient();",resolveDir:process.cwd()},
  bundle:true,write:false,platform:'browser',
  define:{'process.env.NEXT_PUBLIC_SUPABASE_URL':JSON.stringify(api),'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY':JSON.stringify(anon)}
})).outputFiles[0].text;
const browser=await chromium.launch();
const studio=site+'/oc-studio/index.html';
const account=()=>({email:'qa-'+randomUUID()+'@example.com',password:randomUUID()+'Aa!'});
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const errors=[];
async function device(credentials,register){
  const p=await browser.newPage({serviceWorkers:'block'});
  p.setDefaultTimeout(15000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin===site || url.origin===api)return route.continue();
    return route.abort();
  });
  await p.goto(site+'/oc-studio/notices.txt');
  await p.addScriptTag({content:login});
  const {id,expiresAt}=await p.evaluate(async({credentials,register})=>{
    const auth=window.signInClient.auth;
    const {data,error}=await (register?auth.signUp(credentials):auth.signInWithPassword(credentials));
    if(error || !data.session)throw Error(error?.message??'Local email autoconfirm required');
    return {id:data.user.id,expiresAt:data.session.expires_at*1000};
  },{credentials,register});
  const res=await p.request.get(site+'/api/books-owner');
  assert.equal(res.status(),200);
  assert.equal((await res.json()).owner,id);
  return {p,id,expiresAt};
}
async function sync(p,result='Synced'){
  await p.locator('.sync-button').click();
  const done=p.waitForResponse(r=>r.url()===site+'/api/activities/sync');
  await button(p,'Sync now').click();
  assert.equal((await done).status(),200);
  await button(p,'Done').click();
  await button(p,'Account sync · '+result).waitFor();
}
try{
  const first=account();
  const {p:a,id,expiresAt}=await device(first,true);
  if(process.env.TEST_SHORT_SESSION==='1'){
    // Use a short access token lifetime in the disposable Auth service.
    // No mounted client can refresh the session while this page is blank.
    await a.goto('about:blank');
    const wait=expiresAt-Date.now()+1500;
    assert.ok(wait>0 && wait<60000,'Configure local Auth expiry below a minute');
    await new Promise(resolve=>setTimeout(resolve,wait));
    const refreshed=await a.request.get(site+'/api/books-owner');
    assert.equal(refreshed.status(),200);
    assert.equal((await refreshed.json()).owner,id);
    assert.ok(refreshed.headers()['set-cookie']?.includes('auth-token'));
    console.log('Verified server refresh after token expiry.');
  }
  const {p:b,id:secondId}=await device(first,false);
  const {p:c,id:otherId}=await device(account(),true);
  assert.equal(id,secondId);
  assert.notEqual(id,otherId);
  await a.goto(studio);
  await button(a,'New character').click();
  await a.locator('.name-input').fill('Juniper');
  await button(a,'Account sync · On device').waitFor();
  const profile=a.url();
  const paths=new Set();
  a.on('request',req=>{
    const url=new URL(req.url());
    if(req.method()==='POST'&&url.pathname==='/api/activities/file')paths.add(url.searchParams.get('path'));
  });
  // An incompressible PNG needs several chunks, including a full 2 MiB part.
  await a.locator('input[type=file][accept="image/*"]').first().evaluate(async input=>{
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=1152;
    const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(1152,1152);
    for(let i=0;i<pixels.data.length;i+=65536)crypto.getRandomValues(pixels.data.subarray(i,i+65536));
    ctx.putImageData(pixels,0,0);
    const blob=await new Promise(ok=>canvas.toBlob(ok,'image/png'));
    const dt=new DataTransfer();
    dt.items.add(new File([blob],'juniper.png',{type:'image/png'}));
    input.files=dt.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await button(a,'Set portrait').click();
  await button(a,'Crop portrait').waitFor();
  await sync(a);
  assert.ok(paths.size>=2,'Expected a multi-part portrait');
  await b.clock.install();
  await b.goto(profile);
  await button(b,'Crop portrait').waitFor();
  assert.equal(await b.locator('.name-input').inputValue(),'Juniper');
  await button(b,'Account sync · Synced').waitFor();
  console.log('Notes sign-in, account cookies, character and multi-part artwork restored on another device.');
  const path=[...paths][0];
  const file=site+'/api/activities/file?path='+path;
  const part=await b.request.get(file);
  assert.equal(part.status(),200);
  const bytes=await part.body();
  assert.equal(bytes.length,2097152);
  const upload={headers:{Origin:site,'Content-Type':'application/octet-stream'},data:bytes};
  assert.equal((await b.request.post(file,upload)).status(),204);
  assert.equal((await c.request.get(file)).status(),404);
  assert.ok(!(await c.request.post(file,upload)).ok());
  const wrong=await c.request.post(site+'/api/activities/sync',{headers:{Origin:site},data:{owner:id,since:0,changes:[]}});
  assert.equal(wrong.status(),403);
  await c.goto(studio);
  await button(c,'Account sync · Synced').waitFor();
  assert.equal(await c.getByText('Juniper',{exact:true}).count(),0);
  console.log('Confirmed upload replay and account isolation for the database and files.');
  await b.clock.fastForward(290_000);
  await b.locator('.name-input').fill('Juniper B');
  await button(b,'Account sync · On device').waitFor();
  await a.locator('.name-input').fill('Juniper A');
  await button(a,'Account sync · On device').waitFor();
  await sync(a);
  // The local edit is only 20 seconds old, but the last remote read is stale.
  await b.clock.fastForward(20_000);
  const pull=b.waitForRequest(r=>r.url()===site+'/api/activities/sync');
  await b.evaluate(()=>window.dispatchEvent(new Event('focus')));
  assert.deepEqual((await pull).postDataJSON().changes,[]);
  await button(b,'Account sync · Review changes').waitFor();
  assert.equal(await b.locator('.name-input').inputValue(),'Juniper B');
  await b.locator('.sync-button').click();
  await button(b,'Use account version').click();
  await b.getByText('Recent recovery copies',{exact:true}).waitFor();
  await button(b,'Done').click();
  await button(b,'Account sync · Synced').waitFor();
  assert.equal(await b.locator('.name-input').inputValue(),'Juniper A');
  console.log('Verified concurrent edits, conflict choice and local recovery.');
  const sends=[];
  b.on('request',r=>{
    if(r.url()===site+'/api/activities/sync'&&r.postDataJSON().changes.length)sends.push(r);
  });
  await b.locator('.name-input').fill('Juniper on the second device');
  await button(b,'Account sync · On device').waitFor();
  // The badge updates before the separate deadline transaction completes.
  // Advance virtual time only once the upload has actually been scheduled.
  await b.waitForFunction(async owner=>{
    const open=indexedDB.open('bibliarch-oc-studio:account:'+owner);
    const db=await new Promise((resolve,reject)=>{
      open.onsuccess=()=>resolve(open.result);
      open.onerror=()=>reject(open.error);
    });
    try{
      const due=db.transaction('versions').objectStore('versions').get('@uploadDue');
      return await new Promise(resolve=>{due.onsuccess=()=>resolve(!!due.result);});
    }finally{db.close();}
  },id);
  await b.clock.fastForward(290_000);
  // Finish any cookie-rotation check before jumping past its 12-second timeout.
  await button(b,'Account sync · On device').waitFor();
  assert.equal(sends.length,0);
  await b.clock.fastForward(20_000);
  await button(b,'Account sync · Synced').waitFor();
  assert.equal(sends.length,1);
  await a.reload();
  await button(a,'Account sync · Synced').waitFor();
  assert.equal(await a.locator('.name-input').inputValue(),'Juniper on the second device');
  await a.context().clearCookies();
  await a.reload();
  await a.getByText('Sign in to Activities',{exact:true}).waitFor();
  assert.equal(await a.locator('.name-input').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Verified five-minute autosave, reverse restore and signed-out gate.');
}finally{await browser.close();}

