'use client';
import {useEffect,useRef,useState} from 'react';
import {BooksCloudClient,CloudConflict,type CloudProject} from './cloud';
import {sharedSession} from './shared-auth';
import {parseLibrary,type Library,type Book} from './model';
import {packedJSON,shareClone} from './packed-json';
import {savePlan,CLOUD_SAVE_GAP} from './save-policy';
import VersionHistory from './VersionHistory';
import {IndexedDBBackend} from './library-storage';
import {cloudOpenDecision,syncHash,type CloudBaseline} from './cloud-sync';
import {askConfirm} from './AskDialog';

/** Shortest gap between two uploads of the library to the account while someone is writing. */
export {CLOUD_SAVE_GAP};
/** Plain-language reason a save to the account failed; the work on this device is always kept. */
export function saveTrouble(e:unknown){
 const m=e instanceof Error?e.message:String(e);
 if(e instanceof CloudConflict)return 'Your account copy was changed somewhere else (another device or tab) while you worked here. Nothing has been replaced and your work is safe on this device. Press Try again to compare the two copies.';
 const offline=(typeof navigator!=='undefined'&&navigator.onLine===false)||/failed to fetch|network|timeout|aborted/i.test(m);
 const signedOut=/jwt|401|403|session|sign/i.test(m);
 const why=offline?'You seem to be offline.':signedOut?'You may have been signed out.':'Something went wrong while saving.';
 return `Couldn’t save to your account. ${why} Your work is safe on this device. Try again in a moment.`;
}
/** No separate account UI: session and owner come from the shared gate. */
export default function CloudPanel({library,userId,deviceFresh,onLoad,onStatus,onConnected,onLibraryReady,historyOpen,onCloseHistory,onRestore,canSync}:{historyOpen?:boolean;onCloseHistory?:()=>void;onRestore?:(book:Book)=>void;canSync?:()=>boolean;library:Library;userId:string;deviceFresh:boolean;onLoad:(library:Library)=>void;onStatus:(status:string)=>void;onConnected?:()=>void;onLibraryReady?:(ready:boolean)=>void}){
 const [client]=useState(()=>new BooksCloudClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{ownerId:userId,sessionProvider:sharedSession}));
 const [current,setCurrent]=useState<CloudProject|null>(null),[status,setStatus]=useState('Opening your library…');
 const [paused,setPaused]=useState(false),[busy,setBusy]=useState(false),[choices,setChoices]=useState<CloudProject[]>([]),[conflict,setConflict]=useState<CloudProject|null>(null);
 const live=useRef(library),loader=useRef(onLoad),alive=useRef(false),lock=useRef(false);live.current=library;loader.current=onLoad;
 const markerKey=`bibliarch-books-sync:${userId}`;
 // "New device" only ever means: this device still holds the untouched starter library it opened with,
 // and only until the first successful connect. A later Try again must never pull the account copy
 // over anything written here.
 const freshText=useRef<string|null>(deviceFresh?packedJSON(library):null);
 const connected=useRef(onConnected);connected.current=onConnected;
 const [checked,setChecked]=useState<Library|null>(null);
 const [retryAt,setRetryAt]=useState(0);
 const forceRecovery=useRef(false);
 const changed=!!current&&library.books!==checked?.books;
 const label=paused?status:changed?(busy?'Saving…':'Cloud sync pending'):status;
 // The masthead gets a short word; the full explanation appears once, in the notice below.
 const short=paused?(choices.length?'Needs your choice':'Not saved to your account'):label;
 useEffect(()=>onStatus(short),[short,onStatus]);
 // A fresh device initially has a placeholder library. Don't offer those
 // books as cover destinations or interrupt an unresolved library choice.
 const ready=paused?!choices.length&&!deviceFresh:!!current;
 useEffect(()=>onLibraryReady?.(ready),[ready,onLibraryReady]);
 // Only a fingerprint of what was synced is kept (not a full copy), so this can't fill the browser's storage.
 function remember(p:CloudProject,sent:Library){
  try{localStorage.setItem(markerKey,JSON.stringify({id:p.id,version:p.version,hash:syncHash(packedJSON(sent.books)),booksOnly:true}));}
  catch{/* A missing baseline will pause reconciliation. */}
 }
 function accept(p:CloudProject,sent:Library,local:Library=sent){
  setChecked(local);setCurrent({...p,content:sent});remember(p,sent);
  setPaused(false);setChoices([]);setConflict(null);setStatus('All changes saved');
  freshText.current=null;connected.current?.();
 }
 async function upload(p:CloudProject){
  const sent=live.current;
  if(canSync && !canSync()){setRetryAt(Date.now()+CLOUD_SAVE_GAP);return;}
  if(!forceRecovery.current && packedJSON(sent.books)===packedJSON(p.content.books)){
   setChecked(sent);return;
  }
  const plan=forceRecovery.current?{reason:'Device copy selected',protect:true,words:0}
   :savePlan(p.content,sent,p.changedWords??0,p.updated_at);
  const saved=await client.syncProject(p,parseLibrary(packedJSON(sent)),plan);
  if(!alive.current)return;
  if('retry_ms' in saved){setRetryAt(Date.now()+saved.retry_ms);return;}
  forceRecovery.current=false;
  setRetryAt(Date.now()+CLOUD_SAVE_GAP);
  accept(saved,sent);
 }
 async function run(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);try{await fn();}catch(e){if(alive.current){setPaused(true);setStatus(saveTrouble(e));}}finally{lock.current=false;if(alive.current)setBusy(false);}}
 async function open(id:string,explicit=false){
  forceRecovery.current=false;
  const before=packedJSON(live.current),p=await client.loadProject(id);if(!alive.current)return;
  const shown=live.current,remote=packedJSON(p.content),validated=parseLibrary(remote),local=packedJSON(shown);
  let marker:(CloudBaseline&{id:string;booksOnly?:boolean})|null=null;try{marker=JSON.parse(localStorage.getItem(markerKey)||'null');}catch{}
  const fresh=freshText.current!==null&&local===freshText.current;
  const localBooks=packedJSON(shown.books),remoteBooks=packedJSON(validated.books);
  if(localBooks===remoteBooks){accept(p,validated,shown);return;}
  const decision=explicit&&before===local?'load':cloudOpenDecision(fresh,before===local,
    marker?.booksOnly?localBooks:local,marker?.booksOnly?remoteBooks:remote,
    marker?.id===id?marker:null,p.version);
  if(decision==='conflict') {setChoices([p]);setConflict(p);setPaused(true);setStatus('The copy on this device is different from the one saved in your account. Nothing has been replaced. Download a backup first, then choose which copy to keep.');return;}
  // The account still has the version this device last synced, so the edits here are simply newer: upload them.
  if(decision==='save'){accept(p,validated);return;}

  // A full manuscript may exceed localStorage. Keep one recovery slot per
  // account in IndexedDB, and recheck for typing during the asynchronous save.
  if(!fresh){
   const recovery=new IndexedDBBackend('bibliarch-books:before-load:'+userId);
   await recovery.write(local,(await recovery.read())?.revision??null);
   if(!alive.current)return;
   if(live.current!==shown)throw new CloudConflict();
  }
  loader.current(validated);
  accept(p,validated);
 }
 async function connect(){
  const rows=await client.listProjects();if(!alive.current)return;
  if(rows.length===0){const sent=live.current,snapshot=shareClone(sent);const p=await client.createProject('My Bibliarch library',snapshot);if(alive.current)accept(p,sent);}
  else if(rows.length===1)await open(rows[0].id);
  else {let id:string|undefined;try{id=JSON.parse(localStorage.getItem(markerKey)||'null')?.id;}catch{}if(rows.some(p=>p.id===id))await open(id!);else{setChoices(rows);setPaused(true);setStatus('You have more than one saved library. Choose which one to open. Your work on this device is kept.');}}
 }
 useEffect(()=>{alive.current=true;void run(connect);return()=>{alive.current=false;};},[client]);
 // The deadline follows the last successful server write, including after a reload.
 // The first edit starts a five-minute window. Continuous typing never resets it.
 // Hiding or closing a tab flushes IndexedDB only (in BooksStudio).
 const sync=useRef(()=>{});
 sync.current=()=>{
  if(current&&!paused&&!lock.current&&changed)void run(()=>upload(current));
 };
 const deadline=useRef(0);
 useEffect(()=>{
  if(!current||paused||busy||!changed){if(!changed)deadline.current=0;return;}
  const now=Date.now();
  const last=Date.parse(current.updated_at)||0;
  // Persist the deadline so a writer making several short visits still syncs.
  const key=markerKey+':due:'+current.id;
  if(!deadline.current){
   deadline.current=now+CLOUD_SAVE_GAP;
   try{
    const saved=JSON.parse(localStorage.getItem(key)||'null');
    if(saved?.version===current.version&&Number.isFinite(saved.due)){
     deadline.current=Math.min(deadline.current,saved.due);
     forceRecovery.current=forceRecovery.current||saved.protect===true;
    }
    localStorage.setItem(key,JSON.stringify({version:current.version,due:deadline.current,protect:forceRecovery.current}));
   }catch{/* The server also checks the interval. */}
  }
  const due=Math.max(deadline.current,retryAt,Math.min(now,last)+CLOUD_SAVE_GAP);
  const timer=setTimeout(()=>{deadline.current=0;sync.current();},Math.max(0,due-now));
  return()=>clearTimeout(timer);
 },[current,paused,busy,changed,retryAt]);
 async function keepDevice(p:CloudProject){
  if(!(await askConfirm({title:'Keep this device’s copy?',message:'The copy on this device becomes the newest version in your account. The account’s older copy isn’t deleted: it stays in your account’s saved versions.',confirmLabel:'Keep this device’s copy'})))return;
  // Only supersede the version the user reviewed. A later edit must conflict again.
  forceRecovery.current=true;
  accept(p,parseLibrary(packedJSON(p.content)));
 }
 if(historyOpen&&onCloseHistory&&onRestore)return <VersionHistory client={client} project={current} close={onCloseHistory} restore={onRestore}/>;
 if(!paused)return null;
 return <div className="cloud-notice"><span role="status">{label}</span>{paused&&<button disabled={busy} onClick={()=>void run(connect)}>Try again</button>}{conflict&&<button disabled={busy} onClick={()=>void keepDevice(conflict)}>Keep this device’s copy</button>}{choices.map(p=><button disabled={busy} key={p.id} onClick={async()=>{if(await askConfirm({title:conflict?'Use the copy from your account?':`Open ${p.name}?`,message:'This replaces the draft you’re looking at. A recovery copy is kept first.',confirmLabel:'Open'}))void run(()=>open(p.id,true));}}>{conflict?'Use the account’s copy':`Open ${p.name}`}</button>)}</div>;
}
