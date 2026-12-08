"use client";
/*
 * "Bibliarch was updated" notice. A tab left open for weeks keeps running the code it opened with;
 * one Notes tab from before 2026-11-12 kept re-saving whole boards every few seconds for a week
 * (see supabase/migrations/20261208000000_outdated_tab_saves.sql). Now every page asks the server
 * which build is live (on focus, and every 10 minutes) and, when it's newer than its own:
 *   * shows a notice with a Reload button (work is saved first, when the app can say so), and
 *   * reloads by itself once the tab has been in the background for a minute, but only if the app
 *     confirms that everything is saved (`prepareReload`). Without that callback it never reloads
 *     on its own.
 * The same file lives in Books (books/src/UpdateNotice.tsx) and Notes (notes/src/components/UpdateNotice.tsx).
 * Keep them in step (a test checks).
 */
import { useEffect, useRef, useState } from "react";

const MY_BUILD = process.env.NEXT_PUBLIC_BUILD_ID || "";
const CHECK_EVERY = 10 * 60_000;
const MIN_GAP = 60_000;
const FIRST_CHECK = 30_000;
const HIDDEN_RELOAD_AFTER = 60_000;

/** True when the server reports a different real build from the one this page is running. */
export function isNewerBuild(mine: string, server: unknown): boolean {
  return !!mine && mine !== "dev" && typeof server === "string" && server !== "" && server !== "dev" && server !== mine;
}

export default function UpdateNotice({ versionUrl, prepareReload, build = MY_BUILD }: { versionUrl: string; prepareReload?: () => Promise<boolean>; build?: string }) {
  const [outdated, setOutdated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const last = useRef(0);

  useEffect(() => {
    if (!build || build === "dev" || outdated) return;
    let stopped = false;
    async function check() {
      if (stopped || Date.now() - last.current < MIN_GAP) return;
      last.current = Date.now();
      try {
        const res = await fetch(versionUrl, { cache: "no-store" });
        if (!res.ok) return;
        const body = (await res.json()) as { build?: unknown };
        if (!stopped && isNewerBuild(build, body?.build)) setOutdated(true);
      } catch {
        /* offline: ask again later */
      }
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    const first = setTimeout(check, FIRST_CHECK);
    const every = setInterval(check, CHECK_EVERY);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      stopped = true;
      clearTimeout(first);
      clearInterval(every);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [versionUrl, build, outdated]);

  // In the background for a minute, with everything saved: reload quietly so the old code stops.
  useEffect(() => {
    if (!outdated || !prepareReload) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      clearTimeout(timer);
      if (document.visibilityState !== "hidden") return;
      timer = setTimeout(async () => {
        if (document.visibilityState === "hidden" && (await prepareReload())) window.location.reload();
      }, HIDDEN_RELOAD_AFTER);
    };
    arm();
    document.addEventListener("visibilitychange", arm);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", arm);
    };
  }, [outdated, prepareReload]);

  async function reload() {
    setBusy(true);
    const ok = prepareReload ? await prepareReload() : true;
    if (ok) return window.location.reload();
    setBusy(false);
    setUnsaved(true);
  }

  if (!outdated) return null;
  return (
    <div
      role="status"
      className="update-notice"
      style={{
        position: "fixed", left: "50%", bottom: 16, transform: "translateX(-50%)", zIndex: 2147483000,
        display: "flex", alignItems: "center", gap: 12, maxWidth: "calc(100vw - 32px)", boxSizing: "border-box",
        padding: "10px 12px 10px 16px", borderRadius: 14, background: "#1f2a44", color: "#fff",
        font: "500 13.5px/1.35 system-ui, -apple-system, Segoe UI, sans-serif", boxShadow: "0 8px 28px rgba(0,0,0,.28)",
      }}
    >
      <span>
        {unsaved
          ? "Bibliarch was updated, but some changes haven’t saved yet, so the page wasn’t reloaded. Try again in a moment."
          : "Bibliarch was updated. Reload to get the newest version. Your work is kept."}
      </span>
      <button
        type="button"
        onClick={() => void reload()}
        disabled={busy}
        style={{ flex: "none", border: 0, borderRadius: 999, padding: "6px 14px", background: "#fff", color: "#1f2a44", font: "600 13px/1 system-ui, sans-serif", cursor: busy ? "progress" : "pointer" }}
      >
        {busy ? "Saving…" : "Reload"}
      </button>
    </div>
  );
}
