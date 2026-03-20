import { ActionCatalogPanel } from "@/components/shared/action-catalog-panel";
import { ActionHints } from "@/components/shared/action-hints";
import { Badge } from "@/components/shared/badge";
import { ControlModeBadge } from "@/components/shared/control-mode-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterPersistenceBeacon } from "@/components/shared/filter-persistence-beacon";
import { PageHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { SnapshotStatusRail } from "@/components/shared/snapshot-status-rail";
import { TruthBadges } from "@/components/shared/truth-badges";
import { getActionMeta } from "@/lib/actions/registry";
import { getCurrentDashboardDisplayMode } from "@/lib/dashboard/display-mode-server";
import { getActionCatalog, labelActionName, labelActionStatus } from "@/lib/i18n/labels";
import { getCurrentLocale, getServerTranslator } from "@/lib/i18n/server";
import { getActionHistorySnapshot, getActionQuickViews, getLastUsedFilters, getSourceTruthRegistry } from "@/lib/openclaw/connector";
import type { ActionStatus, ControlMode } from "@/lib/types/openclaw";

function valueFromSearchParam(value: string | string[] | undefined) {
  return typeof value === "string" ? value : "";
}

function buildActionsHref(filters: Record<string, string>) {
  const params = new URLSearchParams(
    Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
  const query = params.toString();
  return query ? `/actions?${query}` : "/actions";
}

const linkClass =
  "rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft transition hover:border-white/20 hover:bg-white/[0.09] hover:text-white";

export default async function ActionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getServerTranslator();
  const locale = await getCurrentLocale();
  const displayMode = await getCurrentDashboardDisplayMode();
  const isLite = displayMode === "lite";
  const params = await searchParams;
  const action = valueFromSearchParam(params.action);
  const status = valueFromSearchParam(params.status) as ActionStatus | "";
  const target = valueFromSearchParam(params.target);
  const controlMode = valueFromSearchParam(params.controlMode) as ControlMode | "";
  const since = valueFromSearchParam(params.since);
  const preset = valueFromSearchParam(params.preset);
  const effectiveFilters = {
    action: action || undefined,
    status: (preset === "recently-failed" ? undefined : status) || undefined,
    target: target || undefined,
    controlMode: (preset === "native-only" ? "native" : controlMode) || undefined,
    since: since || undefined,
  };
  const [historySnapshot, registry, quickViews, savedFilters] = await Promise.all([
    getActionHistorySnapshot(effectiveFilters),
    getSourceTruthRegistry(),
    getActionQuickViews(locale),
    getLastUsedFilters("actions"),
  ]);
  const catalog = getActionCatalog(t);
  const currentFilters = Object.fromEntries(
    Object.entries({ preset, action, status, target, controlMode, since }).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
  const history = historySnapshot.data.filter((entry) => {
    if (preset === "recently-failed") {
      return entry.status === "failed" || entry.status === "blocked";
    }
    if (preset === "blocked") {
      return entry.status === "blocked";
    }
    return true;
  });
  const truth = registry.find((entry) => entry.module === "actions");
  const blockedCount = history.filter((entry) => entry.status === "blocked" || entry.status === "failed").length;
  const nativeCount = history.filter((entry) => entry.control_mode === "native").length;
  const overlayCount = history.filter((entry) => (entry.control_mode ?? "overlay") === "overlay").length;

  return (
    <div className="space-y-6">
      <FilterPersistenceBeacon scope="actions" filters={currentFilters} enabled={Object.keys(currentFilters).length > 0} />

      <PageHeader
        eyebrow={t("page.actions.eyebrow")}
        title={t("page.actions.title")}
        description={t("page.actions.description")}
        actions={
          <a
            href={`/api/reports/actions/export?format=md&locale=${locale}&action=${encodeURIComponent(action)}&status=${encodeURIComponent(status)}&target=${encodeURIComponent(target)}&controlMode=${encodeURIComponent(controlMode)}&since=${encodeURIComponent(since)}`}
            className={linkClass}
          >
            {t("actions.exportActionHistory")}
          </a>
        }
      />
      <SnapshotStatusRail meta={historySnapshot.meta} diagnostics={historySnapshot.diagnostics} refreshScope="actions" staleMessage={t("warning.actionsStale")} />

      <Panel>
        <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
          <div className="space-y-4">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.quickViews")}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {quickViews.map((view) => (
                  <a key={view.id} href={view.href} className={linkClass}>
                    {view.label}
                  </a>
                ))}
              </div>
            </div>

            {!isLite && Object.keys(savedFilters).length > 0 ? (
              <div className="rounded-3xl border border-white/8 bg-black/20 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.lastUsedFilters")}</p>
                    <p className="mt-2 text-sm text-soft">{t("detail.lastUsedFilters")}</p>
                  </div>
                  <a href={buildActionsHref(savedFilters)} className={linkClass}>
                    {t("label.savedFilter")}
                  </a>
                </div>
              </div>
            ) : null}

            {!isLite ? (
              <details className="rounded-3xl border border-white/8 bg-black/20 p-4">
                <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-[0.18em] text-muted">
                  {t("label.filters")}
                </summary>
                <form className="mt-4 grid gap-3 md:grid-cols-5">
                  <input type="hidden" name="preset" value="" />
                  <input name="action" defaultValue={action} placeholder={t("label.action")} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted" />
                  <input name="status" defaultValue={status} placeholder={t("label.result")} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted" />
                  <input name="target" defaultValue={target} placeholder={t("label.target")} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted" />
                  <input name="controlMode" defaultValue={controlMode} placeholder={t("label.controlMode")} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted" />
                  <input name="since" defaultValue={since} placeholder="2026-03-08" className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted" />
                  <div className="md:col-span-5 flex flex-wrap gap-2">
                    <button type="submit" className="rounded-full border border-cyan-400/30 bg-cyan-400/12 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-white">
                      {t("actions.applyFilters")}
                    </button>
                    <a href="/actions" className={linkClass}>
                      {t("actions.clearFilters")}
                    </a>
                  </div>
                </form>
              </details>
            ) : null}
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <article className="rounded-3xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.summary")}</p>
              <p className="mt-2 text-2xl font-display text-white">{history.length}</p>
            </article>
            <article className="rounded-3xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.blocked")}</p>
              <p className="mt-2 text-2xl font-display text-white">{blockedCount}</p>
            </article>
            <article className="rounded-3xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.controlMode")}</p>
              <p className="mt-2 text-sm text-soft">
                {nativeCount} {t("enum.controlMode.native")} / {overlayCount} {t("enum.controlMode.overlay")}
              </p>
            </article>
          </div>
        </div>
      </Panel>

      <div className="grid gap-4">
        {history.length === 0 ? (
          <EmptyState title={t("actions.emptyFiltered.title")} description={t("actions.emptyFiltered.description")} />
        ) : (
          history.map((entry) => {
            const meta = getActionMeta(entry.action);
            return (
            <Panel key={entry.id}>
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{new Date(entry.timestamp).toLocaleString()}</p>
                    <p className="mt-2 text-sm font-medium text-white">{labelActionName(t, entry.action)}</p>
                    <p className="mt-2 text-sm text-soft">
                      {entry.target_type}: {entry.target_label ?? entry.target_id}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {meta ? <Badge tone="default">{meta.entityType}</Badge> : null}
                    <Badge tone={entry.status === "completed" || entry.status === "approved" ? "success" : entry.status === "blocked" || entry.status === "failed" ? "danger" : entry.status === "already_applied" ? "info" : "warning"}>
                      {labelActionStatus(t, entry.status ?? "completed")}
                    </Badge>
                    <ControlModeBadge mode={entry.control_mode ?? "overlay"} />
                  </div>
                </div>

                <p className="text-sm leading-7 text-soft">{entry.result}</p>

                {!isLite ? (
                  <details className="rounded-3xl border border-white/8 bg-black/20 p-4">
                    <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-[0.18em] text-muted">
                      {t("common.viewDetails")}
                    </summary>
                    <div className="mt-4 space-y-3">
                      {truth ? <TruthBadges meta={truth.meta} /> : null}
                      <p className="text-sm text-soft">{entry.actor}</p>
                      {meta ? <ActionHints meta={meta} t={t} compact /> : null}
                      {entry.blocking_reason ? <p className="text-sm text-danger">{entry.blocking_reason}</p> : null}
                      {entry.details ? <p className="font-mono text-[11px] text-muted">{entry.details}</p> : null}
                      {entry.source_path ? <p className="font-mono text-[11px] text-muted">{entry.source_path}</p> : null}
                    </div>
                  </details>
                ) : null}
              </div>
            </Panel>
            );
          })
        )}
      </div>

      {!isLite && (
        <details className="rounded-3xl border border-white/8 bg-black/20 p-5">
          <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-[0.18em] text-muted">
            {t("catalog.title")}
          </summary>
          <div className="mt-4">
            <ActionCatalogPanel catalog={catalog} />
          </div>
        </details>
      )}
    </div>
  );
}
