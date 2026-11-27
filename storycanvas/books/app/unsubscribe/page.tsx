import type {Metadata} from 'next';
import UnsubscribeForm from './UnsubscribeForm';
import {parseUnsubscribeToken} from './unsubscribe';
import './unsubscribe.css';

export const metadata:Metadata={title:'Stop reminder emails',robots:{index:false,follow:false}};

/*
 * The "Stop these emails" link in reminder emails. Opening the page changes nothing (mail scanners
 * open every link); only pressing the button does. One-click unsubscribe from the mail app (RFC 8058)
 * posts to /api/unsubscribe instead.
 */
export default async function UnsubscribePage({searchParams}:{searchParams:Promise<{token?:string|string[]}>}){
 const token=parseUnsubscribeToken((await searchParams).token);
 return <main className="unsubscribe-page"><section className="unsubscribe-card">
  <p className="unsubscribe-eyebrow">BIBLIARCH · EMAIL</p>
  {token?<UnsubscribeForm token={token}/>:<>
   <h1>This link isn’t complete</h1>
   <p>Use the “Stop these emails” link from the bottom of a reminder email. You can also turn reminders off in <a href="/notes/settings">Account settings</a>.</p>
  </>}
 </section></main>;
}
