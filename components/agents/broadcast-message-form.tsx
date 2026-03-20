"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useActionNotice } from "@/components/dashboard/action-notice-provider";
import { useControlState } from "@/components/dashboard/control-state-provider";
import { useI18n } from "@/components/i18n/language-provider";
import type { AgentDispatchOutcome, BroadcastAgentMessageResult } from "@/lib/openclaw/connector";

export function BroadcastMessageForm({ agents }: { agents: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const { t } = useI18n();
  const { pushNotice } = useActionNotice();
  const { state } = useControlState();
  const [pending, startTransition] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState("");
  const [lastResult, setLastResult] = useState<BroadcastAgentMessageResult | null>(null);

  const isBlocked = state.readOnly || state.safeMode;
  const canSubmit = !isBlocked && !pending && selected.size > 0 && message.trim().length > 0;

  function toggleAgent(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAll() {
    setSelected(new Set(agents.map((a) => a.id)));
  }

  function clearAll() {
    setSelected(new Set());
  }

  function reset() {
    setMessage("");
    setLastResult(null);
    clearAll();
  }

  function handleSend() {
    if (!canSubmit) return;
    const agentNames = agents
      .filter((a) => selected.has(a.id))
      .map((a) => a.name)
      .join(", ");
    if (!window.confirm(t("broadcast.confirm", { agents: agentNames }))) return;

    startTransition(async () => {
      try {
        const response = await fetch("/api/control/broadcast-agent-message", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            agentIds: Array.from(selected),
            message,
            _uiSource: "/agents",
          }),
        });
        const result = (await response.json().catch(() => null)) as BroadcastAgentMessageResult | { error?: string } | null;
        if (!response.ok || !result || !("outcomes" in result)) {
          throw new Error(
            (result && "error" in result && typeof result.error === "string" ? result.error : null) ??
              t("broadcast.failed"),
          );
        }
        setLastResult(result);
        if (result.delivered > 0) setMessage("");
        if (result.failed > 0 || result.blocked === selected.size) {
          pushNotice({
            title: t("broadcast.partialTitle"),
            detail: t("broadcast.partialDetail", {
              delivered: String(result.delivered),
              blocked: String(result.blocked),
              failed: String(result.failed),
            }),
            tone: result.delivered === 0 ? "danger" : "warning",
          });
        }
        router.refresh();
      } catch (error) {
        pushNotice({
          title: t("actionResult.failed"),
          detail: error instanceof Error ? error.message : t("broadcast.failed"),
          tone: "danger",
        });
      }
    });
  }

  return (
    <div className="space-y-4">
      {/* Agent selector */}
      <div className="space-y-2">
        <div className="flex items-center gap-3">
          <span className="text-xs uppercase tracking-[0.18em] text-muted">{t("broadcast.selectAgents")}</span>
          <button
            type="button"
            onClick={selectAll}
            disabled={isBlocked || pending}
            className="text-xs text-cyan-400/70 hover:text-cyan-400 disabled:opacity-45"
          >
            {t("broadcast.selectAll")}
          </button>
          <button
            type="button"
            onClick={clearAll}
            disabled={isBlocked || pending}
            className="text-xs text-muted hover:text-soft disabled:opacity-45"
          >
            {t("broadcast.clearAll")}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {agents.map((agent) => (
            <button
              key={agent.id}
              type="button"
              disabled={isBlocked || pending}
              onClick={() => toggleAgent(agent.id)}
              className={[
                "rounded-full border px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] transition-colors disabled:cursor-not-allowed disabled:opacity-45",
                selected.has(agent.id)
                  ? "border-cyan-400/40 bg-cyan-400/15 text-white"
                  : "border-white/10 bg-white/5 text-soft",
              ].join(" ")}
            >
              {agent.name}
            </button>
          ))}
        </div>
      </div>

      {/* Topic / message input */}
      <label className="block space-y-2">
        <span className="text-xs uppercase tracking-[0.18em] text-muted">{t("broadcast.topicLabel")}</span>
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={3}
          placeholder={t("broadcast.topicPlaceholder")}
          disabled={isBlocked || pending}
          className="w-full rounded-3xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted disabled:opacity-45"
        />
      </label>

      {/* Actions */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!canSubmit}
          onClick={handleSend}
          className="rounded-full border border-cyan-400/30 bg-cyan-400/12 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-white disabled:cursor-not-allowed disabled:opacity-45"
        >
          {pending
            ? t("common.working")
            : t("broadcast.send", { count: String(selected.size) })}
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
            {state.readOnly ? t("mode.readOnly") : t("mode.safeMode")} —{" "}
            {t("agentMessage.blocked")}
          </span>
        )}
      </div>

      {/* Per-agent results */}
      {lastResult && (
        <div className="space-y-2 rounded-2xl border border-white/8 bg-black/20 p-4">
          <div className="flex items-center gap-3">
            <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("broadcast.results")}</p>
            <span className="text-xs text-soft">
              {t("broadcast.summary", {
                delivered: String(lastResult.delivered),
                blocked: String(lastResult.blocked),
                failed: String(lastResult.failed),
              })}
            </span>
          </div>
          <div className="space-y-2">
            {lastResult.outcomes.map((outcome: AgentDispatchOutcome) => (
              <div
                key={outcome.agentId}
                className="rounded-xl border border-white/8 bg-white/4 p-3 space-y-1"
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-white">{outcome.agentName}</span>
                  <span
                    className={[
                      "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em]",
                      outcome.status === "delivered"
                        ? "bg-emerald-400/15 text-emerald-400"
                        : outcome.status === "blocked"
                          ? "bg-amber-400/15 text-amber-400"
                          : "bg-red-400/15 text-red-400",
                    ].join(" ")}
                  >
                    {t(`broadcast.status.${outcome.status}`)}
                  </span>
                </div>
                <p className="text-xs text-soft">{outcome.message}</p>
                {outcome.blockingReason && (
                  <p className="text-xs text-amber-400/70">{outcome.blockingReason}</p>
                )}
                {outcome.output && (
                  <pre className="mt-1 overflow-x-auto rounded-lg border border-white/8 bg-white/4 p-2 text-[11px] text-soft whitespace-pre-wrap break-words">
                    {outcome.output}
                  </pre>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
