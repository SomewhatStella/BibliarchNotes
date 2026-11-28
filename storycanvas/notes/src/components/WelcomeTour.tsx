"use client";
/*
 * A short welcome tour of Bibliarch: shown once to new accounts, and again to anyone who comes back
 * after three weeks or more away (rule: welcomeReason in retention.ts). It runs on the Notes
 * dashboard and the Books library, whichever the person lands on first; both share one "seen" mark.
 * Each step points a spotlight at something on the page; a step whose target isn't there is skipped.
 * The same file lives in Books (books/src/WelcomeTour.tsx) and Notes (notes/src/components/WelcomeTour.tsx);
 * only the retention import differs. Keep them in step (a test checks). Styles: retention.css.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { chicagoDay, markWelcomeSeen, readWelcomeSeen, welcomeReason, type WelcomeReason } from "../lib/retention";
import { useAccountStreak } from "./Streak";

type App = "notes" | "books";
type Step = { target?: string; title: string; body: string };

// The Notes board has its own tour (TutorialTour); someone back after a long time gets it again too.
const BOARD_TOUR_KEY = "bibliarch-notes:tutorial-done:v1";

function stepsFor(app: App, reason: WelcomeReason): Step[] {
  const hello: Step = reason === "new"
    ? { title: "Welcome to Bibliarch!", body: "Here’s a quick look around, so you know where everything is. It takes about 30 seconds." }
    : { title: "Welcome back!", body: "It’s been a while, so here’s a quick reminder of where everything is. Your work is right where you left it." };
  const spaces: Step = {
    target: "[data-tour=workspaces]",
    title: "Two places to work",
    body: "Notes is for planning: boards for your characters, places and plot. Books is where you write the actual pages and turn them into a real book. Switch between them up here. One account works for both.",
  };
  const streak: Step = { target: ".streak-chip", title: "Your streak", body: "Every day you open Bibliarch counts. Tap the flame to see your calendar, your badges and today’s writing prompt." };
  const videos = "The Home page has short videos for every feature if you want to see more.";
  if (app === "notes") return [
    hello,
    spaces,
    { target: ".welcome-panel, [data-tour=new-story]", title: "Start a story", body: "Each story is a board you fill with cards: characters, places, notes, lists and timelines. The Story planner gives you ready-made folders, so you only fill in the blanks." },
    { target: ".continue-card", title: "Pick up where you left off", body: "Your last story is always here. Click it to open its board." },
    { target: ".daily-prompt", title: "A prompt every day", body: "Stuck? There’s a new prompt each day. Add it to any story, in the section you choose." },
    streak,
    { title: "You’re all set", body: `Inside a story, the ? button at the top shows you how the board works. ${videos}` },
  ];
  return [
    hello,
    spaces,
    { target: ".book-presets", title: "Start a book", body: "Pick a style or a blank book. You write straight onto real pages, and new pages appear as you go." },
    { target: ".preset-import", title: "Already have a draft?", body: "Import a Word or Google Docs file and Bibliarch splits it into chapters for you." },
    { target: ".saved-books", title: "Your books", body: "Everything you’ve started is here. Click a book to keep writing." },
    streak,
    { title: "You’re all set", body: `Inside a book, Preview & export makes a print-ready PDF or an e-book whenever you’re ready. ${videos}` },
  ];
}

function findTarget(selector?: string): HTMLElement | null {
  if (!selector) return null;
  return Array.from(document.querySelectorAll<HTMLElement>(selector)).find((el) => el.getClientRects().length > 0) ?? null;
}

function storageWorks(): boolean {
  try {
    localStorage.setItem("bibliarch.storage-check", "1");
    localStorage.removeItem("bibliarch.storage-check");
    return true;
  } catch {
    return false; // no way to remember it was seen: don't show it on every visit
  }
}

/** Opens the tour by itself when the account calls for it. Renders nothing otherwise. */
export default function WelcomeTour({ app, getClient }: { app: App; getClient: () => unknown }) {
  const state = useAccountStreak(getClient);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const decided = useRef(false);

  useEffect(() => {
    if (!state || decided.current) return;
    decided.current = true;
    const today = chicagoDay();
    if (!storageWorks()) return;
    const reason = welcomeReason({ createdAt: state.createdAt, streak: state.streak, today, seenDay: readWelcomeSeen(state.uid) });
    if (!reason) return;
    // Let the page finish drawing (stories, books, the prompt) so the steps can find their targets.
    const t = setTimeout(() => {
      const all = stepsFor(app, reason).filter((s) => !s.target || findTarget(s.target));
      markWelcomeSeen(state.uid, today);
      if (reason === "returning") try { localStorage.removeItem(BOARD_TOUR_KEY); } catch { /* optional */ }
      setSteps(all);
    }, 900);
    return () => clearTimeout(t);
  }, [state, app]);

  if (!steps || typeof document === "undefined") return null;
  return createPortal(<Tour steps={steps} onClose={() => setSteps(null)} />, document.body);
}

type Rect = { top: number; left: number; width: number; height: number };
const PAD = 6;

function Tour({ steps, onClose }: { steps: Step[]; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [view, setView] = useState({ w: 0, h: 0 });
  const card = useRef<HTMLDivElement>(null);
  const step = steps[index] ?? steps[0]!;
  const last = index >= steps.length - 1;

  const measure = useCallback(() => {
    setView({ w: window.innerWidth, h: window.innerHeight });
    const el = findTarget(step.target);
    if (!el) return setRect(null);
    const r = el.getBoundingClientRect();
    setRect({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 });
  }, [step.target]);

  useLayoutEffect(() => {
    findTarget(step.target)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    measure();
  }, [measure, step.target]);

  useEffect(() => {
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => { window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [measure]);

  // Focus moves into the tour, and back where it was when the tour ends.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    return () => previous?.focus?.();
  }, []);
  useEffect(() => { card.current?.focus(); }, [index]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); }
      else if (e.key === "ArrowRight" && !last) { e.stopPropagation(); setIndex((i) => i + 1); }
      else if (e.key === "ArrowLeft" && index > 0) { e.stopPropagation(); setIndex((i) => i - 1); }
      else if (e.key === "Tab" && card.current) {
        const items = Array.from(card.current.querySelectorAll<HTMLElement>("button, a[href]"));
        const first = items[0], lastItem = items[items.length - 1];
        if (!first || !lastItem) return;
        if (e.shiftKey && (document.activeElement === first || document.activeElement === card.current)) { e.preventDefault(); lastItem.focus(); }
        else if (!e.shiftKey && document.activeElement === lastItem) { e.preventDefault(); first.focus(); }
      }
    }
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose, index, last]);

  // Phones: a sheet along the bottom (or the top, when the spotlight is low on the screen).
  // Wider screens: beside the spotlight (right, below, then above), else centred.
  const phone = view.w > 0 && view.w < 560;
  const W = Math.min(360, view.w - 32);
  let style: CSSProperties;
  if (phone) {
    const low = rect && rect.top + rect.height / 2 > view.h / 2;
    style = low ? { left: 12, right: 12, top: 12 } : { left: 12, right: 12, bottom: 12 };
  } else {
    let pos: { left: number; top: number };
    if (!rect) pos = { left: (view.w - W) / 2, top: Math.max(16, view.h / 2 - 130) };
    else if (rect.left + rect.width + 16 + W < view.w) pos = { left: rect.left + rect.width + 16, top: rect.top };
    else if (rect.top + rect.height + 250 < view.h) pos = { left: rect.left, top: rect.top + rect.height + 12 };
    else pos = { left: rect.left, top: rect.top - 262 };
    style = { width: W, left: Math.max(16, Math.min(view.w - W - 16, pos.left)), top: Math.max(16, Math.min(view.h - 270, pos.top)) };
  }

  return (
    <div className="welcome-tour">
      <div className={`welcome-tour-shade${rect ? "" : " is-dim"}`} onClick={onClose} />
      {rect && <div aria-hidden="true" className="welcome-tour-spot" style={rect} />}
      <div ref={card} role="dialog" aria-modal="true" aria-labelledby="welcome-tour-title" aria-describedby="welcome-tour-body" tabIndex={-1} className="welcome-tour-card" style={style}>
        <div className="welcome-tour-head">
          <p>{steps.length > 1 ? `${index + 1} of ${steps.length}` : "Tip"}</p>
          <button type="button" onClick={onClose} aria-label="Close the tour">×</button>
        </div>
        <h2 id="welcome-tour-title">{step.title}</h2>
        <p id="welcome-tour-body">{step.body}</p>
        <div className="welcome-tour-dots" aria-hidden="true">{steps.map((_, i) => <span key={i} className={i === index ? "is-on" : ""} />)}</div>
        <div className="welcome-tour-actions">
          {!last && <button type="button" className="welcome-tour-skip" onClick={onClose}>Skip</button>}
          <span />
          {index > 0 && <button type="button" className="retention-btn" onClick={() => setIndex((i) => i - 1)}>Back</button>}
          <button type="button" className="retention-btn is-primary" onClick={() => (last ? onClose() : setIndex((i) => i + 1))}>
            {last ? "Start writing" : index === 0 ? "Show me around" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
