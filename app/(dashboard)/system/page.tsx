import { ActionButton } from "@/components/shared/action-button";
import { Badge } from "@/components/shared/badge";
import { ControlModeBadge } from "@/components/shared/control-mode-badge";
import { FieldTruthDetails } from "@/components/shared/field-truth";
import { MetricCard } from "@/components/shared/metric-card";
import { PageHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { SnapshotStatusRail } from "@/components/shared/snapshot-status-rail";
import { TruthBadges } from "@/components/shared/truth-badges";
import { labelActionName, labelActionStatus, labelControlMode, labelSeverity } from "@/lib/i18n/labels";
import { getCurrentLocale, getServerTranslator } from "@/lib/i18n/server";
import { getActionHistory, getApprovalsSnapshot, getControlCapabilities, getIncidentsSnapshot, getLogsSnapshot, getSystemSnapshot } from "@/lib/openclaw/connector";

export default async function SystemPage() {
  const t = await getServerTranslator();
  const locale = await getCurrentLocale();
  const [system, approvals, incidents, logs, history, capabilities] = await Promise.all([
    getSystemSnapshot(),
    getApprovalsSnapshot(),
    getIncidentsSnapshot(),
    getLogsSnapshot(),
    getActionHistory(),
    getControlCapabilities(),
  ]);
  const status = system.data;
  const fieldTruth = system.fieldTruth?.global;
  const restartCapability = capabilities.find((entry) => entry.action === "restart_gateway");
  const doctorCapability = capabilities.find((entry) => entry.action === "run_doctor");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("page.system.eyebrow")}
        title={t("page.system.title")}
        description={t("page.system.description")}
        actions={
          <>
            <a href="/source-truth" className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft">
              {t("actions.openSourceTruth")}
            </a>
            <a href="/recovery" className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft">
              {t("nav.recovery")}
            </a>
            <a href="/actions" className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft">
              {t("nav.actions")}
            </a>
            <a href={`/api/reports/ops-summary/export?format=md&locale=${locale}`} className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft">
              {t("actions.exportOpsSummary")}
            </a>
            <a href={`/api/reports/incidents/export?format=md&locale=${locale}`} className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft">
              {t("actions.exportIncidentReport")}
            </a>
            <a href={`/api/reports/phase5/export?format=md`} className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft">
              {t("actions.exportReport")}
            </a>
            <ActionButton endpoint="/api/control/pause-system" label={status.systemPaused ? t("actions.resumeSystem") : t("actions.pauseSystem")} risk="medium" />
            <ActionButton endpoint="/api/control/run-doctor" label={t("actions.runDoctor")} risk="medium" />
            <ActionButton endpoint="/api/control/restart-gateway" label={t("actions.restartGateway")} risk="critical" tone="danger" />
          </>
        }
      />

      <SnapshotStatusRail meta={system.meta} diagnostics={system.diagnostics} refreshScope="system" staleMessage={t("warning.systemStale")} />

      <TruthBadges meta={system.meta} />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label={t("label.gateway")}
          value={status.gatewayOnline ? t("enum.agentStatus.online") : t("enum.agentStatus.offline")}
          detail={t("detail.gatewayAvailability")}
          tone={status.gatewayOnline ? "success" : "danger"}
          truth={system.metrics.gatewayOnline}
        />
        <MetricCard label={t("label.connectedAgents")} value={status.connectedAgents} detail={t("detail.connectedAgents")} tone="info" truth={system.metrics.connectedAgents} />
        <MetricCard
          label={t("label.pendingApprovals")}
          value={status.pendingApprovals}
          detail={t("detail.pendingApprovals")}
          tone={status.pendingApprovals > 0 ? "warning" : "success"}
          truth={system.metrics.pendingApprovals}
        />
        <MetricCard
          label={t("label.openIncidents")}
          value={status.activeIncidents}
          detail={t("detail.openIncidents")}
          tone={status.activeIncidents > 0 ? "danger" : "success"}
          truth={system.metrics.activeIncidents}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <Panel>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-muted">{t("section.operationalPressure")}</p>
              <h2 className="mt-2 font-display text-2xl tracking-[0.06em] text-white">{t("section.systemSnapshot")}</h2>
            </div>
            <Badge tone={status.errorCount24h > 0 ? "warning" : "success"}>{status.errorCount24h} errors / 24h</Badge>
          </div>
          <TruthBadges meta={system.meta} className="mt-4" />
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.taskQueue")}</p>
              <p className="mt-3 text-3xl font-display text-white">{status.activeTasks}</p>
              <p className="text-sm text-soft">{t("detail.taskQueue", { queued: status.queuedTasks })}</p>
              <TruthBadges meta={system.metrics.activeTasks} className="mt-4" />
              <FieldTruthDetails meta={fieldTruth?.activeTasks} className="mt-3" />
              <FieldTruthDetails meta={fieldTruth?.queuedTasks} className="mt-3" />
            </div>
            <div className="rounded-2xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.heartbeat")}</p>
              <p className="mt-3 text-lg text-white">{status.lastHeartbeat ? new Date(status.lastHeartbeat).toLocaleString() : t("common.noSignal")}</p>
              <p className="text-sm text-soft">{t("detail.latestHeartbeat")}</p>
              <TruthBadges meta={system.metrics.heartbeat} className="mt-4" />
              <FieldTruthDetails meta={fieldTruth?.lastHeartbeat} className="mt-3" />
            </div>
            <div className="rounded-2xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.safeMode")}</p>
              <p className="mt-3 text-lg text-white">{status.safeMode ? t("enum.boolean.enabled") : t("enum.boolean.disabled")}</p>
              <p className="text-sm text-soft">{t("detail.safeMode", { state: status.safeMode ? t("enum.boolean.blocked") : t("enum.boolean.allowed") })}</p>
              <TruthBadges meta={system.metrics.safeMode} className="mt-4" />
            </div>
            <div className="rounded-2xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.readOnly")}</p>
              <p className="mt-3 text-lg text-white">{status.readOnly ? t("enum.readOnly.inspectionOnly") : t("enum.readOnly.interactive")}</p>
              <p className="text-sm text-soft">{t("detail.readOnly", { state: status.readOnly ? t("enum.boolean.blocked") : t("enum.boolean.allowed") })}</p>
              <TruthBadges meta={system.metrics.readOnly} className="mt-4" />
            </div>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.recentErrors")}</p>
              <p className="mt-3 text-3xl font-display text-white">{status.errorCount24h}</p>
              <FieldTruthDetails meta={fieldTruth?.recentErrors} className="mt-3" />
            </div>
            <div className="rounded-2xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("actions.runDoctor")}</p>
              {doctorCapability ? <div className="mt-3 flex flex-wrap gap-2"><ControlModeBadge mode={doctorCapability.controlMode} /></div> : null}
              {doctorCapability?.sourcePath ? <p className="mt-3 font-mono text-[11px] text-muted">{doctorCapability.sourcePath}</p> : null}
            </div>
            <div className="rounded-2xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("actions.restartGateway")}</p>
              {restartCapability ? <div className="mt-3 flex flex-wrap gap-2"><ControlModeBadge mode={restartCapability.controlMode} /></div> : null}
              {restartCapability?.sourcePath ? <p className="mt-3 font-mono text-[11px] text-muted">{restartCapability.sourcePath}</p> : null}
            </div>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-4">
            <div className="rounded-2xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.serviceState")}</p>
              <p className="mt-3 text-sm text-white">{status.gatewayRuntime?.serviceState ?? t("truth.updatedUnknown")}</p>
            </div>
            <div className="rounded-2xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.rpcStatus")}</p>
              <p className="mt-3 text-sm text-white">{String(status.gatewayRuntime?.rpcOk ?? t("truth.updatedUnknown"))}</p>
            </div>
            <div className="rounded-2xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.pid")}</p>
              <p className="mt-3 text-sm text-white">{status.gatewayRuntime?.pid ?? t("truth.updatedUnknown")}</p>
            </div>
            <div className="rounded-2xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.runtimeState")}</p>
              <p className="mt-3 text-sm text-white">
                {status.gatewayRuntime?.port != null ? `${status.gatewayRuntime.port} / ${status.gatewayRuntime.portStatus ?? "unknown"}` : t("truth.updatedUnknown")}
              </p>
            </div>
          </div>
        </Panel>

        <Panel>
          <p className="text-xs uppercase tracking-[0.2em] text-muted">{t("section.pendingApprovals")}</p>
          <TruthBadges meta={approvals.meta} className="mt-4" />
          <div className="mt-4 space-y-3">
            {approvals.data.filter((approval) => approval.status === "pending").slice(0, 4).map((approval) => (
              <article key={approval.id} className="rounded-2xl border border-white/8 bg-black/20 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-white">{approval.action_type.replaceAll("_", " ")}</p>
                    <p className="text-sm leading-6 text-soft">{approval.reason}</p>
                  </div>
                  <Badge tone={approval.risk_level === "critical" ? "danger" : "warning"}>{t(`enum.risk.${approval.risk_level}`)}</Badge>
                </div>
              </article>
            ))}
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel>
          <p className="text-xs uppercase tracking-[0.2em] text-muted">{t("section.activeIncidents")}</p>
          <TruthBadges meta={incidents.meta} className="mt-4" />
          <div className="mt-4 space-y-3">
            {incidents.data.slice(0, 4).map((incident) => (
              <article key={incident.id} className="rounded-2xl border border-white/8 bg-black/20 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-white">{incident.title}</p>
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{incident.type}</p>
                  </div>
                  <Badge tone={incident.severity === "critical" || incident.severity === "high" ? "danger" : "warning"}>
                    {t(`enum.risk.${incident.severity}`)}
                  </Badge>
                </div>
              </article>
            ))}
          </div>
        </Panel>

        <Panel>
          <p className="text-xs uppercase tracking-[0.2em] text-muted">{t("section.recentAlerts")}</p>
          <TruthBadges meta={logs.meta} className="mt-4" />
          <div className="mt-4 space-y-3">
            {logs.data.slice(0, 5).map((log) => (
              <article key={log.id} className="rounded-2xl border border-white/8 bg-black/20 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-white">{log.message}</p>
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{log.source}</p>
                  </div>
                  <Badge tone={log.severity === "critical" || log.severity === "error" ? "danger" : log.severity === "warning" ? "warning" : "info"}>
                    {labelSeverity(t, log.severity)}
                  </Badge>
                </div>
              </article>
            ))}
          </div>
        </Panel>

        <Panel>
          <p className="text-xs uppercase tracking-[0.2em] text-muted">{t("label.actionHistory")}</p>
          <div className="mt-4 space-y-3">
            {history.slice(0, 5).map((entry) => (
              <article key={entry.id} className="rounded-2xl border border-white/8 bg-black/20 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-white">{labelActionName(t, entry.action)}</p>
                  <ControlModeBadge mode={entry.control_mode ?? "overlay"} />
                </div>
                <p className="mt-2 text-xs uppercase tracking-[0.18em] text-muted">
                  {entry.target_type}: {entry.target_label ?? entry.target_id}
                </p>
                <p className="mt-2 text-sm text-soft">{entry.result}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Badge tone={entry.status === "completed" || entry.status === "approved" ? "success" : entry.status === "blocked" || entry.status === "failed" ? "danger" : "warning"}>
                    {labelActionStatus(t, entry.status ?? "completed")}
                  </Badge>
                  <Badge tone="default">{labelControlMode(t, entry.control_mode ?? "overlay")}</Badge>
                </div>
              </article>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}
