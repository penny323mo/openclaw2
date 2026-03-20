import { ActionButton } from "@/components/shared/action-button";
import { actionLinkClass } from "@/components/shared/action-link";
import { Badge } from "@/components/shared/badge";
import { CardListItem } from "@/components/shared/card-list-item";
import { ControlModeBadge } from "@/components/shared/control-mode-badge";
import { DetailsDisclosure } from "@/components/shared/details-disclosure";
import { FieldTruthDetails } from "@/components/shared/field-truth";
import { PageHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { SectionHeader } from "@/components/shared/section-header";
import { SnapshotStatusRail } from "@/components/shared/snapshot-status-rail";
import { TruthBadges } from "@/components/shared/truth-badges";
import { LiveMetricCards } from "@/components/dashboard/live-metric-cards";
import { LiveOpsPressure } from "@/components/dashboard/live-ops-pressure";
import { LiveIncidentsList } from "@/components/dashboard/live-incidents-list";
import { LiveAlertsList } from "@/components/dashboard/live-alerts-list";
import { LiveApprovalsList } from "@/components/dashboard/live-approvals-list";
import { labelActionName, labelActionStatus } from "@/lib/i18n/labels";
import type { Translator } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n";
import type {
  AuditLog,
  BaselineMetadata,
  ControlCapability,
  SystemSnapshot,
} from "@/lib/types/openclaw";

export type MissionOverviewProps = {
  t: Translator;
  locale: Locale;
  isLite: boolean;
  system: SystemSnapshot;
  recentActions: AuditLog[];
  capabilities: ControlCapability[];
  baseline: BaselineMetadata;
};

export function MissionOverview({
  t,
  locale,
  isLite,
  system,
  recentActions,
  capabilities,
  baseline,
}: MissionOverviewProps) {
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
            <a href="/source-truth" className={actionLinkClass}>
              {t("actions.openSourceTruth")}
            </a>
            <a href="/recovery" className={actionLinkClass}>
              {t("nav.recovery")}
            </a>
            <a href={`/api/reports/ops-summary/export?format=md&locale=${locale}`} className={actionLinkClass}>
              {t("actions.exportOpsSummary")}
            </a>
            <a href={`/api/reports/support-bundle/export?format=md&locale=${locale}`} className={actionLinkClass}>
              {t("actions.exportSupportBundle")}
            </a>
          </>
        }
      />

      <SnapshotStatusRail meta={system.meta} diagnostics={system.diagnostics} refreshScope="system" staleMessage={t("warning.systemStale")} />

      {/* Reactive metric cards — agent/incident counts from store */}
      <LiveMetricCards
        t={t}
        gatewayOnline={status.gatewayOnline}
        metrics={system.metrics}
      />

      <div className="grid gap-4 xl:grid-cols-[1.25fr_0.75fr]">
        <Panel>
          <div className="space-y-5">
            {/* Reactive task pressure — active/queued from store */}
            <LiveOpsPressure
              t={t}
              lastHeartbeat={status.lastHeartbeat}
              safeMode={status.safeMode}
              readOnly={status.readOnly}
              errorCount24h={status.errorCount24h}
            />

            {!isLite ? (
              <DetailsDisclosure summary={t("common.viewDetails")}>
                <TruthBadges meta={system.meta} />
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-2xl border border-white/8 bg-black/30 p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.recentErrors")}</p>
                    <p className="mt-2 text-2xl font-display text-white">{status.errorCount24h}</p>
                    <FieldTruthDetails meta={fieldTruth?.recentErrors} className="mt-3" />
                  </div>
                  <div className="rounded-2xl border border-white/8 bg-black/30 p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.serviceState")}</p>
                    <p className="mt-2 text-sm text-white">{status.gatewayRuntime?.serviceState ?? t("truth.updatedUnknown")}</p>
                    <FieldTruthDetails meta={fieldTruth?.gatewayOnline} className="mt-3" />
                  </div>
                  <div className="rounded-2xl border border-white/8 bg-black/30 p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.runtimeState")}</p>
                    <p className="mt-2 text-sm text-white">
                      {status.gatewayRuntime?.port != null ? `${status.gatewayRuntime.port} / ${status.gatewayRuntime.portStatus ?? "unknown"}` : t("truth.updatedUnknown")}
                    </p>
                    <FieldTruthDetails meta={fieldTruth?.lastHeartbeat} className="mt-3" />
                  </div>
                  <div className="rounded-2xl border border-white/8 bg-black/30 p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.pid")}</p>
                    <p className="mt-2 text-sm text-white">{status.gatewayRuntime?.pid ?? t("truth.updatedUnknown")}</p>
                    <FieldTruthDetails meta={fieldTruth?.activeTasks} className="mt-3" />
                  </div>
                </div>
              </DetailsDisclosure>
            ) : null}
          </div>
        </Panel>

        <Panel>
          <div className="space-y-5">
            <SectionHeader eyebrow={t("section.controls")} title={t("label.summary")} description={t("page.system.description")} />

            <div className="flex flex-wrap gap-2">
              <ActionButton endpoint="/api/control/pause-system" label={status.systemPaused ? t("actions.resumeSystem") : t("actions.pauseSystem")} risk="medium" />
              <ActionButton endpoint="/api/control/run-doctor" label={t("actions.runDoctor")} risk="medium" />
              <ActionButton endpoint="/api/control/restart-gateway" label={t("actions.restartGateway")} risk="critical" tone="danger" />
              <a href="/actions" className={actionLinkClass}>
                {t("nav.actions")}
              </a>
            </div>

            <div className="grid gap-3">
              <CardListItem
                title={t("actions.runDoctor")}
                subtitle={doctorCapability?.sourcePath ?? t("truth.updatedUnknown")}
                trailing={doctorCapability ? <ControlModeBadge mode={doctorCapability.controlMode} /> : null}
              />
              <CardListItem
                title={t("actions.restartGateway")}
                subtitle={restartCapability?.sourcePath ?? t("truth.updatedUnknown")}
                trailing={restartCapability ? <ControlModeBadge mode={restartCapability.controlMode} /> : null}
              />
              <div className="flex flex-wrap gap-2">
                <a href={`/api/reports/incidents/export?format=md&locale=${locale}`} className={actionLinkClass}>
                  {t("actions.exportIncidentReport")}
                </a>
                <a href={`/api/reports/phase5/export?format=md`} className={actionLinkClass}>
                  {t("actions.exportReport")}
                </a>
              </div>

              {!isLite ? (
                <article className="rounded-3xl border border-white/8 bg-black/20 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.betaBaseline")}</p>
                      <h3 className="mt-2 text-sm font-medium text-white">{baseline.releaseMarker}</h3>
                    </div>
                    <Badge tone="info">{t("label.beta")}</Badge>
                  </div>
                  <div className="mt-4 grid gap-3 text-sm text-soft">
                    <p>
                      {t("label.currentVersion")}: {baseline.currentVersion}
                    </p>
                    <p>
                      {t("label.lastVerifiedBuild")}: {baseline.lastVerifiedBuild}
                    </p>
                    <p>
                      {t("label.knownLimitations")}: {baseline.knownLimitations.length}
                    </p>
                    <p>{t("label.releaseChecklist")}: docs/release-checklist.md</p>
                    <p>{t("label.baselineSummary")}: docs/baseline-summary.md</p>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <a href={`/api/reports/support-bundle/export?format=md&locale=${locale}`} className={actionLinkClass}>
                      {t("actions.exportSupportBundle")}
                    </a>
                    <a href={`/api/reports/ops-summary/export?format=md&locale=${locale}`} className={actionLinkClass}>
                      {t("actions.exportOpsSummary")}
                    </a>
                  </div>
                </article>
              ) : null}
            </div>
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        {/* Reactive approvals list — from store */}
        <LiveApprovalsList t={t} />

        {/* Reactive incidents list — from store */}
        <LiveIncidentsList t={t} />

        {/* Reactive alerts list — from events store */}
        <LiveAlertsList t={t} />
      </div>

      {!isLite ? (
        <Panel>
          <div className="space-y-4">
            <SectionHeader
              eyebrow={t("label.actionHistory")}
              trailing={<a href="/actions" className={actionLinkClass}>{t("nav.actions")}</a>}
            />
            <div className="grid gap-3 xl:grid-cols-2">
              {recentActions.map((entry) => (
                <article key={entry.id} className="rounded-3xl border border-white/8 bg-black/20 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium text-white">{labelActionName(t, entry.action)}</p>
                    <div className="flex flex-wrap gap-2">
                      <Badge tone={entry.status === "completed" || entry.status === "approved" ? "success" : entry.status === "blocked" || entry.status === "failed" ? "danger" : "warning"}>
                        {labelActionStatus(t, entry.status ?? "completed")}
                      </Badge>
                      <ControlModeBadge mode={entry.control_mode ?? "overlay"} />
                    </div>
                  </div>
                  <p className="mt-2 text-sm text-soft">
                    {entry.target_type}: {entry.target_label ?? entry.target_id}
                  </p>
                  <p className="mt-2 text-sm leading-6 text-soft">{entry.result}</p>
                </article>
              ))}
            </div>
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
