'use client';
import {useEffect,useRef,useState} from 'react';
import type {BooksCloudClient,CloudProject,HistoryRow} from './cloud';
import {parseLibrary,type Book,type Library} from './model';
import {packedJSON} from './packed-json';
import {documentText} from './review';

type Props={
 client:BooksCloudClient;
 project:CloudProject|null;
 close:()=>void;
 restore:(book:Book)=>void;
};
const date=(at:string)=>new Date(at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});

export default function VersionHistory({client,project,close,restore}:Props){
 const dialog=useRef<HTMLDialogElement>(null);
 const [rows,setRows]=useState<HistoryRow[]>([]);
 const [more,setMore]=useState(false);
 const [busy,setBusy]=useState(true);
 const [error,setError]=useState('');
 const [preview,setPreview]=useState<{row:HistoryRow;library:Library}|null>(null);
 const [index,setIndex]=useState(0);
 const id=project?.id;
 const book=preview?.library.books[index];
 function append(page:HistoryRow[],reset=false){
  setRows(old=>[...(reset?[]:old),...page.slice(0,20)]);
  setMore(page.length>20);
 }
 useEffect(()=>{
  const el=dialog.current!;
  el.showModal();
  return ()=>el.close();
 },[]);
 useEffect(()=>{
  if(!id){
   setBusy(false);
   setError('Connect to your account to open version history.');
   return;
  }
  setError('');setBusy(true);
  let cancelled=false;
  client.versionPage(id).then(page=>{if(!cancelled)append(page,true);})
   .catch(()=>{if(!cancelled)setError('Couldn’t load your history. Close and reopen to try again.');})
   .finally(()=>{if(!cancelled)setBusy(false);});
  return ()=>{cancelled=true;};
 },[id,client]);
 async function load(row?:HistoryRow){
  if(!id||busy)return;
  setBusy(true);setError('');
  try{
   if(row){
    const library=parseLibrary(packedJSON(await client.versionContent(id,row.version)));
    setIndex(Math.max(0,library.books.findIndex(b=>b.id===project?.content.activeBook)));
    setPreview({row,library});
   }else append(await client.versionPage(id,rows.at(-1)?.version));
  }catch{setError('Couldn’t open this version. Your books are unchanged.');}
  finally{setBusy(false);}
 }
 return <dialog className="book-history" aria-labelledby="history-heading" ref={dialog} onCancel={close}>
  <header><h2 id="history-heading">Version history</h2><button onClick={close}>Close</button></header>
  {error&&<p role="alert">{error}</p>}
  {busy&&<p role="status">Opening saved versions…</p>}
  {preview?<section>
    <button onClick={()=>setPreview(null)}>← All versions</button>
    <p>{date(preview.row.created_at)}</p>
    {book?<>
     <label>Book <select value={index} onChange={e=>setIndex(Number(e.target.value))}>
      {preview.library.books.map((b,i)=><option key={b.id} value={i}>{b.title||'Untitled'}</option>)}
     </select></label>
     <article key={book.id} tabIndex={0} aria-label="Manuscript preview">
      {book.chapters.map(c=><section key={c.id}><h3>{c.title}</h3>{c.scenes.map(s=><p key={s.id}>{documentText(s.content)}</p>)}</section>)}
     </article>
     <p>Your current books will stay as they are.</p>
     <button onClick={()=>{try{restore(book);close();}catch(e){setError((e as Error).message);}}}>Restore as a new book</button>
    </>:<p>This version contains no books.</p>}
  </section>:<>
    <p>Major edits, manual saves and daily checkpoints appear here after sync. Small edits still sync every five minutes while you work.</p>
    {rows.map(r=><button className="history-entry" key={r.version} disabled={busy} onClick={()=>void load(r)}>
      <span>{r.reason||'Saved version'}<small>{date(r.created_at)} · v{r.version}</small></span> Preview →
    </button>)}
    {!busy&&!error&&!rows.length&&<p>No saved versions yet.</p>}
    {more&&<button disabled={busy} onClick={()=>void load()}>Show older versions</button>}
  </>}
 </dialog>;
}
