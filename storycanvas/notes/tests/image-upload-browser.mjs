// Picture cards never fail silently (feedback 2026-12-01: "I click it and nothing happens"):
// a view-only board says why, a wrong or too-big file says so, the same file can be picked again,
// and "Uploading…" shows while it works.
import {build} from 'esbuild';import {chromium} from 'playwright';import {createServer} from 'node:http';import {readFileSync,mkdirSync} from 'node:fs';import {execFileSync} from 'node:child_process';import assert from 'node:assert/strict';
const dir='tests/artifacts/image-upload';mkdirSync(dir,{recursive:true});
const client=`export const createClient=()=>({auth:{getUser:async()=>({data:{user:{id:'u1'}}})},storage:{from:()=>({upload:async(name)=>window.failUpload?{data:null,error:new Error(window.failUpload)}:{data:{path:name},error:null}})}});`;
await build({entryPoints:['tests/image-upload-fixture.tsx'],bundle:true,outfile:`${dir}/fixture.js`,jsx:'automatic',alias:{'@':'./src'},define:{'process.env.NODE_ENV':'"development"','process.env.NEXT_PUBLIC_SUPABASE_URL':'"https://example.test"'},plugins:[{name:'mock',setup(b){b.onResolve({filter:/^@\/lib\/supabase\/client$/},()=>({path:'c',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:client,loader:'js'}));}}]});
execFileSync(process.execPath,['node_modules/tailwindcss/lib/cli.js','-i','src/app/globals.css','-o',`${dir}/tw.css`],{stdio:'pipe'});
const server=createServer((req,res)=>{const js=req.url==='/fixture.js',c=req.url==='/f.css';res.setHeader('Content-Type',js?'text/javascript':c?'text/css':'text/html');res.end(js?readFileSync(dir+'/fixture.js'):c?readFileSync(dir+'/tw.css'):'<!doctype html><link rel="stylesheet" href="/f.css"><div id="root"></div><script src="/fixture.js"></script>');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
const png={name:'cat.png',mimeType:'image/png',buffer:Buffer.from('89504e470d0a1a0a','hex')};
try{
 const p=await browser.newPage({viewport:{width:600,height:240}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(`http://127.0.0.1:${server.address().port}/`);
 const open=p.locator('[data-node-id="open"]'),locked=p.locator('[data-node-id="locked"]');await open.waitFor();
 const st=()=>p.evaluate(()=>JSON.parse(JSON.stringify(window.state)));
 // Only kinds the picture store takes are offered (Safari then converts HEIC itself).
 assert.equal(await open.locator('input[type=file]').getAttribute('accept'),'image/png,image/jpeg,image/gif,image/webp');
 // View-only board: clicking explains instead of opening a picker.
 let chooser=false;p.on('filechooser',()=>{chooser=true;});
 await locked.getByText('Click to add an image').click();await p.waitForTimeout(200);
 assert.equal((await st()).explained,1);assert.equal(chooser,false,'no file picker on a view-only board');
 // Editable board: the picker opens.
 const [fc]=await Promise.all([p.waitForEvent('filechooser'),open.getByText('Click to add an image').click()]);assert.ok(fc);await fc.setFiles([]);
 const input=open.locator('input[type=file]');
 // HEIC (iPhone photo): refused with a reason.
 await input.setInputFiles({name:'IMG_0001.heic',mimeType:'image/heic',buffer:Buffer.from('x')});
 await p.waitForFunction(()=>window.state.notices.length===1);assert.match((await st()).notices[0],/HEIC.*PNG, JPG, GIF or WebP/);
 // Too big: refused with the size.
 await input.setInputFiles({name:'huge.png',mimeType:'image/png',buffer:Buffer.alloc(11*1024*1024)});
 await p.waitForFunction(()=>window.state.notices.length===2);assert.match((await st()).notices[1],/11\.0 MB.*up to 10 MB/);
 // Storage refuses: a plain message, not a silent console line.
 await p.evaluate(()=>{window.failUpload='Internal error';});
 await input.setInputFiles(png);await p.waitForFunction(()=>window.state.notices.length===3);assert.match((await st()).notices[2],/couldn't be uploaded. Try again/);
 // Offline.
 await p.evaluate(()=>{window.failUpload='Failed to fetch';});
 await input.setInputFiles(png);await p.waitForFunction(()=>window.state.notices.length===4);assert.match((await st()).notices[3],/offline/);
 // The same file again, now working: the input was cleared, so it counts; "Uploading…" shows meanwhile.
 await p.evaluate(()=>{window.failUpload='';window.holdUpload=true;});
 await input.setInputFiles(png);await open.getByText('Uploading…').waitFor();await p.screenshot({path:`${dir}/uploading.png`});
 await p.evaluate(()=>window.finishUpload());await p.waitForFunction(()=>window.state.edits.length===1);
 const s=await st();assert.equal(s.edits[0].id,'open');assert.match(s.edits[0].patch.imageUrl,/^u1\/open-\d+\.png$/);assert.equal(s.notices.length,4);
 await open.getByText('Click to add an image').waitFor();
 assert.deepEqual(errors,[]);
 console.log('PASS picture cards: view-only explains, HEIC/too big/server/offline explained, same file retried, Uploading… shown');
}finally{await browser.close();server.close();}
