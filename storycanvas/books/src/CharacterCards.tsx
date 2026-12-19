'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {openBookQuotes} from './quoteSource';
import {sharedAuth} from './shared-auth';
import type {Book} from './model';
import {activitiesUrl,keyOf,mentions,nameMatcher,notesUrl,peopleFromBoards,type CastLink,type Person} from './characterMentions';
import {useMentionHighlights,type Jump} from './mentionHighlights';
import '../app/characters.css';

type Props={
  owner:string; books:Book[]; active?:Book; writing:boolean; guest:boolean; open:boolean;
  setOpen:(visible:boolean)=>void;
  save:(book:Book,links:CastLink[])=>void;
  go:(book:Book,scene:string)=>void;
};
type Story={id:string; title:string};
type Source={people:Person[]; failed?:boolean};
const empty:CastLink[]=[];
function matcher(links:CastLink[],people:Map<string,Person>){
  return nameMatcher(links.flatMap(link=>{
    const key=keyOf(link),p=people.get(key);
    return p?[{key,names:[p.name,...link.aliases]}]:[];
  }));
}

function Portrait({person}:{person:Person}){
  return <span className="cast-portrait">{person.portrait?<img referrerPolicy="no-referrer" alt="" src={person.portrait}/>:person.name.slice(0,1)}</span>;
}

function AliasField({link,change}:{link:CastLink;change:(aliases:string[])=>void}){
  const [value,set]=useState(link.aliases.join(', '));
  const aliases=Array.from(new Set(value.split(',').map(s=>s.trim()).filter(Boolean)));
  const invalid=aliases.length>20||aliases.some(s=>s.length>100);
  return <form onSubmit={e=>{e.preventDefault();if(!invalid)change(aliases);}}>
    <label>Other names in this book<input value={value} onChange={e=>set(e.target.value)} placeholder="Separate names with commas"/></label>
    {invalid?<small>Use up to 20 names of 100 characters each.</small>:JSON.stringify(aliases)!==JSON.stringify(link.aliases)&&<button className="cast-action">Save names</button>}
  </form>;
}

function BookMentions({book,person,people,save,jump,expanded}:{
  book:Book;person:Person;people:Map<string,Person>;save:Props['save'];jump:(jump:Jump)=>void;expanded:boolean;
}){
  const [limit,setLimit]=useState(30);
  const links=book.castLinks||empty,key=keyOf(person);
  const link=links.find(l=>keyOf(l)===key);
  const hits=useMemo(()=>link?mentions(book,matcher(links,people),key):[],[book,links,people,key,link]);
  if(!link)return <button className="cast-action" disabled={links.length>=500} onClick={()=>{
    const first=person.name.split(/\s+/)[0];
    save(book,[...links,{storyId:person.storyId,nodeId:person.nodeId,aliases:first!==person.name&&first.length<=100?[first]:[]}]);
  }}>＋ Link to {book.title||'Untitled book'}</button>;
  return <details open={expanded||undefined} className="cast-book">
    <summary>{book.title||'Untitled book'} · {hits.length} {hits.length===1?'mention':'mentions'}</summary>
    <AliasField link={link} change={aliases=>save(book,links.map(l=>l===link?{...l,aliases}:l))}/>
    {!hits.length&&<p>Write {person.name} in this book or add a nickname to find mentions.</p>}
    {hits.slice(0,limit).map(h=><button className="cast-hit" key={h.scene+':'+h.index} onClick={()=>jump({scene:h.scene,index:h.index,key})}>
      <small>{h.label||'Untitled section'} ↗</small>{h.before}<mark>{h.word}</mark>{h.after}
    </button>)}
    {hits.length>limit&&<button className="cast-action" onClick={()=>setLimit(n=>n+30)}>Show more mentions</button>}
    <button className="cast-remove" onClick={()=>save(book,links.filter(l=>l!==link))}>Unlink from this book</button>
  </details>;
}

export default function CharacterCards({owner,books,active,writing,guest,open,setOpen,save,go}:Props){
  const [stories,setStories]=useState<Story[]>([]);
  const [story,setStory]=useState('');
  const [search,setSearch]=useState('');
  const [sources,setSources]=useState<Record<string,Source>>({});
  const [selected,select]=useState<string[]>([]);
  const [jump,setJump]=useState<Jump|null>(null);
  const [reload,refresh]=useState(0);
  const [error,setError]=useState(false);
  const [mini,minimize]=useState(false);
  const [pos,place]=useState<{left:number;top:number}|null>(null);
  const box=useRef<HTMLElement>(null);
  const drag=useRef<{x:number;y:number}|null>(null);
  const links=active?.castLinks||empty;
  const [requested,setRequested]=useState('');
  useEffect(()=>{
    function read(){
      const params=new URLSearchParams(location.hash.slice(1));
      const storyId=params.get('mentions'),nodeId=params.get('character');
      if(!storyId||!nodeId)return;
      setRequested(storyId);select([keyOf({storyId,nodeId})]);setOpen(true);minimize(false);
      if(!guest)history.replaceState(history.state,'',location.pathname+location.search);
    }
    read();window.addEventListener('hashchange',read);
    return ()=>window.removeEventListener('hashchange',read);
  },[setOpen,guest]);
  // A card can be viewed from the library or from a different book. Resolve
  // the other names in each linked book too, so longer names still win there.
  const related=open&&selected.length===1
    ? books.flatMap(b=>b.castLinks?.some(l=>keyOf(l)===selected[0])?b.castLinks:[])
    : [];
  const ids=JSON.stringify([...new Set([...links,...related].map(l=>l.storyId).concat(story,requested).filter(Boolean))].sort());
  const needsNotes=open||ids!=='[]';
  useEffect(()=>{
    if(guest||!needsNotes)return;
    let live=true;
    const load=async()=>{
      try{
        const client=sharedAuth();
        const {data,error}=await client.from('stories').select('id,title').order('updated_at',{ascending:false});
        if(!live)return;
        if(error||!data)throw error;
        setStories(data);setError(false);
        const wanted:string[]=JSON.parse(ids);
        const rows=await Promise.all(wanted.map(async id=>{
          if(!data.some((s:Story)=>s.id===id))return [id,{people:[]}] as const;
          try{
            const result=await client.from('canvas_data').select('canvas_type,nodes').eq('story_id',id);
            if(result.error)throw result.error;
            return [id,{people:peopleFromBoards(id,result.data)}] as const;
          }catch{return [id,{people:[],failed:true}] as const;}
        }));
        if(live)setSources(Object.fromEntries(rows));
      }catch{if(live){setSources({});setError(true);}}
    };
    void load();
    return ()=>{live=false;};
  },[ids,reload,guest,needsNotes]);
  useEffect(()=>{
    const update=()=>refresh(n=>n+1);
    window.addEventListener('focus',update);
    return ()=>window.removeEventListener('focus',update);
  },[]);
  const people=useMemo(()=>new Map(Object.values(sources).flatMap(s=>s.people.map(p=>[keyOf(p),p] as const))),[sources]);
  const match=useMemo(()=>matcher(links,people),[links,people]);
  function show(keys:string[]){
    setSearch('');select(keys);minimize(false);setOpen(true);
    if(box.current)box.current.scrollTop=0;
  }
  useMentionHighlights(writing&&links.length>0,match,show,jump);
  const person=selected.length===1?people.get(selected[0]):undefined;
  const name=(id:string)=>stories.find(s=>s.id===id)?.title||'Notes';
  const missing=links.filter(l=>sources[l.storyId]&&!sources[l.storyId].failed&&!people.has(keyOf(l)));
  const list=selected.length>1?selected.map(id=>people.get(id)):story?sources[story]?.people:links.map(l=>people.get(keyOf(l)));
  const choices=list?.filter((p):p is Person=>!!p&&p.name.toLowerCase().includes(search.trim().toLowerCase()));
  function clamp(left:number,top:number){
    const rect=box.current?.getBoundingClientRect();
    place({left:Math.max(6,Math.min(innerWidth-(rect?.width||340)-6,left)),top:Math.max(6,Math.min(innerHeight-(rect?.height||300)-6,top))});
  }
  useEffect(()=>{
    if(!open||!box.current)return;
    const reposition=()=>{const r=box.current?.getBoundingClientRect();if(r&&(r.bottom>innerHeight||r.right>innerWidth))clamp(r.left,r.top);};
    const observer=new ResizeObserver(reposition);
    observer.observe(box.current);window.addEventListener('resize',reposition);
    return ()=>{observer.disconnect();window.removeEventListener('resize',reposition);};
  },[open]);
  function back(){select([]);setRequested('');setStory('');setSearch('');minimize(false);if(box.current)box.current.scrollTop=0;}
  const wasOpen=useRef(false);
  useEffect(()=>{
    if(wasOpen.current&&!open)back();
    wasOpen.current=open;
  },[open]);
  if(!open)return null;
  const pending=(JSON.parse(ids) as string[]).some(id=>!sources[id]);
  const failed=error||Object.values(sources).some(s=>s.failed);
  const ordered=active?[active,...books.filter(b=>b.id!==active.id)]:books;
  const linked=ordered.filter(b=>b.castLinks?.some(l=>keyOf(l)===selected[0]));
  const unlinked=ordered.filter(b=>!linked.includes(b));
  return createPortal(<aside ref={box} className="cast-panel" aria-label="Character cards" style={pos?{...pos,right:'auto',bottom:'auto'}:undefined}
    onKeyDown={e=>{if(e.key==='Escape')setOpen(false);}}>
    <div className="cast-bar">
      {!!selected.length&&!mini&&<button aria-label="Back to characters" onClick={back}>←</button>}
      <div title="Drag to move" onPointerDown={e=>{
        const r=box.current!.getBoundingClientRect();drag.current={x:e.clientX-r.left,y:e.clientY-r.top};
        e.currentTarget.setPointerCapture(e.pointerId);
      }} onPointerMove={e=>{if(drag.current)clamp(e.clientX-drag.current.x,e.clientY-drag.current.y);}}
      onLostPointerCapture={()=>{drag.current=null;}}>⠿　{mini&&person?person.name:'Characters'}</div>
      <button aria-label={mini?'Expand card':'Minimize card'} onClick={()=>minimize(!mini)}>{mini?'＋':'−'}</button>
      <button aria-label="Close character cards" onClick={()=>setOpen(false)}>×</button>
    </div>
    {!mini&&<div className="cast-content">
      {active&&!guest&&<div className="cast-book">
        <button className="cast-action" onClick={()=>openBookQuotes(active,people,owner)}>Find book quotes ↗</button>
        <p>Review dialogue, star lines and play Who said it? in Activities. Opens in a new tab.</p>
      </div>}
      {guest?<p><a href={'/books?mode=login'+(location.hash.startsWith('#mentions=')?location.hash:'')}>Log in</a> with your Bibliarch account to connect characters and find book quotes in Activities.</p>:<>
        {failed&&<p role="alert">Couldn’t load Notes. <button onClick={()=>refresh(n=>n+1)}>Retry</button></p>}
        {pending&&!failed&&<p role="status">Opening Notes…</p>}
        {person?<div key={keyOf(person)}>
          <div className="cast-person"><Portrait person={person}/><div><small>{name(person.storyId)}</small><strong>{person.name}</strong></div></div>
          <div className="cast-links"><a href={notesUrl(person)}>Open Notes ↗</a><a href={activitiesUrl(person)} onClick={()=>{
            try{sessionStorage.setItem('bibliarch.connect.'+owner+':'+keyOf(person),person.name);}catch{/* Name is optional. */}
          }}>Activities ↗</a></div>
          {person.notes.length?<div className="cast-notes">{person.notes.map((note,i)=><p key={i}>{note}</p>)}</div>:<p>Add details on this character’s Notes board to see them here.</p>}
          <h3>Book mentions</h3>
          {!books.length&&<p>Create a book first, then choose Characters in the writing toolbar.</p>}
          {linked.map(b=><BookMentions key={b.id} book={b} person={person} people={people} save={save}
            expanded={b===active||!active||linked.length===1} jump={target=>{go(b,target.scene);setJump(target);minimize(true);}}/>)}
          {unlinked.length>0&&<details open={linked.length===0||!!active&&unlinked.includes(active)}>
            <summary>Link a book</summary>
            {unlinked.map(b=><BookMentions key={b.id} book={b} person={person} people={people} save={save} expanded={false} jump={()=>{}}/>)}
          </details>}
        </div>:<>
          {selected.length===1&&!failed&&!pending&&<p>This character is unavailable. Check your Notes access or choose another card.</p>}
          {selected.length>1?<p>Who did you mean?</p>:<>
            <label>Choose from Notes<select value={story} onChange={e=>{setStory(e.target.value);setSearch('');select([]);}}>
              <option value="">{active?'Linked to this book ('+links.length+')':'Choose a story'}</option>
              {stories.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}
            </select></label>
            {!story&&!links.length&&<p>Choose a Notes story above, then pick a character to link. Click a highlighted name while writing to bring their card back.</p>}
            {story&&!pending&&!failed&&!list?.length&&<p>Add a named character to <a href={'/notes/story/'+encodeURIComponent(story)}>{name(story)}</a> first.</p>}
            {!stories.length&&!failed&&<a href="/notes/dashboard">Open Notes ↗</a>}
            {!!list?.length&&<input aria-label="Find character" placeholder="Find a character" value={search} onChange={e=>setSearch(e.target.value)}/>}
          </>}
          {search&&choices?.length===0&&<p>No characters match that name.</p>}
          {choices?.map(p=><button className="cast-person" key={keyOf(p)} onClick={()=>show([keyOf(p)])}>
            <Portrait person={p}/><span><strong>{p.name}</strong><small>{name(p.storyId)}{links.some(l=>keyOf(l)===keyOf(p))?' · Linked':''}</small></span>
          </button>)}
          {!selected.length&&!story&&missing.map(l=><button className="cast-remove" key={keyOf(l)} onClick={()=>active&&save(active,links.filter(x=>x!==l))}>Unlink unavailable card · {name(l.storyId)}</button>)}
        </>}
      </>}
    </div>}
  </aside>,document.body);
}
