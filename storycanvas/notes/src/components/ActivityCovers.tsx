'use client';
// Shared by the two separately bundled apps. Keep books/src/ActivityCovers.tsx
// and notes/src/components/ActivityCovers.tsx identical.
import {useEffect, useRef, useState} from 'react';

type Entry = {type:string;id:string; updatedAt:number; title:string; thumbBlobId:string; imageBlobId:string; deletedAt?:number; project?:{format?:string}};
type Photo = {title:string; blob:Blob};
type PickFields = Pick<Entry,'id'|'title'|'imageBlobId'|'updatedAt'>;
type Thumb = PickFields & {src:string; blob:Blob};

// Read the active account's committed pictures, without creating a second
// database, opening a write transaction, or querying other accounts.
async function read<T>(owner:string, get:(db:IDBDatabase)=>Promise<T>):Promise<T>{
  const name=owner==='local-preview'?'bibliarch-oc-studio':'bibliarch-oc-studio:account:'+owner;
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(name);
    request.onupgradeneeded=()=>{request.transaction!.abort();reject(Error('empty'));};
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(Error('busy'));
    request.onsuccess=()=>{
      const db=request.result;
      try{
        get(db).then(resolve,reject);
      }catch(error){reject(error);}
      finally{db.close();}
    };
  });
}
function asBlob(row:{blob?:Blob;data?:ArrayBuffer;type?:string}){
  const blob=row?.blob??(row?.data&&new Blob([row.data],{type:row.type}));
  if(!blob || !/^image\/(jpeg|webp|png)$/.test(blob.type))throw Error('missing');
  return blob;
}

function result<T>(request:IDBRequest<T>){
  return new Promise<T>((resolve,reject)=>{
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}

// A saved project may contain a large source photo. Keep only thumbnail data
// while walking the index, and fetch the finished book image only on selection.
function thumbnails(db:IDBDatabase,board:boolean){
  return new Promise<Array<PickFields & {blob:Blob}>>((resolve,reject)=>{
    const tx=db.transaction(['items','blobs']);
    const cursor=tx.objectStore('items').index('type').openCursor('cover');
    const pictures:Array<PickFields & {blob:Blob}>=[];
    tx.onabort=()=>reject(tx.error);
    tx.oncomplete=()=>resolve(pictures.sort((a,b)=>b.updatedAt-a.updatedAt));
    cursor.onsuccess=()=>{
      const row=cursor.result;
      if(!row)return;
      const entry:Entry=row.value;
      if(!entry.deletedAt && entry.project && (entry.project.format==='board')===board){
        const {id,title,updatedAt,imageBlobId}=entry;
        const image=tx.objectStore('blobs').get(entry.thumbBlobId);
        image.onsuccess=()=>{
          try{pictures.push({id,title,updatedAt,imageBlobId,blob:asBlob(image.result)});}
          catch{/* A cover may still be syncing. Keep the other choices usable. */}
        };
      }
      row.continue();
    };
  });
}

export default function ActivityCovers({owner,board=false,onPick,target}:{target:string;owner:string;board?:boolean;onPick:(photo:Photo)=>Promise<void>}){
  const [open,show]=useState(board);
  const [entries,list]=useState<Thumb[]>();
  const [error,fail]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    if(!open)return;
    let generation=0;
    const urls:string[]=[];
    function load(){
      const current=++generation;
      urls.splice(0).forEach(url=>URL.revokeObjectURL(url));
      list(undefined);fail('');
      read(owner,db=>thumbnails(db,board)).then(covers=>{
        if(current!==generation)return;
        list(covers.map(c=>{
          const src=URL.createObjectURL(c.blob);urls.push(src);
          return {...c,src};
        }));
      }).catch(e=>{
        if(current!==generation)return;
        list([]);
        if(e?.message!=='empty')fail('Couldn’t load your designs. Open Activities to sync and try again.');
      });
    }
    load();
    window.addEventListener('focus',load);
    return ()=>{
      generation++;
      window.removeEventListener('focus',load);
      urls.forEach(url=>URL.revokeObjectURL(url));
    };
  },[board,owner,open]);
  async function choose(item:Thumb){
    setBusy(true);fail('');
    try{
      const blob=board?item.blob:asBlob(await read(owner,db=>result(db.transaction('blobs').objectStore('blobs').get(item.imageBlobId))));
      await onPick({title:item.title,blob});
      show(false);
    }catch(e){fail(e instanceof Error&&e.message!=='missing'?e.message:'Couldn’t load this cover. Open Activities and try again.');}
    finally{setBusy(false);}
  }
  return <div style={{width:'100%',fontSize:14}}>
    {!board&&<button type="button" className="link-button" aria-expanded={open} onClick={()=>show(!open)} disabled={busy}>{open?'Close covers':'Activities covers'}</button>}
    {open&&<div style={{padding:'12px 0',display:'grid',gap:10}}>
      <a style={{color:'var(--ui-accent)',textDecoration:'underline'}} href={'/oc-studio/index.html#/studio/covers?'+(board?'format=board&':'')+'target='+encodeURIComponent(target)}>Make a new cover ↗</a>
      {error&&<p role="alert">{error}</p>}
      {!entries?<p role="status">Looking for covers…</p>:!entries.length&&!error?<p>Save a {board?'Notes board':'book'} design in Activities. If it’s on another device, open Activities here to sync first.</p>:
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax('+ (board?'106':'82')+'px,1fr))',gap:10,maxHeight:315,overflowY:'auto'}}>
          {entries.map(c=><button key={c.id} type="button" disabled={busy} aria-label={'Apply '+c.title} onClick={()=>choose(c)}
            style={{minWidth:0,background:'none',color:'inherit',border:0,padding:2,cursor:'pointer',fontSize:13,overflowWrap:'anywhere'}}>
            <img width={150} src={c.src} alt="" style={{width:'100%',display:'block',borderRadius:6,marginBottom:5}}/>{c.title}
          </button>)}
        </div>}
      {busy&&<span role="status">Applying cover…</span>}
    </div>}
  </div>;
}

type Destination={id:string;title:string;covered:boolean;wrapped?:boolean};
type Incoming={id:string;updatedAt:number;target?:string;owner:string;time:number;board:boolean;token:string};
const transferKey='bibliarch.apply-cover';

// A hash alone can't start an edit. Match the short-lived, tab-local reference
// and the saved revision, then ask for explicit confirmation in this workspace.
export function ApplyActivityCover({owner,board=false,choices,onApply}:{
  owner:string;board?:boolean;choices:Destination[];
  onApply:(id:string,photo:Photo)=>Promise<void>
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [incoming,setIncoming]=useState<Incoming>();
  const [photo,setPhoto]=useState<Photo & {url:string}>();
  const [selected,select]=useState<string>();
  const [error,fail]=useState('');
  const [busy,setBusy]=useState(false);
  const [done,finish]=useState('');
  const kind=board?'board':'book';
  useEffect(()=>{
    const token=location.hash.match(/^#apply-cover=([a-f0-9-]+)$/i)?.[1];
    if(!token)return;
    let live=true,url='';
    async function load(){
      const request:Incoming=JSON.parse(sessionStorage.getItem(transferKey)||'null');
      if(!request||request.token!==token||request.owner!==owner||request.board!==board||
        !Number.isFinite(request.time)||Math.abs(Date.now()-request.time)>900000)throw Error();
      setIncoming(request);
      const entry:Entry=await read(owner,db=>result(db.transaction('items').objectStore('items').get(request.id)));
      if(!entry||entry.deletedAt||entry.updatedAt!==request.updatedAt||!entry.project||
        (entry.project.format==='board')!==board||entry.type!=='cover')throw Error();
      const id=board?entry.thumbBlobId:entry.imageBlobId;
      const blob=asBlob(await read(owner,db=>result(db.transaction('blobs').objectStore('blobs').get(id))));
      if(!live)return;
      url=URL.createObjectURL(blob);
      setPhoto({blob,title:entry.title,url});
    }
    void load().catch(()=>{if(live)fail('This cover is unavailable or has changed. Open the saved design in Activities and try again.');});
    return ()=>{live=false;if(url)URL.revokeObjectURL(url);};
  },[owner,board]);
  useEffect(()=>{
    const el=dialog.current;
    if(el&&!el.open)el.showModal();
  },[incoming,error]);
  if(!incoming&&!error)return null;
  const initial=incoming?.target??(choices.length===1?choices[0]?.id:'');
  const choice=choices.find(c=>c.id===(selected??initial));
  const back=incoming?'/oc-studio/index.html#/studio/covers?item='+encodeURIComponent(incoming.id)+(board?'&format=board':'')+
    (choice?'&target='+encodeURIComponent(choice.id):''):undefined;
  function clear(){
    try{
      const pending=JSON.parse(sessionStorage.getItem(transferKey)||'null');
      if(pending?.token===incoming?.token)sessionStorage.removeItem(transferKey);
    }catch{/* An expired reference has no effect without the hash. */}
    history.replaceState(history.state,'',location.pathname+location.search);
  }
  function close(){
    if(busy)return;
    clear();setIncoming(undefined);fail('');setPhoto(undefined);
    if(photo)URL.revokeObjectURL(photo.url);
  }
  async function apply(){
    if(!choice||!photo||busy||done)return;
    setBusy(true);fail('');
    try{
      await onApply(choice.id,photo);
      clear();finish(choice.title);
    }catch(e){fail(e instanceof Error?e.message:'Couldn’t apply the cover. Try again.');}
    finally{setBusy(false);}
  }
  return <dialog ref={dialog} aria-label={'Apply to '+kind} onCancel={e=>{e.preventDefault();close();}}
    style={{margin:'auto',borderRadius:20,border:'1px solid var(--ui-line,#e0d9c7)',padding:0,background:'var(--ui-raised,#fff)',color:'var(--ui-ink,#292419)',width:'min(420px,94vw)',maxHeight:'92dvh',overflow:'auto',boxShadow:'0 16px 55px #0c183234'}}>
    <form onSubmit={e=>{e.preventDefault();void apply();}} style={{padding:22,display:'grid',gap:15,fontSize:14}}>
      <h2 style={{font:'26px Georgia,serif',margin:0}}>{done?'Cover applied':'Apply to '+kind}</h2>
      {photo&&<div style={{display:'grid',justifyItems:'center',padding:14,background:'var(--ui-workspace,#f1eee6)',borderRadius:12}}>
        <img alt={photo.title} src={photo.url} style={{maxHeight:'31dvh',maxWidth:'100%',borderRadius:board?9:3,boxShadow:'0 4px 14px #0002'}}/>
      </div>}
      {done?<p role="status" style={{overflowWrap:'anywhere'}}>“{done}” now has your new {board?'board':'front'} cover.</p>:photo&&(
        choices.length?<><label style={{display:'grid',gap:6}}>Choose a {kind}
          <select style={{width:'100%',padding:10,border:'1px solid var(--ui-line,#ded6c4)',borderRadius:9,color:'inherit',background:'var(--ui-field,#fff)',fontSize:16}}
            disabled={busy} value={choice?.id??''} onChange={e=>{select(e.target.value);fail('');}}>
            <option value="" disabled>Select a {kind}</option>
            {choices.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
        </label>
        <p>{choice?.covered?'This replaces the current cover. ':''}{board?'Your notes and board layout stay the same.':choice?.wrapped?'This removes the wraparound background from the spine and back. The original picture stays in your library.':'Only the front changes. Your manuscript, spine and back cover stay the same.'}</p></>:
        <p>Create a {kind} first. Your design is saved in Activities and will be available under {board?'Change cover':'Cover & spine → Activities covers'}.</p>
      )}
      {error&&<p role="alert">{error}</p>}
      <div style={{display:'flex',alignItems:'center',gap:12,justifyContent:'flex-end'}}>
        {back&&photo&&!busy&&<a href={back} onClick={clear} style={{marginRight:'auto',color:'var(--ui-accent,#2955a6)'}}>Back to design</a>}
        <button type="button" disabled={busy} onClick={close} style={{background:'transparent',border:0,color:'inherit',cursor:'pointer'}}>{done?'Done':'Cancel'}</button>
        {!done&&photo&&choices.length>0&&<button type="submit" disabled={busy||!choice}
          style={{color:'#fff',background:'#2e5aac',border:0,borderRadius:10,padding:'10px 15px',opacity:choice?1:.55,cursor:'pointer'}}>{busy?'Applying…':'Apply cover'}</button>}
      </div>
    </form>
  </dialog>;
}
