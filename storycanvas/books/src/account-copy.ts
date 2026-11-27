/** Account card wording and starting mode (kept apart from the component so tests can use it). */
/** Never show a blank or raw server message: when Supabase is down the error has no usable text. */
export function signInErrorMessage(e:unknown):string{
 const err=(e??{}) as {message?:string;code?:string;status?:number};
 const raw=(err.message??'').trim();
 if(err.code==='provider_disabled'||/provider is not enabled|unsupported provider/i.test(raw))return "Google sign-in isn't available right now. Use email instead.";
 if(/database error saving new user/i.test(raw))return 'That username is already taken. Try another.';
 if(err.code==='invalid_credentials'||/invalid login credentials/i.test(raw))return "That email and password don't match an account. Double-check both, or create an account if you haven't yet.";
 if(err.code==='user_already_exists'||/already registered/i.test(raw))return 'An account with that email already exists. Try logging in instead.';
 if(err.status===429||/rate limit/i.test(raw))return 'Too many attempts. Wait a minute and try again.';
 if(/access_denied|access denied|cancel/i.test(`${err.code??''} ${raw}`))return 'Google sign-in was cancelled. Try again, or use email instead.';
 if(!raw||raw.startsWith('{')||raw.startsWith('[')||raw.startsWith('<')||raw.length>160||(err.status??0)>=500||/fetch|network|timed? ?out/i.test(raw))return "We couldn't reach the server. Check your connection and try again in a minute.";
 return raw;
}
export type Mode='login'|'signup';
/** `?mode=login` / `?mode=signup` wins; otherwise a browser that has signed in before opens on "Log in". */
export function initialAccountMode(search:string,hasAccount:boolean):{mode:Mode;forced:boolean}{
 const asked=new URLSearchParams(search).get('mode');
 if(asked==='login'||asked==='signup')return {mode:asked,forced:true};
 return {mode:hasAccount?'login':'signup',forced:false};
}

