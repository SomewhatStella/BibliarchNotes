'use client';
import {useState} from 'react';
import {getEmailReminders,setEmailReminders} from './shared-auth';

/** The signed-in account, in the site's top bar: who is signed in and the reminder emails setting. */
export default function AccountMenu({email}:{email?:string}){
 const [on,setOn]=useState<boolean|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function load(){
  if(on!==null||busy)return;
  setBusy(true);setError('');
  try{setOn(await getEmailReminders());}catch{setError('Couldn’t load this setting. Try again in a moment.');}
  finally{setBusy(false);}
 }
 async function toggle(next:boolean){
  const before=on;setOn(next);setBusy(true);setError('');
  try{await setEmailReminders(next);}catch{setOn(before);setError('Couldn’t save this setting. Check your connection and try again.');}
  finally{setBusy(false);}
 }
 return <details className="account-menu" onToggle={e=>{if((e.currentTarget as HTMLDetailsElement).open)void load();}}>
  <summary aria-label="Your account" title="Your account"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg></summary>
  <div className="account-menu-panel">
   <p className="account-menu-who">Signed in{email?<> as <b>{email}</b></>:null}</p>
   <label className="account-menu-toggle">
    <span><b>Reminder emails</b><small>A friendly nudge if you haven’t written in a while. Stop anytime.</small></span>
    <input type="checkbox" role="switch" checked={!!on} disabled={busy||on===null} onChange={e=>void toggle(e.target.checked)} aria-label="Reminder emails"/>
   </label>
   {error&&<p className="account-menu-error" role="alert">{error}</p>}
  </div>
 </details>;
}
