// Browser side of entry.ts: remember that this browser has an account.
import { HAS_ACCOUNT_KEY, HAS_ACCOUNT_COOKIE, hasAccountCookieString } from "./entry";

export function readHasAccount(): boolean {
  try {
    if (localStorage.getItem(HAS_ACCOUNT_KEY)) return true;
  } catch { /* storage blocked */ }
  return document.cookie.split("; ").includes(`${HAS_ACCOUNT_COOKIE}=1`);
}

export function hasAccountCookieSet(): boolean {
  return document.cookie.split("; ").includes(`${HAS_ACCOUNT_COOKIE}=1`);
}

/** Set the flag (localStorage, the key Books uses too) and its cookie mirror. */
export function markHasAccount(): void {
  try {
    if (!localStorage.getItem(HAS_ACCOUNT_KEY)) localStorage.setItem(HAS_ACCOUNT_KEY, "1");
  } catch { /* storage blocked: the cookie still works */ }
  if (!hasAccountCookieSet()) document.cookie = hasAccountCookieString(location.protocol === "https:");
}

/** Mirror a flag Books (or an older visit) left in localStorage into the cookie the server reads. */
export function mirrorHasAccount(): void {
  try {
    if (localStorage.getItem(HAS_ACCOUNT_KEY) && !hasAccountCookieSet()) document.cookie = hasAccountCookieString(location.protocol === "https:");
  } catch { /* storage blocked */ }
}
