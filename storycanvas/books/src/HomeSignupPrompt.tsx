'use client';
/*
 * Homepage: after someone without an account has spent a little while reading (SHOW_AFTER of time
 * with the page actually on screen), a card offers a free account. "Not now" hides it for a week.
 * Never shown to anyone signed in, or to a browser that has had an account (they get Log in
 * elsewhere). Stella, 2026-12-10: "after a certain amount of time on the homepage it should
 * prompt them to make an account".
 */
import {useEffect, useRef, useState} from 'react';

export const SHOW_AFTER = 20_000;
export const SNOOZE_DAYS = 7;
const SNOOZE_KEY = 'bibliarch.home-signup-prompt.v1';

function hasAccount() {
 if (/(?:^|;\s*)(?:sb-[^=;]+-auth-token(?:\.\d+)?|bibliarch_has_account)=/.test(document.cookie)) return true;
 try { return !!localStorage.getItem('bibliarch.has-account.v1'); } catch { return false; }
}
function snoozed() {
 try { const at = Number(localStorage.getItem(SNOOZE_KEY)); return at > 0 && Date.now() - at < SNOOZE_DAYS * 86_400_000; } catch { return false; }
}

export default function HomeSignupPrompt() {
 const [open, setOpen] = useState(false);
 const card = useRef<HTMLDivElement>(null);

 useEffect(() => {
  if (hasAccount() || snoozed()) return;
  // Count only time the page is on screen: a tab opened in the background doesn't nag on return.
  let shown = 0, since = document.visibilityState === 'visible' ? Date.now() : 0;
  const tick = setInterval(() => {
   if (document.visibilityState !== 'visible') { if (since) shown += Date.now() - since; since = 0; return; }
   if (document.querySelector<HTMLVideoElement>('.game-tour video')?.paused === false) { since = Date.now(); return; }
   if (!since) since = Date.now();
   if (shown + Date.now() - since >= SHOW_AFTER) { clearInterval(tick); if (!hasAccount()) setOpen(true); }
  }, 1000);
  return () => clearInterval(tick);
 }, []);

 useEffect(() => {
  if (!open) return;
  card.current?.focus();
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  return () => document.removeEventListener('keydown', onKey);
 }, [open]);

 function close() {
  try { localStorage.setItem(SNOOZE_KEY, String(Date.now())); } catch { /* shows again next visit */ }
  setOpen(false);
 }

 if (!open) return null;
 return <div ref={card} className="home-signup-prompt" role="dialog" aria-modal="false" aria-labelledby="home-signup-title" tabIndex={-1}>
  <button type="button" className="home-signup-close" onClick={close} aria-label="Close">×</button>
  <h2 id="home-signup-title">Make your free account</h2>
  <p>Bring your Notes, Books and Activities projects with you when you switch devices.</p>
  <div className="home-signup-actions">
   <a className="welcome-button welcome-button-primary" href="/notes/signup">Create a free account</a>
   <button type="button" className="home-signup-later" onClick={close}>Not now</button>
  </div>
 </div>;
}
