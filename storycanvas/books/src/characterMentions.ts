import type {Book, Scene} from './model';
import {documentText} from './review';
import {isIllustration} from './artwork';

// Only references and the writer's chosen spellings travel with a book.
// Always resolve the actual card with the current Notes session.
export type CastLink = {storyId:string; nodeId:string; aliases:string[]};
export type Person = {storyId:string; nodeId:string; name:string; portrait?:string; notes:string[]};
export const keyOf = (ref:Pick<CastLink,'storyId'|'nodeId'>) => JSON.stringify([ref.storyId,ref.nodeId]);
export const profileQuery = (p:Person) => new URLSearchParams({story:p.storyId,character:p.nodeId}).toString();
export const notesUrl = (p:Person) => '/notes/story/'+encodeURIComponent(p.storyId)+'?character='+encodeURIComponent(p.nodeId);
export const activitiesUrl = (p:Person) => '/oc-studio/index.html#/connect?'+profileQuery(p);

type Card = {id:string;type?:string;text?:string;title?:string;content?:string;refNodeId?:string;linkedCanvasId?:string;profileImageUrl?:string;imageUrl?:string;tableData?:Record<string,string>[]};
type Board = {canvas_type:string;nodes:Card[]};
function plain(value?:string){
  return typeof value==='string' ? value.replace(/<br\s*\/?>/gi,'\n').replace(/<\/?(?:p|div|strong|em|span|b|i)\b[^>]*>/gi,'').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').trim() : '';
}
// Blank Notes profile boards contain these writing prompts by default.
const prompts=new Set([
  'What is their history and past?', 'Who are they at the start?', 'Who have they become?',
  'What themes do they represent?', 'What drives this character?', 'What are their moral principles?'
]);
export function peopleFromBoards(storyId:string, boards:Board[]):Person[] {
  const byId=new Map(boards.map(b=>[b.canvas_type,Array.isArray(b.nodes)?b.nodes:[]]));
  const people=new Map<string,Person>();
  for(const nodes of byId.values()) for(const card of nodes){
    if(card?.type!=='character'||card.refNodeId||!card.id)continue;
    const inner=byId.get(card.linkedCanvasId||'character-canvas-'+card.id)||[];
    const notes=[plain(card.content)];
    for(const n of inner){
      if(!n)continue;
      if(n.type==='table'&&Array.isArray(n.tableData)){
        for(const row of n.tableData){
          if(!row||typeof row!=='object')continue;
          // Postgres JSON can reorder keys. Read numbered columns in display order.
          const [title,...values]=Object.keys(row).sort((a,b)=>a.localeCompare(b,'en',{numeric:true})).map(k=>plain(row[k]));
          if(values.some(Boolean)) notes.push([title,values.filter(Boolean).join(' · ')].filter(Boolean).join(' — '));
        }
      }else if(['text','compact-text','sticky','note','sticky-note'].includes(n.type||'')){
        const content=plain(n.content);
        if(!prompts.has(content))notes.push([plain(n.title||n.text),content].filter(Boolean).join('\n'));
      }
    }
    const image=card.profileImageUrl||inner.find(n=>n?.type==='image'&&n.imageUrl)?.imageUrl;
    const portrait=typeof image!=='string'||!image ? undefined : /^https:\/\//i.test(image) ? image :
      !image.includes(':') ? process.env.NEXT_PUBLIC_SUPABASE_URL+'/storage/v1/object/public/story-images/'+image : undefined;
    const name=plain(card.text);
    if(name)people.set(card.id,{storyId,nodeId:card.id,name,portrait,notes:notes.filter(Boolean)});
  }
  return [...people.values()].sort((a,b)=>a.name.localeCompare(b.name));
}

export type NameMatch={start:number;end:number;keys:string[]};
export function nameMatcher(entries:{key:string;names:string[]}[]) {
  const keys=new Map<string,Set<string>>();
  const fold=(s:string)=>s.replace(/\s+/g,' ').toLowerCase();
  for(const {key,names} of entries)for(const name of names){
    const term=fold(name.trim());
    if(!term)continue;
    if(!keys.has(term))keys.set(term,new Set());
    keys.get(term)!.add(key);
  }
  // JS string offsets and DOM Range offsets are both UTF-16. Prefer full names
  // over overlapping nicknames, and keep all candidates for ambiguous names.
  const pattern=[...keys.keys()].sort((a,b)=>b.length-a.length)
    .map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replaceAll(' ','[ \\t\\u00a0]+')).join('|');
  const re=pattern?new RegExp('(?<![\\p{L}\\p{M}\\p{N}_])(?:'+pattern+')(?![\\p{L}\\p{M}\\p{N}_])','giu'):null;
  return (text:string)=>{
    const matches:NameMatch[]=[];
    if(re)for(const m of text.matchAll(re)){
      const ids=keys.get(fold(m[0]));
      if(ids)matches.push({start:m.index!,end:m.index!+m[0].length,keys:[...ids]});
    }
    return matches;
  };
}
export function sceneText(scene:Scene){
  if(scene.template==='comic')return scene.comic?.panels.flatMap(p=>p.bubbles?.map(b=>b.text)||[]).join('\n\n')||'';
  return isIllustration(scene.template)?scene.overlay?.text||'':documentText(scene.content);
}
export function mentions(book:Book,match:ReturnType<typeof nameMatcher>,key:string){
  return book.chapters.flatMap(chapter=>chapter.scenes.flatMap(scene=>{
    const text=sceneText(scene);
    return match(text).filter(hit=>hit.keys.includes(key)).map(({start,end},index)=>({
      scene:scene.id,index,label:scene.title||chapter.title,
      before:(start>42?'…':'')+text.slice(Math.max(0,start-42),start),
      word:text.slice(start,end),after:text.slice(end,end+52)+(end+52<text.length?'…':'')
    }));
  }));
}
