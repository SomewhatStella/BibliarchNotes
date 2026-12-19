'use client';
import {useEffect,useRef,useState} from 'react';
import {BooksCloudClient,CloudConflict,type CloudProject} from './cloud';
import {sharedSession} from './shared-auth';
import {parseLibrary} from './model';
import {cloudOpenDecision,syncHash,type CloudBaseline} from './cloud-sync';
import {askConfirm} from './AskDialog';

/** Shortest gap between two uploads of the library to the account while someone is writing. */
export const CLOUD_SAVE_GAP=30_000;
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
export default function CloudPanel({library,userId,deviceFresh,onLoad,onStatus,onConnected,onLibraryReady}:{library:any;userId:string;deviceFresh:boolean;onLoad:(library:any)=>void;onStatus:(status:string)=>void;onConnected?:()=>void;onLibraryReady?:(ready:boolean)=>void}){
 const [client]=useState(()=>new BooksCloudClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{ownerId:userId,sessionProvider:sharedSession}));
 const [current,setCurrent]=useState<CloudProject|null>(null),[baseline,setBaseline]=useState(''),[status,setStatus]=useState('Opening your library…');
 const [paused,setPaused]=useState(false),[busy,setBusy]=useState(false),[choices,setChoices]=useState<CloudProject[]>([]),[conflict,setConflict]=useState<CloudProject|null>(null);
 const live=useRef(library),loader=useRef(onLoad),alive=useRef(false),lock=useRef(false);live.current=library;loader.current=onLoad;
 const markerKey=`bibliarch-books-sync:${userId}`;
 // "New device" only ever means: this device still holds the untouched starter library it opened with,
 // and only until the first successful connect. A later Try again must never pull the account copy
 // over anything written here.
 const freshText=useRef<string|null>(deviceFresh?JSON.stringify(library):null);
 const connected=useRef(onConnected);connected.current=onConnected;
 // Comparing the whole library as text is expensive on big books, so it happens once
 // per pause in typing (inside the save timer), never on every keystroke.
 const checked=useRef<any>(null);const [pending,setPending]=useState(false);
 const changed=!!current&&(library!==checked.current||pending);
 const label=paused?status:changed?(busy?'Saving…':'Unsaved changes'):status;
 // The masthead gets a short word; the full explanation appears once, in the notice below.
 const short=paused?(choices.length?'Needs your choice':'Not saved to your account'):label;
 useEffect(()=>onStatus(short),[short,onStatus]);
 // A fresh device initially has a placeholder library. Don't offer those
 // books as cover destinations or interrupt an unresolved library choice.
 const ready=paused?!choices.length&&!deviceFresh:!!current;
 useEffect(()=>onLibraryReady?.(ready),[ready,onLibraryReady]);
 // Only a fingerprint of what was synced is kept (not a full copy), so this can't fill the browser's storage.
 function remember(p:CloudProject,snapshot:string){try{localStorage.setItem(markerKey,JSON.stringify({id:p.id,version:p.version,hash:syncHash(snapshot)}));}catch{/* Missing baseline pauses reconciliation next time, never overwrites. */}}
 /** `sent` is the library object whose copy is now in the account. Edits made after it was taken stay "unsaved" and are uploaded next. */
 function accept(p:CloudProject,snapshot:string,sent:any){checked.current=sent;setPending(false);setCurrent(p);setBaseline(snapshot);remember(p,snapshot);setPaused(false);setChoices([]);setConflict(null);setStatus('All changes saved');freshText.current=null;connected.current?.();}
 async function upload(p:CloudProject){const sent=live.current,snapshot=structuredClone(sent),saved=await client.saveProject(p.id,p.version,snapshot);if(alive.current)accept(saved,JSON.stringify(snapshot),sent);}
 async function run(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);try{await fn();}catch(e){if(alive.current){setPaused(true);setStatus(saveTrouble(e));}}finally{lock.current=false;if(alive.current)setBusy(false);}}
 async function open(id:string,explicit=false){
  const before=JSON.stringify(live.current),p=await client.loadProject(id);if(!alive.current)return;
  const shown=live.current,validated=parseLibrary(JSON.stringify(p.content)),remote=JSON.stringify(validated),local=JSON.stringify(shown);
  let marker:(CloudBaseline&{id:string})|null=null;try{marker=JSON.parse(localStorage.getItem(markerKey)||'null');}catch{}
  const fresh=freshText.current!==null&&local===freshText.current;
  const decision=explicit&&before===local?'load':cloudOpenDecision(fresh,before===local,local,remote,marker?.id===id?marker:null,p.version);
  if(decision==='conflict') {setChoices([p]);setConflict(p);setPaused(true);setStatus('The copy on this device is different from the one saved in your account. Nothing has been replaced. Download a backup first, then choose which copy to keep.');return;}
  // The account still has the version this device last synced, so the edits here are simply newer: upload them.
  if(decision==='save'){await upload(p);return;}
  if(local===remote){accept(p,remote,shown);return;}
  // If retaining recovery fails, do not replace even an explicitly selected draft.
  localStorage.setItem(`bibliarch-books-recovery:${userId}:${Date.now()}`,local);
  loader.current(validated);
  accept(p,remote,validated);
 }
 async function connect(){
  const rows=await client.listProjects();if(!alive.current)return;
  if(rows.length===0){const sent=live.current,snapshot=structuredClone(sent);const p=await client.createProject('My Bibliarch library',snapshot);if(alive.current)accept(p,JSON.stringify(snapshot),sent);}
  else if(rows.length===1)await open(rows[0].id);
  else {let id:string|undefined;try{id=JSON.parse(localStorage.getItem(markerKey)||'null')?.id;}catch{}if(rows.some(p=>p.id===id))await open(id!);else{setChoices(rows);setPaused(true);setStatus('You have more than one saved library. Choose which one to open. Your work on this device is kept.');}}
 }
 useEffect(()=>{alive.current=true;void run(connect);return()=>{alive.current=false;};},[client]);
 // Every upload stores a full copy of the library (pictures included) as a new saved version, so
 // while someone writes, the account copy is updated at most every 30 seconds, not after every
 // one-second pause (one writer made 927 uploads, 600 MB, in a day). The work is already saved on
 // this device the moment typing pauses; leaving or switching tabs uploads straight away.
 const lastUpload=useRef(0);
 const sync=useRef(()=>{});
 sync.current=()=>{
  if(!current||paused||busy||!changed)return;
  const seen=live.current;
  if(JSON.stringify(seen)===baseline){checked.current=seen;setPending(false);return;}
  setPending(true);lastUpload.current=Date.now();
  void run(()=>upload(current));
 };
 useEffect(()=>{if(!current||paused||busy||!changed)return;
  const wait=Math.max(1000,CLOUD_SAVE_GAP-(Date.now()-lastUpload.current));
  const timer=setTimeout(()=>sync.current(),wait);return()=>clearTimeout(timer);},[library,current,paused,busy,changed,baseline]);
 useEffect(()=>{const away=()=>{if(document.visibilityState==='hidden')sync.current();};
  document.addEventListener('visibilitychange',away);window.addEventListener('pagehide',away);
  return()=>{document.removeEventListener('visibilitychange',away);window.removeEventListener('pagehide',away);};},[]);
 // No leave-page warning for the account copy: the work is always saved on this device first, and the
 // account copy catches up on the next visit. (The device save has its own warning for real failures.)
 /** Conflict choice: upload this device's copy as the account's newest version. The account's
  * older copy is not deleted: every saved version stays in the account's version history. */
 async function keepDevice(p:CloudProject){
  if(!(await askConfirm({title:'Keep this device’s copy?',message:'The copy on this device becomes the newest version in your account. The account’s older copy isn’t deleted: it stays in your account’s saved versions.',confirmLabel:'Keep this device’s copy'})))return;
  void run(async()=>{
   // Save on top of the account's current version (it may have moved on since the choice appeared).
   const rows=await client.listProjects();if(!alive.current)return;
   const row=rows.find(r=>r.id===p.id);if(!row)throw Error('That library is no longer in your account.');
   await upload(row);
  });
 }
 if(!paused)return null;
 return <div className="cloud-notice"><span role="status">{label}</span>{paused&&<button disabled={busy} onClick={()=>void run(connect)}>Try again</button>}{conflict&&<button disabled={busy} onClick={()=>void keepDevice(conflict)}>Keep this device’s copy</button>}{choices.map(p=><button disabled={busy} key={p.id} onClick={async()=>{if(await askConfirm({title:conflict?'Use the copy from your account?':`Open ${p.name}?`,message:'This replaces the draft you’re looking at. A recovery copy is kept first.',confirmLabel:'Open'}))void run(()=>open(p.id,true));}}>{conflict?'Use the account’s copy':`Open ${p.name}`}</button>)}</div>;
}
