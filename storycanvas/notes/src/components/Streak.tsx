"use client";
/*
 * Account streak chip + popover, milestone toast, daily prompt and the add-to-home-screen tip.
 * The same file lives in Books (books/src/Streak.tsx) and Notes (notes/src/components/Streak.tsx);
 * only the retention import differs. Keep them in step (a test checks). Styles: retention.css.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  badges, calendarDays, chicagoDay, INSTALL_TIP_KEY, isIOS, milestoneCopy, MILESTONES_KEY, nextMilestone, normalizeStreak,
  promptForDay, readProgress, saveProgress, shouldShowInstallTip, streakCopy, type Prompt, type Streak,
} from "../lib/retention";

/** The few Supabase calls used here (both apps' clients fit). */
type Client = {
  auth: { getSession(): Promise<{ data: { session: { user: { id: string; created_at?: string } } | null } }> };
  rpc(fn: string): PromiseLike<{ data: unknown; error: unknown }>;
  from(table: string): { select(cols: string, o: { count: "exact"; head: true }): { eq(col: string, v: string): PromiseLike<{ count: number | null; error: unknown }> } };
};
export type AccountState = { uid: string; streak: Streak; createdAt?: string } | null;

// Same key and day as both apps' activity pings, so today's visit is recorded once.
const ACTIVITY_KEY = "bibliarch.activity.v1";
let cache: { day: string; promise: Promise<AccountState> } | null = null;

async function fetchState(getClient: () => unknown): Promise<AccountState> {
  try {
    const client = getClient() as Client;
    const { data } = await client.auth.getSession();
    const uid = data.session?.user.id;
    const createdAt = data.session?.user.created_at;
    if (!uid) return null; // guests see nothing
    // Record today first so the streak includes it.
    const mark = `${uid}:${chicagoDay()}`;
    let marked = false;
    try { marked = localStorage.getItem(ACTIVITY_KEY) === mark; } catch { /* private mode */ }
    if (!marked) {
      const { error } = await client.rpc("record_activity");
      if (!error) try { localStorage.setItem(ACTIVITY_KEY, mark); } catch { /* optional */ }
    }
    const { data: raw, error } = await client.rpc("my_streak");
    if (error) return null;
    const streak = normalizeStreak(raw);
    if (!streak) return null;
    // Cheap head-only counts for the "first story / first book" badges, on any device.
    const counted = (table: string, col: string) =>
      Promise.resolve(client.from(table).select("id", { count: "exact", head: true }).eq(col, uid)).then((r) => (r.error ? undefined : r.count ?? undefined), () => undefined);
    void Promise.all([counted("stories", "user_id"), counted("books_projects", "owner_id")]).then(([stories, books]) => {
      saveProgress({ ...(stories !== undefined && { stories }), ...(books !== undefined && { books }) });
    });
    return { uid, streak, createdAt };
  } catch {
    return null; // a streak must never get in the way of writing
  }
}

function loadState(getClient: () => unknown, fresh = false): Promise<AccountState> {
  const day = chicagoDay();
  if (fresh || !cache || cache.day !== day) cache = { day, promise: fetchState(getClient) };
  return cache.promise;
}

/** The signed-in writer's streak from the database, or null for guests (and on any error). */
export function useAccountStreak(getClient: () => unknown): AccountState {
  const [state, setState] = useState<AccountState>(null);
  useEffect(() => {
    let live = true;
    const run = (fresh?: boolean) => loadState(getClient, fresh).then((s) => { if (live) setState(s); });
    void run();
    // A tab left open past midnight (Central) picks up the new day.
    const back = () => { if (document.visibilityState === "visible" && cache?.day !== chicagoDay()) void run(true); };
    document.addEventListener("visibilitychange", back);
    return () => { live = false; document.removeEventListener("visibilitychange", back); };
  }, [getClient]);
  return state;
}

const Flame = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-4-1-6 1-9z" /></svg>
);

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    const t = document.createElement("textarea");
    t.value = text; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    const ok = document.execCommand("copy");
    t.remove();
    return ok;
  } catch { return false; }
}

export function CopyButton({ text, className = "retention-btn" }: { text: string; className?: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(false), 1800); return () => clearTimeout(t); }, [done]);
  return <button type="button" className={className} onClick={async () => setDone(await copyText(text))}>{done ? "Copied" : "Copy"}</button>;
}

/** "Today's prompt": the same for everyone on a given day. */
export function DailyPrompt({ compact = false, action }: { compact?: boolean; action?: (p: Prompt) => ReactNode }) {
  // Chosen after mount so the server's date never disagrees with the reader's.
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [date, setDate] = useState("");
  useEffect(() => {
    const day = chicagoDay();
    setPrompt(promptForDay(day));
    setDate(new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(new Date(day + "T12:00:00Z")));
  }, []);
  return (
    <section className={`daily-prompt${compact ? " is-compact" : ""}`} aria-label="Today's prompt">
      <p className="daily-prompt-kicker">Today&rsquo;s prompt{date && <span> · <time dateTime={chicagoDay()}>{date}</time></span>}{prompt && <span> · {prompt.kind}</span>}</p>
      <p className="daily-prompt-text">{prompt?.text ?? " "}</p>
      {prompt && <div className="daily-prompt-actions">{action?.(prompt)}<CopyButton text={prompt.text} /></div>}
    </section>
  );
}

function StreakPopover({ state, showPrompt, onClose, anchor, placement }: { state: NonNullable<AccountState>; showPrompt: boolean; onClose: () => void; anchor: HTMLElement | null; placement: "up" | "down" }) {
  const { streak } = state;
  const copy = streakCopy(streak);
  const cal = calendarDays(chicagoDay(), streak.recent);
  const earned = badges(streak, readProgress()).filter((b) => b.earned);
  const total = badges(null, {}).length;
  const [pos, setPos] = useState<CSSProperties>({ visibility: "hidden" });
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Fixed position from the chip, kept on screen (works in a status bar, a header or at 375px).
    const place = () => {
      const r = anchor?.getBoundingClientRect(), vw = window.innerWidth, w = Math.min(300, vw - 24);
      if (!r) return;
      const left = Math.max(12, Math.min(r.left, vw - w - 12));
      setPos(placement === "up" ? { left, width: w, bottom: window.innerHeight - r.top + 8 } : { left, width: w, top: r.bottom + 8 });
    };
    place();
    window.addEventListener("resize", place);
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node) && !anchor?.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", esc);
    return () => { window.removeEventListener("resize", place); document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [anchor, placement, onClose]);
  return (
    <div className="streak-pop" role="dialog" aria-label="Your streak" ref={ref} style={pos}>
      <div className="streak-pop-head">
        <span className={`streak-pop-flame${streak.current ? "" : " is-off"}`}><Flame size={22} /></span>
        <div>
          <strong>{copy.headline}</strong>
          <small>Best {streak.best} {streak.best === 1 ? "day" : "days"} · {streak.total_days} {streak.total_days === 1 ? "day" : "days"} in all</small>
        </div>
      </div>
      <p className="streak-pop-next">{copy.next}</p>
      <div className="streak-cal" role="img" aria-label={`Last four weeks: active on ${cal.filter((d) => d.active).length} of 28 days`}>
        {cal.map((d) => <span key={d.day} title={d.day} className={`${d.active ? "is-on" : ""}${d.today ? " is-today" : ""}`} />)}
      </div>
      {showPrompt && <DailyPrompt compact />}
      <div className="streak-badges">
        <p>Badges <span>{earned.length} of {total}</span></p>
        {earned.length ? (
          <ul>{earned.map((b) => <li key={b.id} title={b.detail}>{b.label}</li>)}</ul>
        ) : (
          <small>Start a story or a book to earn your first one.</small>
        )}
      </div>
    </div>
  );
}

function MilestoneToast({ state }: { state: NonNullable<AccountState> }) {
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    const key = `${MILESTONES_KEY}:${state.uid}`;
    let seen: number[] = [];
    try { const v = JSON.parse(localStorage.getItem(key) || "[]"); if (Array.isArray(v)) seen = v.filter((n): n is number => typeof n === "number"); } catch { return; }
    const r = nextMilestone(state.streak.current, seen);
    try { localStorage.setItem(key, JSON.stringify(r.seen)); } catch { return; } // can't remember it: don't show it
    if (r.show) setShown(r.show);
  }, [state]);
  useEffect(() => { if (!shown) return; const t = setTimeout(() => setShown(null), 7000); return () => clearTimeout(t); }, [shown]);
  if (!shown) return null;
  return (
    <div className="streak-toast" role="status">
      <span className="streak-toast-icon"><Flame size={18} /></span>
      <div><strong>{shown}-day streak!</strong><small>{milestoneCopy(shown)}</small></div>
      <button type="button" aria-label="Dismiss" onClick={() => setShown(null)}>×</button>
    </div>
  );
}

type InstallEvent = Event & { prompt(): Promise<void>; userChoice?: Promise<{ outcome: string }> };

/** "Add Bibliarch to your home screen", on phones, from the second active day, once. */
export function InstallTip({ totalDays }: { totalDays: number }) {
  const [mode, setMode] = useState<null | "ios" | "prompt" | "menu">(null);
  const deferred = useRef<InstallEvent | null>(null);
  useEffect(() => {
    let dismissed = false;
    try { dismissed = !!localStorage.getItem(INSTALL_TIP_KEY); } catch { return; }
    const phone = window.matchMedia("(max-width: 820px) and (pointer: coarse)").matches;
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (!shouldShowInstallTip({ phone, standalone, totalDays, dismissed })) return;
    const ios = isIOS(navigator.userAgent, navigator.maxTouchPoints);
    const onPrompt = (e: Event) => { e.preventDefault(); deferred.current = e as InstallEvent; setMode("prompt"); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    // Chrome fires beforeinstallprompt shortly after load; other browsers get menu directions.
    const t = setTimeout(() => setMode((m) => m ?? (ios ? "ios" : "menu")), ios ? 1500 : 4000);
    return () => { clearTimeout(t); window.removeEventListener("beforeinstallprompt", onPrompt); };
  }, [totalDays]);
  const close = () => { try { localStorage.setItem(INSTALL_TIP_KEY, String(Date.now())); } catch { /* shows again next time */ } setMode(null); };
  if (!mode) return null;
  return (
    <div className="install-tip" role="dialog" aria-label="Add Bibliarch to your home screen">
      <div>
        <strong>Add Bibliarch to your home screen</strong>
        {mode === "ios" && <small>Tap the Share button <span aria-hidden="true">(□↑)</span>, then <b>Add to Home Screen</b>. Your story is one tap away.</small>}
        {mode === "menu" && <small>Open your browser menu and choose <b>Add to Home screen</b>. Your story is one tap away.</small>}
        {mode === "prompt" && <small>Open your stories in one tap, like an app.</small>}
      </div>
      <div className="install-tip-actions">
        {mode === "prompt" && <button type="button" className="retention-btn is-primary" onClick={async () => { try { await deferred.current?.prompt(); } catch { /* already used */ } close(); }}>Add</button>}
        <button type="button" className="retention-btn" onClick={close}>{mode === "prompt" ? "Not now" : "Got it"}</button>
      </div>
    </div>
  );
}

/**
 * The streak chip (nothing at all for guests, or `fallback`). Tapping it opens the popover with the
 * calendar, badges and optionally today's prompt. Also hosts the milestone toast and home-screen tip.
 */
export function AccountStreak({ getClient, placement = "down", showPrompt = false, fallback = null, className = "" }: { getClient: () => unknown; placement?: "up" | "down"; showPrompt?: boolean; fallback?: ReactNode; className?: string }) {
  const state = useAccountStreak(getClient);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = useRef(() => setOpen(false)).current;
  if (!state) return <>{fallback}</>;
  const copy = streakCopy(state.streak);
  return (
    <span className={`streak-chip ${className}`}>
      <button ref={button} type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        title={`${copy.headline}. ${copy.next}`} className={`streak-chip-btn${state.streak.current ? "" : " is-off"}`}>
        <Flame /><span>{copy.chip}</span>
      </button>
      {/* On <body>, away from toolbar and status-bar styles. */}
      {createPortal(<>
        {open && <StreakPopover state={state} showPrompt={showPrompt} onClose={close} anchor={button.current} placement={placement} />}
        <MilestoneToast state={state} />
        <InstallTip totalDays={state.streak.total_days} />
      </>, document.body)}
    </span>
  );
}
