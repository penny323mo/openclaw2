import { Badge } from "@/components/shared/badge";
import { ControlModeBadge } from "@/components/shared/control-mode-badge";
import { PageHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { SnapshotStatusRail } from "@/components/shared/snapshot-status-rail";
import { TruthBadges } from "@/components/shared/truth-badges";
import { labelActionName, labelActionStatus } from "@/lib/i18n/labels";
import { getCurrentLocale, getServerTranslator } from "@/lib/i18n/server";
import { getActionHistorySnapshot, getSourceTruthRegistry } from "@/lib/openclaw/connector";
import type { ActionStatus, ControlMode } from "@/lib/types/openclaw";

function valueFromSearchParam(value: string | string[] | undefined) {
  return typeof value === "string" ? value : "";
}

export default async function ActionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getServerTranslator();
  const locale = await getCurrentLocale();
  const params = await searchParams;
  const action = valueFromSearchParam(params.action);
  const status = valueFromSearchParam(params.status) as ActionStatus | "";
  const target = valueFromSearchParam(params.target);
  const controlMode = valueFromSearchParam(params.controlMode) as ControlMode | "";
  const since = valueFromSearchParam(params.since);
  const [historySnapshot, registry] = await Promise.all([
    getActionHistorySnapshot({ action: action || undefined, status, target: target || undefined, controlMode, since: since || undefined }),
    getSourceTruthRegistry(),
  ]);
  const history = historySnapshot.data;
  const truth = registry.find((entry) => entry.module === "actions");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("page.actions.eyebrow")}
        title={t("page.actions.title")}
        description={t("page.actions.description")}
        actions={
          <a
            href={`/api/reports/actions/export?format=md&locale=${locale}&action=${encodeURIComponent(action)}&status=${encodeURIComponent(status)}&target=${encodeURIComponent(target)}&controlMode=${encodeURIComponent(controlMode)}&since=${encodeURIComponent(since)}`}
            className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft"
          >
            {t("actions.exportActionHistory")}
          </a>
        }
      />
      <SnapshotStatusRail meta={historySnapshot.meta} diagnostics={historySnapshot.diagnostics} refreshScope="actions" staleMessage={t("warning.actionsStale")} />
      {truth ? <TruthBadges meta={truth.meta} /> : null}

      <Panel>
        {truth ? <TruthBadges meta={truth.meta} className="mb-4" /> : null}
        <form className="grid gap-3 md:grid-cols-5">
          <input name="action" defaultValue={action} placeholder={t("label.action")} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted" />
          <input name="status" defaultValue={status} placeholder={t("label.result")} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted" />
          <input name="target" defaultValue={target} placeholder={t("label.target")} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted" />
          <input name="controlMode" defaultValue={controlMode} placeholder={t("label.controlMode")} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted" />
          <input name="since" defaultValue={since} placeholder="2026-03-08" className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted" />
          <div className="md:col-span-5 flex flex-wrap gap-2">
            <button type="submit" className="rounded-full border border-cyan-400/30 bg-cyan-400/12 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-white">
              {t("actions.applyFilters")}
            </button>
          </div>
        </form>
      </Panel>

      <div className="grid gap-4">
        {history.map((entry) => (
          <Panel key={entry.id}>
            <div className="grid gap-4 xl:grid-cols-[1fr_1.3fr_0.8fr]">
              <div className="space-y-2">
                <p className="text-xs uppercase tracking-[0.18em] text-muted">{new Date(entry.timestamp).toLocaleString()}</p>
                <p className="text-sm font-medium text-white">{labelActionName(t, entry.action)}</p>
                <p className="text-sm text-soft">{entry.actor}</p>
              </div>
              <div className="space-y-2">
                <p className="text-sm text-white">
                  {entry.target_type}: {entry.target_label ?? entry.target_id}
                </p>
                <p className="text-sm leading-6 text-soft">{entry.result}</p>
                {entry.blocking_reason ? <p className="text-sm text-danger">{entry.blocking_reason}</p> : null}
                {entry.source_path ? <p className="font-mono text-[11px] text-muted">{entry.source_path}</p> : null}
              </div>
              <div className="flex flex-wrap items-start justify-start gap-2 xl:justify-end">
                <Badge tone={entry.status === "completed" || entry.status === "approved" ? "success" : entry.status === "blocked" || entry.status === "failed" ? "danger" : "warning"}>
                  {labelActionStatus(t, entry.status ?? "completed")}
                </Badge>
                <ControlModeBadge mode={entry.control_mode ?? "overlay"} />
              </div>
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}
