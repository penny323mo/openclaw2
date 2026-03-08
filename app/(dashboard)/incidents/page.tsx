import { IncidentWorkflowPanel } from "@/components/incidents/incident-workflow-panel";
import { ActionButton } from "@/components/shared/action-button";
import { Badge } from "@/components/shared/badge";
import { ControlModeBadge } from "@/components/shared/control-mode-badge";
import { FieldTruthDetails } from "@/components/shared/field-truth";
import { PageHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { SnapshotStatusRail } from "@/components/shared/snapshot-status-rail";
import { TruthBadges } from "@/components/shared/truth-badges";
import { labelActionName, labelActionStatus, labelIncidentStatus, labelRisk } from "@/lib/i18n/labels";
import { getServerTranslator } from "@/lib/i18n/server";
import { getIncidentWorkflowSnapshot, getIncidentsSnapshot, getRecoveryActions, getRecoveryHistory, getTasksSnapshot } from "@/lib/openclaw/connector";

export default async function IncidentsPage() {
  const t = await getServerTranslator();
  const [incidentsSnapshot, tasksSnapshot, recoveryHistory, workflowSnapshot] = await Promise.all([
    getIncidentsSnapshot(),
    getTasksSnapshot(),
    getRecoveryHistory(),
    getIncidentWorkflowSnapshot(),
  ]);
  const incidents = incidentsSnapshot.data;
  const tasks = tasksSnapshot.data;
  const failedTasks = tasks.filter((task) => task.status === "failed");
  const blockedTasks = tasks.filter((task) => task.status === "blocked");

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t("page.incidents.eyebrow")} title={t("page.incidents.title")} description={t("page.incidents.description")} />
      <SnapshotStatusRail
        meta={workflowSnapshot.meta}
        diagnostics={workflowSnapshot.diagnostics}
        refreshScope="incidents"
        staleMessage={t("warning.incidentsStale")}
      />
      <TruthBadges meta={incidentsSnapshot.meta} />

      <div className="grid gap-4 xl:grid-cols-[1.4fr_0.8fr]">
        <div className="space-y-4">
          {await Promise.all(
            incidents.map(async (incident) => {
              const actions = await getRecoveryActions(incident.id);
              const truth = incidentsSnapshot.fieldTruth?.byId?.[incident.id];
              const workflow = workflowSnapshot.data[incident.id] ?? { notes: [], timeline: [], linkedActions: [], recoveryAttempts: [], relevantLogs: [] };
              return (
                <Panel key={incident.id}>
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="font-display text-2xl tracking-[0.06em] text-white">{incident.title}</h2>
                      <Badge tone={incident.severity === "critical" || incident.severity === "high" ? "danger" : "warning"}>
                        {labelRisk(t, incident.severity)}
                      </Badge>
                      <Badge tone={incident.status === "resolved" ? "success" : "warning"}>{labelIncidentStatus(t, incident.status)}</Badge>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <FieldTruthDetails meta={truth?.severity} />
                      <FieldTruthDetails meta={truth?.status} />
                      <FieldTruthDetails meta={truth?.owner} />
                      <FieldTruthDetails meta={truth?.acknowledged_at} />
                      <FieldTruthDetails meta={truth?.related_task} />
                    </div>
                    <TruthBadges meta={incidentsSnapshot.meta} />
                    <div className="grid gap-4 md:grid-cols-3">
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.type")}</p>
                        <p className="mt-2 text-sm text-soft">{incident.type}</p>
                        <FieldTruthDetails meta={truth?.related_agent} className="mt-2" />
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.created")}</p>
                        <p className="mt-2 text-sm text-soft">{new Date(incident.created_at).toLocaleString()}</p>
                        <FieldTruthDetails meta={truth?.created_at} className="mt-2" />
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.incidentOwner")}</p>
                        <p className="mt-2 text-sm text-soft">{incident.owner ?? t("common.unassigned")}</p>
                        <p className="mt-2 text-xs uppercase tracking-[0.16em] text-muted">
                          {incident.acknowledged_at ? `${t("label.acknowledged")}: ${new Date(incident.acknowledged_at).toLocaleString()}` : t("common.never")}
                        </p>
                      </div>
                    </div>
                    <IncidentWorkflowPanel
                      incident={incident}
                      workflow={workflow}
                      actions={actions}
                      logsHref={`/logs?query=${encodeURIComponent(incident.related_task ?? incident.id)}`}
                    />
                  </div>
                </Panel>
              );
            }),
          )}
        </div>

        <div className="space-y-4">
          <Panel>
            <p className="text-xs uppercase tracking-[0.2em] text-muted">{t("section.failedTasks")}</p>
            <TruthBadges meta={tasksSnapshot.meta} className="mt-4" />
            <div className="mt-4 space-y-3">
              {failedTasks.map((task) => (
                <article key={task.id} className="rounded-2xl border border-white/8 bg-black/20 p-4">
                  <p className="text-sm font-medium text-white">{task.title}</p>
                  <p className="text-sm text-danger">{task.last_error}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <ActionButton endpoint={`/api/tasks/${task.id}/actions`} label={t("actions.rerun")} body={{ action: "rerun" }} risk="medium" />
                    <ActionButton endpoint={`/api/tasks/${task.id}/actions`} label={t("actions.kill")} body={{ action: "kill" }} risk="high" tone="danger" />
                  </div>
                </article>
              ))}
            </div>
          </Panel>
          <Panel>
            <p className="text-xs uppercase tracking-[0.2em] text-muted">{t("section.stuckTasks")}</p>
            <TruthBadges meta={tasksSnapshot.meta} className="mt-4" />
            <div className="mt-4 space-y-3">
              {blockedTasks.map((task) => (
                <article key={task.id} className="rounded-2xl border border-white/8 bg-black/20 p-4">
                  <p className="text-sm font-medium text-white">{task.title}</p>
                  <p className="text-sm text-soft">{task.last_error ?? t("detail.waitingOperatorAction")}</p>
                </article>
              ))}
            </div>
          </Panel>
          <Panel>
            <p className="text-xs uppercase tracking-[0.2em] text-muted">{t("label.recoveryHistory")}</p>
            <div className="mt-4 space-y-3">
              {recoveryHistory.slice(0, 6).map((entry) => (
                <article key={entry.id} className="rounded-2xl border border-white/8 bg-black/20 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium text-white">{labelActionName(t, entry.action_id)}</p>
                    <ControlModeBadge mode={entry.control_mode} />
                  </div>
                  <p className="mt-2 text-sm text-soft">{entry.result}</p>
                  <p className="mt-2 text-xs uppercase tracking-[0.18em] text-muted">{labelActionStatus(t, entry.status)}</p>
                </article>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
