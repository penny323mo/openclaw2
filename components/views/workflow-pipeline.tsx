import { Badge } from "@/components/shared/badge";
import { FieldTruthDetails } from "@/components/shared/field-truth";
import { PageHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { TruthBadges } from "@/components/shared/truth-badges";
import { ControlModeBadge } from "@/components/shared/control-mode-badge";
import { TaskKanbanBoard } from "@/components/tasks/task-kanban-board";
import { TaskCreator } from "@/components/tasks/task-creator";
import { labelActionName, labelActionStatus, labelTaskStatus } from "@/lib/i18n/labels";
import type { Translator } from "@/lib/i18n";
import type {
  Agent,
  AuditLog,
  ModuleSnapshot,
  Project,
  Task,
  TaskExecution,
} from "@/lib/types/openclaw";

export type WorkflowPipelineProps = {
  t: Translator;
  tasksSnapshot: ModuleSnapshot<Task[]>;
  agents: Agent[];
  projects: Project[];
  focusedTask: Task | null;
  audit: AuditLog[];
  executions: TaskExecution[];
};

function executionStatusTone(status: TaskExecution["status"]): "success" | "danger" | "warning" | "info" {
  if (status === "done") return "success";
  if (status === "failed") return "danger";
  if (status === "blocked") return "danger";
  if (status === "running") return "info";
  return "warning";
}

function executionStatusLabel(t: Translator, status: TaskExecution["status"]): string {
  if (status === "done") return t("task.executionStatus.done");
  if (status === "failed") return t("task.executionStatus.failed");
  if (status === "running") return t("task.executionStatus.running");
  if (status === "queued") return t("task.executionStatus.queued");
  if (status === "blocked") return t("task.executionStatus.blocked");
  return t("task.executionStatus.blocked");
}

function outcomeLabel(t: Translator, outcome: string | null): string {
  if (!outcome) return "";
  const key = `task.outcome.${outcome}` as Parameters<Translator>[0];
  return t(key);
}

export function WorkflowPipeline({
  t,
  tasksSnapshot,
  agents,
  projects,
  focusedTask,
  audit,
  executions,
}: WorkflowPipelineProps) {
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
        <TaskKanbanBoard
          t={t}
          snapshotMeta={tasksSnapshot.meta}
          fieldTruth={tasksSnapshot.fieldTruth}
          agents={agents.map((agent) => ({ id: agent.id, name: agent.name }))}
        />

        <Panel>
          <p className="text-xs uppercase tracking-[0.2em] text-muted">{t("section.taskHistory")}</p>
          <TruthBadges meta={tasksSnapshot.meta} className="mt-4" />
          {focusedTask ? (
            <div className="mt-4 space-y-4">
              {/* Task summary card */}
              <div className="rounded-2xl border border-white/8 bg-black/20 p-4 space-y-3">
                <h2 className="font-display text-2xl tracking-[0.06em] text-white">{focusedTask.title}</h2>
                <p className="text-sm leading-7 text-soft">{focusedTask.description}</p>
                <div className="flex flex-wrap gap-2">
                  <Badge tone="info">{labelTaskStatus(t, focusedTask.status)}</Badge>
                  <Badge tone={focusedTask.requires_approval ? "warning" : "success"}>
                    {focusedTask.requires_approval ? t("enum.taskStatus.waiting_approval") : t("truth.authoritative")}
                  </Badge>
                  {focusedTask.assigned_agent && (
                    <Badge tone="default">{t("task.assignedAgent")}: {focusedTask.assigned_agent}</Badge>
                  )}
                  {focusedTask.retry_count > 0 && (
                    <Badge tone="default">{t("task.runCount", { n: String(focusedTask.retry_count) })}</Badge>
                  )}
                </div>
                {focusedTask.last_error && (
                  <p className="text-xs text-danger">{focusedTask.last_error}</p>
                )}
                <FieldTruthDetails meta={focusedTruth?.status} className="mt-1" />
                <FieldTruthDetails meta={focusedTruth?.assigned_agent} />
                <FieldTruthDetails meta={focusedTruth?.requires_approval} />
              </div>

              {/* Execution history */}
              <div className="space-y-2">
                <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("task.executions")}</p>
                {executions.length === 0 ? (
                  <p className="text-sm text-soft">{t("task.noExecutions")}</p>
                ) : (
                  executions.map((exec, index) => {
                    const isLatest = index === 0;
                    return (
                      <div
                        key={exec.id}
                        className={[
                          "rounded-2xl border p-3 space-y-2",
                          isLatest ? "border-white/12 bg-black/25" : "border-white/6 bg-black/15",
                        ].join(" ")}
                      >
                        {/* Header row */}
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-white">
                            {isLatest
                              ? t("task.label.latestAttempt")
                              : t("task.executionAttempt", { n: String(exec.attempt) })}
                          </span>
                          <Badge tone={executionStatusTone(exec.status)}>
                            {executionStatusLabel(t, exec.status)}
                          </Badge>
                          <span className="text-xs text-muted">{exec.agent_id}</span>
                          <span className="ml-auto text-xs text-muted">
                            {new Date(exec.dispatched_at).toLocaleString()}
                          </span>
                        </div>

                        {/* Outcome label (when normalized outcome adds info beyond the status badge) */}
                        {exec.outcome && exec.outcome !== exec.status && (
                          <p className="text-xs text-soft/70 italic">
                            {outcomeLabel(t, exec.outcome)}
                          </p>
                        )}

                        {/* Summary — primary operator-facing signal */}
                        {exec.summary ? (
                          <div className="rounded-lg border border-white/8 bg-white/3 px-3 py-2">
                            <p className="text-[10px] uppercase tracking-[0.14em] text-muted mb-1">
                              {t("task.label.summary")}
                            </p>
                            <p className={[
                              "text-sm leading-relaxed",
                              exec.status === "failed" || exec.status === "blocked"
                                ? "text-danger"
                                : "text-white/85",
                            ].join(" ")}>
                              {exec.summary}
                            </p>
                          </div>
                        ) : (exec.status === "done" || exec.status === "failed" || exec.status === "blocked") && (
                          <p className="text-xs text-muted italic">{t("task.label.noSummary")}</p>
                        )}

                        {/* Raw output — collapsed for older attempts, scrollable but visible for latest */}
                        {exec.output && (
                          <details open={isLatest && exec.status === "done"}>
                            <summary className="cursor-pointer text-[10px] uppercase tracking-[0.14em] text-muted hover:text-soft select-none">
                              {t("task.label.rawOutput")}
                            </summary>
                            <pre className="mt-1.5 overflow-x-auto rounded-xl border border-white/8 bg-white/4 p-3 text-xs text-soft whitespace-pre-wrap break-words max-h-48 overflow-y-auto">
                              {exec.output}
                            </pre>
                          </details>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Audit trail */}
              <div className="space-y-2">
                <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("section.taskHistory")}</p>
                {audit.map((entry) => (
                  <article key={entry.id} className="rounded-2xl border border-white/8 bg-black/20 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium text-white">{labelActionName(t, entry.action)}</p>
                      <ControlModeBadge mode={entry.control_mode ?? "overlay"} />
                    </div>
                    <p className="mt-1 text-xs text-muted">{entry.result}</p>
                    <p className="mt-1 text-xs text-muted">{labelActionStatus(t, entry.status ?? "completed")}</p>
                    <p className="mt-1 text-xs text-soft">{new Date(entry.timestamp).toLocaleString()}</p>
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
