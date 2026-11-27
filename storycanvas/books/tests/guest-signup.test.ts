import {describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {seed,newBook,emptyDoc,parseLibrary,type Library,type Book} from '../src/model';
import {CloudConflict,type CloudProject} from '../src/cloud';
import {mergeGuestLibrary,carryGuestBooks,isUntouchedStarter,guestBooksToCarry,guestMergedKey,MAX_BOOKS} from '../src/guest-library';
import {signInErrorMessage,initialAccountMode} from '../src/account-copy';
import {cleanReturnUrl} from '../src/shared-auth';

function written(title:string,text='Once upon a time there was a guest who wrote a book.'):Book{
 const b=newBook(title);b.chapters[1].scenes[0].content=emptyDoc([text]);return b;
}
function library(...books:Book[]):Library{return {version:1,books,activeBook:books[0]?.id??'',activeScene:books[0]?.chapters[0].scenes[0].id??''};}
function memory(initial:Record<string,string>={}){const data={...initial};return {data,getItem:(k:string)=>data[k]??null,setItem:(k:string,v:string)=>{data[k]=v;}};}
function fakeCloud(projects:CloudProject[]){
 const saves:any[]=[],creates:any[]=[];
 return {saves,creates,projects,
  listProjects:vi.fn(async()=>projects.map(({content:_c,...p})=>({...p,content:null}))),
  loadProject:vi.fn(async(id:string)=>structuredClone(projects.find(p=>p.id===id)!)),
  createProject:vi.fn(async(name:string,content:any)=>{creates.push(content);const p={id:'new',name,owner_id:'u',version:1,content,updated_at:''};projects.push(p);return p;}),
  saveProject:vi.fn(async(id:string,version:number,content:any)=>{const p=projects.find(x=>x.id===id)!;if(p.version!==version)throw new CloudConflict();saves.push(content);p.version++;p.content=content;return {...p};}),
 };
}
const project=(id:string,content:Library,version=3):CloudProject=>({id,name:'Lib',owner_id:'u',version,content,updated_at:''});

describe('guest books → account merge',()=>{
 it('treats only the untouched starter book as not worth carrying',()=>{
  expect(isUntouchedStarter(newBook())).toBe(true);
  expect(isUntouchedStarter(written('Book name'))).toBe(false);
  const renamed=newBook();renamed.title='My novel';expect(isUntouchedStarter(renamed)).toBe(false);
  expect(guestBooksToCarry(seed())).toEqual([]);
 });
 it('adds guest books after the account’s books and never replaces or removes any',()=>{
  const mine=written('Account novel','My precious account words.'),other=written('Account poems');
  const account=library(mine,other),before=structuredClone(account);
  const guestBook=written('Guest story');
  const {library:merged,added}=mergeGuestLibrary(account,library(newBook(),guestBook));
  expect(merged.books.map(b=>b.title)).toEqual(['Account novel','Account poems','Guest story']);
  expect(merged.books.slice(0,2)).toEqual(before.books);
  expect(merged.activeBook).toBe(before.activeBook);
  expect(added.map(b=>b.id)).toEqual([guestBook.id]);
  expect(account).toEqual(before);// input untouched
  expect(()=>parseLibrary(JSON.stringify(merged))).not.toThrow();
 });
 it('into an empty account: the guest’s books become the library and open first',()=>{
  const g=written('Guest story');
  const {library:merged}=mergeGuestLibrary(null,library(g));
  expect(merged.books.map(b=>b.id)).toEqual([g.id]);expect(merged.activeBook).toBe(g.id);
  expect(()=>parseLibrary(JSON.stringify(merged))).not.toThrow();
 });
 it('does not add a guest book twice, and keeps a changed one as a separate copy',()=>{
  const g=written('Guest story');
  const once=mergeGuestLibrary(library(written('Mine')),library(g)).library;
  const again=mergeGuestLibrary(once,library(g));
  expect(again.added).toEqual([]);expect(again.library.books).toHaveLength(2);
  // The account copy was edited since; the guest kept writing too. Both survive.
  const accountEdited=structuredClone(once);accountEdited.books[1].title='Edited in the account';
  const guestEdited=structuredClone(g);guestEdited.chapters[1].scenes[0].content=emptyDoc(['More guest words here.']);
  const both=mergeGuestLibrary(accountEdited,library(guestEdited));
  expect(both.library.books.map(b=>b.title)).toEqual(['Mine','Edited in the account','Guest story (written as a guest)']);
  expect(both.library.books[1]).toEqual(accountEdited.books[1]);
  expect(both.library.books[2].id).not.toBe(g.id);
  expect(()=>parseLibrary(JSON.stringify(both.library))).not.toThrow();// ids stay unique
 });
 it('respects the 50-book limit and reports what did not fit',()=>{
  const full=library(...Array.from({length:MAX_BOOKS},(_,i)=>written('Book '+i)));
  const r=mergeGuestLibrary(full,library(written('Guest')));
  expect(r.library.books).toHaveLength(MAX_BOOKS);expect(r.noRoom).toHaveLength(1);expect(r.added).toEqual([]);
 });
});

describe('carrying guest books into the cloud account',()=>{
 it('saves the merged library on top of the account’s library',async()=>{
  const mine=written('Account novel'),cloud=fakeCloud([project('p1',library(mine))]),storage=memory();
  const g=written('Guest story');
  const r=await carryGuestBooks({userId:'u',cloud,readGuest:async()=>JSON.stringify(library(g)),storage});
  expect(r).toEqual({added:1,noRoom:0});
  expect(cloud.saves[0].books.map((b:Book)=>b.title)).toEqual(['Account novel','Guest story']);
  expect(cloud.saves[0].books[0]).toEqual(mine);
  expect(storage.data[guestMergedKey('u')]).toBeTruthy();
  // Signing in again later does nothing more.
  expect(await carryGuestBooks({userId:'u',cloud,readGuest:async()=>JSON.stringify(library(g)),storage})).toBeNull();
  expect(cloud.saveProject).toHaveBeenCalledTimes(1);
 });
 it('creates the account library from the guest books when the account has none',async()=>{
  const cloud=fakeCloud([]),g=written('Guest story');
  await carryGuestBooks({userId:'u',cloud,readGuest:async()=>JSON.stringify(library(newBook(),g)),storage:memory()});
  expect(cloud.creates[0].books.map((b:Book)=>b.id)).toEqual([g.id]);
 });
 it('uses the library this device last synced when the account has several',async()=>{
  const cloud=fakeCloud([project('newest',library(written('A'))),project('synced',library(written('B')))]);
  await carryGuestBooks({userId:'u',cloud,readGuest:async()=>JSON.stringify(library(written('G'))),storage:memory({'bibliarch-books-sync:u':JSON.stringify({id:'synced',version:3})})});
  expect(cloud.saveProject.mock.calls[0][0]).toBe('synced');
 });
 it('re-reads and merges again when the account changed at the same moment',async()=>{
  const cloud=fakeCloud([project('p1',library(written('A')))]);
  let first=true;const save=cloud.saveProject;
  cloud.saveProject=vi.fn(async(id:string,version:number,content:any)=>{if(first){first=false;cloud.projects[0].version++;cloud.projects[0].content=library(written('A'),written('Added elsewhere'));throw new CloudConflict();}return save(id,version,content);});
  await carryGuestBooks({userId:'u',cloud,readGuest:async()=>JSON.stringify(library(written('G'))),storage:memory()});
  expect(cloud.saves[0].books.map((b:Book)=>b.title)).toEqual(['A','Added elsewhere','G']);
 });
 it('does nothing for an untouched starter or no guest data',async()=>{
  const cloud=fakeCloud([]);
  expect(await carryGuestBooks({userId:'u',cloud,readGuest:async()=>'',storage:memory()})).toBeNull();
  expect(await carryGuestBooks({userId:'u',cloud,readGuest:async()=>JSON.stringify(seed()),storage:memory()})).toBeNull();
  expect(cloud.listProjects).not.toHaveBeenCalled();
 });
 it('changes nothing and remembers nothing when the account can’t be reached',async()=>{
  const cloud=fakeCloud([project('p1',library(written('A')))]);cloud.saveProject=vi.fn(async()=>{throw Error('Failed to fetch');});
  const storage=memory();
  await expect(carryGuestBooks({userId:'u',cloud,readGuest:async()=>JSON.stringify(library(written('G'))),storage})).rejects.toThrow();
  expect(storage.data[guestMergedKey('u')]).toBeUndefined();
  expect(cloud.projects[0].content.books.map((b:Book)=>b.title)).toEqual(['A']);
 });
});

describe('account card',()=>{
 it('maps sign-up errors to friendly words',()=>{
  expect(signInErrorMessage({message:'Database error saving new user',status:500})).toBe('That username is already taken. Try another.');
  expect(signInErrorMessage({message:'Unsupported provider: provider is not enabled',status:400})).toBe("Google sign-in isn't available right now. Use email instead.");
  expect(signInErrorMessage({message:'Invalid login credentials'})).toMatch(/don't match/);
 });
 it('opens on Create account for new browsers, Log in for known ones, and obeys ?mode=',()=>{
  expect(initialAccountMode('',false)).toEqual({mode:'signup',forced:false});
  expect(initialAccountMode('',true)).toEqual({mode:'login',forced:false});
  expect(initialAccountMode('?mode=signup',true)).toEqual({mode:'signup',forced:true});
  expect(initialAccountMode('?mode=login',false)).toEqual({mode:'login',forced:true});
 });
 it('removes only sign-in return parameters from the address',()=>{
  expect(cleanReturnUrl('https://bibliarch.com/books?book=b1&code=abc')).toBe('https://bibliarch.com/books?book=b1');
  expect(cleanReturnUrl('https://bibliarch.com/books?error=access_denied&error_description=x')).toBe('https://bibliarch.com/books');
 });
 it('passes the reminders choice and offers Google, guest mode and the has-account flag',()=>{
  const src=readFileSync('src/SharedAccount.tsx','utf8'),studio=readFileSync('app/BooksStudio.tsx','utf8');
  expect(src).toContain("email_reminders:reminders?'true':'false'");
  expect(src).toContain('Continue with Google');
  expect(readFileSync('src/guest-library.ts','utf8')).toContain("'bibliarch.has-account.v1'");
  expect(src).toContain('REMINDERS_INTENT_KEY');
  expect(studio).toContain("guest.onAccount('pdf')");expect(studio).toContain('hydrated&&!guest&&<CloudPanel');
 });
});
