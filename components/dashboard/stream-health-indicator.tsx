"use client";

import { useMemo } from "react";
import { Badge } from "@/components/shared/badge";
import { Panel } from "@/components/shared/panel";
import { SectionHeader } from "@/components/shared/section-header";
import { StatCard } from "@/components/shared/stat-card";
import { useStreamHealth } from "@/lib/dashboard/snapshot-selectors";

// ---------------------------------------------------------------------------
// SSE status display helpers
// ---------------------------------------------------------------------------

const SSE_LABEL: Record<string, string> = {
  connecting: "Connecting",
  open: "Connected",
  error: "Reconnecting",
  closed: "Disconnected",
};

const SSE_TONE: Record<string, "success" | "warning" | "danger" | "info"> = {
  connecting: "info",
  open: "success",
  error: "warning",
  closed: "danger",
};

function formatAge(epochMs: number): string {
  if (epochMs <= 0) return "—";
  const ms = Date.now() - epochMs;
  if (ms < 1_000) return "<1s ago";
  if (ms < 60_000) return `${Math.round(ms / 1_000)}s ago`;
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m ago`;
  return `${Math.round(ms / 3_600_000)}h ago`;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function StreamHealthIndicator() {
  const health = useStreamHealth();

  const syncAge = useMemo(() => formatAge(health.lastFullSync), [health.lastFullSync]);
  const deltaAge = useMemo(() => formatAge(health.lastDeltaAt), [health.lastDeltaAt]);

  const lagMs = health.lastDeltaAt > 0 ? Date.now() - health.lastDeltaAt : null;
  const stale = lagMs !== null && lagMs > 15_000;

  return (
    <Panel>
      <div className="space-y-4">
        <SectionHeader
          eyebrow="Stream Health"
          trailing={
            <Badge tone={stale ? "warning" : SSE_TONE[health.sseStatus] ?? "info"}>
              {stale ? "Stale" : SSE_LABEL[health.sseStatus] ?? health.sseStatus}
            </Badge>
          }
        />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="SSE Status"
            value={SSE_LABEL[health.sseStatus] ?? health.sseStatus}
            detail={health.sseStatus === "open" ? "Delta stream active" : health.sseStatus === "error" ? "Auto-reconnecting" : health.sseStatus === "closed" ? "Stream terminated" : "Establishing connection"}
          />
          <StatCard
            label="Sequence"
            value={health.seq}
            detail="SSE message counter"
          />
          <StatCard
            label="Last Delta"
            value={deltaAge}
            detail={stale ? "Stream may be lagging" : "Most recent SSE message"}
          />
          <StatCard
            label="Last Sync"
            value={syncAge}
            detail="Since hydration or full sync"
          />
        </div>
      </div>
    </Panel>
  );
}
