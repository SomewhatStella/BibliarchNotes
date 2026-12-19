'use client';
import {workspaces} from './workspaces';
import {useEffect, useState} from 'react';
import {readLastUsed, type LastUsed} from './retention';

/** Signed in? The shared Supabase session cookie (sb-<project>-auth-token, maybe chunked) says so without any network call. */
const signedIn = () => /(?:^|;\s*)sb-[^=;]+-auth-token(?:\.\d+)?=/.test(document.cookie);

export default function HomeContinue() {
  const [last, setLast] = useState<LastUsed | null>(null);
  useEffect(() => { if (signedIn()) setLast(readLastUsed()); }, []);
  return <div className="welcome-actions">
    {last
      ? <a className="welcome-button welcome-button-primary" href={last.path} title={last.title}>Continue writing <span aria-hidden="true">→</span></a>
      : <a className="welcome-button welcome-button-primary" href={workspaces[0].href}>Open Notes <span aria-hidden="true">→</span></a>}
    <a className="welcome-button" href="#how-it-works">View tutorials <span aria-hidden="true">↓</span></a>
  </div>;
}
