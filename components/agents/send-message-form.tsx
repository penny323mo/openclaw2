"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useActionNotice } from "@/components/dashboard/action-notice-provider";
import { useControlState } from "@/components/dashboard/control-state-provider";
import { useI18n } from "@/components/i18n/language-provider";
import type { ControlActionResult } from "@/lib/types/openclaw";

type SendResult = {
  message: string;
  output: string;
  blockingReason: string | null;
};

export function SendMessageForm({ agents }: { agents: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const { t } = useI18n();
  const { pushNotice, pushResult } = useActionNotice();
  const { state } = useControlState();
  const [pending, startTransition] = useTransition();
  const [agentId, setAgentId] = useState(agents[0]?.id ?? "main");
  const [message, setMessage] = useState("");
  const [lastResult, setLastResult] = useState<SendResult | null>(null);

  const isBlocked = state.readOnly || state.safeMode;
  const canSubmit = !isBlocked && !pending && agentId.trim().length > 0 && message.trim().length > 0;

  function reset() {
    setMessage("");
    setLastResult(null);
  }

  function handleSend() {
    if (!canSubmit) return;
    if (!window.confirm(t("agentMessage.confirm"))) return;

    startTransition(async () => {
      try {
        const response = await fetch("/api/control/send-agent-message", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ agentId, message, _uiSource: "/agents" }),
        });
        const result = (await response.json().catch(() => null)) as (ControlActionResult<{ agentId: string; message: string; output: string }> & { blockingReason?: string | null }) | { error?: string } | null;
        if (!response.ok || !result || typeof result !== "object" || !("ok" in result)) {
          throw new Error((result && "error" in result && typeof result.error === "string" ? result.error : null) ?? t("agentMessage.failed"));
        }
        const isBlocked = result.status === "blocked" || Boolean(result.blockingReason);
        if (isBlocked) {
          pushNotice({
            title: t("agentMessage.notDelivered"),
            detail: result.blockingReason ?? result.message,
            tone: "warning",
          });
        } else {
          pushResult(result as ControlActionResult);
        }
        setLastResult({
          message: result.message,
          output: (result.data?.output ?? ""),
          blockingReason: result.blockingReason ?? null,
        });
        if (!isBlocked) setMessage("");
        router.refresh();
      } catch (error) {
        pushNotice({
          title: t("actionResult.failed"),
          detail: error instanceof Error ? error.message : t("agentMessage.failed"),
          tone: "danger",
        });
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-[14rem_1fr]">
        <label className="space-y-2">
          <span className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.agent")}</span>
          <select
            value={agentId}
            onChange={(e) => setAgentId(e.target.value)}
            disabled={isBlocked || pending}
            className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none disabled:opacity-45"
          >
            {agents.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-2">
          <span className="text-xs uppercase tracking-[0.18em] text-muted">{t("agentMessage.messageLabel")}</span>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={3}
            placeholder={t("agentMessage.messagePlaceholder")}
            disabled={isBlocked || pending}
            className="w-full rounded-3xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted disabled:opacity-45"
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!canSubmit}
          onClick={handleSend}
          className="rounded-full border border-cyan-400/30 bg-cyan-400/12 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-white disabled:cursor-not-allowed disabled:opacity-45"
        >
          {pending ? t("common.working") : t("agentMessage.send")}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={reset}
          className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft disabled:cursor-not-allowed disabled:opacity-45"
        >
          {t("actions.clearFilters")}
        </button>
        {isBlocked && (
          <span className="self-center text-xs text-muted">
            {state.readOnly ? t("mode.readOnly") : t("mode.safeMode")} — {t("agentMessage.blocked")}
          </span>
        )}
      </div>
      {lastResult && (
        <div className="rounded-2xl border border-white/8 bg-black/20 p-4 space-y-2">
          <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("agentMessage.lastResult")}</p>
          <p className="text-sm text-soft">{lastResult.message}</p>
          {lastResult.blockingReason && (
            <p className="text-xs text-amber-400/80">{lastResult.blockingReason}</p>
          )}
          {lastResult.output && (
            <pre className="mt-2 overflow-x-auto rounded-xl border border-white/8 bg-white/4 p-3 text-xs text-soft whitespace-pre-wrap break-words">
              {lastResult.output}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
