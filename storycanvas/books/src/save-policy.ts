import type {Book, Library} from './model';
import {documentText} from './review';

export const CLOUD_SAVE_GAP = 5 * 60_000;
export const MILESTONE_WORDS = 500;
export type SavePlan = {reason?: string; words: number; protect: boolean};

// Count replacements once, even in a rewrite of exactly the same length.
// Two typos far apart mustn't count all the words between them.
export function wordDelta(before: string, after: string) {
  const counts = new Map<string, number>();
  const words = (s:string) => s.toLowerCase().match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) ?? [];
  for (const w of words(before)) counts.set(w,(counts.get(w) ?? 0)+1);
  let added=0, removed=0;
  for (const w of words(after)) {
    const left=counts.get(w);
    if (left) counts.set(w,left-1);
    else added++;
  }
  for (const n of counts.values()) removed+=n;
  return {changed:Math.max(added,removed),removed};
}

function scenes(b: Book) {
  return new Map(b.chapters.flatMap(c=>c.scenes.map(s=>[s.id,s] as const)));
}
export function savePlan(before:Library, after:Library, carried:number, lastSync:string, now=new Date()):SavePlan {
  let reason:string|undefined, words=carried, removed=0, protect=false;
  const old=new Map(before.books.map(b=>[b.id,b]));
  for(const book of after.books) {
    const prev=old.get(book.id);
    if(!prev){reason='Book added or imported';continue;}
    old.delete(book.id);
    if(prev===book)continue;
    if(book.revisions[0]?.id!==prev.revisions[0]?.id && book.revisions[0]) {
      const kind=book.revisions[0].kind;
      reason=kind==='Manual review snapshot'?'Saved manually':kind==='Before restore'?'Version restored':'Recovery copy';
      if(kind==='Before restore') protect=true;
    }
    if(JSON.stringify(prev.cover)!==JSON.stringify(book.cover)) reason??='Cover changed';
    const chapters=new Set(book.chapters.map(c=>c.id));
    if(prev.chapters.some(c=>!chapters.has(c.id))){protect=true;reason='Chapter removed';}
    else if(prev.chapters.length!==book.chapters.length) reason??='Chapter added';
    const pages=scenes(prev);
    for(const [id,s] of scenes(book)){
      const prior=pages.get(id);
      pages.delete(id);
      if(prior?.content===s.content)continue;
      const delta=wordDelta(prior?documentText(prior.content):'',documentText(s.content));
      words+=delta.changed;
      removed+=delta.removed;
    }
    if(pages.size){protect=true;reason??='Page removed';}
  }
  if(old.size){reason='Book removed';protect=true;}
  if(removed>=MILESTONE_WORDS)protect=true;
  if(words>=MILESTONE_WORDS)reason??='500+ words edited';
  if(Number.isFinite(Date.parse(lastSync))&&new Date(lastSync).toISOString().slice(0,10)<now.toISOString().slice(0,10))
    reason??='Daily checkpoint';
  return {reason,words:reason?0:words,protect};
}

// Avoid comparing every word on every keystroke. Only a large replacement
// needs a full count and an immediate copy of the pre-edit chapters.
export function largeRemoval(before:string,after:string) {
  if(before.length<2*MILESTONE_WORDS-1)return false;
  let start=0,end=0;
  while(start<before.length&&before[start]===after[start])start++;
  while(end<before.length-start&&before[before.length-1-end]===after[after.length-1-end])end++;
  if(before.length-start-end<2*MILESTONE_WORDS-1)return false;
  return wordDelta(before,after).removed>=MILESTONE_WORDS;
}
