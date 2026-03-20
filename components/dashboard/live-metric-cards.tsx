"use client";

import { useMemo } from "react";
import { MetricCard } from "@/components/shared/metric-card";
import { useAgents, useIncidents, usePendingApprovals, useTasks } from "@/lib/dashboard/snapshot-selectors";
import type { Translator } from "@/lib/i18n";
import type { SystemMetricsSnapshot } from "@/lib/types/openclaw";

/**
 * Reactive metric cards for the system overview.
 *
 * Reads agent/task/incident/approval counts from the Snapshot Store.
 * Gateway status remains server-prop-driven (systemd inspection).
 */
export function LiveMetricCards({
  t,
  gatewayOnline,
  metrics,
}: {
  t: Translator;
  gatewayOnline: boolean;
  metrics: SystemMetricsSnapshot;
}) {
  const agents = useAgents();
  const tasks = useTasks();
  const incidents = useIncidents();
  const pendingApprovals = usePendingApprovals();

  const connectedAgents = useMemo(
    () => agents.filter((a) => ["online", "idle", "degraded"].includes(a.status)).length,
    [agents],
  );
  const activeIncidents = useMemo(
    () => incidents.filter((i) => i.status !== "resolved").length,
    [incidents],
  );

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <MetricCard
        label={t("label.gateway")}
        value={gatewayOnline ? t("enum.agentStatus.online") : t("enum.agentStatus.offline")}
        detail={t("detail.gatewayAvailability")}
        tone={gatewayOnline ? "success" : "danger"}
        truth={metrics.gatewayOnline}
      />
      <MetricCard
        label={t("label.connectedAgents")}
        value={connectedAgents}
        detail={t("detail.connectedAgents")}
        tone="info"
        truth={metrics.connectedAgents}
      />
      <MetricCard
        label={t("label.pendingApprovals")}
        value={pendingApprovals.length}
        detail={t("detail.pendingApprovals")}
        tone={pendingApprovals.length > 0 ? "warning" : "success"}
        truth={metrics.pendingApprovals}
      />
      <MetricCard
        label={t("label.openIncidents")}
        value={activeIncidents}
        detail={t("detail.openIncidents")}
        tone={activeIncidents > 0 ? "danger" : "success"}
        truth={metrics.activeIncidents}
      />
    </div>
  );
}
