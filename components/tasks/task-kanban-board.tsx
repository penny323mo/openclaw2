"use client";

import { Badge } from "@/components/shared/badge";
import { FieldTruthDetails } from "@/components/shared/field-truth";
import { Panel } from "@/components/shared/panel";
import { TruthBadges } from "@/components/shared/truth-badges";
import { TaskActions } from "@/components/tasks/task-actions";
import { useTasks } from "@/lib/dashboard/snapshot-selectors";
import { labelRisk } from "@/lib/i18n/labels";
import type { Translator } from "@/lib/i18n";
import type { SnapshotFieldTruth, TruthMeta } from "@/lib/types/openclaw";

const columns = [
  ["backlog", "enum.taskStatus.backlog"],
  ["in_progress", "enum.taskStatus.in_progress"],
  ["waiting_approval", "enum.taskStatus.waiting_approval"],
  ["blocked", "enum.taskStatus.blocked"],
  ["queued", "enum.taskStatus.queued"],
  ["running", "enum.taskStatus.running"],
  ["done", "enum.taskStatus.done"],
  ["failed", "enum.taskStatus.failed"],
] as const;

export function TaskKanbanBoard({
  t,
  snapshotMeta,
  fieldTruth,
  agents,
}: {
  t: Translator;
  snapshotMeta: TruthMeta;
  fieldTruth?: SnapshotFieldTruth;
  agents: Array<{ id: string; name: string }>;
}) {
  const tasks = useTasks();

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      {columns.map(([key, labelKey]) => (
        <Panel key={key}>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl tracking-[0.06em] text-white">{t(labelKey)}</h2>
            <Badge tone={key === "failed" ? "danger" : key === "waiting_approval" || key === "blocked" ? "warning" : key === "running" ? "success" : "info"}>
              {tasks.filter((task) => task.status === key).length}
            </Badge>
          </div>
          <TruthBadges meta={snapshotMeta} className="mt-4" />
          <div className="mt-4 space-y-3">
            {tasks
              .filter((task) => task.status === key)
              .map((task) => {
                const truth = fieldTruth?.byId?.[task.id];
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
                      <span>
                        {task.assigned_agent
                          ? `${t("task.assignedAgent")}: ${task.assigned_agent}`
                          : t("common.unassigned")}
                      </span>
                      {task.retry_count > 0 && (
                        <span>{t("task.runCount", { n: String(task.retry_count) })}</span>
                      )}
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
                        agents={agents}
                      />
                    </div>
                  </article>
                );
              })}
          </div>
        </Panel>
      ))}
    </div>
  );
}
