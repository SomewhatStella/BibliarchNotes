/*
 * Streaks, the daily prompt, badges, "continue where you left off" and the home-screen tip.
 * Pure logic with no imports, shared by Books (books/src/retention.ts) and Notes
 * (notes/src/lib/retention.ts). The two files must stay identical: a test checks it.
 */

// ── Streak ─────────────────────────────────────────────────────────────────────────────────────
export type Streak = { current: number; best: number; today: boolean; total_days: number; recent: string[] };

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** The `my_streak()` answer, checked. Anything malformed gives null (show nothing). */
export function normalizeStreak(raw: unknown): Streak | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const recent = Array.isArray(r.recent) ? r.recent.filter(isDay) : [];
  const current = count(r.current);
  return { current, best: Math.max(count(r.best), current), today: r.today === true, total_days: count(r.total_days), recent };
}

/** Today's date in America/Chicago, as the database counts days ('YYYY-MM-DD'). */
export function chicagoDay(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(date);
}

/** Adds whole days to a 'YYYY-MM-DD' date. */
export function addDays(day: string, n: number): string {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export type CalendarDay = { day: string; active: boolean; today: boolean };
/** Four weeks ending today, oldest first, for the dot calendar. */
export function calendarDays(today: string, recent: string[], weeks = 4): CalendarDay[] {
  const active = new Set(recent);
  const out: CalendarDay[] = [];
  for (let i = weeks * 7 - 1; i >= 0; i--) {
    const day = addDays(today, -i);
    out.push({ day, active: active.has(day), today: i === 0 });
  }
  return out;
}

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** Short, kind words for the chip and popover. Never guilt. */
export function streakCopy(s: Streak): { chip: string; headline: string; next: string } {
  if (s.current === 0) {
    return { chip: "Start a streak", headline: s.best > 0 ? "New streak starts today" : "Day one starts today", next: "Open Bibliarch on any day to keep a streak going." };
  }
  const restarted = s.current === 1 && s.total_days > 1;
  const headline = restarted ? "New streak starts today" : s.current === 1 ? "Day one of your streak" : `${days(s.current)} in a row`;
  const next = s.today
    ? `Come back tomorrow to make it ${days(s.current + 1)}.`
    : `Stop by today to make it ${days(s.current + 1)}.`;
  return { chip: days(s.current), headline, next: restarted && s.best > 1 ? `${next} Your best so far is ${days(s.best)}.` : next };
}

export const MILESTONES = [3, 7, 14, 30, 50, 100] as const;

/**
 * Which milestone to celebrate now: the highest one reached that hasn't been shown. Every reached
 * milestone is returned in `seen` so a writer who comes in at 8 days isn't later shown "3 days".
 */
export function nextMilestone(current: number, seen: readonly number[]): { show: number | null; seen: number[] } {
  const reached = MILESTONES.filter((m) => current >= m);
  const unseen = reached.filter((m) => !seen.includes(m));
  const show = unseen.length ? unseen[unseen.length - 1] ?? null : null;
  return { show, seen: Array.from(new Set([...seen, ...reached])).sort((a, b) => a - b) };
}

export function milestoneCopy(n: number): string {
  if (n >= 100) return "100 days. That's a real writing life.";
  if (n >= 50) return "50 days of showing up for your story.";
  if (n >= 30) return "A whole month in a row. Wonderful.";
  if (n >= 14) return "Two weeks straight. It's a habit now.";
  if (n >= 7) return "A full week in a row!";
  return "Three days in a row. Nice start!";
}

// ── Daily prompt ───────────────────────────────────────────────────────────────────────────────
export type PromptKind = "Writing" | "Character" | "World";
export type Prompt = { kind: PromptKind; text: string };

const W = (text: string): Prompt => ({ kind: "Writing", text });
const C = (text: string): Prompt => ({ kind: "Character", text });
const P = (text: string): Prompt => ({ kind: "World", text });

export const PROMPTS: readonly Prompt[] = [
  W("Write the first line of a story that begins with a door that should have stayed locked."),
  W("Two people meet at a bus stop in the rain. Only one of them knows they've met before."),
  W("Write a scene told entirely through notes left on a fridge."),
  W("Someone returns a library book forty years late. Why now?"),
  W("Write a goodbye in which nobody actually says goodbye."),
  W("Describe a room so the reader can tell who lives there without being told."),
  W("A character finds a map of their own town with one street they've never seen."),
  W("Write a scene that takes place during the last five minutes of a school day."),
  W("Your hero wins. Write the morning after."),
  W("Start a story with a phone call at 3 a.m. that turns out to be good news."),
  W("Write a chase scene where nobody runs."),
  W("Tell a small moment from the point of view of an object in the room."),
  W("Write an argument between two friends who are both right."),
  W("A letter arrives addressed to someone who hasn't been born yet."),
  W("Write a scene where the weather changes how the conversation goes."),
  W("Something everyone in town believes is a lie. Write the moment one person finds out."),
  W("Write a single page in which a character makes a choice they can't take back."),
  W("End a scene on a question, not an answer."),
  W("Rewrite a scene you've already written from the villain's side."),
  W("Write about a promise kept far too literally."),
  W("A stranger knows your character's name. Write the next sixty seconds."),
  C("What does your main character carry in their pockets, and why each thing?"),
  C("Write your character's worst habit, and the reason they've never broken it."),
  C("What would your character never forgive? Has anyone done it yet?"),
  C("Describe your character through the eyes of someone who dislikes them."),
  C("What's the song your character can't listen to anymore?"),
  C("Your character gets one free afternoon with no obligations. What do they do?"),
  C("Write the lie your character tells most often, and who they tell it to."),
  C("What did your character want to be when they were eight?"),
  C("Give your antagonist a small kindness they do when nobody is watching."),
  C("What is your character secretly proud of?"),
  C("How does your character act when they're tired, hungry or sick?"),
  C("Write a text message your character drafted and never sent."),
  C("Who taught your character the most important thing they know?"),
  C("What does your character notice first when they walk into a room?"),
  C("Your character's room is on fire. Everyone is safe. What one thing do they grab?"),
  C("What's a rumor about your character that isn't true? What's one that is?"),
  C("Write the moment two of your characters realised they could trust each other."),
  C("What scares your bravest character?"),
  C("What would your character's friends say is their best quality? Would your character agree?"),
  C("Write a list of five things your character would never say out loud."),
  P("What do people in your world eat on a holiday, and what's the story behind it?"),
  P("Invent a saying or proverb from your world and the event it came from."),
  P("Who in your world gets to make the rules, and who quietly ignores them?"),
  P("Describe the most ordinary street in your world's biggest city."),
  P("What's something your world has forgotten that it really shouldn't have?"),
  P("Design a job that only exists in your world. Who does it, and what does it pay?"),
  P("What do children in your world play? What do the games teach them?"),
  P("How does news travel in your world, and how often is it wrong?"),
  P("Name a place in your world that people avoid. Is the fear deserved?"),
  P("What does your world's money look like, and what can't it buy?"),
  P("Write a short myth that explains something in your world's sky."),
  P("What is considered rude in your world that would be fine in ours?"),
  P("Describe your world's weather through the clothes people wear."),
  P("Which border in your world is argued about, and why?"),
  P("What does a funeral look like in your world? A wedding?"),
  P("Invent a creature that lives alongside people in your world, and how they get along."),
  P("What's the oldest building in your world, and who looks after it?"),
  P("What technology or magic does everyone in your world take for granted?"),
  P("Write the rules of a sport or contest from your world."),
  P("Sketch a map of one neighbourhood: where do people meet, hide and trade?"),
  W("Write a scene where a character pretends to be calm. Let the reader see through it."),
  C("Give one of your side characters a goal that has nothing to do with the main plot."),
  P("What does your world sound like at night?"),
];

/** Days since 1970-01-01 for a 'YYYY-MM-DD' date. */
export function dayNumber(day: string): number {
  return Math.round(Date.parse(day + "T00:00:00Z") / 86_400_000);
}

/**
 * Everyone gets the same prompt on the same (Central-time) day. Stepping by a number with no
 * common factor with the list length visits every prompt once before repeating, and mixes kinds.
 */
export function promptForDay(day: string, prompts: readonly Prompt[] = PROMPTS): Prompt {
  const n = prompts.length;
  let step = 37;
  while (gcd(step, n) !== 1) step++;
  const i = (((dayNumber(day) * step) % n) + n) % n;
  return prompts[i] ?? prompts[0] ?? { kind: "Writing", text: "Write one sentence about your story." };
}
function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}

// ── Badges ─────────────────────────────────────────────────────────────────────────────────────
/** What this device knows about the writer's work, cached in localStorage by each app. */
export type Progress = { stories?: number; books?: number; words?: number; chaptersFinished?: number };
export type Badge = { id: string; label: string; detail: string; earned: boolean };

export function badges(streak: Pick<Streak, "best" | "total_days"> | null, p: Progress): Badge[] {
  const best = streak?.best ?? 0, total = streak?.total_days ?? 0, words = p.words ?? 0;
  return [
    { id: "first-story", label: "First story", detail: "Started a story in Notes", earned: (p.stories ?? 0) >= 1 },
    { id: "first-book", label: "First book", detail: "Started a book in Books", earned: (p.books ?? 0) >= 1 },
    { id: "first-chapter", label: "Chapter one", detail: "Finished a chapter and started the next", earned: (p.chaptersFinished ?? 0) >= 1 },
    { id: "words-1k", label: "1,000 words", detail: "Written in Books", earned: words >= 1_000 },
    { id: "words-10k", label: "10,000 words", detail: "Written in Books", earned: words >= 10_000 },
    { id: "words-50k", label: "50,000 words", detail: "A novel's worth", earned: words >= 50_000 },
    { id: "streak-7", label: "7-day streak", detail: "A week in a row", earned: best >= 7 },
    { id: "days-30", label: "30 days", detail: "Active on 30 different days", earned: total >= 30 },
  ];
}

/**
 * A chapter counts as finished once it has at least 500 words and the writer has moved on to a
 * later chapter that has words in it. (There's no "done" switch, so this is the honest signal.)
 */
export function finishedChapters(chapterWords: number[]): number {
  let lastWithWords = -1;
  chapterWords.forEach((w, i) => { if (w > 0) lastWithWords = i; });
  return chapterWords.filter((w, i) => i < lastWithWords && w >= 500).length;
}

export const PROGRESS_KEY = "bibliarch.progress.v1";
export function readProgress(): Progress {
  try {
    const v = JSON.parse(localStorage.getItem(PROGRESS_KEY) || "null");
    return v && typeof v === "object" ? (v as Progress) : {};
  } catch {
    return {};
  }
}
/** Badges are kept once earned, so each number only ever goes up. */
export function mergeProgress(now: Progress, patch: Progress): Progress {
  const next: Progress = { ...now };
  for (const k of ["stories", "books", "words", "chaptersFinished"] as const) {
    const v = patch[k];
    if (typeof v === "number" && Number.isFinite(v)) next[k] = Math.max(next[k] ?? 0, v);
  }
  return next;
}
/** Merges this app's numbers into the shared cache. Returns true when something changed. */
export function saveProgress(patch: Progress): boolean {
  try {
    const now = readProgress();
    const next = mergeProgress(now, patch);
    if (JSON.stringify(next) === JSON.stringify(now)) return false;
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

// ── Continue where you left off ────────────────────────────────────────────────────────────────
export type LastUsed = { app: "books" | "notes"; path: string; title: string; at: number };
export const LAST_USED_KEY = "bibliarch.last-used.v1";

/** Only same-site paths into Books or Notes are accepted (it becomes a link). */
export function parseLastUsed(raw: string | null): LastUsed | null {
  try {
    const v = JSON.parse(raw || "null") as Partial<LastUsed> | null;
    if (!v || (v.app !== "books" && v.app !== "notes") || typeof v.path !== "string") return null;
    const prefix = v.app === "books" ? "/books" : "/notes/";
    if (!v.path.startsWith(prefix) || v.path.startsWith("//") || /[\s\\]/.test(v.path)) return null;
    return { app: v.app, path: v.path, title: typeof v.title === "string" ? v.title.slice(0, 120) : "", at: typeof v.at === "number" ? v.at : 0 };
  } catch {
    return null;
  }
}
export function readLastUsed(): LastUsed | null {
  try {
    return parseLastUsed(localStorage.getItem(LAST_USED_KEY));
  } catch {
    return null;
  }
}
export function rememberLastUsed(app: LastUsed["app"], path: string, title: string): void {
  try {
    const v = parseLastUsed(JSON.stringify({ app, path, title, at: Date.now() }));
    if (v) localStorage.setItem(LAST_USED_KEY, JSON.stringify(v));
  } catch {
    /* remembering is a convenience */
  }
}

// ── Seen milestones / dismissed tips ───────────────────────────────────────────────────────────
export const MILESTONES_KEY = "bibliarch.streak-milestones.v1";
export const INSTALL_TIP_KEY = "bibliarch.install-tip.v1";
export const PROMPT_DISMISS_KEY = "bibliarch.prompt-dismissed.v1";

/** Home-screen tip: phones only, not already installed, after the second active day, once. */
export function shouldShowInstallTip(o: { phone: boolean; standalone: boolean; totalDays: number; dismissed: boolean }): boolean {
  return o.phone && !o.standalone && !o.dismissed && o.totalDays >= 2;
}
export function isIOS(userAgent: string, maxTouchPoints = 0): boolean {
  return /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

// ── Welcome tour ───────────────────────────────────────────────────────────────────────────────
/** Per account on this device: the Central-time day the welcome tour was last shown. */
export const WELCOME_KEY = "bibliarch.welcome-tour.v1";
/** "A long time": this many days with no visit before the tour comes back. */
export const AWAY_DAYS = 21;
const NEW_ACCOUNT_DAYS = 7;
export type WelcomeReason = "new" | "returning";

/**
 * Whether to show the welcome tour now. New accounts (under a week old) see it once; anyone who
 * comes back after AWAY_DAYS or more without a visit sees it again, at most once per absence.
 * `streak` must already include today's visit (record_activity runs first).
 */
export function welcomeReason(o: { createdAt?: string | null; streak: Streak; today: string; seenDay?: string | null }): WelcomeReason | null {
  const today = dayNumber(o.today);
  if (o.seenDay && isDay(o.seenDay) && today - dayNumber(o.seenDay) < AWAY_DAYS) return null;
  const created = o.createdAt && !isNaN(Date.parse(o.createdAt)) ? dayNumber(chicagoDay(new Date(o.createdAt))) : null;
  if (created !== null && today - created < NEW_ACCOUNT_DAYS) return o.seenDay ? null : "new";
  // `recent` covers 28 days. A visit before those 28 days shows up only in total_days.
  const before = o.streak.recent.filter((d) => d < o.today).sort();
  const last = before[before.length - 1];
  if (last) return today - dayNumber(last) >= AWAY_DAYS ? "returning" : null;
  const earlier = o.streak.total_days - (o.streak.today ? 1 : 0) > 0;
  // No visit in 28 days: away. No visit ever recorded on an older account: visits were only
  // recorded from Nov 13 2026, so this person hasn't been here since at least then.
  return earlier || (created !== null && today - created >= AWAY_DAYS) ? "returning" : null;
}

export function readWelcomeSeen(uid: string): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(WELCOME_KEY) || "{}") as Record<string, unknown>;
    return typeof v[uid] === "string" ? (v[uid] as string) : null;
  } catch {
    return null;
  }
}
export function markWelcomeSeen(uid: string, day: string): void {
  try {
    const v = JSON.parse(localStorage.getItem(WELCOME_KEY) || "{}") as Record<string, unknown>;
    localStorage.setItem(WELCOME_KEY, JSON.stringify({ ...(v && typeof v === "object" ? v : {}), [uid]: day }));
  } catch {
    /* storage blocked: the tour may show again, which is harmless */
  }
}
