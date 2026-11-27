'use client';
import {useEffect,useRef,useState} from 'react';
import Studio from '../app/BooksStudio';
import {sharedAuth,sharedSession} from './shared-auth';
import type {CloudSession} from './cloud';
import './shared-account.css';
import LoadingScreen from './LoadingScreen';
import BugReport from './BugReport';
import ForgotPassword from './ForgotPassword';
import {createPortal} from 'react-dom';
import {recordActivity} from './activity';
/** Never show a blank or raw server message: when Supabase is down the error has no usable text. */
function signInErrorMessage(e:unknown):string{
 const err=(e??{}) as {message?:string;code?:string;status?:number};
 const raw=(err.message??'').trim();
 if(err.code==='invalid_credentials'||/invalid login credentials/i.test(raw))return "That email and password don't match an account. Double-check both, or create an account if you haven't yet.";
 if(err.code==='user_already_exists'||/already registered/i.test(raw))return 'An account with that email already exists. Try logging in instead.';
 if(err.status===429||/rate limit/i.test(raw))return 'Too many attempts. Wait a minute and try again.';
 if(!raw||raw.startsWith('{')||raw.startsWith('[')||raw.startsWith('<')||raw.length>160||(err.status??0)>=500||/fetch|network|timed? ?out/i.test(raw))return "We couldn't reach the server. Check your connection and try again in a minute.";
 return raw;
}
export default function SharedAccount(){
 const [session,setSession]=useState<CloudSession|null>(null),[ready,setReady]=useState(false),[error,setError]=useState('');
 const [mode,setMode]=useState<'login'|'signup'>('login'),[pending,setPending]=useState(false);
 const signedIn=useRef(false);signedIn.current=!!session;
 // Signed out, the header still gets Send feedback (signed in, the library or editor adds its own).
 const [slot,setSlot]=useState<HTMLElement|null>(null);useEffect(()=>setSlot(document.getElementById('site-nav-tools')),[]);
 useEffect(()=>{
  let live=true,serial=0;
  // A thrown error means "couldn't check right now" (offline, timeout, server trouble), never "signed out":
  // keep whoever is signed in, so the editor (and its undo history) stays open. Only a definite answer
  // of "no session" (sharedSession() returning null) signs the writer out.
  async function check(){const ticket=++serial;try{const next=await sharedSession();if(live&&ticket===serial){setSession(next);setError('');setReady(true);}}catch(e){if(live&&ticket===serial){if(!signedIn.current)setError(signInErrorMessage(e));setReady(true);}}}
  void check();let unsubscribe=()=>{};
  try{const {data}=sharedAuth().auth.onAuthStateChange(()=>{queueMicrotask(()=>void check());});unsubscribe=()=>data.subscription.unsubscribe();}catch{}
  const focus=()=>void check();window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
  // Cookies changed by a Notes server action do not emit storage/auth events. Focus and
  // visibility already catch coming back from Notes, so this is only a slow backstop:
  // every check is two Supabase auth calls, and every 5 seconds per open tab overloaded the database.
  const timer=setInterval(focus,60_000);
  return()=>{live=false;serial++;unsubscribe();clearInterval(timer);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);};
 },[]);
 // Count today's visit (the 5-second session check above re-runs this past midnight).
 useEffect(()=>{if(session)void recordActivity(session.user.id);},[session]);
 async function submit(form:FormData){
  setPending(true);setError('');
  try{
   const auth=sharedAuth().auth,email=String(form.get('email')),password=String(form.get('password'));
   const result=mode==='login'?await auth.signInWithPassword({email,password}):await auth.signUp({email,password,options:{data:{username:String(form.get('username'))}}});
   if(result.error)throw result.error;
   if(!result.data.session)throw Error("Your account was created but couldn't be activated automatically. Try logging in directly.");
   if(mode==='signup'&&result.data.user)await sharedAuth().from('profiles').upsert({id:result.data.user.id,username:String(form.get('username')),email});
   setSession(await sharedSession());
  }catch(e){setError(signInErrorMessage(e));}finally{setPending(false);}
 }
 if(!ready)return <LoadingScreen message="Opening your books…"/>;
 if(session)return <Studio key={session.user.id} userId={session.user.id}/>;
 return <main className="shared-account">{slot&&createPortal(<BugReport/>,slot)}<section><p className="eyebrow">BIBLIARCH · BOOKS</p><h1>{mode==='login'?'Welcome back':'Create your account'}</h1><p>One account for Notes and Books.</p>
 <form action={submit}>{mode==='signup'&&<label>Username<input name="username" required autoComplete="username"/></label>}<label>Email<input name="email" type="email" required autoComplete="email"/></label><label>Password<input name="password" type="password" required minLength={6} autoComplete={mode==='login'?'current-password':'new-password'}/></label>{error&&<p role="alert">{error}</p>}<button className="primary" disabled={pending}>{pending?'One moment…':mode==='login'?'Log in':'Create account'}</button></form>
 {mode==='login'&&<ForgotPassword/>}
 <button className="switch-mode" disabled={pending} onClick={()=>{setMode(mode==='login'?'signup':'login');setError('');}}>{mode==='login'?"New here? Create an account":"Already have an account? Log in"}</button></section></main>;
}
