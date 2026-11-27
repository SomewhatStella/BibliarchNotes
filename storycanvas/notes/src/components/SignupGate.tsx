"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { HAS_ACCOUNT_KEY } from "@/lib/auth/entry";
import { hasAccountCookieSet } from "@/lib/auth/has-account";

/*
 * The server picks /signup when it hasn't seen the has-account cookie. If this browser has the
 * localStorage flag but not the cookie yet (it was set by Books before the mirror existed), the
 * server couldn't know: switch to "Log in" once. Someone who pressed "Sign up" on purpose already
 * has the cookie, because every Notes and Books page mirrors the flag, so they stay here.
 */
export default function SignupGate() {
  const router = useRouter();
  useEffect(() => {
    let flagged = false;
    try { flagged = !!localStorage.getItem(HAS_ACCOUNT_KEY); } catch { /* storage blocked */ }
    if (!flagged || hasAccountCookieSet()) return;
    router.replace(`/login${window.location.search}`);
  }, [router]);
  return null;
}
