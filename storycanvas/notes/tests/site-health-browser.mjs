// The admin page's site-health notice: quiet when normal, loud with the reasons when not.
import {build} from 'esbuild';import {chromium} from 'playwright';import {createServer} from 'node:http';import {readFileSync,mkdirSync} from 'node:fs';import {execFileSync} from 'node:child_process';import assert from 'node:assert/strict';
const dir='tests/artifacts/site-health';mkdirSync(dir,{recursive:true});
const client=`const bad=new URLSearchParams(location.search).get('bad')==='1';
export const createClient=()=>({rpc:async()=>({error:null,data:{checked_at:new Date().toISOString(),rollbacks_per_sec:bad?1213:0,commits_per_sec:2,storage_bytes:24230760058,storage_growth_24h:bad?3.2*1024**3:180*1024**2,active_queries:bad?17:0,
 warnings:bad?[{kind:'rollbacks',text:'The database is throwing away about 1213 transactions a second (normal is under 1). Something is failing over and over: a request being retried in a loop.'},{kind:'busy',text:'17 database queries are running at the same moment. The site may feel slow.'}]:[]}})});`;
await build({entryPoints:['tests/site-health-fixture.tsx'],bundle:true,outfile:`${dir}/fixture.js`,jsx:'automatic',alias:{'@':'./src'},define:{'process.env.NODE_ENV':'"development"'},plugins:[{name:'mock',setup(b){b.onResolve({filter:/^@\/lib\/supabase\/client$/},()=>({path:'c',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:client,loader:'js'}));}}]});
execFileSync(process.execPath,['node_modules/tailwindcss/lib/cli.js','-i','src/app/globals.css','-o',`${dir}/tw.css`],{stdio:'pipe'});
const css=readFileSync(`${dir}/tw.css`,'utf8')+readFileSync('src/app/site-theme.css','utf8')+readFileSync('src/app/admin/admin.css','utf8');
const server=createServer((req,res)=>{const js=req.url.startsWith('/fixture.js'),c=req.url==='/f.css';res.setHeader('Content-Type',js?'text/javascript':c?'text/css':'text/html');res.end(js?readFileSync(dir+'/fixture.js'):c?css:'<!doctype html><meta name="viewport" content="width=device-width"><script>document.documentElement.setAttribute("data-ui-theme",new URLSearchParams(location.search).get("theme"))</script><link rel="stylesheet" href="/f.css"><div id="root"></div><script src="/fixture.js"></script>');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
try{for(const theme of ['light','dark'])for(const width of [375,1100])for(const bad of [0,1]){
 const p=await browser.newPage({viewport:{width,height:500},colorScheme:theme});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(`http://127.0.0.1:${server.address().port}/?theme=${theme}&bad=${bad}`);
 const box=p.locator('.admin-health');await box.waitFor();
 if(bad){assert.equal(await p.locator('[role=alert] li').count(),2);assert.match(await box.textContent(),/1213 transactions/);}
 else assert.match(await box.textContent(),/Site health: normal · storage 23 GB \(\+0\.2 GB today\)/);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await p.screenshot({path:`${dir}/${theme}-${width}-${bad?'warning':'normal'}.png`});assert.deepEqual(errors,[]);await p.close();
}console.log('PASS site health: normal line and warning notice, light/dark, 375px/1100px');}finally{await browser.close();server.close();}
