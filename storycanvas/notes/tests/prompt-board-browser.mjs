// The real StoryBoard with a mocked store: /story/<id>?prompt=…&board=… opens that section through its
// parent cards (a never-opened board included) and adds the prompt there once; a missing section falls
// back to the main board with a notice; a viewer gets a notice and nothing is added.
import {build} from 'esbuild';import {chromium} from 'playwright';import {createServer} from 'node:http';import {readFileSync,mkdirSync} from 'node:fs';import {execFileSync} from 'node:child_process';import path from 'node:path';import assert from 'node:assert/strict';
const dir='tests/artifacts/prompt-board';mkdirSync(dir,{recursive:true});
const storeMock=`import {create} from ${JSON.stringify(path.resolve('node_modules/zustand/index.js'))};
const main=[{id:'note',type:'text',text:'Hello',x:60,y:60,width:220,height:120},{id:'f1',type:'folder',text:'Act one',x:400,y:60,width:260,height:139}];
const act=[{id:'c1',type:'character',text:'Mara',linkedCanvasId:'hero',x:60,y:60,width:220,height:160}];
window.log={adds:[],syncs:[],loads:0};
const put=(s,key,f)=>({canvases:{...s.canvases,[key]:{...s.canvases[key],nodes:f(s.canvases[key].nodes)}}});
export const useCanvasStore=create((set,get)=>({storyId:'fixture',canvases:{main:{canvas_type:'main',nodes:main,connections:[]},'folder-canvas-f1':{canvas_type:'folder-canvas-f1',nodes:act,connections:[]}},saveStatus:{},editable:{},loading:false,
 loadStory:async()=>{window.log.loads++},flushAll:async()=>{},getAllCharacters:()=>[],setPalette:()=>{},setCanEdit:()=>{},withoutHistory:f=>f(),takeBroadcastDelta:()=>null,
 syncBoard:async(key,template)=>{window.log.syncs.push(key);await new Promise(r=>setTimeout(r,120));const t=template?.();if(t)set(s=>put(s,key,ns=>[...ns,...t.nodes]));return !!t;},
 ensureCanvas:(key)=>{if(!get().canvases[key])set(s=>({canvases:{...s.canvases,[key]:{canvas_type:key,nodes:[],connections:[]}}}))},
 addNode:(key,node)=>{window.log.adds.push([key,node]);set(s=>put(s,key,ns=>[...ns,node]))},updateNode:(key,id,patch)=>set(s=>put(s,key,ns=>ns.map(n=>n.id===id?{...n,...patch}:n))),addConnection:()=>{}}));window.testStore=useCanvasStore;`;
const mocks={
 '@/lib/store':storeMock,
 'next/navigation':'export const useRouter=()=>({push:()=>{},replace:h=>{window.log.replaced=h;history.replaceState(null,"","/"+h.replace(/^\\/story\\/[^?]*/,""))}});',
 '@/lib/storage':'export const getImageUrl=()=>null; export const uploadNodeImage=async()=>null; export const IMAGE_TYPES=["image/png"];',
 '@/lib/supabase/client':'export const createClient=()=>({from:()=>({select:()=>({eq:()=>({single:async()=>({data:{username:"Tester"}})})})})});',
 '@/lib/collaboration':'export const getStoryAccess=async()=>{const v=new URLSearchParams(location.search).get("role")==="viewer";return {isOwner:!v,role:v?"viewer":"owner"}};',
 '@/lib/realtime':'export const useRealtimeCanvas=()=>({broadcastChange:()=>{},broadcastNodeLock:()=>{},broadcastNodeUnlock:()=>{}});export const useStoryCoordination=()=>{};export const usePresence=()=>({presenceState:{}});',
 '@/lib/migrate-images':'export const migrateLegacyImages=()=>{};',
 './ShareDialog':'export default ()=>null;', './FeedbackModal':'export default ()=>null;', './WorkspaceLinks':'export default ()=>null;',
};
await build({entryPoints:['tests/board-insertion-fixture.tsx'],bundle:true,outfile:`${dir}/fixture.js`,jsx:'automatic',alias:{'@':'./src'},define:{'process.env.NODE_ENV':'"development"'},plugins:[{name:'offline',setup(b){b.onResolve({filter:/.*/},a=>mocks[a.path]?{path:a.path,namespace:'mock'}:undefined);b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path],loader:'js',resolveDir:process.cwd()}));}}]});
execFileSync(process.execPath,['node_modules/tailwindcss/lib/cli.js','-i','src/app/globals.css','-o',`${dir}/fixture.css`],{stdio:'pipe'});
const server=createServer((req,res)=>{const u=req.url.split('?')[0];const file=['/fixture.js','/fixture.css'].includes(u)?u:null;res.setHeader('Content-Type',file?.endsWith('js')?'text/javascript':file?'text/css':'text/html');res.end(file?readFileSync(dir+file):'<link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script>');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}/`;
const browser=await chromium.launch();
const text='Who does your hero owe money to?';const q=(board,extra='')=>`?prompt=${encodeURIComponent(text)}&promptKind=Character&board=${encodeURIComponent(board)}&promptDay=2026-11-27${extra}`;
try{
 const ctx=await browser.newContext({viewport:{width:1100,height:780}});const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
 // 1. Into a section two levels down whose board was never opened.
 await p.goto(base+q('hero'));
 await p.waitForFunction(()=>window.log.adds.length>0);await p.waitForTimeout(300);
 const log=await p.evaluate(()=>window.log);
 assert.equal(log.adds.length,1);const [board,node]=log.adds[0];
 assert.equal(board,'hero');assert.equal(node.type,'text');assert.equal(node.text,'Prompt for November 27, 2026 (character)');assert.equal(node.content,text);
 assert.deepEqual(log.syncs,['hero'],'the never-opened board was fetched (and templated) once, like a click');
 assert.equal(log.replaced,'/story/fixture');assert.equal(await p.evaluate(()=>location.search),'');
 const crumbs=await p.evaluate(()=>[...document.querySelectorAll('button,span,a')].filter(e=>/^(Test board|Act one|Mara)$/.test(e.textContent.trim())).map(e=>e.textContent.trim()).join('>'));assert.match(crumbs,/Test board/);assert.match(crumbs,/Act one/);assert.match(crumbs,/Mara/);
 const card=p.locator(`[data-node-id="${node.id}"]`);await card.waitFor();const box=await card.boundingBox();assert.ok(box&&box.y>=0&&box.y<780&&box.x<1100,'note on screen');
 const hero=await p.evaluate(()=>window.testStore.getState().canvases.hero.nodes.map(n=>n.id));assert.ok(hero.length>1,'template kept alongside the note: '+hero.join());
 // The character template fills the view, so (like the toolbar) the note goes below it and the view scrolls there.
 await p.screenshot({path:`${dir}/added.png`});
 // 2. Same prompt, same board again in this tab (refresh with the old link, strict-mode double run): not added twice.
 await p.goto(base+q('hero'));await p.waitForTimeout(900);
 assert.equal(await p.evaluate(()=>window.log.adds.length),0,'guard stops a second add');
 // 3. No prompt: nothing happens.
 await p.goto(base);await p.waitForTimeout(600);assert.equal(await p.evaluate(()=>window.log.adds.length),0);assert.equal(await p.evaluate(()=>window.log.replaced),undefined);
 // 4. A section deleted since: reload once, then the main board with the notice.
 await p.goto(base+q('gone-board'));await p.waitForFunction(()=>window.log.adds.length>0);
 assert.equal(await p.evaluate(()=>window.log.adds[0][0]),'main');assert.equal(await p.evaluate(()=>window.log.loads)>=1,true);
 await p.getByText('That section wasn’t found, so the prompt is on the main board.').waitFor();
 // 5. Viewer: notice, nothing added.
 await p.goto(base+q('main','&role=viewer'));await p.getByText(/You can only view this story/).waitFor();await p.waitForTimeout(300);
 assert.equal(await p.evaluate(()=>window.log.adds.length),0);
 assert.deepEqual(errors,[]);
 console.log('PASS prompt lands on a nested never-opened section once; missing section → main + notice; viewer → notice only');
}finally{await browser.close();await new Promise(r=>server.close(r));}
