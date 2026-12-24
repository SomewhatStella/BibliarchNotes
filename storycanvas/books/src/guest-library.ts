import {newBook,parseLibrary,uid,type Book,type Library} from './model';
import {syncHash} from './cloud-sync';
import {packedJSON,shareClone} from './packed-json';
import {CloudConflict,type CloudProject} from './cloud';

/**
 * Writing without an account ("guest mode"). The guest's library lives only in this browser, in its
 * own device store (never the per-account stores and never the old pre-account store). When the guest
 * signs up or logs in, their books are ADDED to the account's library: the account's own books are never
 * replaced or removed, and the guest copy on this device is left exactly as it was.
 */
export const GUEST_OWNER='guest';
/** Set once this browser has used guest mode, so signed-in visits only look for guest books when there can be some. */
export const GUEST_USED_KEY='bibliarch.guest-used.v1';
/** Shared with Notes: this browser has signed in before, so the account card opens on "Log in". */
export const HAS_ACCOUNT_KEY='bibliarch.has-account.v1';
/** Per account: fingerprint of the guest books last carried into it (so they aren't added twice). */
export const guestMergedKey=(userId:string)=>`bibliarch.guest-merged.v1:${userId}`;
export const MAX_BOOKS=50;

/** Ids, dates and revisions removed: what's left is what the writer actually made. */
function shape(book:Book){
 return JSON.stringify({title:book.title,appearance:book.appearance,cover:book.cover??null,images:book.images?.length??0,fonts:book.customFonts?.length??0,
  chapters:book.chapters.map(c=>({title:c.title,folder:!!c.folder,scenes:c.scenes.map(s=>{const {id:_id,...rest}=s;return rest;})}))});
}
const starterShape=shape(newBook());
/** The starter book every new library opens with, never touched. Not worth carrying into an account. */
export function isUntouchedStarter(book:Book):boolean{
 return !book.revisions?.length&&!book.deletionRevisions?.length&&shape(book)===starterShape;
}
/** The guest books worth keeping (everything except untouched starter books). */
export function guestBooksToCarry(guest:Library|null|undefined):Book[]{
 return (guest?.books??[]).filter(b=>!isUntouchedStarter(b));
}
export function guestFingerprint(books:Book[]):string{return syncHash(JSON.stringify(books));}

function ids(library:Library):Set<string>{
 const out=new Set<string>();
 for(const b of library.books){out.add(b.id);for(const c of b.chapters){out.add(c.id);for(const s of c.scenes)out.add(s.id);}}
 return out;
}
/** Same book with fresh book/chapter/page ids, so it can sit next to the copy it came from. */
export function freshCopy(book:Book,suffix='written as a guest'):Book{
 const copy=shareClone(book);
 copy.id=uid();
 // Restoring an embedded revision later mustn't reintroduce the original book's ids.
 const replacement=new Map<string,string>();
 const fresh=(id:string)=>{
  if(!replacement.has(id))replacement.set(id,uid());
  return replacement.get(id)!;
 };
 for(const draft of [copy,...copy.revisions,...(copy.deletionRevisions??[])])
  for(const c of draft.chapters){c.id=fresh(c.id);for(const scene of c.scenes)scene.id=fresh(scene.id);}
 copy.title=`${book.title} (${suffix})`.slice(0,300);
 return copy;
}

export type GuestMerge={library:Library;added:Book[];alreadyThere:Book[];noRoom:Book[]};
/**
 * The account's library with the guest's books added after the account's own books.
 * - Every book the account already has is kept as it is, in the same order.
 * - A guest book that is already in the account unchanged (same id, same content) is not added twice.
 * - A guest book whose id is already used by something different is added as a copy with new ids.
 * - The account can hold at most 50 books; guest books past that are left out (and stay on the device).
 */
export function mergeGuestLibrary(account:Library|null|undefined,guest:Library|null|undefined):GuestMerge{
 const base:Library=account?shareClone(account):{version:1,books:[],activeBook:'',activeScene:''};
 const taken=ids(base),added:Book[]=[],alreadyThere:Book[]=[],noRoom:Book[]=[];
 for(const book of guestBooksToCarry(guest)){
  const same=base.books.find(b=>b.id===book.id);
  if(same&&packedJSON(same)===packedJSON(book)){alreadyThere.push(book);continue;}
  if(base.books.length>=MAX_BOOKS){noRoom.push(book);continue;}
  const clash=taken.has(book.id)||book.chapters.some(c=>taken.has(c.id)||c.scenes.some(s=>taken.has(s.id)));
  const next=clash?freshCopy(book):shareClone(book);
  taken.add(next.id);for(const c of next.chapters){taken.add(c.id);for(const s of c.scenes)taken.add(s.id);}
  base.books.push(next);added.push(next);
 }
 // An empty account opens on the first book the guest wrote; otherwise the account keeps its place.
 if(!base.books.some(b=>b.id===base.activeBook)&&base.books.length){const b=base.books[0];base.activeBook=b.id;base.activeScene=b.chapters[0].scenes[0].id;}
 return {library:base,added,alreadyThere,noRoom};
}

/** The parts of the Books cloud client the carry-over needs (lets tests use a fake). */
export interface GuestCarryCloud{
 listProjects():Promise<CloudProject[]>;
 loadProject(id:string):Promise<CloudProject>;
 createProject(name:string,content:any):Promise<CloudProject>;
 saveProject(id:string,version:number,content:any):Promise<CloudProject>;
}
export type GuestCarryResult={added:number;noRoom:number};
/**
 * Adds the guest's books (read from this device) to the signed-in account's library in the cloud.
 * Returns null when there was nothing to carry. Throws (changing nothing) when the account can't be
 * reached; the guest books stay on this device and the next sign-in tries again.
 */
export async function carryGuestBooks({userId,cloud,readGuest,storage}:{userId:string;cloud:GuestCarryCloud;readGuest:()=>Promise<string>;storage:Pick<Storage,'getItem'|'setItem'>}):Promise<GuestCarryResult|null>{
 const raw=await readGuest();if(!raw)return null;
 const guest=parseLibrary(raw),books=guestBooksToCarry(guest);if(!books.length)return null;
 const fingerprint=guestFingerprint(books),markerKey=guestMergedKey(userId);
 let seen:string|null=null;try{seen=storage.getItem(markerKey);}catch{}
 if(seen===fingerprint)return null;
 let result:GuestMerge|null=null;
 const rows=await cloud.listProjects();
 if(!rows.length){
  result=mergeGuestLibrary(null,guest);
  await cloud.createProject('My Bibliarch library',parseLibrary(packedJSON(result.library)));
 }else{
  // The library this device last synced, else the most recently changed one (the list is newest first).
  let synced:string|undefined;try{synced=JSON.parse(storage.getItem(`bibliarch-books-sync:${userId}`)||'null')?.id;}catch{}
  const target=rows.find(r=>r.id===synced)??rows[0];
  for(let attempt=0;;attempt++){
   const project=await cloud.loadProject(target.id);
   const account=parseLibrary(packedJSON(project.content));
   result=mergeGuestLibrary(account,guest);
   if(!result.added.length)break;
   // Validated before sending: a library the app can't open again is never written.
   try{await cloud.saveProject(project.id,project.version,parseLibrary(packedJSON(result.library)));break;}
   catch(e){if(e instanceof CloudConflict&&attempt<2)continue;throw e;}
  }
 }
 // Remembered only when every guest book is now in the account; otherwise try again next time.
 if(!result!.noRoom.length){try{storage.setItem(markerKey,fingerprint);}catch{}}
 return {added:result!.added.length,noRoom:result!.noRoom.length};
}
