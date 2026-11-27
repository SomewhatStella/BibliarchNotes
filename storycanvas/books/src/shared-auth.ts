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
