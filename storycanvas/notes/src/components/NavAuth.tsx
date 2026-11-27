"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/*
 * "Sign up free" / "Log in" in the header, only while signed out. The session check is local
 * (getSession reads the cookie), so it costs nothing on page load. `signedIn` from a page that
 * already knows skips the check.
 */
export default function NavAuth({ signedIn }: { signedIn?: boolean }) {
  const path = usePathname();
  const [hasSession, setHasSession] = useState(signedIn ?? false);
  useEffect(() => {
    if (signedIn !== undefined) return;
    const auth = createClient().auth;
    void auth.getSession().then(({ data }) => setHasSession(!!data.session)).catch(() => {});
    const { data } = auth.onAuthStateChange((_e, session) => setHasSession(!!session));
    return () => data.subscription.unsubscribe();
  }, [signedIn]);
  if (hasSession) return null;
  return (
    <div className="site-auth">
      <a href="/notes/login" className="site-auth-login" aria-current={path === "/login" ? "page" : undefined}>Log in</a>
      <a href="/notes/signup" className="site-auth-signup" aria-current={path === "/signup" ? "page" : undefined}>
        Sign up<span className="site-auth-free">free</span>
      </a>
    </div>
  );
}
