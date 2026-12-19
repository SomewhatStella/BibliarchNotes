'use client';
import {DONATE_URL} from './donation';
import {useEffect,useState} from 'react';
import {workspaces} from './workspaces';
import {usePathname} from 'next/navigation';
import {watchHomeNavigation} from './homeNavigation';
import {ThemeToggle} from './ThemeToggle';
import BugReport from './BugReport';
import {sharedAuth} from './shared-auth';
export function BookMark(){return <svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M16 8C12 5 7 5 3 6v20c5-1 9-1 13 2 4-3 8-3 13-2V6c-4-1-9-1-13 2Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M16 8v20M8 11l4 1M8 16l4 1M21 12l3-1M21 17l3-1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>}
/** Same key Books and Notes use; the cookie mirror lets Notes' server pick "Log in" over "Sign up". */
const HAS_ACCOUNT='bibliarch.has-account.v1',HAS_ACCOUNT_COOKIE='bibliarch_has_account';
function rememberAccount(signedIn:boolean){
 let flagged=signedIn;
 try{if(signedIn)localStorage.setItem(HAS_ACCOUNT,'1');else flagged=!!localStorage.getItem(HAS_ACCOUNT);}catch{}
 if(flagged&&!document.cookie.split('; ').includes(`${HAS_ACCOUNT_COOKIE}=1`))document.cookie=`${HAS_ACCOUNT_COOKIE}=1; Path=/; Max-Age=${60*60*24*730}; SameSite=Lax${location.protocol==='https:'?'; Secure':''}`;
}
/**
 * null until known (so signed-in people never see a flash of "Sign up"). getSession only reads the
 * shared cookie (no network unless the token needs a refresh); the auth client is already loaded for
 * the feedback button, and sign-in/out on the Books page updates the header straight away.
 */
function useSignedIn(){
 const [signedIn,setSignedIn]=useState<boolean|null>(null);
 useEffect(()=>{
  const auth=(()=>{try{return sharedAuth().auth;}catch{return null;}})();
  if(!auth)return;
  const apply=(yes:boolean)=>{setSignedIn(yes);rememberAccount(yes);};
  void auth.getSession().then(({data}:{data:{session:unknown}})=>apply(!!data.session)).catch(()=>{});
  const {data}=auth.onAuthStateChange((_e:string,session:unknown)=>apply(!!session));
  return ()=>data.subscription.unsubscribe();
 },[]);
 return signedIn;
}
export default function SiteNavigation(){
 const path=usePathname();
 const signedIn=useSignedIn();
 useEffect(() => { if (path === '/') return watchHomeNavigation(); }, [path]);
 return <header className="site-navigation"><a href="/" className="site-wordmark" aria-label="Bibliarch home"><BookMark/><span>Bibliarch<span className="site-wordmark-note">a home for your stories</span></span></a><nav aria-label="Workspaces" data-tour="workspaces">
   <a href="/" aria-current={path==='/'?'page':undefined}>Home</a>
   {workspaces.map(({id,href,label})=><a key={id} href={href}
     aria-current={id==='books'&&path.startsWith('/books')?'page':undefined}>{label}</a>)}
 </nav><div className="site-nav-end">{signedIn===false&&<div className="site-auth"><a href="/books?mode=login" className="site-auth-login">Log in</a><a href="/books?mode=signup" className="site-auth-signup">Sign up<span className="site-auth-free">free</span></a></div>}
   <div className="site-controls">
    <div id="site-nav-tools" className="site-nav-tools"/>{/* Books puts its own feedback button in the slot above (it knows who is signed in). */}{!path.startsWith('/books')&&<BugReport/>}
    <a href="/about" aria-current={path==='/about'?'page':undefined}>About</a>
    <a href={DONATE_URL} target="_blank" rel="noopener noreferrer">Donate</a>
    <ThemeToggle />
   </div>
 </div></header>;
}
