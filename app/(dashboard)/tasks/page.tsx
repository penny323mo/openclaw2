import { Badge } from "@/components/shared/badge";
import { ControlModeBadge } from "@/components/shared/control-mode-badge";
import { FieldTruthDetails } from "@/components/shared/field-truth";
import { PageHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { TruthBadges } from "@/components/shared/truth-badges";
import { TaskActions } from "@/components/tasks/task-actions";
import { TaskCreator } from "@/components/tasks/task-creator";
import { labelActionName, labelActionStatus, labelRisk, labelTaskStatus } from "@/lib/i18n/labels";
import { getServerTranslator } from "@/lib/i18n/server";
import { getAgentsSnapshot, getAuditLogs, getProjects, getTasksSnapshot } from "@/lib/openclaw/connector";

const columns = [
  ["backlog", "enum.taskStatus.backlog"],
  ["in_progress", "enum.taskStatus.in_progress"],
  ["waiting_approval", "enum.taskStatus.waiting_approval"],
  ["blocked", "enum.taskStatus.blocked"],
  ["done", "enum.taskStatus.done"],
  ["failed", "enum.taskStatus.failed"],
] as const;

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getServerTranslator();
  const params = await searchParams;
  const focus = typeof params.focus === "string" ? params.focus : undefined;
  const [tasksSnapshot, agentsSnapshot, projects] = await Promise.all([getTasksSnapshot(), getAgentsSnapshot(), getProjects()]);
  const tasks = tasksSnapshot.data;
  const agents = agentsSnapshot.data;
  const focusedTask = tasks.find((task) => task.id === focus) ?? tasks[0] ?? null;
  const audit = focusedTask ? await getAuditLogs({ targetType: "task", targetId: focusedTask.id }) : [];
  const focusedTruth = focusedTask ? tasksSnapshot.fieldTruth?.byId?.[focusedTask.id] : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("page.tasks.eyebrow")}
        title={t("page.tasks.title")}
        description={t("page.tasks.description")}
      />
      <TruthBadges meta={tasksSnapshot.meta} />

      <Panel>
        <p className="text-xs uppercase tracking-[0.2em] text-muted">{t("section.createTask")}</p>
        <TruthBadges meta={tasksSnapshot.meta} className="mt-4" />
        <div className="mt-4">
          <TaskCreator
            agents={agents.map((agent) => ({ id: agent.id, name: agent.name }))}
            projects={projects.map((project) => ({ id: project.id, name: project.name }))}
          />
        </div>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-[1.8fr_0.9fr]">
        <div className="grid gap-4 xl:grid-cols-3">
          {columns.map(([key, labelKey]) => (
            <Panel key={key}>
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl tracking-[0.06em] text-white">{t(labelKey)}</h2>
                <Badge tone={key === "failed" ? "danger" : key === "waiting_approval" || key === "blocked" ? "warning" : "info"}>
                  {tasks.filter((task) => task.status === key).length}
                </Badge>
              </div>
              <TruthBadges meta={tasksSnapshot.meta} className="mt-4" />
              <div className="mt-4 space-y-3">
                {tasks
                  .filter((task) => task.status === key)
                  .map((task) => {
                    const truth = tasksSnapshot.fieldTruth?.byId?.[task.id];
                    return (
                    <article key={task.id} className="rounded-2xl border border-white/8 bg-black/20 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium text-white">{task.title}</p>
                          <p className="text-sm leading-6 text-soft">{task.description}</p>
                        </div>
                        <Badge tone={task.risk_level === "critical" || task.risk_level === "high" ? "danger" : "info"}>{labelRisk(t, task.risk_level)}</Badge>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2 text-xs uppercase tracking-[0.16em] text-muted">
                        <span>{t("actions.assign")}: {task.assigned_agent ?? t("common.unassigned")}</span>
                        <span>Retries: {task.retry_count}</span>
                        {task.project_id ? <span>{t("label.project")}: {task.project_id}</span> : null}
                      </div>
                      <FieldTruthDetails meta={truth?.status} className="mt-3" />
                      {task.last_error ? <p className="mt-3 text-sm text-danger">{task.last_error}</p> : null}
                      <FieldTruthDetails meta={truth?.last_error} className="mt-3" />
                      <div className="mt-4">
                        <TaskActions
                          taskId={task.id}
                          currentStatus={task.status}
                          currentAgent={task.assigned_agent}
                          agents={agents.map((agent) => ({ id: agent.id, name: agent.name }))}
                        />
                      </div>
                    </article>
                    );
                  })}
              </div>
            </Panel>
          ))}
        </div>

        <Panel>
          <p className="text-xs uppercase tracking-[0.2em] text-muted">{t("section.taskHistory")}</p>
          <TruthBadges meta={tasksSnapshot.meta} className="mt-4" />
          {focusedTask ? (
            <div className="mt-4 space-y-4">
              <div className="rounded-2xl border border-white/8 bg-black/20 p-4">
                <h2 className="font-display text-2xl tracking-[0.06em] text-white">{focusedTask.title}</h2>
                <p className="mt-2 text-sm leading-7 text-soft">{focusedTask.description}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Badge tone="info">{labelTaskStatus(t, focusedTask.status)}</Badge>
                  <Badge tone={focusedTask.requires_approval ? "warning" : "success"}>
                    {focusedTask.requires_approval ? t("enum.taskStatus.waiting_approval") : t("truth.authoritative")}
                  </Badge>
                </div>
                <FieldTruthDetails meta={focusedTruth?.status} className="mt-3" />
                <FieldTruthDetails meta={focusedTruth?.assigned_agent} className="mt-3" />
                <FieldTruthDetails meta={focusedTruth?.retry_count} className="mt-3" />
                <FieldTruthDetails meta={focusedTruth?.last_error} className="mt-3" />
                <FieldTruthDetails meta={focusedTruth?.requires_approval} className="mt-3" />
              </div>
              <div className="space-y-3">
                {audit.map((entry) => (
                  <article key={entry.id} className="rounded-2xl border border-white/8 bg-black/20 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium text-white">{labelActionName(t, entry.action)}</p>
                      <ControlModeBadge mode={entry.control_mode ?? "overlay"} />
                    </div>
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{entry.result}</p>
                    <p className="mt-2 text-xs uppercase tracking-[0.18em] text-muted">{labelActionStatus(t, entry.status ?? "completed")}</p>
                    <p className="mt-2 text-sm text-soft">{new Date(entry.timestamp).toLocaleString()}</p>
                  </article>
                ))}
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm text-soft">{t("detail.pickTaskAudit")}</p>
          )}
        </Panel>
      </div>
    </div>
  );
}
