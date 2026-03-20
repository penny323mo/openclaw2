"use client";

import { useMemo } from "react";
import { Badge } from "@/components/shared/badge";
import { Panel } from "@/components/shared/panel";
import { SectionHeader } from "@/components/shared/section-header";
import { useIncidents } from "@/lib/dashboard/snapshot-selectors";
import type { Translator } from "@/lib/i18n";

/**
 * Reactive active incidents list for the overview 3-column grid.
 * Reads from the Snapshot Store — updates via SSE without page refresh.
 */
export function LiveIncidentsList({ t }: { t: Translator }) {
  const incidents = useIncidents();

  const active = useMemo(
    () => incidents.filter((i) => i.status !== "resolved").slice(0, 4),
    [incidents],
  );

  return (
    <Panel>
      <div className="space-y-4">
        <SectionHeader
          eyebrow={t("section.activeIncidents")}
          trailing={<Badge tone={active.length > 0 ? "danger" : "success"}>{active.length}</Badge>}
        />
        {active.length === 0 ? (
          <p className="text-sm text-soft">{t("common.noResults")}</p>
        ) : (
          active.map((incident) => (
            <article key={incident.id} className="rounded-3xl border border-white/8 bg-black/20 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-white">{incident.title}</p>
                  <p className="mt-2 text-xs uppercase tracking-[0.18em] text-muted">{incident.type}</p>
                </div>
                <Badge tone={incident.severity === "critical" || incident.severity === "high" ? "danger" : "warning"}>
                  {t(`enum.risk.${incident.severity}`)}
                </Badge>
              </div>
            </article>
          ))
        )}
      </div>
    </Panel>
  );
}
