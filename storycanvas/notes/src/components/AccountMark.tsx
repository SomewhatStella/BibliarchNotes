"use client";
import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { markHasAccount, mirrorHasAccount } from "@/lib/auth/has-account";

/** Whenever this browser has a session, remember it has an account (see lib/auth/entry.ts). */
export function AccountMark() {
  useEffect(() => {
    mirrorHasAccount();
    const auth = createClient().auth;
    // getSession reads the cookie locally; no network unless the token needs refreshing.
    void auth.getSession().then(({ data }) => { if (data.session) markHasAccount(); }).catch(() => {});
    const { data } = auth.onAuthStateChange((_event, session) => { if (session) markHasAccount(); });
    return () => data.subscription.unsubscribe();
  }, []);
  return null;
}
