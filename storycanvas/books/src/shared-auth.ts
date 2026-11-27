import {createBrowserClient} from '@supabase/ssr';
import {createClient} from '@supabase/supabase-js';
import type {CloudSession} from './cloud';
let client:ReturnType<typeof createBrowserClient>|undefined;
/** Exactly the default cookie name/path/encoding used by Notes. No second token store. */
export function sharedAuth(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 if(!url||!key)throw Error('Shared account configuration is unavailable. Please try again later.');
 return client??(client=createBrowserClient(url,key));
}
/** Reset emails use the implicit flow so the link works on any device, not only in the browser that asked. */
export function sendPasswordResetEmail(email:string){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 if(!url||!key)throw Error('Shared account configuration is unavailable. Please try again later.');
 const client=createClient(url,key,{auth:{flowType:'implicit',persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'bibliarch-password-reset'}});
 return client.auth.resetPasswordForEmail(email,{redirectTo:`${window.location.origin}/reset-password`});
}
/**
 * True only when Supabase definitely answered "this sign-in is no longer valid" (bad or expired token,
 * revoked session, deleted user). Being offline, a timeout, rate limiting or a 5xx server error is NOT
 * a sign-out: those say nothing about the session, so the writer must stay in the editor.
 */
export function isDefiniteSignOut(e:unknown):boolean{
 const err=(e??{}) as {name?:string;status?:number;code?:string;message?:string};
 if(err.name==='AuthRetryableFetchError'||err.name==='AuthUnknownError')return false;
 if(['bad_jwt','session_not_found','session_expired','user_not_found','refresh_token_not_found','refresh_token_already_used','no_authorization'].includes(err.code??''))return true;
 if(err.name==='AuthSessionMissingError'||err.name==='AuthInvalidJwtError')return true;
 const status=err.status??0;
 return err.name==='AuthApiError'&&status>=400&&status<500&&status!==408&&status!==429;
}
/**
 * The signed-in account, `null` when there definitely is none (or the token was rejected), and a thrown
 * error when the answer is unknown (network trouble or a server error). Callers keep the current
 * session on a thrown error.
 */
export async function sharedSession():Promise<CloudSession|null>{
 const auth=sharedAuth().auth;
 const {data:{session},error}=await auth.getSession();
 if(error){if(isDefiniteSignOut(error))return null;throw error;}
 if(!session)return null;
 // Validate the actual token, not merely the cookie's claimed user ID.
 const {data:{user},error:invalid}=await auth.getUser(session.access_token);
 if(invalid){if(isDefiniteSignOut(invalid))return null;throw invalid;}
 if(!user||user.id!==session.user.id)return null;
 return {access_token:session.access_token,expires_at:session.expires_at??0,user:{id:user.id,email:user.email}};
}
/** Headers that prove to /api/pdf and /api/cover who is asking (the shared account's access token). */
export async function renderAuthHeaders():Promise<Record<string,string>>{
 try{const {data:{session}}=await sharedAuth().auth.getSession();return session?.access_token?{Authorization:`Bearer ${session.access_token}`}:{};}
 catch{return {};}
}
/** Query/hash parameters a sign-in redirect (Google) can bring back to the page. */
const RETURN_PARAMS=['code','error','error_code','error_description'];
/** The page without any sign-in return parameters (the path and the rest of the query are kept). */
export function cleanReturnUrl(href:string):string{
 const url=new URL(href);for(const k of RETURN_PARAMS)url.searchParams.delete(k);
 if(/(^#|&)(error|access_token|error_description)=/.test(url.hash))url.hash='';
 return url.toString();
}
/** `false` only when Supabase definitely says Google sign-in is switched off; `null` when it couldn't be checked. */
export async function googleSignInEnabled():Promise<boolean|null>{
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 if(!url||!key)return null;
 try{const res=await fetch(`${url}/auth/v1/settings`,{headers:{apikey:key},signal:AbortSignal.timeout(6000)});if(!res.ok)return null;const data=await res.json();return typeof data?.external?.google==='boolean'?data.external.google:null;}
 catch{return null;}
}
/** Sends the browser to Google and back to this same page (path and query kept). PKCE: the return trip's `?code=` is exchanged by finishSignInReturn. */
export async function startGoogleSignIn(){
 if(await googleSignInEnabled()===false)throw Object.assign(Error('Unsupported provider: provider is not enabled'),{code:'provider_disabled'});
 const {error}=await sharedAuth().auth.signInWithOAuth({provider:'google',options:{redirectTo:cleanReturnUrl(window.location.href)}});
 if(error)throw error;
}
/**
 * Finishes a sign-in redirect that came back to this page. The shared client (PKCE) exchanges `?code=`
 * itself while it starts up; this waits for that, exchanges the code if the client didn't pick it up,
 * tidies the address bar, and returns the raw error (or null). Safe to call on every page load.
 */
export async function finishSignInReturn():Promise<{error:unknown}|null>{
 if(typeof window==='undefined')return null;
 const here=new URL(window.location.href),hash=new URLSearchParams(here.hash.slice(1));
 const code=here.searchParams.get('code');
 const urlError=here.searchParams.get('error_description')||here.searchParams.get('error')||hash.get('error_description')||hash.get('error');
 if(!code&&!urlError)return null;
 let error:unknown=urlError?{message:urlError,code:here.searchParams.get('error_code')||hash.get('error_code')||undefined}:null;
 try{
  const auth=sharedAuth().auth;
  const init=await auth.initialize();
  if(!error&&code){
   const {data:{session}}=await auth.getSession();
   if(!session&&new URL(window.location.href).searchParams.get('code')===code){const r=await auth.exchangeCodeForSession(code);if(r.error)error=r.error;}
   else if(!session&&init.error)error=init.error;
  }
 }catch(e){error=error??e;}
 try{const clean=cleanReturnUrl(window.location.href);if(clean!==window.location.href)window.history.replaceState(window.history.state,'',clean);}catch{}
 return {error};
}
/** Reminder emails setting (stored on the account's profile by the database). */
export async function getEmailReminders():Promise<boolean>{
 const {data,error}=await sharedAuth().rpc('get_email_reminders');if(error)throw error;return data===true;
}
export async function setEmailReminders(on:boolean):Promise<void>{
 const {error}=await sharedAuth().rpc('set_email_reminders',{p_on:on});if(error)throw error;
}
