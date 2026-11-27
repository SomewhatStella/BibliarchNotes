// Who gets "Create your account" and who gets "Welcome back".
//
// A browser that has ever been signed in (Notes or Books) keeps the localStorage flag
// HAS_ACCOUNT_KEY. The server can't read localStorage, so the flag is mirrored into a plain
// cookie (HAS_ACCOUNT_COOKIE) whenever a session exists or the flag is seen; the server-side
// redirects read the cookie. Nothing secret: it only picks which form opens first.
export const HAS_ACCOUNT_KEY = "bibliarch.has-account.v1";
export const HAS_ACCOUNT_COOKIE = "bibliarch_has_account";
const TWO_YEARS = 60 * 60 * 24 * 730;

type Cookie = { name: string; value: string };

/** The Supabase session cookie (sb-<ref>-auth-token, maybe chunked .0/.1), not the PKCE verifier. */
export function isSupabaseSessionCookie(name: string): boolean {
  return /^sb-.+-auth-token(\.\d+)?$/.test(name);
}

/** Has this browser had an account? The mirror cookie, or a (stale) Supabase session cookie. */
export function browserHasAccount(cookies: Cookie[]): boolean {
  return cookies.some((c) => (c.name === HAS_ACCOUNT_COOKIE && c.value === "1") || (isSupabaseSessionCookie(c.name) && !!c.value));
}

/**
 * Where a signed-out person goes: /signup for a new browser, /login for one that has had an account.
 * `returnPath` must already be a safe Notes path (see authReturnPath); /dashboard is the default and is dropped.
 */
export function signedOutEntry(hasAccount: boolean, returnPath?: string | null): string {
  const page = hasAccount ? "/login" : "/signup";
  return returnPath && returnPath !== "/dashboard" ? `${page}?returnUrl=${encodeURIComponent(returnPath)}` : page;
}

/** document.cookie string for the mirror cookie (whole site, so Books pages can set it too). */
export function hasAccountCookieString(secure: boolean): string {
  return `${HAS_ACCOUNT_COOKIE}=1; Path=/; Max-Age=${TWO_YEARS}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export const HAS_ACCOUNT_COOKIE_OPTIONS = { path: "/", maxAge: TWO_YEARS, sameSite: "lax" as const, httpOnly: false };
