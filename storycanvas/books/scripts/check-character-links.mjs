import {activityFixture} from './activity-fixture.mjs';
const fixture=activityFixture();
// Offline round trip with the real editors and staged Activities build. All
// requests stay in Playwright. Notes and the account use an in-memory fixture.
import {build} from 'esbuild';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import path from 'node:path';
const base='https://bibliarch.invalid';
const services=`
const auth={getUser:async()=>({data:{user:{id:'10000000-1111-1111-1111-111111111111'}}}),getSession:async()=>({data:{session:null}})};
const card={type:'character',id:'luke',text:localStorage.rename||'Luke Lin',content:'Prefers dark chocolate',linkedCanvasId:'bio',x:100,y:100,width:220,height:110};
const boards=[{canvas_type:'main',nodes:[{type:'folder',id:'cast',text:'Cast',linkedCanvasId:'cast',x:20,y:20,width:120,height:80}]},{canvas_type:'cast',nodes:[card,{...card,id:'twin',text:'Luke Gray',linkedCanvasId:'other',x:420}]},{canvas_type:'bio',nodes:[{type:'text',id:'fact',text:'Backstory',content:'Raised by owls',x:200,y:120,width:180,height:130}]}].map(b=>({...b,id:b.canvas_type,story_id:'novel',connections:[]}));
export const sharedSession=async()=>null,renderAuthHeaders=async()=>({});
export const createClient=()=>({auth, from(name){
 const items={stories:[{id:'novel',title:'Vespera',user_id:'10000000-1111-1111-1111-111111111111'}],canvas_data:boards,profiles:[{username:'Writer'}]}[name]||[];
 const row=async()=>({data:items[0]});
 const q={select:()=>q,eq:()=>q,order:()=>q,single:row,maybeSingle:row,then:(a,b)=>Promise.resolve({data:items}).then(a,b)};
 return q;
}});
export const sharedAuth=createClient;`;
const books=`
import './app/globals.css';import './app/theme.css';import './app/site.css';import './app/feedback.css';
import {createRoot} from 'react-dom/client';
import Studio from './app/BooksStudio';
import {seed,emptyDoc} from './src/model';
if(!localStorage.testSeed){
 const lib=seed(),book=lib.books[0],s=book.chapters[1].scenes[0];
 s.content=emptyDoc(['Luke Lin said hello to Luke. Lukewarm tea.','Luke walked home.','“Meet me at midnight,” he whispered.']);s.template='prose';book.title='The lighthouse';
 localStorage.setItem('bibliarch-books-v1:account:10000000-1111-1111-1111-111111111111',JSON.stringify(lib));
 localStorage.setItem('bibliarch-workspace-v1:10000000-1111-1111-1111-111111111111',JSON.stringify({home:false,bookId:book.id,sceneId:s.id,view:'write',zoom:75}));
 localStorage.testSeed='1';
}
createRoot(document.getElementById('app')).render(<div className="site-shell"><div className="site-workspace"><Studio userId="10000000-1111-1111-1111-111111111111"/></div></div>);`;
const notes=`
import {createRoot} from 'react-dom/client';
import StoryBoard from './src/components/StoryBoard';
createRoot(document.getElementById('app')).render(<StoryBoard storyId="novel" storyTitle="Vespera" userId="10000000-1111-1111-1111-111111111111"/>);`;
const files={};
for(const [id,source,dir] of [['books',books,'.'],['notes',notes,'../notes']]){
 const cwd=path.resolve(dir);
 const result=await build({absWorkingDir:cwd,jsx:'automatic',bundle:true,write:false,outfile:id+'.js',stdin:{contents:source,resolveDir:cwd,loader:'tsx'},define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_SUPABASE_URL':'"https://mock.invalid"','process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY':'"test"'},loader:{'.woff2':'empty'},plugins:[{name:'test-services',setup(build){
  build.onResolve({filter:/(shared-auth|supabase\/client|\/realtime|next\/navigation|CloudPanel)$/},a=>({namespace:'fixture',path:a.path}));
  build.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path.endsWith('realtime')?'export const useRealtimeCanvas=()=>({}),useStoryCoordination=()=>({}),usePresence=()=>({presenceState:{}})':a.path.endsWith('navigation')?'export const useRouter=()=>({push(){}}),usePathname=()=>location.pathname,useSearchParams=()=>new URLSearchParams()':a.path.endsWith('CloudPanel')?'export default function Cloud(){return null}':services}));
 }}]});
 for(const f of result.outputFiles)files['/'+path.basename(f.path)]=f.text;
}
const browser=await chromium.launch();
const p=await browser.newPage({viewport:{width:1400,height:890},serviceWorkers:'block'});
const errors=[];
p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack?.slice(0,450))});
p.setDefaultTimeout(9000);
await p.context().route('**/*',r=>{
 const u=new URL(r.request().url()),f=u.pathname;
 if(u.origin!==base)return r.abort();
 if(f==='/api/books-owner'||f.startsWith('/api/activities/'))return fixture.handle(r);
 if(f.startsWith('/oc-studio/'))return r.fulfill({path:'public'+f});
 if(files[f])return r.fulfill({contentType:f.endsWith('.css')?'text/css':'application/javascript',body:files[f]});
 if(f==='/books'||f.startsWith('/notes/story/')){
  const id=f==='/books'?'books':'notes';
  return r.fulfill({contentType:'text/html',body:'<!doctype html><html data-ui-theme="light"><meta charset="utf-8"><link rel="stylesheet" href="/'+id+'.css"><body style="margin:0"><div id="app"></div><script src="/'+id+'.js"></script></body></html>'});
 }
 return r.abort();
});
const count=()=>p.evaluate(()=>[...CSS.highlights.get('bib-cast')||[]].map(r=>r.toString()));
try{
 await p.goto(base+'/books');
 await p.locator('.format-row button').filter({hasText:'Characters'}).click();
 const opened=p.context().waitForEvent('page',{timeout:9000});
 await p.getByRole('button',{name:/Find book quotes/}).click();
 const quotes=await opened;
 await quotes.locator('.bq-line').first().waitFor({timeout:8000});
 assert.match(await quotes.locator('.bq-line').first().innerText(),/Meet me at midnight/);
 await quotes.close();
 await p.locator('.cast-panel select').selectOption('novel');
 await p.locator('button.cast-person').filter({hasText:'Luke Lin'}).click();
 await p.locator('.cast-action').filter({hasText:'Link to'}).click();
 await p.locator('.cast-hit').first().waitFor();
 assert.equal(await p.locator('.cast-hit').count(),3);
 assert.deepEqual(await count(),['Luke Lin','Luke','Luke']);
 const card=p.locator('.cast-panel');
 const beforeDrag=await card.boundingBox();
 const grip=await p.locator('.cast-bar div').boundingBox();
 await p.mouse.move(grip.x+20,grip.y+10);
 await p.mouse.down();
 await p.mouse.move(grip.x-40,grip.y+40);
 await p.mouse.up();
 await p.waitForFunction(x=>document.querySelector('.cast-panel').getBoundingClientRect().x<x,beforeDrag.x-50);
 const manuscript=p.locator('.paper .editor').filter({hasText:'Lukewarm'}).first();
 await manuscript.focus();
 await p.keyboard.press('Control+End');
 await p.keyboard.insertText(' Luke returned.');
 await p.locator('.cast-hit').nth(3).waitFor();
 assert.equal((await count()).length,4);
 await p.getByLabel('Other names in this book').fill('Luke, Tea');
 await p.getByText('Save names',{exact:true}).click();
 await p.locator('.cast-hit').nth(4).waitFor();
 assert.deepEqual(await count(),['Luke Lin','Luke','tea','Luke','Luke']);
 assert.match(await manuscript.innerText(),/Luke returned/);
 await p.locator('.cast-hit').last().click();
 await p.waitForFunction(()=>CSS.highlights.get('bib-current')?.size);
 await p.getByLabel('Close character cards').click();
 const point=await p.evaluate(()=>{const m=[...CSS.highlights.get('bib-cast')].at(-1).getBoundingClientRect();return [m.x+4,m.y+5]});
 await p.mouse.click(...point);
 await p.locator('.cast-notes').waitFor();
 assert.match(await p.locator('.cast-notes').innerText(),/Raised by owls/);
 await p.getByLabel('Back to characters').click();
 await p.locator('.cast-panel select').selectOption('novel');
 await p.locator('button.cast-person').filter({hasText:'Luke Gray'}).click();
 await p.locator('.cast-action').filter({hasText:'Link to'}).click();
 await p.getByLabel('Close character cards').click();
 await p.mouse.click(...point);
 await p.getByText('Who did you mean?').waitFor();
 assert.equal(await p.locator('button.cast-person').count(),2);
 await p.locator('button.cast-person').filter({hasText:'Luke Lin'}).click();
 await p.locator('.cast-links a').first().click();
 await p.locator('[aria-label="Character links"]').waitFor();
 assert.match(await p.locator('[aria-label="Character links"]').innerText(),/Luke Lin/);
 await p.locator('[aria-label="Character links"] a').last().click();
 await p.getByText('Create and link').click();
 await p.locator('.character-actions').waitFor();
 assert.equal(await p.getByLabel('Name',{exact:true}).inputValue(),'Luke Lin');
 await p.evaluate(()=>{localStorage.rename='Luke Brown';
   const k='bibliarch-workspace-v1:10000000-1111-1111-1111-111111111111';
   localStorage.setItem(k,JSON.stringify({...JSON.parse(localStorage.getItem(k)),home:true}));});
 await p.getByText('Book mentions').click();
 await p.locator('.cast-hit').first().waitFor();
 assert.equal(await p.locator('.cast-person strong').first().textContent(),'Luke Brown');
 await p.setViewportSize({width:360,height:760});
 await p.locator('.library-scroll').waitFor();
 const box=await card.boundingBox();
 assert.ok(box.x>=0 && box.x+box.width<=360 && box.y>=0 && box.y+box.height<=760);
 await p.locator('.cast-hit').last().click();
 await p.waitForFunction(()=>CSS.highlights.get('bib-current')?.size);
 await p.getByLabel('Expand card').click();
 await p.locator('.cast-links a').last().click();
 await p.locator('.character-actions').waitFor();
 await p.getByText('Open Notes',{exact:true}).click();
 await p.getByText('Book mentions',{exact:true}).click();
 await p.locator('.cast-hit').first().waitFor();
 await p.locator('.cast-remove').click();
 assert.equal(await p.locator('.cast-hit').count(),0);
 assert.deepEqual(errors,[]);
 console.log('Character round trip, live edits, aliases, shared names, rename and unlink passed.');
} catch(e){console.log(p.url(), (await p.locator('body').innerText()).slice(-450));throw e;} finally{await browser.close()}
