import {createClient} from '@supabase/supabase-js';

/** Tokens are the uuid in email_preferences.token; anything else never reaches the database. */
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function parseUnsubscribeToken(value:unknown):string|null{
 const raw=Array.isArray(value)?value[0]:value;
 return typeof raw==='string'&&UUID.test(raw.trim())?raw.trim().toLowerCase():null;
}

export type UnsubscribeResult='done'|'unknown'|'error';
/**
 * Turns reminder emails off for the token's owner with the public anon key (unsubscribe_email is
 * granted to anon and only ever switches reminders off). 'unknown' = no such token.
 */
export async function unsubscribe(token:string):Promise<UnsubscribeResult>{
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 if(!url||!key)return 'error';
 try{
  const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'bibliarch-unsubscribe'}});
  const {data,error}=await client.rpc('unsubscribe_email',{p_token:token});
  if(error)return 'error';
  return data===true?'done':'unknown';
 }catch{return 'error';}
}
