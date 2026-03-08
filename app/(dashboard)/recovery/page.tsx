import Link from "next/link";
import { ActionButton } from "@/components/shared/action-button";
import { Badge } from "@/components/shared/badge";
import { ControlModeBadge } from "@/components/shared/control-mode-badge";
import { PageHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { SnapshotStatusRail } from "@/components/shared/snapshot-status-rail";
import { TruthBadges } from "@/components/shared/truth-badges";
import { labelActionName, labelActionStatus, labelRisk } from "@/lib/i18n/labels";
import { getCurrentLocale, getServerTranslator } from "@/lib/i18n/server";
import { getRecoveryHistorySnapshot, getRunbooksSnapshot, getSourceTruthRegistry } from "@/lib/openclaw/connector";

export default async function RecoveryPage() {
  const t = await getServerTranslator();
  const locale = await getCurrentLocale();
  const [runbooksSnapshot, historySnapshot, registry] = await Promise.all([getRunbooksSnapshot(), getRecoveryHistorySnapshot(), getSourceTruthRegistry()]);
  const runbooks = runbooksSnapshot.data;
  const history = historySnapshot.data;
  const truth = registry.find((entry) => entry.module === "recovery");

  const runbookText: Record<string, Record<string, string>> = {
    "gateway-offline": {
      title: t("runbook.gatewayOffline.title"),
      condition: t("runbook.gatewayOffline.condition"),
      summary: t("runbook.gatewayOffline.summary"),
    },
    "gateway-unhealthy": {
      title: t("runbook.gatewayUnhealthy.title"),
      condition: t("runbook.gatewayUnhealthy.condition"),
      summary: t("runbook.gatewayUnhealthy.summary"),
    },
    "agent-stale": {
      title: t("runbook.agentStale.title"),
      condition: t("runbook.agentStale.condition"),
      summary: t("runbook.agentStale.summary"),
    },
    "repeated-task-failures": {
      title: t("runbook.repeatedTaskFailures.title"),
      condition: t("runbook.repeatedTaskFailures.condition"),
      summary: t("runbook.repeatedTaskFailures.summary"),
    },
    "scheduler-heartbeat-failure": {
      title: t("runbook.schedulerHeartbeatFailure.title"),
      condition: t("runbook.schedulerHeartbeatFailure.condition"),
      summary: t("runbook.schedulerHeartbeatFailure.summary"),
    },
    "approval-backlog": {
      title: t("runbook.approvalBacklog.title"),
      condition: t("runbook.approvalBacklog.condition"),
      summary: t("runbook.approvalBacklog.summary"),
    },
    "noisy-log-spike": {
      title: t("runbook.noisyLogSpike.title"),
      condition: t("runbook.noisyLogSpike.condition"),
      summary: t("runbook.noisyLogSpike.summary"),
    },
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("page.recovery.eyebrow")}
        title={t("page.recovery.title")}
        description={t("page.recovery.description")}
        actions={
          <>
            <a href={`/api/reports/recovery/export?format=md&locale=${locale}`} className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft">
              {t("actions.exportRecoveryReport")}
            </a>
            <a href={`/api/reports/incidents/export?format=md&locale=${locale}`} className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft">
              {t("actions.exportIncidentReport")}
            </a>
          </>
        }
      />
      <SnapshotStatusRail meta={runbooksSnapshot.meta} diagnostics={runbooksSnapshot.diagnostics} refreshScope="recovery" staleMessage={t("warning.recoveryStale")} />
      {truth ? <TruthBadges meta={truth.meta} /> : null}

      <div className="grid gap-4">
        {runbooks.map((runbook) => (
          <Panel key={runbook.id}>
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="font-display text-2xl tracking-[0.06em] text-white">{runbookText[runbook.id]?.title ?? runbook.title}</h2>
                    <Badge tone={runbook.triggerActive ? "warning" : "success"}>
                      {runbook.triggerActive ? t("recovery.triggerActive") : t("recovery.triggerStable")}
                    </Badge>
                    <Badge tone={runbook.severity === "critical" || runbook.severity === "high" ? "danger" : "warning"}>
                      {labelRisk(t, runbook.severity)}
                    </Badge>
                  </div>
                  <p className="mt-3 text-sm leading-7 text-soft">{runbookText[runbook.id]?.summary ?? runbook.summary}</p>
                </div>
                <div className="max-w-sm rounded-2xl border border-white/8 bg-black/20 p-4 text-sm text-soft">
                  <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.condition")}</p>
                  <p className="mt-2">{runbookText[runbook.id]?.condition ?? runbook.condition}</p>
                  <p className="mt-3 text-xs uppercase tracking-[0.18em] text-muted">{t("label.trigger")}</p>
                  <p className="mt-2">{runbook.triggerReason}</p>
                </div>
              </div>

              <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
                <div className="space-y-3">
                  <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.recommendedSteps")}</p>
                  {runbook.steps.map((step) => (
                    <article key={step.id} className="rounded-2xl border border-white/8 bg-black/20 p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-white">{t(`runbook.step.${step.id}.title`)}</p>
                        <Badge tone={step.readOnly ? "info" : "warning"}>{step.readOnly ? t("recovery.readOnlyCheck") : t("recovery.stateChange")}</Badge>
                        <ControlModeBadge mode={step.controlMode} />
                      </div>
                      <p className="mt-2 text-sm leading-6 text-soft">{t(`runbook.step.${step.id}.detail`)}</p>
                    </article>
                  ))}
                </div>

                <div className="space-y-3">
                  <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("section.controls")}</p>
                  {runbook.actions.map((action) => (
                    <article key={`${runbook.id}-${action.id}`} className="rounded-2xl border border-white/8 bg-black/20 p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-white">{t(`runbook.action.${action.id}.label`)}</p>
                        <ControlModeBadge mode={action.controlMode} />
                        <Badge tone={action.readOnly ? "info" : "warning"}>{action.readOnly ? t("recovery.readOnlyCheck") : t("recovery.stateChange")}</Badge>
                      </div>
                      <p className="mt-2 text-sm leading-6 text-soft">{t(`runbook.action.${action.id}.description`)}</p>
                      {action.sourcePath ? <p className="mt-2 font-mono text-[11px] text-muted">{action.sourcePath}</p> : null}
                      {action.blockingReason ? <p className="mt-2 text-sm text-danger">{action.blockingReason}</p> : null}
                      <div className="mt-4 flex flex-wrap gap-2">
                        {action.kind === "action" ? (
                          <ActionButton
                            endpoint={`/api/recovery/${runbook.id}/actions`}
                            label={t(`runbook.action.${action.id}.label`)}
                            body={{ action: action.id, ...(action.body ?? {}) }}
                            risk={action.risk}
                            tone={action.risk === "critical" ? "danger" : "default"}
                          />
                        ) : action.href ? (
                          <Link href={action.href} className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft">
                            {t(`runbook.action.${action.id}.label`)}
                          </Link>
                        ) : null}
                      </div>
                    </article>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {runbook.relatedLinks.map((link) => (
                  <Link key={`${runbook.id}-${link.href}`} href={link.href} className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft">
                    {link.label}
                  </Link>
                ))}
              </div>
            </div>
          </Panel>
        ))}
      </div>

      <Panel>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.recoveryHistory")}</p>
            <h2 className="mt-2 font-display text-2xl tracking-[0.06em] text-white">{t("page.recovery.historyTitle")}</h2>
          </div>
          <TruthBadges meta={historySnapshot.meta} />
        </div>
        <div className="mt-4 space-y-3">
          {history.slice(0, 12).map((entry) => (
                <article key={entry.id} className="grid gap-3 rounded-2xl border border-white/8 bg-black/20 p-4 xl:grid-cols-[1fr_1.3fr_0.8fr]">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{new Date(entry.timestamp).toLocaleString()}</p>
                    <p className="mt-2 text-sm font-medium text-white">{labelActionName(t, entry.action_id)}</p>
                    <p className="text-sm text-soft">{entry.actor}</p>
                  </div>
              <div>
                <p className="text-sm text-white">{entry.target_label ?? entry.target_id}</p>
                <p className="mt-2 text-sm leading-6 text-soft">{entry.result}</p>
              </div>
              <div className="flex flex-wrap items-start gap-2 xl:justify-end">
                <Badge tone={entry.status === "completed" ? "success" : entry.status === "failed" ? "danger" : "warning"}>
                  {labelActionStatus(t, entry.status)}
                </Badge>
                <ControlModeBadge mode={entry.control_mode} />
              </div>
            </article>
          ))}
        </div>
      </Panel>
    </div>
  );
}
