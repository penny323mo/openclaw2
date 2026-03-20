import { IncidentDetailsDisclosure } from "@/components/incidents/incident-details-disclosure";
import { Badge } from "@/components/shared/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterPersistenceBeacon } from "@/components/shared/filter-persistence-beacon";
import { PageHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { SnapshotStatusRail } from "@/components/shared/snapshot-status-rail";
import { getCurrentDashboardDisplayMode } from "@/lib/dashboard/display-mode-server";
import { labelIncidentStatus, labelRisk } from "@/lib/i18n/labels";
import { getCurrentLocale, getServerTranslator } from "@/lib/i18n/server";
import { getIncidentTriagePresets, getIncidentWorkflowSnapshot, getIncidentsSnapshot, getLastUsedFilters, getRecoveryActionsForIncident, getTasksSnapshot } from "@/lib/openclaw/connector";

function valueFromSearchParam(value: string | string[] | undefined) {
  return typeof value === "string" ? value : "";
}

function buildIncidentsHref(filters: Record<string, string>) {
  const params = new URLSearchParams(
    Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
  const query = params.toString();
  return query ? `/incidents?${query}` : "/incidents";
}

const linkClass =
  "rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft transition hover:border-white/20 hover:bg-white/[0.09] hover:text-white";

export default async function IncidentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getServerTranslator();
  const locale = await getCurrentLocale();
  const displayMode = await getCurrentDashboardDisplayMode();
  const isLite = displayMode === "lite";
  const params = await searchParams;
  const status = valueFromSearchParam(params.status);
  const severity = valueFromSearchParam(params.severity);
  const owner = valueFromSearchParam(params.owner).trim().toLowerCase();
  const agent = valueFromSearchParam(params.agent).trim().toLowerCase();
  const ack = valueFromSearchParam(params.ack);
  const scope = valueFromSearchParam(params.scope);
  const preset = valueFromSearchParam(params.preset);
  const [incidentsSnapshot, tasksSnapshot, workflowSnapshot, triagePresets, savedFilters] = await Promise.all([
    getIncidentsSnapshot(),
    getTasksSnapshot(),
    getIncidentWorkflowSnapshot(),
    getIncidentTriagePresets(locale),
    getLastUsedFilters("incidents"),
  ]);
  const tasks = tasksSnapshot.data;
  const failedTasks = tasks.filter((task) => task.status === "failed");
  const blockedTasks = tasks.filter((task) => task.status === "blocked");
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  const snapshotDay = incidentsSnapshot.meta.updatedAt?.slice(0, 10) ?? null;
  const currentFilters = Object.fromEntries(
    Object.entries({ preset, scope, status, severity, owner, agent, ack }).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
  const hasActiveFilters = Object.keys(currentFilters).length > 0;
  const incidents = incidentsSnapshot.data.filter((incident) => {
    if (scope === "active" && incident.status === "resolved") {
      return false;
    }
    if (scope === "resolved" && incident.status !== "resolved") {
      return false;
    }
    if (status && incident.status !== status) {
      return false;
    }
    if (severity && incident.severity !== severity) {
      return false;
    }
    if (owner) {
      const normalizedOwner = (incident.owner ?? "").trim().toLowerCase();
      if (!normalizedOwner.includes(owner)) {
        return false;
      }
    }
    if (agent) {
      const normalizedAgent = (incident.related_agent ?? "").trim().toLowerCase();
      const relatedTaskAgent = incident.related_task ? (taskById.get(incident.related_task)?.assigned_agent ?? "").trim().toLowerCase() : "";
      if (!normalizedAgent.includes(agent) && !relatedTaskAgent.includes(agent)) {
        return false;
      }
    }
    if (ack === "acknowledged" && !incident.acknowledged_at) {
      return false;
    }
    if (ack === "unacknowledged" && incident.acknowledged_at) {
      return false;
    }
    if (preset === "active-high-severity") {
      if (incident.status === "resolved" || !["high", "critical"].includes(incident.severity)) {
        return false;
      }
    }
    if (preset === "unacknowledged") {
      if (incident.status === "resolved" || incident.acknowledged_at) {
        return false;
      }
    }
    if (preset === "owned-by-operator") {
      if (!((incident.owner ?? "").trim().toLowerCase().includes("operator"))) {
        return false;
      }
    }
    if (preset === "recently-failed") {
      const relatedTask = incident.related_task ? taskById.get(incident.related_task) : null;
      const recentlyTouched = snapshotDay ? incident.updated_at.slice(0, 10) === snapshotDay : false;
      if (!(relatedTask?.status === "failed" || (incident.status !== "resolved" && recentlyTouched))) {
        return false;
      }
    }
    if (preset === "resolved-today") {
      if (incident.status !== "resolved" || !snapshotDay || !incident.resolved_at?.startsWith(snapshotDay)) {
        return false;
      }
    }
    return true;
  });
  const totalActive = incidentsSnapshot.data.filter((incident) => incident.status !== "resolved").length;
  const totalResolved = incidentsSnapshot.data.filter((incident) => incident.status === "resolved").length;
  const incidentEntries = incidents.map((incident) => {
    const actions = getRecoveryActionsForIncident(incident);
    const truth = incidentsSnapshot.fieldTruth?.byId?.[incident.id];
    const workflow = workflowSnapshot.data[incident.id] ?? { notes: [], timeline: [], linkedActions: [], recoveryAttempts: [], relevantLogs: [] };

    return { incident, actions, truth, workflow };
  });

  return (
    <div className="space-y-6">
      <FilterPersistenceBeacon scope="incidents" filters={currentFilters} enabled={hasActiveFilters} />

      <PageHeader
        eyebrow={t("page.incidents.eyebrow")}
        title={t("page.incidents.title")}
        description={t("page.incidents.description")}
        actions={
          <a href={`/api/reports/incidents/package?format=md&scope=active&locale=${locale}`} className={linkClass}>
            {t("actions.exportIncidentPackage")}
          </a>
        }
      />
      <SnapshotStatusRail
        meta={workflowSnapshot.meta}
        diagnostics={workflowSnapshot.diagnostics}
        refreshScope="incidents"
        staleMessage={t("warning.incidentsStale")}
      />

      <Panel>
        <div className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
          <div className="space-y-4">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.quickViews")}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {triagePresets.map((item) => (
                  <a key={item.id} href={item.href} className={linkClass}>
                    {item.label}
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
                  <a href={buildIncidentsHref(savedFilters)} className={linkClass}>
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
                <form className="mt-4 grid gap-3 md:grid-cols-6">
                  <input type="hidden" name="preset" value="" />
                  <select name="scope" defaultValue={scope} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none">
                    <option value="">{t("incident.scope.all")}</option>
                    <option value="active">{t("incident.scope.active")}</option>
                    <option value="resolved">{t("incident.scope.resolved")}</option>
                  </select>
                  <select name="status" defaultValue={status} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none">
                    <option value="">{t("label.status")}</option>
                    <option value="open">{labelIncidentStatus(t, "open")}</option>
                    <option value="acknowledged">{labelIncidentStatus(t, "acknowledged")}</option>
                    <option value="investigating">{labelIncidentStatus(t, "investigating")}</option>
                    <option value="mitigated">{labelIncidentStatus(t, "mitigated")}</option>
                    <option value="resolved">{labelIncidentStatus(t, "resolved")}</option>
                  </select>
                  <select name="severity" defaultValue={severity} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none">
                    <option value="">{t("label.severity")}</option>
                    <option value="low">{labelRisk(t, "low")}</option>
                    <option value="medium">{labelRisk(t, "medium")}</option>
                    <option value="high">{labelRisk(t, "high")}</option>
                    <option value="critical">{labelRisk(t, "critical")}</option>
                  </select>
                  <input
                    name="owner"
                    defaultValue={owner}
                    placeholder={t("label.filterByOwner")}
                    className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted"
                  />
                  <input
                    name="agent"
                    defaultValue={agent}
                    placeholder={t("label.filterByAgent")}
                    className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted"
                  />
                  <select name="ack" defaultValue={ack} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none">
                    <option value="">{t("incident.ack.all")}</option>
                    <option value="acknowledged">{t("incident.ack.acknowledged")}</option>
                    <option value="unacknowledged">{t("incident.ack.unacknowledged")}</option>
                  </select>
                  <div className="md:col-span-6 flex flex-wrap gap-2">
                    <button type="submit" className="rounded-full border border-cyan-400/30 bg-cyan-400/12 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-white">
                      {t("actions.applyFilters")}
                    </button>
                    <a href="/incidents" className={linkClass}>
                      {t("actions.clearFilters")}
                    </a>
                  </div>
                </form>
              </details>
            ) : null}
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <article className="rounded-3xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.activeIncidents")}</p>
              <p className="mt-2 text-2xl font-display text-white">{totalActive}</p>
            </article>
            <article className="rounded-3xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.resolvedIncidents")}</p>
              <p className="mt-2 text-2xl font-display text-white">{totalResolved}</p>
            </article>
            <article className="rounded-3xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.triage")}</p>
              <p className="mt-2 text-sm text-soft">{incidents.length} {t("label.summary").toLowerCase()}</p>
            </article>
          </div>
        </div>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-[1.35fr_0.65fr]">
        <div className="space-y-4">
          {incidentEntries.length === 0 ? (
            <EmptyState title={t("incident.emptyFiltered.title")} description={t("incident.emptyFiltered.description")} />
          ) : (
            incidentEntries.map(({ incident, actions, truth, workflow }, index) => (
              <Panel key={incident.id}>
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-2xl tracking-[0.05em] text-white">{incident.title}</h2>
                        <Badge tone={incident.severity === "critical" || incident.severity === "high" ? "danger" : "warning"}>
                          {labelRisk(t, incident.severity)}
                        </Badge>
                        <Badge tone={incident.status === "resolved" ? "success" : "warning"}>{labelIncidentStatus(t, incident.status)}</Badge>
                      </div>
                      <p className="mt-3 text-sm leading-7 text-soft">
                        {incident.type} · {incident.owner ?? t("common.unassigned")} ·{" "}
                        {incident.acknowledged_at ? `${t("label.acknowledged")}` : t("incident.ack.unacknowledged")}
                      </p>
                    </div>
                    <Badge tone={workflow.notes.length > 0 || workflow.timeline.length > 0 ? "info" : "default"}>
                      {workflow.timeline.length + workflow.notes.length}
                    </Badge>
                  </div>

                  <div className="grid gap-3 md:grid-cols-3">
                    <div className="rounded-3xl border border-white/8 bg-black/20 p-4">
                      <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.created")}</p>
                      <p className="mt-2 text-sm text-white">{new Date(incident.created_at).toLocaleString()}</p>
                    </div>
                    <div className="rounded-3xl border border-white/8 bg-black/20 p-4">
                      <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.incidentNotes")}</p>
                      <p className="mt-2 text-2xl font-display text-white">{workflow.notes.length}</p>
                    </div>
                    <div className="rounded-3xl border border-white/8 bg-black/20 p-4">
                      <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.timeline")}</p>
                      <p className="mt-2 text-2xl font-display text-white">{workflow.timeline.length}</p>
                    </div>
                  </div>

                  <IncidentDetailsDisclosure
                    defaultOpen={index === 0 && incident.status !== "resolved"}
                    incident={incident}
                    snapshotMeta={incidentsSnapshot.meta}
                    truth={truth}
                    workflow={workflow}
                    actions={actions}
                    logsHref={`/logs?query=${encodeURIComponent(incident.related_task ?? incident.id)}`}
                  />
                </div>
              </Panel>
            ))
          )}
        </div>

        <div className="space-y-4">
          <Panel>
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted">{t("section.failedTasks")}</p>
                <Badge tone={failedTasks.length > 0 ? "danger" : "success"}>{failedTasks.length}</Badge>
              </div>
              {failedTasks.length === 0 ? (
                <p className="text-sm text-soft">{t("common.noResults")}</p>
              ) : (
                failedTasks.slice(0, 6).map((task) => (
                  <article key={task.id} className="rounded-3xl border border-white/8 bg-black/20 p-4">
                    <p className="text-sm font-medium text-white">{task.title}</p>
                    <p className="mt-2 text-sm text-danger">{task.last_error}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Badge tone="danger">{labelRisk(t, task.risk_level)}</Badge>
                      {task.assigned_agent ? <Badge tone="info">{task.assigned_agent}</Badge> : null}
                    </div>
                  </article>
                ))
              )}
            </div>
          </Panel>

          <Panel>
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted">{t("section.stuckTasks")}</p>
                <Badge tone={blockedTasks.length > 0 ? "warning" : "success"}>{blockedTasks.length}</Badge>
              </div>
              {blockedTasks.length === 0 ? (
                <p className="text-sm text-soft">{t("common.noResults")}</p>
              ) : (
                blockedTasks.slice(0, 6).map((task) => (
                  <article key={task.id} className="rounded-3xl border border-white/8 bg-black/20 p-4">
                    <p className="text-sm font-medium text-white">{task.title}</p>
                    <p className="mt-2 text-sm text-soft">{task.assigned_agent ?? t("common.unassigned")}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Badge tone="warning">{labelRisk(t, task.risk_level)}</Badge>
                      <Badge tone="default">{task.status}</Badge>
                    </div>
                  </article>
                ))
              )}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
