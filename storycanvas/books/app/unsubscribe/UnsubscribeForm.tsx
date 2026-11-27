'use client';
import {useState} from 'react';
import {unsubscribe,type UnsubscribeResult} from './unsubscribe';

export default function UnsubscribeForm({token}:{token:string}){
 const [state,setState]=useState<'idle'|'busy'|UnsubscribeResult>('idle');
 async function stop(){setState('busy');setState(await unsubscribe(token));}
 if(state==='done')return <><h1>You won’t get reminder emails</h1><p>Done. We’ve stopped reminder emails for your account. You can turn them back on anytime in <a href="/notes/settings">Account settings</a>.</p><p><a className="unsubscribe-secondary" href="/">Go to Bibliarch</a></p></>;
 if(state==='unknown')return <><h1>We couldn’t find that link</h1><p>It may be from an old email. You can turn reminders off in <a href="/notes/settings">Account settings</a>.</p></>;
 return <>
  <h1>Stop reminder emails?</h1>
  <p>We’ll stop the occasional “your story is waiting” emails. Your account and your stories stay exactly as they are.</p>
  {state==='error'&&<p role="alert" className="unsubscribe-error">That didn’t go through. Check your connection and try again.</p>}
  <button type="button" className="unsubscribe-primary" onClick={stop} disabled={state==='busy'}>{state==='busy'?'One moment…':'Stop reminder emails'}</button>
 </>;
}
