"use client";

import { useEffect, useState, useTransition } from "react";
import { signIn, signUp } from "@/lib/auth/actions";
import { oauthErrorMessage } from "@/lib/auth/oauth";
import GoogleButton from "./GoogleButton";

export default function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const [error, setError] = useState<string | null>(null);
  const [reminders, setReminders] = useState(false);
  const [pending, startTransition] = useTransition();

  // Back from Google with ?oauth=cancelled|failed|exchange: say so instead of failing silently.
  useEffect(() => {
    const message = oauthErrorMessage(new URLSearchParams(window.location.search).get("oauth"));
    if (message) setError(message);
  }, []);

  function onSubmit(formData: FormData) {
    formData.set("returnUrl", new URLSearchParams(window.location.search).get("returnUrl") ?? "");
    if (mode === "signup") formData.set("reminders", reminders ? "1" : "");
    setError(null);
    startTransition(async () => {
      const action = mode === "login" ? signIn : signUp;
      const result = await action(formData);
      if (result?.error) setError(result.error);
    });
  }

  // Same fields and styles as the Books sign-in card (app/shared-account.css).
  return (
    <>
      <div className="auth-oauth">
        <GoogleButton reminders={mode === "signup" && reminders} from={mode} onError={setError} />
        <p className="auth-or"><span>or use your email</span></p>
      </div>
      <form action={onSubmit}>
        {mode === "signup" && (
          <label>Username<input name="username" type="text" required autoComplete="username" /></label>
        )}
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        <label>Password<input name="password" type="password" required minLength={6} autoComplete={mode === "login" ? "current-password" : "new-password"} /></label>
        {mode === "signup" && (
          <label className="auth-check">
            <input type="checkbox" checked={reminders} onChange={(e) => setReminders(e.target.checked)} />
            <span>Email me a reminder if I haven’t written in a while (you can stop anytime)</span>
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="primary" disabled={pending}>
          {pending ? "One moment…" : mode === "login" ? "Log in" : "Create free account"}
        </button>
      </form>
    </>
  );
}
