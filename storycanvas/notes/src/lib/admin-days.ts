// Calendar-day helpers shared by the admin panels (Players, Playtime, Visitors).
// Days are "2026-11-13" strings in Central time (see activityDay in lib/activity.ts).

export const RANGES = [7, 14, 30, 90, 365] as const;
export type Range = (typeof RANGES)[number];
export const FETCH_DAYS = 366; // the longest range plus today, loaded once

/** A "2026-11-13" calendar date at UTC midnight, so date maths never crosses a time zone. */
export function utc(day: string, minusDays = 0): Date {
  const [y = 1970, m = 1, d = 1] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - minusDays));
}
/** "2026-11-13" minus n days. */
export function shift(day: string, n: number): string {
  return utc(day, n).toISOString().slice(0, 10);
}
export function dayLabel(day: string, style: "short" | "long" = "short"): string {
  return utc(day).toLocaleDateString(undefined, {
    timeZone: "UTC",
    ...(style === "long" ? { weekday: "long", month: "long", day: "numeric" } : { month: "short", day: "numeric" }),
  });
}
/** Oldest → newest: the `range` full days before today, then today (still going). */
export function rangeDays(range: number, today: string): string[] {
  return Array.from({ length: range + 1 }, (_, i) => shift(today, range - i));
}
export const rangeLabel = (r: Range) => (r === 365 ? "1 year" : `${r} days`);
export const pastLabel = (r: Range) => (r === 365 ? "past year" : `past ${r} days`);
export const fmtAvg = (n: number) => (n >= 10 ? Math.round(n).toLocaleString() : n.toFixed(1).replace(/\.0$/, ""));

/** 45s · 12m · 3h 5m */
export function fmtDuration(seconds: number): string {
  const s = Math.round(seconds);
  if (s <= 0) return "0m";
  if (s < 60) return `${s}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60), rest = m % 60;
  return rest ? `${h}h ${rest}m` : `${h}h`;
}

/** A round number at or above n, for a chart's top line. */
export function niceMax(n: number): number {
  if (n <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(n));
  for (const k of [1, 2, 2.5, 5, 10]) if (k * step >= n) return k * step;
  return 10 * step;
}
