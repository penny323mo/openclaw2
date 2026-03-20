"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useActionNotice } from "@/components/dashboard/action-notice-provider";
import { useControlState } from "@/components/dashboard/control-state-provider";
import { useI18n } from "@/components/i18n/language-provider";
import type { ControlActionResult } from "@/lib/types/openclaw";

export function SchedulerCreateForm({
  agents,
}: {
  agents: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const { t } = useI18n();
  const { pushNotice, pushResult } = useActionNotice();
  const { state } = useControlState();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [agentId, setAgentId] = useState(agents[0]?.id ?? "main");
  const [scheduleKind, setScheduleKind] = useState<"cron" | "interval">("interval");
  const [scheduleValue, setScheduleValue] = useState("10m");
  const [payloadMode, setPayloadMode] = useState<"system-event" | "agent-message">("system-event");
  const [payload, setPayload] = useState("");
  const [description, setDescription] = useState("");
  const [disabled, setDisabled] = useState(true);
  const canSubmit = !state.readOnly && !pending && name.trim().length > 0 && scheduleValue.trim().length > 0 && payload.trim().length > 0;

  function reset() {
    setName("");
    setScheduleKind("interval");
    setScheduleValue("10m");
    setPayloadMode("system-event");
    setPayload("");
    setDescription("");
    setDisabled(true);
  }

  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      <label className="space-y-2">
        <span className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.name")}</span>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t("scheduler.create.namePlaceholder")}
          className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted"
        />
      </label>
      <label className="space-y-2">
        <span className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.agent")}</span>
        <select
          value={agentId}
          onChange={(event) => setAgentId(event.target.value)}
          className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none"
        >
          {agents.map((agent) => (
            <option key={agent.id} value={agent.id}>
              {agent.name}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-2">
        <span className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.scheduleType")}</span>
        <select
          value={scheduleKind}
          onChange={(event) => setScheduleKind(event.target.value as "cron" | "interval")}
          className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none"
        >
          <option value="interval">{t("scheduler.interval")}</option>
          <option value="cron">{t("scheduler.cron")}</option>
        </select>
      </label>
      <label className="space-y-2">
        <span className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.schedule")}</span>
        <input
          value={scheduleValue}
          onChange={(event) => setScheduleValue(event.target.value)}
          placeholder={scheduleKind === "interval" ? "10m" : "0 * * * *"}
          className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted"
        />
      </label>
      <label className="space-y-2">
        <span className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.payloadMode")}</span>
        <select
          value={payloadMode}
          onChange={(event) => setPayloadMode(event.target.value as "system-event" | "agent-message")}
          className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none"
        >
          <option value="system-event">{t("scheduler.systemEvent")}</option>
          <option value="agent-message">{t("scheduler.agentMessage")}</option>
        </select>
      </label>
      <label className="space-y-2">
        <span className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.description")}</span>
        <input
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder={t("scheduler.create.descriptionPlaceholder")}
          className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted"
        />
      </label>
      <label className="space-y-2 md:col-span-2 xl:col-span-3">
        <span className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.payload")}</span>
        <textarea
          value={payload}
          onChange={(event) => setPayload(event.target.value)}
          rows={3}
          placeholder={payloadMode === "system-event" ? t("scheduler.create.systemEventPlaceholder") : t("scheduler.create.agentMessagePlaceholder")}
          className="w-full rounded-3xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted"
        />
      </label>
      <label className="flex items-center gap-3 text-sm text-soft md:col-span-2 xl:col-span-3">
        <input
          type="checkbox"
          checked={disabled}
          onChange={(event) => setDisabled(event.target.checked)}
          className="h-4 w-4 rounded border border-white/20 bg-transparent"
        />
        <span>{t("scheduler.create.disabledByDefault")}</span>
      </label>
      <div className="flex flex-wrap gap-2 md:col-span-2 xl:col-span-3">
        <button
          type="button"
          disabled={!canSubmit}
          className="rounded-full border border-cyan-400/30 bg-cyan-400/12 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-white disabled:cursor-not-allowed disabled:opacity-45"
          onClick={() => {
            startTransition(async () => {
              try {
                const response = await fetch("/api/schedules", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ name, agentId, scheduleKind, scheduleValue, payloadMode, payload, description, disabled }),
                });
                const result = (await response.json().catch(() => null)) as ControlActionResult | { error?: string } | null;
                if (!response.ok || !result || typeof result !== "object" || !("ok" in result)) {
                  throw new Error((result && "error" in result && typeof result.error === "string" ? result.error : null) ?? "Failed to create scheduler job.");
                }
                pushResult(result);
                reset();
                router.refresh();
              } catch (error) {
                pushNotice({
                  title: t("actionResult.blocked"),
                  detail: error instanceof Error ? error.message : "Failed to create scheduler job.",
                  tone: "danger",
                });
              }
            });
          }}
        >
          {pending ? t("common.creating") : t("scheduler.create.submit")}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={reset}
          className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft disabled:cursor-not-allowed disabled:opacity-45"
        >
          {t("actions.clearFilters")}
        </button>
      </div>
    </div>
  );
}
