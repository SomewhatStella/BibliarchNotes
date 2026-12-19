"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Users, MessageSquare, Loader2, ShieldAlert, Activity, Timer, Eye } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAdminGate } from "@/lib/use-admin-gate";
import { fetchAllRows, type AdminPerson } from "@/lib/admin";
import { RANGES, rangeLabel, fmtDuration, type Range } from "@/lib/admin-days";
import { ActivityPanel, type PlayersSummary } from "@/components/ActivityPanel";
import { PlaytimePanel, type PlaytimeSummary } from "@/components/PlaytimePanel";
import { VisitorsPanel, type VisitorsSummary } from "@/components/VisitorsPanel";
import { Chip } from "@/components/AdminBits";
import { LaunchControls, type Launch } from "@/components/AdminLaunches";
import { activityDay } from "@/lib/activity";
import { SiteHealth } from "@/components/SiteHealth";

const TABS = [
  { id: "players", label: "Players", icon: Activity },
  { id: "playtime", label: "Playtime", icon: Timer },
  { id: "visitors", label: "Visitors", icon: Eye },
] as const;
type Tab = (typeof TABS)[number]["id"];
const isTab = (v: string): v is Tab => TABS.some((t) => t.id === v);
const NOBODY = new Map<string, AdminPerson>(); // stable, so panels don't recount every render

function saved<T>(key: string, ok: (v: string) => T | null, fallback: T): T {
  try {
    return ok(localStorage.getItem(key) ?? "") ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

/** "+3 vs yesterday" / "same as yesterday" */
function versus(today: number, yesterday: number, fmt: (n: number) => string = (n) => n.toLocaleString()) {
  if (today === yesterday) return "same as yesterday";
  return `${today > yesterday ? "+" : "−"}${fmt(Math.abs(today - yesterday))} vs yesterday`;
}

export default function AdminPage() {
  const gate = useAdminGate();
  const [who, setWho] = useState<Map<string, AdminPerson> | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [range, setRange] = useState<Range>(30);
  const [launch, setLaunch] = useState<Launch>();
  const [tab, setTab] = useState<Tab>("players");
  const [hideMarked, setHideMarked] = useState(false);
  const [players, setPlayers] = useState<PlayersSummary | null>(null);
  const [playtime, setPlaytime] = useState<PlaytimeSummary | null>(null);
  const [visitors, setVisitors] = useState<VisitorsSummary | null>(null);

  // Remembered choices (and #playtime-style links) once we're in the browser.
  useEffect(() => {
    setRange(saved("bibliarch.admin.range", (v) => (RANGES as readonly number[]).includes(Number(v)) ? (Number(v) as Range) : null, 30));
    setHideMarked(saved("bibliarch.admin.hideMarked", (v) => (v ? v === "1" : null), false));
    const hash = location.hash.slice(1);
    setTab(isTab(hash) ? hash : saved("bibliarch.admin.tab", (v) => (isTab(v) ? v : null), "players"));
  }, []);

  useEffect(() => {
    if (gate !== "admin") return;
    const supabase = createClient();
    fetchAllRows<AdminPerson>((from, to) =>
      supabase.from("profiles").select("id, username, email, classification").order("id").range(from, to),
    )
      .then((list) => setWho(new Map(list.map((p) => [p.id, p]))))
      .catch(() => setWho(new Map()));
    supabase
      .from("feedback")
      .select("*", { count: "exact", head: true })
      .in("status", ["new", "reviewing", "in_progress"])
      .then(({ count }) => setOpen(count ?? null));
  }, [gate]);

  const pickRange = (r: Range) => {
    setLaunch(undefined);
    setRange(r);
    save("bibliarch.admin.range", String(r));
  };
  const pickTab = (t: Tab) => {
    setTab(t);
    save("bibliarch.admin.tab", t);
    history.replaceState(null, "", `#${t}`);
  };
  const pickMarked = (v: boolean) => {
    setHideMarked(v);
    save("bibliarch.admin.hideMarked", v ? "1" : "0");
  };
  const onPlayers = useCallback((s: PlayersSummary) => setPlayers(s), []);
  const onPlaytime = useCallback((s: PlaytimeSummary) => setPlaytime(s), []);
  const onVisitors = useCallback((s: VisitorsSummary) => setVisitors(s), []);

  if (gate === "checking") {
    return (
      <div className="admin-center">
        <Loader2 size={22} className="animate-spin" />
      </div>
    );
  }
  if (gate === "denied") {
    return (
      <div className="admin-center">
        <ShieldAlert size={28} className="admin-danger-ink" />
        <p className="admin-h2">Not available</p>
        <Link href="/dashboard" className="admin-back">
          Back to your stories
        </Link>
      </div>
    );
  }

  const marked = who ? [...who.values()].filter((p) => p.classification).length : 0;
  const people = who ?? NOBODY;

  return (
    <div className="admin-page">
      <Link href="/dashboard" className="admin-back">
        <ArrowLeft size={14} /> Your stories
      </Link>
      <h1 className="admin-title">Admin</h1>
      <SiteHealth />

      {/* Today at a glance: every number links to where it comes from. */}
      <div className="admin-glance">
        <button type="button" className="admin-glance-card" onClick={() => pickTab("players")} aria-pressed={tab === "players"}>
          <span className="admin-glance-label">
            <Activity size={14} /> Players today
          </span>
          <span className="admin-glance-value">{players ? players.today.toLocaleString() : "…"}</span>
          <span className="admin-muted">{players ? versus(players.today, players.yesterday) : " "}</span>
        </button>
        <button type="button" className="admin-glance-card" onClick={() => pickTab("playtime")} aria-pressed={tab === "playtime"}>
          <span className="admin-glance-label">
            <Timer size={14} /> Playtime today
          </span>
          <span className="admin-glance-value">{playtime ? fmtDuration(playtime.today) : "…"}</span>
          <span className="admin-muted">{playtime ? versus(playtime.today, playtime.yesterday, fmtDuration) : " "}</span>
        </button>
        <button type="button" className="admin-glance-card" onClick={() => pickTab("visitors")} aria-pressed={tab === "visitors"}>
          <span className="admin-glance-label">
            <Eye size={14} /> Visitors today
          </span>
          <span className="admin-glance-value">{visitors ? visitors.today.toLocaleString() : "…"}</span>
          <span className="admin-muted">without an account</span>
        </button>
        <Link href="/admin/users" className="admin-glance-card is-link">
          <span className="admin-glance-label">
            <Users size={14} /> Users
          </span>
          <span className="admin-glance-value">{who ? who.size.toLocaleString() : "…"}</span>
          <span className="admin-muted">{players ? `${players.signupsToday.toLocaleString()} joined today ›` : "Everyone who signed up ›"}</span>
        </Link>
        <Link href="/admin/feedback" className="admin-glance-card is-link">
          <span className="admin-glance-label">
            <MessageSquare size={14} /> Feedback
          </span>
          <span className="admin-glance-value">{open === null ? "…" : open.toLocaleString()}</span>
          <span className="admin-muted">open bugs &amp; ideas ›</span>
        </Link>
      </div>

      {/* One set of controls for every chart below. */}
      <div className="admin-controls">
        <div className="admin-tabs" role="tablist" aria-label="Admin sections">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-controls={`panel-${id}`}
              aria-selected={tab === id}
              className={tab === id ? "is-on" : ""}
              onClick={() => pickTab(id)}
            >
              <Icon size={15} /> {label}
            </button>
          ))}
        </div>
        <div className="admin-segment" role="group" aria-label="How many past days">
          {RANGES.map((r) => (
            <button key={r} type="button" className={range === r ? "is-on" : ""} aria-pressed={range === r} onClick={() => pickRange(r)}>
              {rangeLabel(r)}
            </button>
          ))}
        </div>
      </div>
      <LaunchControls today={activityDay()} range={range} selected={launch}
        choose={(event, expanded) => { setLaunch(event); setRange(expanded); }} />
      {marked > 0 && tab !== "visitors" && (
        <div className="admin-chips">
          <Chip on={!hideMarked} onClick={() => pickMarked(false)} label="Everyone" />
          <Chip on={hideMarked} onClick={() => pickMarked(true)} label="Leave out people I’ve marked" n={marked} tag />
        </div>
      )}

      {/* All three stay mounted so switching tabs is instant and the glance row stays filled. */}
      <div role="tabpanel" id="panel-players" aria-labelledby="tab-players" hidden={tab !== "players"}>
        <ActivityPanel range={range} launch={launch} who={people} hideMarked={hideMarked} onSummary={onPlayers} />
      </div>
      <div role="tabpanel" id="panel-playtime" aria-labelledby="tab-playtime" hidden={tab !== "playtime"}>
        <PlaytimePanel range={range} launch={launch} who={people} hideMarked={hideMarked} onSummary={onPlaytime} />
      </div>
      <div role="tabpanel" id="panel-visitors" aria-labelledby="tab-visitors" hidden={tab !== "visitors"}>
        <VisitorsPanel range={range} launch={launch} onSummary={onVisitors} />
      </div>
    </div>
  );
}
