"use client";

import { useMemo } from "react";
import { Badge } from "@/components/shared/badge";
import { Panel } from "@/components/shared/panel";
import { SectionHeader } from "@/components/shared/section-header";
import { useEvents } from "@/lib/dashboard/snapshot-selectors";
import { labelSeverity } from "@/lib/i18n/labels";
import type { Translator } from "@/lib/i18n";

/**
 * Reactive recent alerts panel for the overview 3-column grid.
 * Reads from the events store — updates via SSE without page refresh.
 *
 * Mirrors the previous server-prop-driven recentAlerts panel exactly:
 * most-recent-first, capped at 4, severity-badged.
 */
export function LiveAlertsList({ t }: { t: Translator }) {
  const events = useEvents();

  const recentAlerts = useMemo(
    () => [...events].reverse().slice(0, 4),
    [events],
  );

  const hasDanger = recentAlerts.some(
    (log) => log.severity === "critical" || log.severity === "error",
  );

  return (
    <Panel>
      <div className="space-y-4">
        <SectionHeader
          eyebrow={t("section.recentAlerts")}
          trailing={
            <Badge tone={hasDanger ? "danger" : "info"}>
              {recentAlerts.length}
            </Badge>
          }
        />
        {recentAlerts.length === 0 ? (
          <p className="text-sm text-soft">{t("common.noResults")}</p>
        ) : (
          recentAlerts.map((log) => (
            <article key={log.id} className="rounded-3xl border border-white/8 bg-black/20 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-white">{log.message}</p>
                  <p className="mt-2 text-xs uppercase tracking-[0.18em] text-muted">{log.source}</p>
                </div>
                <Badge tone={log.severity === "critical" || log.severity === "error" ? "danger" : log.severity === "warning" ? "warning" : "info"}>
                  {labelSeverity(t, log.severity)}
                </Badge>
              </div>
            </article>
          ))
        )}
      </div>
    </Panel>
  );
}
