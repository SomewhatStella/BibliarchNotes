/*
 * Brand-new visitors start on the homepage. A browser that has never been to Bibliarch, arriving
 * from outside the site on one of the app screens (`paths`), is sent to the homepage instead, which
 * explains what Bibliarch is and offers an account (src/HomeSignupPrompt.tsx). Stella, 2026-12-10:
 * "I want them landing on the homepage if its a new person" (people who first landed on /books
 * signed up 8% of the time; on the homepage, 53%).
 *
 * Left alone: anyone signed in or who ever was (session or has-account cookie, has-account flag),
 * anyone who has visited before (visitor id), guests with books on this device, clicks from inside
 * the site, links that carry a purpose in the address (returnUrl, invites, ...), and automated test
 * browsers. The article pages (/book-creator, /oc-tools, ...) are not gated.
 *
 * It runs as an inline <script> in <head>, before anything is drawn or the visit counter creates a
 * visitor id. The address it came from is kept for one hop so visits.ts still credits the right site.
 * The same file lives in Books (books/src/first-visit-gate.ts) and Notes (notes/src/lib/first-visit-gate.ts).
 */
export const ARRIVAL_KEY = "bibliarch.arrival.v1";

function gate(paths: string[], arrivalKey: string) {
  try {
    const path = location.pathname.replace(/\/+$/, "") || "/";
    if (paths.indexOf(path) < 0 || navigator.webdriver) return;
    let host = "";
    try { host = document.referrer ? new URL(document.referrer).hostname : ""; } catch { /* unreadable referrer: treat as outside */ }
    if (host === location.hostname) return;
    const query = new URLSearchParams(location.search);
    for (const key of Array.from(query.keys())) if (!/^(utm_.+|ref|gclid|fbclid|msclkid)$/.test(key)) return;
    if (/(?:^|;\s*)(?:sb-[^=;]+-auth-token(?:\.\d+)?|bibliarch_has_account)=/.test(document.cookie)) return;
    const store = window.localStorage;
    if (store.getItem("bibliarch.visitor.v1") || store.getItem("bibliarch.has-account.v1") || store.getItem("bibliarch.guest-used.v1")) return;
    sessionStorage.setItem(arrivalKey, JSON.stringify({ host, from: path }));
    location.replace("/" + location.search);
  } catch {
    /* storage blocked or anything odd: stay on the page asked for */
  }
}

/** Source of the inline script for <head>. */
export function firstVisitGateScript(paths: string[]): string {
  return `(${gate.toString()})(${JSON.stringify(paths)},${JSON.stringify(ARRIVAL_KEY)});`;
}
