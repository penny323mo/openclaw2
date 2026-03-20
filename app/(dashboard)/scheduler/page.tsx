import { RemoveScheduleButton } from "@/components/scheduler/remove-schedule-button";
import { SchedulerCreateForm } from "@/components/scheduler/scheduler-create-form";
import { ActionButton } from "@/components/shared/action-button";
import { ActionHints } from "@/components/shared/action-hints";
import { Badge } from "@/components/shared/badge";
import { ControlModeBadge } from "@/components/shared/control-mode-badge";
import { FieldTruthDetails } from "@/components/shared/field-truth";
import { PageHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { SnapshotStatusRail } from "@/components/shared/snapshot-status-rail";
import { TruthBadges } from "@/components/shared/truth-badges";
import { getActionMeta } from "@/lib/actions/registry";
import { labelBoolean } from "@/lib/i18n/labels";
import { getCurrentLocale, getServerTranslator } from "@/lib/i18n/server";
import { getActionCapability, getAgentsSnapshot, getNativeControlDiscoverySnapshot, getScheduleRunHistory, getSchedulesSnapshot } from "@/lib/openclaw/connector";

export default async function SchedulerPage() {
  const t = await getServerTranslator();
  const locale = await getCurrentLocale();
  const [schedulesSnapshot, discoverySnapshot, agentsSnapshot] = await Promise.all([getSchedulesSnapshot(), getNativeControlDiscoverySnapshot(), getAgentsSnapshot()]);
  const schedules = schedulesSnapshot.data;
  const cronStatus = discoverySnapshot.data.items.find((item) => item.id === "cron_status");
  const cronRuns = discoverySnapshot.data.items.find((item) => item.id === "cron_runs");
  const createCapability = getActionCapability("scheduler_create");
  const removeCapability = getActionCapability("scheduler_remove");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("page.scheduler.eyebrow")}
        title={t("page.scheduler.title")}
        description={t("page.scheduler.description")}
        actions={
          <a href={`/api/reports/ops-summary/export?format=md&locale=${locale}`} className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft">
            {t("actions.exportOpsSummary")}
          </a>
        }
      />
      <SnapshotStatusRail meta={schedulesSnapshot.meta} diagnostics={schedulesSnapshot.diagnostics} refreshScope="scheduler" staleMessage={t("warning.schedulerStale")} />
      <TruthBadges meta={schedulesSnapshot.meta} />

      <Panel>
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("section.nativeSchedulerCreate")}</p>
              <p className="mt-3 max-w-4xl text-sm leading-7 text-soft">{t("detail.nativeSchedulerCreate")}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {createCapability ? <ControlModeBadge mode={createCapability.controlMode} /> : null}
              {removeCapability ? <ControlModeBadge mode={removeCapability.controlMode} /> : null}
            </div>
          </div>
          <SchedulerCreateForm agents={agentsSnapshot.data.map((agent) => ({ id: agent.id, name: agent.name }))} />
        </div>
      </Panel>

      <Panel>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-white/8 bg-black/20 p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.runtimeState")}</p>
            <p className="mt-3 text-sm text-white">{cronStatus?.note ?? t("truth.updatedUnknown")}</p>
          </div>
          <div className="rounded-2xl border border-white/8 bg-black/20 p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("section.nativeDiscovery")}</p>
            <p className="mt-3 text-sm text-white">{cronRuns?.note ?? t("truth.updatedUnknown")}</p>
          </div>
          <div className="rounded-2xl border border-white/8 bg-black/20 p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.lastUpdated")}</p>
            <p className="mt-3 text-sm text-white">{discoverySnapshot.meta.updatedAt ? new Date(discoverySnapshot.meta.updatedAt).toLocaleString() : t("truth.updatedUnknown")}</p>
          </div>
        </div>
      </Panel>

      <div className="grid gap-4">
        {await Promise.all(schedules.map(async (schedule) => {
          const truth = schedulesSnapshot.fieldTruth?.byId?.[schedule.id];
          const runCapability = getActionCapability("run_job_now", { targetId: schedule.id });
          const toggleCapability = getActionCapability("toggle_job", { targetId: schedule.id });
          const canRemove = Boolean(removeCapability?.safeToExposeInDashboard && !schedule.id.startsWith("heartbeat-") && schedule.id !== "runtime-health-monitor");
          const runHistory = canRemove || !schedule.id.startsWith("heartbeat-") ? await getScheduleRunHistory(schedule.id, 3) : [];
          return (
          <Panel key={schedule.id}>
            <div className="grid gap-4 xl:grid-cols-[1.4fr_0.8fr]">
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <h2 className="font-display text-2xl tracking-[0.06em] text-white">{schedule.name}</h2>
                  <Badge tone={schedule.enabled ? "success" : "default"}>{labelBoolean(t, Boolean(schedule.enabled))}</Badge>
                </div>
                <TruthBadges meta={schedulesSnapshot.meta} />
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.agent")}</p>
                    <p className="mt-2 text-sm text-soft">{schedule.agent}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.type")}</p>
                    <p className="mt-2 text-sm text-soft">{schedule.schedule_type}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.schedule")}</p>
                    <p className="mt-2 text-sm text-soft">{schedule.schedule}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.failCount")}</p>
                    <p className="mt-2 text-sm text-soft">{schedule.fail_count}</p>
                    <FieldTruthDetails meta={truth?.fail_count} className="mt-2" />
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.lastRun")}</p>
                    <p className="mt-2 text-sm text-soft">{schedule.last_run ? new Date(schedule.last_run).toLocaleString() : t("common.never")}</p>
                    <FieldTruthDetails meta={truth?.last_run} className="mt-2" />
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.nextRun")}</p>
                    <p className="mt-2 text-sm text-soft">{schedule.next_run ? new Date(schedule.next_run).toLocaleString() : t("common.notScheduled")}</p>
                    <FieldTruthDetails meta={truth?.next_run} className="mt-2" />
                  </div>
                </div>
                {schedule.last_error ? <p className="text-sm text-danger">{schedule.last_error}</p> : null}
                <FieldTruthDetails meta={truth?.enabled} className="mt-2" />
                <div className="rounded-2xl border border-white/8 bg-black/20 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.runHistory")}</p>
                  <div className="mt-3 space-y-2">
                    {runHistory.length === 0 ? (
                      <p className="text-sm text-soft">{t("scheduler.runHistory.empty")}</p>
                    ) : (
                      runHistory.map((entry) => (
                        <div key={`${schedule.id}-${entry.id}`} className="rounded-2xl border border-white/8 bg-black/30 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm text-white">{entry.timestamp ? new Date(entry.timestamp).toLocaleString() : t("truth.updatedUnknown")}</p>
                            <Badge tone={entry.error ? "danger" : "info"}>{entry.status ?? t("truth.updatedUnknown")}</Badge>
                          </div>
                          <p className="mt-2 text-sm text-soft">{entry.summary}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-3 rounded-2xl border border-white/8 bg-black/20 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("section.controls")}</p>
                <div className="flex flex-wrap gap-2">
                  {runCapability ? <ControlModeBadge mode={runCapability.controlMode} /> : null}
                  {toggleCapability ? <ControlModeBadge mode={toggleCapability.controlMode} /> : null}
                </div>
                {runCapability?.explanation ? <p className="text-sm leading-6 text-soft">{runCapability.explanation}</p> : null}
                {runCapability?.sourcePath ? <p className="font-mono text-[11px] text-muted">{runCapability.sourcePath}</p> : null}
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <ActionButton endpoint={`/api/schedules/${schedule.id}/actions`} label={t("actions.runNow")} body={{ action: "run" }} risk="medium" actionKey={`/api/schedules/${schedule.id}/actions:${schedule.id}:run`} sourcePath="/scheduler" />
                    <ActionButton endpoint={`/api/schedules/${schedule.id}/actions`} label={schedule.enabled ? t("actions.disable") : t("actions.enable")} body={{ action: "toggle", enabled: !schedule.enabled }} risk="low" actionKey={`/api/schedules/${schedule.id}/actions:${schedule.id}:toggle`} sourcePath="/scheduler" />
                    {canRemove ? <RemoveScheduleButton scheduleId={schedule.id} scheduleName={schedule.name} /> : null}
                  </div>
                  {(() => {
                    const runMeta = getActionMeta("run_job_now");
                    return runMeta ? <ActionHints meta={runMeta} t={t} compact /> : null;
                  })()}
                </div>
              </div>
            </div>
          </Panel>
          );
        }))}
      </div>
    </div>
  );
}
