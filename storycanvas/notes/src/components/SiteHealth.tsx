"use client";
// Admin: early warning for runaway load (admin_system_health in 20261207010000_system_health.sql).
// Quiet one-liner when all is well; a red notice naming the problem when something runs away,
// like the Books save that retried ~1,200 times a second on 2026-12-07. Rechecks every 5 minutes.

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export interface Health {
  checked_at: string;
  rollbacks_per_sec: number;
  commits_per_sec: number;
  storage_bytes: number;
  storage_growth_24h: number | null;
  active_queries: number;
  warnings: { kind: string; text: string }[];
}

const gb = (n: number) => `${(n / 1024 ** 3).toFixed(n >= 10 * 1024 ** 3 ? 0 : 1)} GB`;

export function SiteHealth() {
  const [health, setHealth] = useState<Health | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let live = true;
    const check = () =>
      createClient()
        .rpc("admin_system_health" as never)
        .then(({ data, error }) => {
          if (!live) return;
          if (error) setMissing(true);
          else { setMissing(false); setHealth(data as unknown as Health); }
        });
    void check();
    const timer = setInterval(check, 5 * 60_000);
    return () => { live = false; clearInterval(timer); };
  }, []);

  if (missing) return null; // health check not installed: say nothing rather than alarm
  if (!health) return null;
  const bad = health.warnings.length > 0;
  const growth = health.storage_growth_24h;
  return (
    <section className={`admin-health${bad ? " is-bad" : ""}`} role={bad ? "alert" : "status"} aria-label="Site health">
      {bad ? <AlertTriangle size={16} aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}
      <div>
        {bad ? (
          <>
            <strong>Something needs a look</strong>
            <ul>{health.warnings.map((w) => <li key={w.kind}>{w.text}</li>)}</ul>
            <p className="admin-muted">Open Supabase → Observability to see the load. Ask Claude to find the cause before upgrading anything.</p>
          </>
        ) : (
          <span>
            Site health: normal · storage {gb(health.storage_bytes)}
            {growth !== null && <> (+{gb(Math.max(growth, 0))} today)</>}
          </span>
        )}
      </div>
    </section>
  );
}
