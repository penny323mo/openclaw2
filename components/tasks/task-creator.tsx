"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useActionNotice } from "@/components/dashboard/action-notice-provider";
import { useControlState } from "@/components/dashboard/control-state-provider";
import { useI18n } from "@/components/i18n/language-provider";
import type { ControlActionResult } from "@/lib/types/openclaw";

export function TaskCreator({
  agents,
  projects,
}: {
  agents: Array<{ id: string; name: string }>;
  projects: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const { state } = useControlState();
  const { pushNotice, pushResult } = useActionNotice();
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [assignedAgent, setAssignedAgent] = useState("");
  const [priority, setPriority] = useState("2");
  const [riskLevel, setRiskLevel] = useState("medium");
  const [projectId, setProjectId] = useState("");

  return (
    <form
      className="grid gap-3 md:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const response = await fetch("/api/tasks", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title,
              description,
              assignedAgent: assignedAgent || undefined,
              priority: Number(priority),
              riskLevel,
              projectId: projectId || undefined,
            }),
          });
          const payload = await response.json();
          if (response.ok) {
            if (payload && typeof payload === "object" && "ok" in payload) {
              pushResult(payload as ControlActionResult);
            }
            setTitle("");
            setDescription("");
            setAssignedAgent("");
            setProjectId("");
            router.refresh();
            return;
          }
          pushNotice({ title: t("actionResult.blocked"), detail: payload.error ?? "Unable to create task", tone: "danger" });
          window.alert(payload.error ?? "Unable to create task");
        });
      }}
    >
      <label className="space-y-2 md:col-span-2">
        <span className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.taskTitle")}</span>
        <input
          required
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          disabled={pending || state.readOnly}
          className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted"
          placeholder={t("label.taskTitle")}
        />
      </label>
      <label className="space-y-2 md:col-span-2">
        <span className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.description")}</span>
        <textarea
          required
          rows={4}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          disabled={pending || state.readOnly}
          className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted"
          placeholder={t("label.description")}
        />
      </label>
      <label className="space-y-2">
        <span className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.assignAgent")}</span>
        <select
          value={assignedAgent}
          onChange={(event) => setAssignedAgent(event.target.value)}
          disabled={pending || state.readOnly}
          className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none"
        >
          <option value="">{t("common.unassigned")}</option>
          {agents.map((agent) => (
            <option key={agent.id} value={agent.id}>
              {agent.name}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-2">
        <span className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.project")}</span>
        <select
          value={projectId}
          onChange={(event) => setProjectId(event.target.value)}
          disabled={pending || state.readOnly}
          className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none"
        >
          <option value="">{t("common.noProject")}</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-2">
        <span className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.priority")}</span>
        <select
          value={priority}
          onChange={(event) => setPriority(event.target.value)}
          disabled={pending || state.readOnly}
          className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none"
        >
          <option value="1">1 · Critical queue</option>
          <option value="2">2 · High</option>
          <option value="3">3 · Normal</option>
        </select>
      </label>
      <label className="space-y-2">
        <span className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.risk")}</span>
        <select
          value={riskLevel}
          onChange={(event) => setRiskLevel(event.target.value)}
          disabled={pending || state.readOnly}
          className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none"
        >
          <option value="low">{t("enum.risk.low")}</option>
          <option value="medium">{t("enum.risk.medium")}</option>
          <option value="high">{t("enum.risk.high")}</option>
          <option value="critical">{t("enum.risk.critical")}</option>
        </select>
      </label>
      <div className="md:col-span-2">
        <button
          type="submit"
          disabled={pending || state.readOnly}
          className="rounded-full border border-cyan-400/30 bg-cyan-400/12 px-5 py-3 text-xs font-semibold uppercase tracking-[0.2em] text-white transition hover:bg-cyan-400/18 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {pending ? t("common.creating") : t("actions.createTask")}
        </button>
      </div>
    </form>
  );
}
