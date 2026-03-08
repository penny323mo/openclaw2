"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useActionNotice } from "@/components/dashboard/action-notice-provider";
import { ActionButton } from "@/components/shared/action-button";
import { useControlState } from "@/components/dashboard/control-state-provider";
import { useI18n } from "@/components/i18n/language-provider";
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
  const [selectedStatus, setSelectedStatus] = useState(currentStatus);
  const [selectedAgent, setSelectedAgent] = useState(currentAgent ?? "");
  const [pending, startTransition] = useTransition();

  async function send(body: Record<string, unknown>) {
    const response = await fetch(`/api/tasks/${taskId}/actions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await response.json();
    if (response.ok) {
      if (payload && typeof payload === "object" && "ok" in payload) {
        pushResult(payload as ControlActionResult);
      }
      router.refresh();
      return;
    }
    pushNotice({ title: t("actionResult.blocked"), detail: payload.error ?? "Unable to update task", tone: "danger" });
    window.alert(payload.error ?? "Unable to update task");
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
              await send({ action: "status", status: selectedStatus });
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

      <div className="flex flex-wrap gap-2">
        <ActionButton endpoint={`/api/tasks/${taskId}/actions`} label={t("actions.rerun")} body={{ action: "rerun" }} risk="medium" />
        <ActionButton endpoint={`/api/tasks/${taskId}/actions`} label={t("actions.kill")} body={{ action: "kill" }} risk="high" tone="danger" />
      </div>
    </div>
  );
}
