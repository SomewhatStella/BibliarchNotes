"use client";

import { LaunchComparison, LaunchMarkers, LaunchTag, type Launch } from "@/components/AdminLaunches";
import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fetchAllRows, type AdminPerson } from "@/lib/admin";
import { activityDay } from "@/lib/activity";
import { dayLabel as label, fmtDuration as dur, niceMax, pastLabel, rangeDays, shift, type Range } from "@/lib/admin-days";
import { Stat } from "@/components/AdminBits";

import { blank, groupSections, sectionReach, sections, titles, total, type Day, type Row, type Split } from "@/lib/sections";

export interface PlaytimeSummary {
  today: number;
  yesterday: number;
}

const nameOf = (p: AdminPerson | undefined) => p?.username ?? p?.email ?? "Deleted account";
const TOP = 10;

export function PlaytimePanel({
  range,
  launch,
  who,
  hideMarked,
  onSummary,
}: {
  range: Range;
  launch?: Launch;
  who: Map<string, AdminPerson>;
  hideMarked: boolean;
  onSummary?: (s: PlaytimeSummary) => void;
}) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [missing, setMissing] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => { setPicked(launch?.day ?? null); }, [launch]);
  const [hover, setHover] = useState<string | null>(null);
  const [asTable, setAsTable] = useState(false);
  const [allPlayers, setAllPlayers] = useState(false);
  const today = activityDay();

  const [loaded, setLoaded] = useState({ today: "", days: 0 });
  useEffect(() => {
    if(loaded.today===today && loaded.days>=range+1){setMissing(false);return;}
    let active=true;
    setMissing(false);
    const supabase = createClient();
    fetchAllRows<Row>(
      (from, to) =>
        supabase.rpc("admin_section_time" as never, { p_days: range+1 } as never).range(from, to) as unknown as PromiseLike<{
          data: Row[] | null;
          error: { message: string } | null;
        }>,
    )
      .then(data => {
        if(!active)return;
        setLoaded({ today, days: range + 1 });
        setRows(data);
      })
      .catch(() => {
        if(!active)return;
        setMissing(true);
      });
    return ()=>{active=false;};
  }, [range,today,loaded]);

  const days = useMemo(() => rangeDays(range, today), [range, today]);

  const byDay = useMemo(() => groupSections(rows ?? [], id => !hideMarked || !who.get(id)?.classification), [rows, who, hideMarked]);
  const reach = useMemo(() => sectionReach(rows ?? [], days[0]!, today, id => !hideMarked || !who.get(id)?.classification),
    [rows, days, today, who, hideMarked]);
  const visible = sections.filter(key => key !== "legacy" || reach.counts.legacy > 0);
  const describe = (split: Split) => visible.map(k => titles[k]+" "+dur(split[k])).join(" · ");

  const firstTracked = useMemo(() => (rows ?? []).reduce<string | null>((a, r) => (!a || r.day < a ? r.day : a), null), [rows]);

  const stats = useMemo(() => {
    const past = days.slice(0, -1);
    const at = (d: string) => byDay.get(d);
    let sum = 0, personDays = 0, busiest: string | null = null;
    const players = new Set<string>();
    for (const d of past) {
      const day = at(d);
      if (!day) continue;
      sum += total(day);
      personDays += day.people.size;
      for (const id of day.people.keys()) players.add(id);
      if (!busiest || total(day) > total(at(busiest)!)) busiest = d;
    }
    return {
      today: at(today) ? total(at(today)!) : 0,
      yesterday: at(shift(today, 1)) ? total(at(shift(today, 1))!) : 0,
      average: sum / past.length,
      perPlayerDay: personDays ? sum / personDays : 0,
      perPlayer: players.size ? sum / players.size : 0,
      busiest,
      sum,
      players: players.size,
    };
  }, [days, byDay, today]);

  useEffect(() => {
    if (rows !== null && !missing) onSummary?.({ today: stats.today, yesterday: stats.yesterday });
  }, [rows, missing, stats, onSummary]);

  // Everyone's time across the chart's days (today included), most first.
  const leaders = useMemo(() => {
    const m = new Map<string, Split & { days: number }>();
    for (const d of days) {
      for (const [id, s] of byDay.get(d)?.people ?? []) {
        const p = m.get(id) ?? { ...blank(), days: 0 };
        for (const key of sections) p[key] += s[key];
        p.days += 1;
        m.set(id, p);
      }
    }
    return [...m.entries()].map(([id, s]) => ({ id, ...s })).sort((a, b) => total(b) - total(a));
  }, [days, byDay]);

  const shown = picked && days.includes(picked) ? picked : today;
  const shownTracked = firstTracked && firstTracked <= shown;
  const shownPeople = [...(byDay.get(shown)?.people ?? [])].map(([id, s]) => ({ id, ...s })).sort((a, b) => total(b) - total(a));
  const past = pastLabel(range);
  const startedInside = firstTracked && days[0] && firstTracked > days[0] ? firstTracked : null;

  return (
    <section className="admin-activity" aria-labelledby="playtime-title">
      <div className="admin-activity-head">
        <h2 id="playtime-title" className="admin-section-title">
          Playtime
        </h2>
        <span className="admin-muted">Active time for signed-in accounts</span>
      </div>

      {missing ? (
        <p className="admin-note admin-note-bad">
          Couldn’t load playtime. Check your connection, admin access and the section time migration.
        </p>
      ) : rows === null || loaded.days < range + 1 ? (
        <div className="admin-activity-loading">
          <Loader2 size={18} className="animate-spin" /> Adding up…
        </div>
      ) : (
        <>
          {!firstTracked ? (
            <p className="admin-note">No playtime recorded in this range.</p>
          ) : (
            startedInside && <p className="admin-note">The first activity in this range was {label(startedInside, "long")}.</p>
          )}
          {launch && <LaunchComparison launch={launch} today={today}
            firstDay={firstTracked && days[0] && days[0] > firstTracked ? days[0] : firstTracked}
            metrics={[{label: "Playtime", value: d => total(byDay.get(d) ?? blank()), format: dur}]} />}
          <div className="admin-stats admin-activity-stats admin-stats-4">
            <Stat value={dur(stats.today)} label="Today so far" tone="info" />
            <Stat value={dur(stats.yesterday)} label="Yesterday" />
            <Stat value={dur(stats.average)} label={`Average a day, ${past}`} tone="good" />
            <Stat value={dur(stats.perPlayerDay)} label="Each player, on a day they played" tone="good" />
            <Stat
              value={dur(stats.busiest ? total(byDay.get(stats.busiest)!) : 0)}
              label={stats.busiest ? `Busiest day · ${label(stats.busiest)}` : "Busiest day"}
            />
            <Stat value={dur(stats.sum)} label={`Total, ${past}`} />
            <Stat value={stats.players} label={`Players, ${past}`} />
            <Stat value={dur(stats.perPlayer)} label={`Each player in total, ${past}`} tone="warm" />
          </div>

          <h3 className="admin-h2">By section · {past} and today</h3>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Section</th><th className="num">People today</th><th className="num">Unique people</th><th className="num">Active time</th><th className="num">Per person</th></tr></thead>
              <tbody>{visible.map(key => (
                <tr key={key}>
                  <th scope="row"><i className={"admin-key admin-key-"+key} /> {titles[key]}</th>
                  <td className="num">{reach.today[key]}</td>
                  <td className="num">{reach.counts[key]}</td>
                  <td className="num">{dur(reach.seconds[key])}</td>
                  <td className="num">{reach.counts[key] ? dur(reach.seconds[key] / reach.counts[key]) : "–"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <p className="admin-muted">{reach.multiple.toLocaleString()} used two or more sections. Each account counts once per section.
            {reach.counts.legacy > 0 && " Earlier versions combined Home and Books. Those visits are excluded from the multi-section count."}</p>
          <PlayChart firstTracked={firstTracked} days={days} byDay={byDay} average={stats.average} today={today} picked={shown} hover={hover} onHover={setHover} onPick={setPicked} />

          <div className="admin-activity-foot">
            <span className="admin-muted">Tap a bar to see who played that day.</span>
            <button type="button" className="admin-link-button" onClick={() => setAsTable((v) => !v)} aria-expanded={asTable}>
              {asTable ? "Hide the table" : "Show as a table"}
            </button>
          </div>

          {asTable && (
            <div className="admin-table-wrap admin-activity-table">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Day</th>
                    <th className="num">Playtime</th>
                    {visible.map(key => <th key={key} className="num">{titles[key]}</th>)}
                    <th className="num">Players</th>
                    <th className="num">Each player</th>
                  </tr>
                </thead>
                <tbody>
                  {[...days].reverse().map((d) => {
                    const day = byDay.get(d);
                    const n = day?.people.size ?? 0;
                    return (
                      <tr key={d} onClick={() => setPicked(d)} className={d === shown ? "is-picked" : ""}>
                        <td>
                          {label(d, "long")}<LaunchTag day={d} />
                          {d === today && <span className="admin-muted"> · so far</span>}
                        </td>
                        {!firstTracked || d < firstTracked ? <td colSpan={visible.length + 3} className="admin-muted">No recorded data</td> : <>
                        <td className="num">{dur(day ? total(day) : 0)}</td>
                        {visible.map(key => <td key={key} className="num">{dur(day?.[key] ?? 0)}</td>)}
                        <td className="num">{n}</td>
                        <td className="num">{n ? dur(total(day!) / n) : "–"}</td>
                        </>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="admin-day-detail">
            <p className="admin-h2">
              {shown === today ? "Today" : label(shown, "long")}{shownTracked && " · " + dur(total(byDay.get(shown) ?? blank()))}
              <LaunchTag day={shown} />
            </p>
            {shownPeople.length === 0 ? (
              <p className="admin-muted">{shownTracked ? "Nobody played this day." : "No playtime data recorded for this day."}</p>
            ) : (
              <ul className="admin-day-people">
                {shownPeople.map((p) => {
                  const person = who.get(p.id);
                  return (
                    <li key={p.id} title={describe(p)}>
                      <span className="admin-day-name">{nameOf(person)}</span>
                      <span className="admin-day-time">{dur(total(p))}</span>
                      {person?.classification && <span className="admin-pill admin-pill-accent">{person.classification}</span>}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="admin-leaders">
            <p className="admin-h2">Most time, {past} and today</p>
            {leaders.length === 0 ? (
              <p className="admin-muted">Nobody yet in this range.</p>
            ) : (
              <>
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th className="num">#</th>
                        <th>Player</th>
                        <th className="num">Playtime</th>
                        {visible.map(key => <th key={key} className="num">{titles[key]}</th>)}
                        <th className="num">Days played</th>
                        <th className="num">A day played</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(allPlayers ? leaders : leaders.slice(0, TOP)).map((p, i) => {
                        const person = who.get(p.id);
                        return (
                          <tr key={p.id}>
                            <td className="num admin-muted">{i + 1}</td>
                            <td>
                              <span className="admin-day-name">{nameOf(person)}</span>
                              {person?.classification && <span className="admin-pill admin-pill-accent admin-leader-tag">{person.classification}</span>}
                            </td>
                            <td className="num">{dur(total(p))}</td>
                            {visible.map(key => <td key={key} className="num">{dur(p[key])}</td>)}
                            <td className="num">{p.days}</td>
                            <td className="num">{dur(total(p) / p.days)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {leaders.length > TOP && (
                  <button type="button" className="admin-link-button admin-leaders-more" onClick={() => setAllPlayers((v) => !v)}>
                    {allPlayers ? `Show the top ${TOP}` : `Show all ${leaders.length.toLocaleString()} players`}
                  </button>
                )}
              </>
            )}
          </div>

          <p className="admin-muted admin-activity-fine">
            Time counts while a Bibliarch tab is on screen and the person moved, typed, tapped or scrolled in the last three
            minutes, so tabs left open don’t add up. Two tabs open at once count once. Days run midnight to midnight Central time.
          </p>
        </>
      )}
    </section>
  );
}

function PlayChart(props: {
  firstTracked: string | null;
  days: string[];
  byDay: Map<string, Day>;
  average: number;
  today: string;
  picked: string;
  hover: string | null;
  onHover: (d: string | null) => void;
  onPick: (d: string) => void;
}) {
  const { firstTracked, days, byDay, average, today, picked, hover, onHover, onPick } = props;
  // Draw at the real on-screen width so text stays 11px on a phone instead of shrinking.
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(880);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && e.contentRect.width > 0 && setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const splits = days.map((d) => byDay.get(d) ?? blank());
  const most = Math.max(...splits.map(total), average, 1);
  // Minutes until days pass two hours, then hours.
  const unit = most >= 7200 ? 3600 : 60;
  const suffix = unit === 3600 ? "h" : "m";
  const H = W < 500 ? 180 : 220, L = 40, R = 8, T = 12, B = 26;
  const top = niceMax(most / unit) * unit;
  const ticks = [0, top / 4, top / 2, (3 * top) / 4, top].filter((t) => Number.isInteger(t / unit));
  const slot = (W - L - R) / days.length;
  const gap = Math.min(2, slot * 0.25);
  const bw = Math.max(1, slot - gap);
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const labelEvery = Math.ceil(days.length / Math.max(2, Math.floor(W / 120)));
  const tip = hover ? days.indexOf(hover) : -1;
  const t = splits[tip];

  // Rounded top only on the topmost segment; the bottom stays square on the baseline.
  const seg = (x: number, from: number, to: number, round: boolean) => {
    const y0 = y(from), y1 = y(to), r = round ? Math.min(4, bw / 2, (y0 - y1) / 2) : 0;
    return `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + bw - r}Q${x + bw},${y1} ${x + bw},${y1 + r}V${y0}Z`;
  };

  return (
    <div className="admin-chart" ref={box} onMouseLeave={() => onHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Playtime each day, ${days.length - 1} days and today`}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={v === 0 ? "admin-chart-base" : "admin-chart-grid"} />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" className="admin-chart-axis">
              {v / unit}
              {v ? suffix : ""}
            </text>
          </g>
        ))}
        {days.map((d, i) => {
          const x = L + i * slot + gap / 2;
          const s = splits[i]!;
          const sum = total(s);
          const mod = `${d === today ? " is-today" : ""}${hover && d !== hover ? " is-dim" : ""}`;
          let base = 0;
          return (
            <g key={d}>
              {sections.map(key => {
                if (!s[key]) return null;
                const from = base;
                base += s[key];
                return <path key={key} d={seg(x, from, base, base === sum)} className={"admin-section-bar admin-"+key+"-bar"+mod} />;
              })}
              {d === picked && <rect x={x} y={H - B + 3} width={bw} height={3} rx={1.5} className="admin-chart-pick" />}
              {(i % labelEvery === 0 && days.length - 1 - i >= labelEvery / 2) || i === days.length - 1 ? (
                <text x={x + bw / 2} y={H - 6} textAnchor="middle" className="admin-chart-axis">
                  {d === today ? "Today" : label(d)}
                </text>
              ) : null}
              <rect
                x={L + i * slot}
                y={T}
                width={slot}
                height={H - T - B + 8}
                className="admin-chart-hit"
                tabIndex={-1}
                onMouseEnter={() => onHover(d)}
                onClick={() => onPick(d)}
              >
                <title>{`${label(d)}: ${firstTracked && d >= firstTracked ? dur(sum) : "No recorded data"}`}</title>
              </rect>
            </g>
          );
        })}
        {average > 0 && (
          <g className="admin-chart-avg">
            <line x1={L} x2={W - R} y1={y(average)} y2={y(average)} />
            <text x={W - R - 4} y={y(average) - 5} textAnchor="end">
              average {dur(average)}
            </text>
          </g>
        )}
        <LaunchMarkers days={days} left={L} slot={slot} top={T} bottom={H - B} />
      </svg>
      {t && (
        <div className={`admin-chart-tip${tip < days.length / 3 ? " at-start" : tip >= days.length * 2 / 3 ? " at-end" : ""}`} style={{ left: `${((L + (tip + 0.5) * slot) / W) * 100}%`, top: `${(y(total(t)) / H) * 100}%` }}>
          <strong>{firstTracked && days[tip]! >= firstTracked ? dur(total(t)) : "No recorded data"}</strong>
          {sections.filter(key => t[key] > 0).map(key => <span key={key}>{titles[key]} {dur(t[key])}</span>)}
          <span>{days[tip] === today ? "Today, so far" : label(days[tip]!, "long")}</span>
          <LaunchTag day={days[tip]!} />
        </div>
      )}
    </div>
  );
}
