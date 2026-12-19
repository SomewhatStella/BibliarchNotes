"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import OverviewNavigation from "./OverviewNavigation";
import { createClient } from "@/lib/supabase/client";
import { authErrorMessage } from "@/lib/auth/errors";
import { sendPasswordResetEmail } from "@/lib/auth/recovery";

/*
 * Account settings, as storycanvas had them: see your details, change your username or
 * password, or delete your account. One account covers Notes, Books and Activities, so this is the
 * single place to manage it.
 */
export default function AccountSettings({ userId, email, username: initialName, createdAt }: { userId: string; email: string; username: string; createdAt: string | null }) {
  const [username, setUsername] = useState(initialName);
  // Format the date in the browser (the server's language and time zone may differ, which breaks the page).
  const [since, setSince] = useState("");
  useEffect(() => {
    if (createdAt) setSince(new Date(createdAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }));
  }, [createdAt]);
  return (
    <div className="notes-overview-shell">
      <OverviewNavigation signedIn />
      <main className="account-page min-h-0 flex-1 overflow-y-auto px-6 py-10 md:px-12">
        <div className="mx-auto max-w-2xl">
          <Link href="/dashboard" className="account-back"><ArrowLeft size={14} /> Your stories</Link>
          <p className="account-eyebrow">BIBLIARCH · ACCOUNT</p>
          <h1 className="account-title">Account settings</h1>
          <p className="account-sub">One account for Notes, Books and Activities.</p>

          <section className="account-card">
            <h2>Your details</h2>
            <dl className="account-details">
              <div><dt>Username</dt><dd>{username || "Not set"}</dd></div>
              <div><dt>Email</dt><dd>{email}</dd></div>
              {createdAt && <div><dt>Member since</dt><dd>{since}</dd></div>}
            </dl>
          </section>

          <UsernameForm userId={userId} current={username} onSaved={setUsername} />
          <ReminderEmails />
          <PasswordForm email={email} />
          <DeleteAccount userId={userId} />
        </div>
      </main>
    </div>
  );
}

function Status({ error, ok }: { error: string | null; ok: string | null }) {
  if (error) return <p role="alert" className="account-error">{error}</p>;
  if (ok) return <p role="status" className="account-ok">{ok}</p>;
  return null;
}

function UsernameForm({ userId, current, onSaved }: { userId: string; current: string; onSaved: (name: string) => void }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const name = value.trim();
    setOk(null);
    if (name.length < 3) return setError("Use at least 3 characters.");
    if (name.length > 20) return setError("Use 20 characters or fewer.");
    if (name === current) return setError("That’s already your username.");
    setBusy(true);
    setError(null);
    const { error } = await createClient().from("profiles").update({ username: name }).eq("id", userId);
    setBusy(false);
    if (error) return setError(error.code === "23505" ? "Someone already has that username. Try another." : "Your username couldn’t be saved. Please try again.");
    onSaved(name);
    setValue("");
    setOk("Username changed.");
  }
  return (
    <section className="account-card">
      <h2>Change username</h2>
      <p className="account-help">This is the name collaborators see.</p>
      <form onSubmit={save} className="account-form">
        <label>New username<input value={value} maxLength={20} autoComplete="username" placeholder={current} onChange={(e) => setValue(e.target.value)} /></label>
        <Status error={error} ok={ok} />
        <button className="account-primary" disabled={busy || !value.trim()}>{busy ? "Saving…" : "Save username"}</button>
      </form>
    </section>
  );
}

/** The reminder emails people can opt into at signup; off unless they said yes. */
function ReminderEmails() {
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    createClient()
      .rpc("get_email_reminders" as never)
      .then(({ data, error }) => {
        if (!live) return;
        if (error) setError("Your email settings couldn’t be loaded. Please reload the page.");
        else setOn(data === true);
      });
    return () => { live = false; };
  }, []);
  async function toggle() {
    if (on === null) return;
    const next = !on;
    setBusy(true);
    setError(null);
    setOk(null);
    const { error } = await createClient().rpc("set_email_reminders" as never, { p_on: next } as never);
    setBusy(false);
    if (error) return setError("That couldn’t be saved. Please try again.");
    setOn(next);
    setOk(next ? "Reminder emails are on." : "Reminder emails are off.");
  }
  return (
    <section className="account-card">
      <h2>Reminder emails</h2>
      <p className="account-help">An occasional email if you haven’t written in a while. Never more than one a week, and every email has a link to stop them.</p>
      <div className="account-switch-row">
        <span>{on === null && !error ? "Checking…" : on ? "On" : "Off"}</span>
        <button
          type="button"
          role="switch"
          aria-checked={on === true}
          aria-label="Reminder emails"
          className="account-switch"
          disabled={busy || on === null}
          onClick={toggle}
        >
          <span aria-hidden="true" />
        </button>
      </div>
      <Status error={error} ok={ok} />
    </section>
  );
}

function PasswordForm({ email }: { email: string }) {
  const [linkState, setLinkState] = useState<"idle" | "sending" | "sent">("idle");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  // Supabase's "Secure password change" can ask for a 6-digit code from email first.
  const [code, setCode] = useState("");
  const [needsCode, setNeedsCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  async function emailLink() {
    setLinkState("sending");
    setOk(null);
    setError(null);
    try {
      const { error } = await sendPasswordResetEmail(email);
      if (error) {
        setError(authErrorMessage(error));
        setLinkState("idle");
      } else setLinkState("sent");
    } catch (e) {
      setError(authErrorMessage(e as Error));
      setLinkState("idle");
    }
  }
  async function sendCode(supabase: ReturnType<typeof createClient>) {
    const { error } = await supabase.auth.reauthenticate();
    if (error) return setError(authErrorMessage(error));
    setNeedsCode(true);
    setOk(`We emailed a 6-digit code to ${email}. Enter it below and press Change password again.`);
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setOk(null);
    if (next.length < 6) return setError("Use at least 6 characters for the new password.");
    if (next !== again) return setError("The two new passwords don’t match.");
    if (next === current) return setError("Pick a password that’s different from your current one.");
    if (needsCode && !/^\d{6}$/.test(code.trim())) return setError("Enter the 6-digit code from the email.");
    setBusy(true);
    setError(null);
    const supabase = createClient();
    try {
      // Check the current password first, so someone at an unlocked computer can't change it.
      // A fresh sign-in also counts as "signed in recently" for Supabase's secure password change.
      const check = await supabase.auth.signInWithPassword({ email, password: current });
      if (check.error) {
        const wrong = check.error.code === "invalid_credentials" || check.error.message.toLowerCase().includes("invalid login");
        return setError(
          wrong
            ? "Your current password isn’t right. If you never set one (for example you signed up another way), use “Email me a reset link” below."
            : authErrorMessage(check.error)
        );
      }
      // current_password: needed when the project turns on "require current password"; ignored otherwise.
      const { error } = await supabase.auth.updateUser({ password: next, current_password: current, ...(needsCode ? { nonce: code.trim() } : {}) });
      if (error) {
        const reauth = error.code === "reauthentication_needed" || error.code === "reauth_nonce_missing" || /reauthentication/i.test(error.message);
        if (reauth && !needsCode) return await sendCode(supabase);
        return setError(authErrorMessage(error));
      }
      setCurrent(""); setNext(""); setAgain(""); setCode(""); setNeedsCode(false);
      setOk("Password changed. Use the new one next time you sign in.");
    } catch (e) {
      setError(authErrorMessage(e as Error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="account-card">
      <h2>Change password</h2>
      <form onSubmit={save} className="account-form">
        <label>Current password<input type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></label>
        <label>New password<input type="password" required minLength={6} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></label>
        <label>New password again<input type="password" required minLength={6} autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></label>
        {needsCode && (
          <label>
            Code from the email
            <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
          </label>
        )}
        <Status error={error} ok={ok} />
        <button className="account-primary" disabled={busy}>{busy ? "Saving…" : "Change password"}</button>
      </form>
      <p className="account-forgot">
        Don’t know your current password?{" "}
        <button type="button" className="account-link" disabled={linkState !== "idle"} onClick={emailLink}>
          {linkState === "sent" ? "Reset link sent. Check your email (and spam)." : linkState === "sending" ? "Sending…" : "Email me a reset link"}
        </button>
      </p>
    </section>
  );
}

function DeleteAccount({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmed = typed.trim().toUpperCase() === "DELETE";
  async function remove(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmed) return setError("Type DELETE to confirm.");
    setBusy(true);
    setError(null);
    const supabase = createClient();
    // One database call removes stories, boards, profile, shared-project memberships, Books
    // projects and the sign-in together, so a failure never leaves a half-deleted account
    // (the old version deleted the profile first and then could fail on the account itself).
    const { error } = await supabase.rpc("delete_own_account" as never);
    if (error) {
      console.error("delete_own_account failed", error);
      setBusy(false);
      return setError("Your account couldn’t be deleted just now. Please try again, or send us feedback.");
    }
    // Books keeps this account's drafts in this browser under the account id; clear only those.
    try {
      for (const key of Object.keys(localStorage)) if (key.endsWith(`:account:${userId}`)) localStorage.removeItem(key);
      indexedDB.deleteDatabase(`bibliarch-books:account:${userId}`);
    } catch { /* storage blocked: nothing to clear */ }
    await supabase.auth.signOut();
    window.location.assign("/?deleted=1");
  }
  return (
    <section className="account-card account-danger">
      <h2>Delete account</h2>
      <p className="account-help">This permanently deletes your account and every story you own, for Notes and Books. Stories other people shared with you stay with their owners. This can’t be undone.</p>
      {!open ? (
        <button type="button" className="account-danger-button" onClick={() => setOpen(true)}>Delete my account…</button>
      ) : (
        <form onSubmit={remove} className="account-form">
          <label>Type DELETE to confirm<input value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} /></label>
          <Status error={error} ok={null} />
          <div className="account-row">
            <button type="button" className="account-secondary" onClick={() => { setOpen(false); setTyped(""); setError(null); }}>Cancel</button>
            <button className="account-danger-button" disabled={busy || !confirmed}>{busy ? "Deleting…" : "Delete forever"}</button>
          </div>
        </form>
      )}
    </section>
  );
}
