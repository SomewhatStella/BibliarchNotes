import { dayLabel, fmtAvg, RANGES, shift, type Range } from "@/lib/admin-days";

// Release dates are fixed Central calendar days, just like the admin RPCs.
const launches = [
  { name: "Books", day: "2026-11-05" },
  { name: "Activities", day: "2026-12-19" },
] as const;
export type Launch = (typeof launches)[number];
const week = 7;

export function LaunchControls({ today, range, selected, choose }: {
  today: string;
  range: Range;
  selected?: Launch;
  choose: (launch: Launch | undefined, range: Range) => void;
}) {
  return <div className="admin-launches" role="group" aria-label="Compare launches">
    <span>Compare launches</span>
    {launches.map(launch => {
      if (launch.day > today || launch.day < shift(today, 365)) return null;
      const from = shift(launch.day, week);
      const needed = RANGES.find(r => shift(today, r) <= from) ?? 365;
      const active = launch === selected;
      return <button type="button" key={launch.day} data-launch={launch.name} aria-pressed={active}
        onClick={() => choose(active ? undefined : launch, range < needed ? needed : range)}>
        <i aria-hidden="true" />{launch.name}
        <span>{dayLabel(launch.day)}, {launch.day.slice(0,4)}{launch.day === today && " · Day 1"}</span>
      </button>;
    })}
  </div>;
}

export function LaunchTag({ day }: { day: string }) {
  const launch = launches.find(l => l.day === day);
  return launch ? <span className="admin-launch-tag" data-launch={launch.name}>{launch.name} launch · Day 1</span> : null;
}

export function LaunchMarkers({ days, left, slot, top, bottom }: {
  days: string[]; left: number; slot: number; top: number; bottom: number;
}) {
  return <g pointerEvents="none">
    {launches.map(launch => {
      const i = days.indexOf(launch.day);
      if (i < 0) return null;
      const x = left + (i + 0.5) * slot;
      return <g key={launch.day} data-launch={launch.name} className="admin-launch-mark" transform={`translate(${x},0)`}>
        <title>{launch.name} launch · {dayLabel(launch.day)} · Day 1</title>
        <line y1={top} y2={bottom} stroke="var(--ui-raised)" strokeWidth="3" />
        <line y1={top} y2={bottom} stroke="var(--marker)" strokeDasharray="4 3" strokeWidth="1.7" />
        <path d={`M0 ${top - 10}l5 5 -5 5 -5 -5Z`} fill="var(--marker)" />
      </g>;
    })}
  </g>;
}

type Metric = { label: string; value: (day: string) => number; format?: (n: number) => string };
export function LaunchComparison({ launch, today, firstDay, metrics, historical }: {
  launch: Launch; today: string; firstDay: string | null; metrics: Metric[]; historical?: boolean;
}) {
  // Include the launch day as Day 1, but never average in an unfinished day.
  const after = Array.from({length: week}, (_, i) => shift(launch.day, -i)).filter(day => day < today);
  const before = Array.from({length: after.length || week}, (_, i) => shift(launch.day, i + 1)).reverse();
  const start = before[0]!;
  const end = after[after.length - 1];
  const enough = firstDay && firstDay <= start;
  const span = (a: string, b: string) => a === b ? dayLabel(a) : dayLabel(a) + " – " + dayLabel(b);
  const mean = (days: string[], metric: Metric) => days.reduce((sum, d) => sum + metric.value(d), 0) / days.length;

  return <section className="admin-launch-summary" aria-label={launch.name + " launch comparison"} data-launch={launch.name}>
    <strong>{launch.name} launch · {dayLabel(launch.day)} · Day 1</strong>
    {!enough ? <p>There isn’t enough recorded history before this launch to compare {metrics[0]?.label.toLowerCase()}.</p> : <>
      <p>{end ? "Daily averages for " + span(start, before[before.length - 1]!) + " vs " + span(launch.day, end) :
        "Previous 7-day average vs today so far. Percentage changes start after the first full day."}</p>
      {metrics.map(metric => {
        const prev = mean(before, metric);
        const next = end ? mean(after, metric) : metric.value(today);
        const format = metric.format ?? fmtAvg;
        const change = prev > 0 ? Math.round(100 * (next - prev) / prev) : null;
        return <div key={metric.label}>
          <span>{metric.label}</span>
          <b>{format(prev)} → {format(next)}</b>
          {end && <span>{change === null ? (next === 0 ? "No change" : "From zero") : (change > 0 ? "+" : "") + change + "%"}</span>}
        </div>;
      })}
      {historical && <p>Early player counts are estimates based on sign-ins and saved activity.</p>}
    </>}
  </section>;
}
