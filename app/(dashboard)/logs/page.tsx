import { Badge } from "@/components/shared/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldTruthDetails } from "@/components/shared/field-truth";
import { PageHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { SnapshotStatusRail } from "@/components/shared/snapshot-status-rail";
import { TruthBadges } from "@/components/shared/truth-badges";
import { labelSeverity } from "@/lib/i18n/labels";
import { getCurrentLocale, getServerTranslator } from "@/lib/i18n/server";
import { getLogsSnapshot } from "@/lib/openclaw/connector";

function valueFromSearchParam(value: string | string[] | undefined) {
  return typeof value === "string" ? value : "";
}

export default async function LogsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getServerTranslator();
  const locale = await getCurrentLocale();
  const params = await searchParams;
  const severity = valueFromSearchParam(params.severity);
  const source = valueFromSearchParam(params.source);
  const agent = valueFromSearchParam(params.agent);
  const query = valueFromSearchParam(params.query);
  const logsSnapshot = await getLogsSnapshot({ severity: severity || undefined, source: source || undefined, agent: agent || undefined, query: query || undefined });
  const logs = logsSnapshot.data;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("page.logs.eyebrow")}
        title={t("page.logs.title")}
        description={t("page.logs.description")}
        actions={
          <a href={`/api/reports/incidents/export?format=md&locale=${locale}`} className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft">
            {t("actions.exportIncidentReport")}
          </a>
        }
      />
      <SnapshotStatusRail meta={logsSnapshot.meta} diagnostics={logsSnapshot.diagnostics} refreshScope="logs" staleMessage={t("warning.logsStale")} />
      <TruthBadges meta={logsSnapshot.meta} />

      <Panel>
        <TruthBadges meta={logsSnapshot.meta} className="mb-4" />
        <form className="grid gap-3 md:grid-cols-4">
          <input name="query" defaultValue={query} placeholder={t("topbar.searchPlaceholder")} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted" />
          <input name="severity" defaultValue={severity} placeholder={t("label.severity")} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted" />
          <input name="source" defaultValue={source} placeholder={t("label.source")} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted" />
          <input name="agent" defaultValue={agent} placeholder={t("label.agent")} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted" />
          <div className="md:col-span-4 flex flex-wrap gap-2">
            <button type="submit" className="rounded-full border border-cyan-400/30 bg-cyan-400/12 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-white">
              {t("actions.applyFilters")}
            </button>
            <a
              href={`/api/logs/export?query=${encodeURIComponent(query)}&severity=${encodeURIComponent(severity)}&source=${encodeURIComponent(source)}&agent=${encodeURIComponent(agent)}`}
              className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft"
            >
              {t("actions.exportSubset")}
            </a>
          </div>
        </form>
      </Panel>

      {logs.length === 0 ? (
        <EmptyState title={t("empty.noLogs.title")} description={t("empty.noLogs.description")} />
      ) : (
        <Panel>
          <TruthBadges meta={logsSnapshot.meta} className="mb-4" />
          <div className="space-y-3">
            {logs.map((log) => {
              const truth = logsSnapshot.fieldTruth?.byId?.[log.id];
              return (
              <article key={log.id} className="grid gap-3 rounded-2xl border border-white/8 bg-black/20 p-4 xl:grid-cols-[0.9fr_2fr_0.7fr]">
                <div className="space-y-1">
                  <p className="text-xs uppercase tracking-[0.18em] text-muted">{new Date(log.timestamp).toLocaleString()}</p>
                  <p className="text-sm text-soft">{log.source}</p>
                  <FieldTruthDetails meta={truth?.source} className="mt-2" />
                </div>
                <div>
                  <p className="text-sm font-medium text-white">{log.message}</p>
                  <p className="text-sm text-soft">{log.event_type}</p>
                  {log.task_id ? <p className="mt-2 text-xs uppercase tracking-[0.16em] text-muted">{t("label.taskRef")}: {log.task_id}</p> : null}
                  <FieldTruthDetails meta={truth?.task_id} className="mt-2" />
                </div>
                <div className="flex items-center justify-between gap-2 xl:justify-end">
                  <Badge tone={log.severity === "critical" || log.severity === "error" ? "danger" : log.severity === "warning" ? "warning" : "info"}>
                    {labelSeverity(t, log.severity)}
                  </Badge>
                  <div className="text-right">
                    <span className="text-xs uppercase tracking-[0.16em] text-muted">{log.agent ?? t("nav.system")}</span>
                    <FieldTruthDetails meta={truth?.severity} className="mt-2" />
                    <FieldTruthDetails meta={truth?.agent} className="mt-2" />
                  </div>
                </div>
              </article>
              );
            })}
          </div>
        </Panel>
      )}
    </div>
  );
}
