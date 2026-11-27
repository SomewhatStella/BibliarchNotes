// Counts how long signed-in people actively use Bibliarch, for the admin's Playtime numbers.
// Time only counts while this tab is on screen AND someone moved, typed, tapped or scrolled in
// the last few minutes, so a tab left open overnight adds nothing. About once a minute (and when
// the tab is hidden) the seconds go to record_playtime, which never credits more than the real
// time since this person's last report from any tab, so two open tabs can't count double.
// Moving between Notes and Books is a full page load: the unsent seconds are handed over in
// localStorage and sent by the next page instead of being lost.
// Notes keeps an identical copy (notes/src/lib/playtime.ts); both use the same keys.
type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ error: unknown }>;
interface Client {
  rpc: unknown;
  auth: { getSession(): Promise<{ data: { session: unknown } }> };
}
export type PlaytimeApp = "notes" | "books";

const CARRY = "bibliarch.playtime.carry.v1";
const TICK = 5_000; // how often to look at the page
const SEND = 60_000; // how often to report
const IDLE = 3 * 60_000; // no input for this long = not playing
const KEEP = 180_000; // most unsent time ever held (matches the database's cap)
const INPUT = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"] as const;

/** Starts counting. Returns a function that stops it. */
export function startPlaytime(getClient: () => Client, app: PlaytimeApp): () => void {
  if (typeof window === "undefined") return () => {};
  let lastInput = Date.now();
  let lastTick = Date.now();
  let lastSend = Date.now();
  let unsent = 0; // milliseconds
  let sending = 0; // milliseconds in a request that hasn't come back yet

  // Seconds a previous page didn't get to send (only if it was moments ago).
  try {
    const carry = JSON.parse(localStorage.getItem(CARRY) || "null");
    localStorage.removeItem(CARRY);
    if (carry && Date.now() - carry.at < 10 * 60_000) unsent = Math.min(KEEP, Math.max(0, Number(carry.ms) || 0));
  } catch {}

  const onInput = () => {
    lastInput = Date.now();
  };

  async function send() {
    lastSend = Date.now();
    const seconds = Math.floor(unsent / 1000);
    if (seconds < 1 || sending) return;
    sending = seconds * 1000;
    unsent -= sending;
    try {
      const client = getClient();
      const { data } = await client.auth.getSession();
      if (!data.session) {
        unsent = 0; // signed out: nobody to count
        return;
      }
      const { error } = await (client.rpc as Rpc).call(client, "record_playtime", { p_app: app, p_seconds: seconds });
      if (error) unsent = Math.min(KEEP, unsent + sending); // e.g. database update not run yet; try again later
    } catch {
      unsent = Math.min(KEEP, unsent + sending);
    } finally {
      sending = 0;
    }
  }

  const tick = () => {
    const now = Date.now();
    // A laptop waking from sleep shouldn't count the hours it was closed.
    const step = Math.min(now - lastTick, 2 * TICK);
    lastTick = now;
    if (document.visibilityState === "visible" && now - lastInput < IDLE) unsent = Math.min(KEEP, unsent + step);
    if (now - lastSend >= SEND) void send();
  };

  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      tick();
      void send();
    } else {
      lastTick = Date.now(); // time spent hidden never counts
      lastInput = Date.now();
    }
  };

  // Leaving the page: hand whatever wasn't confirmed to the next Bibliarch page.
  // (If the last request did get through, the database refuses the repeat anyway.)
  const onLeave = () => {
    tick();
    const ms = unsent + sending;
    if (ms < 1000) return;
    try {
      localStorage.setItem(CARRY, JSON.stringify({ ms, at: Date.now() }));
    } catch {}
  };

  const timer = setInterval(tick, TICK);
  for (const e of INPUT) window.addEventListener(e, onInput, { passive: true, capture: true });
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", onLeave);
  return () => {
    clearInterval(timer);
    for (const e of INPUT) window.removeEventListener(e, onInput, { capture: true });
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", onLeave);
    tick();
    void send();
  };
}
