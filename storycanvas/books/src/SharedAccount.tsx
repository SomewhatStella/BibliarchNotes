'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import Studio from '../app/BooksStudio';
import {finishSignInReturn,sharedAuth,sharedSession,setEmailReminders,startGoogleSignIn} from './shared-auth';
import {BooksCloudClient,type CloudSession} from './cloud';
import './shared-account.css';
import LoadingScreen from './LoadingScreen';
import BugReport from './BugReport';
import ForgotPassword from './ForgotPassword';
import {createPortal} from 'react-dom';
import {recordActivity} from './activity';
import {createGuestLibraryStore} from './library-storage';
import {carryGuestBooks,GUEST_OWNER,GUEST_USED_KEY,HAS_ACCOUNT_KEY} from './guest-library';
import GuestBanner,{type GuestHooks,type GuestNudge} from './GuestBanner';
import AccountMenu from './AccountMenu';
import {initialAccountMode,signInErrorMessage,type Mode} from './account-copy';

/** Ticked "email me reminders" before going to Google: applied once the account exists. */
export const REMINDERS_INTENT_KEY='bibliarch.email-reminders-intent.v1';
const WORDS_NUDGED_KEY='bibliarch.guest-words-nudged.v1';
const BANNER_CLOSED_KEY='bibliarch.guest-banner-closed.v1';
const read=(store:'local'|'session',key:string)=>{try{return (store==='local'?localStorage:sessionStorage).getItem(key);}catch{return null;}};
const write=(store:'local'|'session',key:string,value:string|null)=>{try{const s=store==='local'?localStorage:sessionStorage;if(value===null)s.removeItem(key);else s.setItem(key,value);}catch{/* storage blocked: only a convenience */}};

/** A small static picture of the studio, built from HTML/CSS (no image to download). */
function StudioPreview(){
 return <figure className="studio-preview" aria-label="A preview of the Books studio">
  <div className="sp-window" aria-hidden="true">
   <div className="sp-bar"><i/><i/><i/><span>My first novel</span><em>Saved</em></div>
   <div className="sp-body">
    <div className="sp-pages"><b className="sp-on"/><b/><b/><b/></div>
    <div className="sp-paper">
     <p className="sp-chapter">CHAPTER ONE</p>
     <p className="sp-title">The Lighthouse</p>
     <p className="sp-text">The storm had been building for three days when Mara finally climbed the stairs<span className="sp-caret"/></p>
     <span className="sp-line"/><span className="sp-line"/><span className="sp-line sp-short"/>
    </div>
   </div>
  </div>
  <figcaption>Write, design the pages, and export a real book.</figcaption>
 </figure>;
}
function GoogleMark(){return <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>;}

type Carry={user:string;state:'running'|'done'|'failed';note?:string};
export default function SharedAccount(){
 const [session,setSession]=useState<CloudSession|null>(null),[ready,setReady]=useState(false),[error,setError]=useState(''),[googleError,setGoogleError]=useState('');
 const [mode,setMode]=useState<Mode>('signup'),[pending,setPending]=useState(false),[reminders,setReminders]=useState(false);
 // Signed out: 'guest' writes straight away (saved on this device); 'card' is the full-page account card.
 const [view,setView]=useState<'guest'|'card'>('guest');
 // The account card shown over the guest's studio (their work stays open underneath).
 const [overlay,setOverlay]=useState<null|{why?:'pdf'|'cover'}>(null);
 const [nudge,setNudge]=useState<GuestNudge|null>(null);
 const [carry,setCarry]=useState<Carry|null>(null),[studioEpoch,setStudioEpoch]=useState(0);
 const signedIn=useRef(false);signedIn.current=!!session;
 const guestOpened=useRef(false);
 // Signed out, the header still gets Send feedback (signed in, the library or editor adds its own).
 const [slot,setSlot]=useState<HTMLElement|null>(null);useEffect(()=>setSlot(document.getElementById('site-nav-tools')),[]);
 useEffect(()=>{
  let live=true,serial=0;
  // A thrown error means "couldn't check right now" (offline, timeout, server trouble), never "signed out":
  // keep whoever is signed in, so the editor (and its undo history) stays open. Only a definite answer
  // of "no session" (sharedSession() returning null) signs the writer out.
  async function check(){const ticket=++serial;try{const next=await sharedSession();if(live&&ticket===serial){setSession(next);setError('');setReady(true);}}catch(e){if(live&&ticket===serial){if(!signedIn.current)setError(signInErrorMessage(e));setReady(true);}}}
  let unsubscribe=()=>{};
  void (async()=>{
   // Where to start when nobody is signed in: the URL's ?mode=, else "Log in" for a browser that has
   // signed in before, else straight into writing as a guest (the card opens on "Create account").
   const start=initialAccountMode(window.location.search,read('local',HAS_ACCOUNT_KEY)==='1');
   setMode(start.mode);setView(start.forced||start.mode==='login'?'card':'guest');
   if(read('session',BANNER_CLOSED_KEY)!=='1')setNudge('intro');
   // Coming back from Google: finish the sign-in (PKCE ?code= exchange) before the first check.
   const back=await finishSignInReturn().catch(()=>null);
   if(!live)return;
   // A guest who came back without signing in (cancelled, or Google said no) returns to their book.
   if(back?.error){setGoogleError(signInErrorMessage(back.error));if(start.forced||start.mode==='login')setView('card');else setOverlay({});}
   await check();
   try{const {data}=sharedAuth().auth.onAuthStateChange(()=>{queueMicrotask(()=>void check());});unsubscribe=()=>data.subscription.unsubscribe();}catch{}
   if(!live)unsubscribe();
  })();
  const focus=()=>void check();window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
  // Cookies changed by a Notes server action do not emit storage/auth events. Focus and
  // visibility already catch coming back from Notes, so this is only a slow backstop:
  // every check is two Supabase auth calls, and every 5 seconds per open tab overloaded the database.
  const timer=setInterval(focus,60_000);
  return()=>{live=false;serial++;unsubscribe();clearInterval(timer);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);};
 },[]);
 // Count today's visit (the 5-second session check above re-runs this past midnight).
 useEffect(()=>{if(session)void recordActivity(session.user.id);},[session]);
 const userId=session?.user.id;
 // This browser has an account now (Notes reads the same key), and a reminders choice made before
 // going to Google is applied once.
 useEffect(()=>{
  if(!userId)return;
  write('local',HAS_ACCOUNT_KEY,'1');
  if(read('local',REMINDERS_INTENT_KEY)==='1')void setEmailReminders(true).then(()=>write('local',REMINDERS_INTENT_KEY,null)).catch(()=>{/* kept: tried again next visit */});
 },[userId]);
 const runCarry=useCallback(async(id:string,retry=false)=>{
  setCarry({user:id,state:'running'});
  // The guest studio saves ~half a second after the last change; let that land first.
  if(guestOpened.current)await new Promise(r=>setTimeout(r,700));
  try{
   const cloud=new BooksCloudClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{ownerId:id,sessionProvider:sharedSession});
   const result=await carryGuestBooks({userId:id,cloud,readGuest:()=>createGuestLibraryStore().storedRaw(),storage:localStorage});
   let note='';
   if(result?.added)note=result.added===1?'The book you wrote as a guest is now in your account.':`The ${result.added} books you wrote as a guest are now in your account.`;
   if(result?.noRoom)note+=` ${result.noRoom===1?'One book':`${result.noRoom} books`} couldn’t be added because an account holds up to 50 books. ${result.noRoom===1?'It’s':'They’re'} still saved on this device.`;
   setCarry({user:id,state:'done',note:note.trim()||undefined});
   if(retry&&result?.added)setStudioEpoch(x=>x+1);
  }catch{
   setCarry({user:id,state:'failed',note:'We couldn’t add the books you wrote as a guest to your account yet. They’re still safe on this device.'});
  }
 },[]);
 // Signed in: carry any books written as a guest on this browser into the account (added, never replacing).
 useEffect(()=>{
  if(!userId||carry?.user===userId)return;
  if(read('local',GUEST_USED_KEY)!=='1'){setCarry({user:userId,state:'done'});return;}
  void runCarry(userId);
 },[userId,carry?.user,runCarry]);
 const guestMode=ready&&!session&&(view==='guest'||!!overlay);
 useEffect(()=>{if(guestMode){guestOpened.current=true;write('local',GUEST_USED_KEY,'1');}},[guestMode]);
 // Stable for the studio: the latest state is read through refs.
 const wordsStart=useRef<number|null>(null);
 const guestHooks=useMemo<GuestHooks>(()=>({
  onAccount:why=>{setOverlay({why});setMode(read('local',HAS_ACCOUNT_KEY)==='1'?'login':'signup');setError('');setGoogleError('');},
  onExport:()=>setNudge('export'),
  onWords:words=>{
   if(wordsStart.current===null){wordsStart.current=words;return;}
   if(words-wordsStart.current>=200&&read('local',WORDS_NUDGED_KEY)!=='1'){write('local',WORDS_NUDGED_KEY,'1');setNudge('words');}
  },
 }),[]);
 const openCard=(m:Mode)=>{setMode(m);setError('');setGoogleError('');setOverlay({});};
 useEffect(()=>{if(!overlay)return;const esc=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!pending)setOverlay(null);};document.addEventListener('keydown',esc);return()=>document.removeEventListener('keydown',esc);},[overlay,pending]);
 async function submit(form:FormData){
  setPending(true);setError('');setGoogleError('');
  try{
   const auth=sharedAuth().auth,email=String(form.get('email')),password=String(form.get('password'));
   const result=mode==='login'?await auth.signInWithPassword({email,password}):await auth.signUp({email,password,options:{data:{username:String(form.get('username')),email_reminders:reminders?'true':'false'}}});
   if(result.error)throw result.error;
   if(!result.data.session)throw Error("Your account was created but couldn't be activated automatically. Try logging in directly.");
   write('local',HAS_ACCOUNT_KEY,'1');
   if(mode==='signup'&&result.data.user)await sharedAuth().from('profiles').upsert({id:result.data.user.id,username:String(form.get('username')),email});
   setSession(await sharedSession());setOverlay(null);
  }catch(e){setError(signInErrorMessage(e));}finally{setPending(false);}
 }
 async function google(){
  setPending(true);setError('');setGoogleError('');
  const intent=mode==='signup'&&reminders;
  if(mode==='signup')write('local',REMINDERS_INTENT_KEY,intent?'1':null);
  try{await startGoogleSignIn();/* The browser is now on its way to Google. */}
  catch(e){if(intent)write('local',REMINDERS_INTENT_KEY,null);setGoogleError(signInErrorMessage(e));setPending(false);}
 }
 if(!ready)return <LoadingScreen message="Opening your books…"/>;
 if(session){
  if(!carry||carry.user!==session.user.id||carry.state==='running')return <LoadingScreen message={carry?.state==='running'?'Adding the books you wrote as a guest to your account…':'Opening your books…'}/>;
  return <>{slot&&createPortal(<AccountMenu email={session.user.email}/>,slot)}
   {carry.note&&<div className="cloud-notice guest-carry-notice"><span role="status">{carry.note}</span>{carry.state==='failed'&&<button onClick={()=>void runCarry(session.user.id,true)}>Try again</button>}<button onClick={()=>setCarry({...carry,note:undefined})}>{carry.state==='failed'?'Not now':'OK'}</button></div>}
   <Studio key={`${session.user.id}:${studioEpoch}`} userId={session.user.id}/></>;
 }
  const why=overlay?.why;
 const title=why==='pdf'?'Create a free account to export a PDF':why==='cover'?'Create a free account to download your cover':mode==='login'?'Welcome back':'Create your account';
 const sub=why?'Everything you wrote as a guest comes with you into your account.':mode==='login'?'One account for Notes, Books and Activities.':'One free account for Notes, Books and Activities. Anything you’ve written here comes with you.';
 const card=<section className="account-card" role={overlay?'dialog':undefined} aria-modal={overlay?true:undefined} aria-labelledby="account-card-title">
  {overlay&&<button className="account-close" disabled={pending} onClick={()=>setOverlay(null)} aria-label="Keep writing as a guest" title="Keep writing as a guest">×</button>}
  <p className="eyebrow">BIBLIARCH · BOOKS</p><h1 id="account-card-title">{title}</h1><p>{sub}</p>
  {mode==='signup'&&<ul className="account-perks" aria-label="What you get"><li>Free</li><li>Works on phone and computer</li><li>Saved to your account</li><li>Export to PDF and EPUB</li></ul>}
  <div className="account-google">
   {googleError&&<p role="alert">{googleError}</p>}
   <button type="button" className="google" disabled={pending} onClick={()=>void google()}><GoogleMark/>Continue with Google</button>
   {mode==='signup'&&<label className="account-check"><input type="checkbox" checked={reminders} onChange={e=>setReminders(e.target.checked)}/><span>Email me a reminder if I haven’t written in a while (you can stop anytime)</span></label>}
  </div>
  <p className="account-or"><span>or {mode==='login'?'log in':'sign up'} with email</span></p>
  <form action={submit}>{mode==='signup'&&<label>Username<input name="username" required autoComplete="username"/></label>}<label>Email<input name="email" type="email" required autoComplete="email"/></label><label>Password<input name="password" type="password" required minLength={6} autoComplete={mode==='login'?'current-password':'new-password'}/></label>{error&&<p role="alert">{error}</p>}<button className="primary" disabled={pending}>{pending?'One moment…':mode==='login'?'Log in':'Create account'}</button></form>
  {mode==='login'&&<ForgotPassword/>}
  <button className="switch-mode" disabled={pending} onClick={()=>{setMode(mode==='login'?'signup':'login');setError('');setGoogleError('');}}>{mode==='login'?"New here? Create an account":"Already have an account? Log in"}</button>
  {overlay?<button className="guest-link" disabled={pending} onClick={()=>setOverlay(null)}>Keep writing as a guest</button>
   :<button className="guest-link" disabled={pending} onClick={()=>{setView('guest');setError('');}}>Try it first, no account needed</button>}
 </section>;
 if(guestMode)return <>
  {nudge&&!overlay&&<GuestBanner nudge={nudge} onSignup={()=>openCard('signup')} onLogin={()=>openCard('login')} onClose={()=>{if(nudge==='intro')write('session',BANNER_CLOSED_KEY,'1');setNudge(null);}}/>}
  <Studio key="guest" userId={GUEST_OWNER} guest={guestHooks}/>
  {overlay&&<div className="shared-account account-overlay" onPointerDown={e=>{if(e.target===e.currentTarget&&!pending)setOverlay(null);}}>{card}</div>}
 </>;
 return <main className="shared-account">{slot&&createPortal(<BugReport/>,slot)}<div className="account-layout">{card}<StudioPreview/></div></main>;
}
