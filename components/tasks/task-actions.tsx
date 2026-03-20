"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useActionNotice } from "@/components/dashboard/action-notice-provider";
import { ActionButton } from "@/components/shared/action-button";
import { ActionHints } from "@/components/shared/action-hints";
import { useControlState } from "@/components/dashboard/control-state-provider";
import { useI18n } from "@/components/i18n/language-provider";
import { useSnapshotDispatch } from "@/components/dashboard/snapshot-store-provider";
import { getActionMeta } from "@/lib/actions/registry";
import type { ControlActionResult, TaskStatus } from "@/lib/types/openclaw";

export function TaskActions({
  taskId,
  currentStatus,
  currentAgent,
  agents,
}: {
  taskId: string;
  currentStatus: TaskStatus;
  currentAgent: string | null;
  agents: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const { state } = useControlState();
  const { pushNotice, pushResult } = useActionNotice();
  const { t } = useI18n();
  const dispatch = useSnapshotDispatch();
  const [selectedStatus, setSelectedStatus] = useState(currentStatus);
  const [selectedAgent, setSelectedAgent] = useState(currentAgent ?? "");
  const [pending, startTransition] = useTransition();

  async function send(body: Record<string, unknown>) {
    const response = await fetch(`/api/tasks/${taskId}/actions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, _uiSource: "/tasks" }),
    });
    const payload = await response.json().catch(() => null);
    if (response.ok) {
      if (payload && typeof payload === "object" && "ok" in payload) {
        pushResult(payload as ControlActionResult);
      }
      router.refresh();
      return { ok: true };
    }
    const message = payload && typeof payload === "object" && "error" in payload ? String(payload.error) : t("actionResult.failed");
    pushNotice({ title: t("actionResult.failed"), detail: message, tone: "danger" });
    return { ok: false };
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-2">
        <select
          value={selectedStatus}
          onChange={(event) => setSelectedStatus(event.target.value as TaskStatus)}
          disabled={pending || state.readOnly}
          className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-white outline-none"
        >
          <option value="backlog">{t("enum.taskStatus.backlog")}</option>
          <option value="in_progress">{t("enum.taskStatus.in_progress")}</option>
          <option value="waiting_approval">{t("enum.taskStatus.waiting_approval")}</option>
          <option value="blocked">{t("enum.taskStatus.blocked")}</option>
          <option value="done">{t("enum.taskStatus.done")}</option>
          <option value="failed">{t("enum.taskStatus.failed")}</option>
        </select>
        <button
          type="button"
          disabled={pending || state.readOnly}
          className="rounded-full border border-white/12 bg-white/5 px-3 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-soft disabled:opacity-45"
          onClick={() => {
            startTransition(async () => {
              const prevStatus = currentStatus;

              // Optimistic: update store immediately
              dispatch({
                type: "PATCH",
                module: "tasks",
                entityId: taskId,
                fields: {
                  status: selectedStatus,
                  updated_at: new Date().toISOString(),
                },
              });

              const result = await send({ action: "status", status: selectedStatus });

              // Rollback on failure
              if (!result.ok) {
                dispatch({
                  type: "PATCH",
                  module: "tasks",
                  entityId: taskId,
                  fields: {
                    status: prevStatus,
                    updated_at: new Date().toISOString(),
                  },
                });
              }
            });
          }}
        >
          {pending ? t("common.saving") : t("actions.moveTask")}
        </button>
      </div>

      <div className="grid gap-2">
        <select
          value={selectedAgent}
          onChange={(event) => setSelectedAgent(event.target.value)}
          disabled={pending || state.readOnly}
          className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-white outline-none"
        >
          <option value="">{t("common.unassigned")}</option>
          {agents.map((agent) => (
            <option key={agent.id} value={agent.id}>
              {agent.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={pending || state.readOnly}
          className="rounded-full border border-white/12 bg-white/5 px-3 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-soft disabled:opacity-45"
          onClick={() => {
            startTransition(async () => {
              await send({ action: "assign", agentId: selectedAgent });
            });
          }}
        >
          {t("actions.assign")}
        </button>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          {currentAgent && (
            <ActionButton
              endpoint={`/api/tasks/${taskId}/actions`}
              label={t("actions.dispatchTask")}
              body={{ action: "dispatch" }}
              risk="medium"
              actionKey={`/api/tasks/${taskId}/actions:${taskId}:dispatch`}
              sourcePath="/tasks"
              confirm={t("task.dispatchConfirm")}
            />
          )}
          <ActionButton endpoint={`/api/tasks/${taskId}/actions`} label={t("actions.rerun")} body={{ action: "rerun" }} risk="medium" actionKey={`/api/tasks/${taskId}/actions:${taskId}:rerun`} sourcePath="/tasks" />
          {(currentStatus === "queued" || currentStatus === "running") && (
            <ActionButton endpoint={`/api/tasks/${taskId}/actions`} label={t("actions.recoverTask")} body={{ action: "recover" }} risk="medium" tone="danger" actionKey={`/api/tasks/${taskId}/actions:${taskId}:recover`} sourcePath="/tasks" confirm={t("task.recoverConfirm")} />
          )}
          <ActionButton endpoint={`/api/tasks/${taskId}/actions`} label={t("actions.kill")} body={{ action: "kill" }} risk="high" tone="danger" actionKey={`/api/tasks/${taskId}/actions:${taskId}:kill`} sourcePath="/tasks" confirm={t("actionResult.confirmHighRisk")} />
        </div>
        {(() => {
          const killMeta = getActionMeta("kill_task");
          return killMeta ? <ActionHints meta={killMeta} t={t} compact /> : null;
        })()}
      </div>
    </div>
  );
}
