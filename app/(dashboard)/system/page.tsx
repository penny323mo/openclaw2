import { AgentStatusPanel } from "@/components/dashboard/agent-status-panel";
import { IncidentCorrelationPanel } from "@/components/dashboard/incident-correlation-panel";
import { LiveAuditTimeline } from "@/components/dashboard/live-audit-timeline";
import { StreamHealthIndicator } from "@/components/dashboard/stream-health-indicator";
import { StoreHydrator } from "@/components/dashboard/store-hydrator";
import { MissionOverview } from "@/components/views/mission-overview";
import { getCurrentDashboardDisplayMode } from "@/lib/dashboard/display-mode-server";
import { getCurrentLocale, getServerTranslator } from "@/lib/i18n/server";
import {
  getActionHistory,
  getAgentsSnapshot,
  getApprovalsSnapshot,
  getAuditSnapshot,
  getBaselineMetadataSummary,
  getControlCapabilities,
  getIncidentsSnapshot,
  getLogsSnapshot,
  getSystemSnapshot,
  getTasksSnapshot,
} from "@/lib/openclaw/connector";

export default async function SystemPage() {
  const t = await getServerTranslator();
  const locale = await getCurrentLocale();
  const displayMode = await getCurrentDashboardDisplayMode();
  const isLite = displayMode === "lite";
  const [system, approvals, incidents, logs, history, capabilities, baseline, tasksSnap, agentsSnap, auditEvents] = await Promise.all([
    getSystemSnapshot(),
    getApprovalsSnapshot(),
    getIncidentsSnapshot(),
    getLogsSnapshot(),
    getActionHistory(),
    getControlCapabilities(),
    getBaselineMetadataSummary(),
    getTasksSnapshot(),
    getAgentsSnapshot(),
    getAuditSnapshot(),
  ]);
  const recentActions = history.slice(0, 4);

  return (
    <>
      <StoreHydrator data={{ tasks: tasksSnap.data, agents: agentsSnap.data, incidents: incidents.data, approvals: approvals.data, audit: auditEvents, events: logs.data }} />
      <MissionOverview
        t={t}
        locale={locale}
        isLite={isLite}
        system={system}
        recentActions={recentActions}
        capabilities={capabilities}
        baseline={baseline}
      />
      <AgentStatusPanel />
      <IncidentCorrelationPanel />
      <LiveAuditTimeline />
      <StreamHealthIndicator />
    </>
  );
}
