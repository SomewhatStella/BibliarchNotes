'use client';
import {useEffect, useState} from 'react';
import {readLastUsed, type LastUsed} from './retention';

/** Signed in? The shared Supabase session cookie (sb-<project>-auth-token, maybe chunked) says so without any network call. */
const signedIn = () => /(?:^|;\s*)sb-[^=;]+-auth-token(?:\.\d+)?=/.test(document.cookie);

/**
 * The hero buttons. Server-rendered as "Open Notes / Open Books" for everyone (fast, and what
 * search engines see); after hydration a signed-in writer gets "Continue writing" to the book or
 * story they had open last. Still two buttons in the same place, so nothing below moves.
 */
export default function HomeContinue() {
  const [last, setLast] = useState<LastUsed | null>(null);
  useEffect(() => { if (signedIn()) setLast(readLastUsed()); }, []);
  if (!last) return <div className="welcome-actions">
    <a className="welcome-button welcome-button-primary" href="/notes/dashboard">Open Notes <span aria-hidden="true">→</span></a>
    <a className="welcome-button" href="/books">Open Books <span aria-hidden="true">→</span></a>
  </div>;
  const label = last.title ? `Continue writing: ${last.title}` : 'Continue writing';
  return <div className="welcome-actions">
    <a className="welcome-button welcome-button-primary" href={last.path} title={label} aria-label={label}>Continue writing <span aria-hidden="true">→</span></a>
    {last.app === 'books'
      ? <a className="welcome-button" href="/notes/dashboard">Open Notes <span aria-hidden="true">→</span></a>
      : <a className="welcome-button" href="/books">Open Books <span aria-hidden="true">→</span></a>}
  </div>;
}
