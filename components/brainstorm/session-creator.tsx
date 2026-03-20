"use client";

import { useState, useTransition } from "react";
import { useI18n } from "@/components/i18n/language-provider";
import type { BrainstormMode } from "@/lib/types/brainstorm";
import type { Agent } from "@/lib/types/openclaw";

export function SessionCreator({
  agents,
  onCreated,
}: {
  agents: Agent[];
  onCreated: (sessionId: string) => void;
}) {
  const { t } = useI18n();
  const [topic, setTopic] = useState("");
  const [mode, setMode] = useState<BrainstormMode>("single");
  const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>([]);
  const [maxRounds, setMaxRounds] = useState(3);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function addAgent(id: string) {
    if (!selectedAgentIds.includes(id)) {
      setSelectedAgentIds((prev) => [...prev, id]);
    }
  }

  function removeAgent(id: string) {
    setSelectedAgentIds((prev) => prev.filter((a) => a !== id));
  }

  function validate(): string | null {
    if (!topic.trim()) return t("brainstorm.error.topicRequired");
    if (selectedAgentIds.length === 0) return t("brainstorm.error.noAgents");
    if (mode === "single" && selectedAgentIds.length !== 1) return t("brainstorm.error.singleOneAgent");
    if (mode === "multi" && selectedAgentIds.length < 2) return t("brainstorm.error.multiTwoAgents");
    return null;
  }

  async function handleStart() {
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);

    startTransition(async () => {
      const response = await fetch("/api/brainstorm/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: topic.trim(), mode, agentIds: selectedAgentIds, maxRounds }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.sessionId) {
        setError(payload?.error ?? "Failed to start session.");
        return;
      }
      setTopic("");
      setSelectedAgentIds([]);
      onCreated(payload.sessionId as string);
    });
  }

  const availableAgents = agents.filter((a) => !selectedAgentIds.includes(a.id));

  return (
    <div className="rounded-xl border border-white/8 bg-black/15 px-4 py-4 space-y-4">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-soft">
        {t("brainstorm.label.newSession")}
      </p>

      <div className="space-y-3">
        <textarea
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          disabled={pending}
          rows={2}
          placeholder={t("brainstorm.topic.placeholder")}
          className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-white placeholder:text-white/30 outline-none resize-none"
        />

        <div className="flex gap-3 flex-wrap">
          <div className="flex flex-col gap-1">
            <label className="text-xs text-white/40">{t("brainstorm.label.mode")}</label>
            <select
              value={mode}
              onChange={(e) => {
                setMode(e.target.value as BrainstormMode);
                setSelectedAgentIds([]);
              }}
              disabled={pending}
              className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-white outline-none"
            >
              <option value="single">{t("brainstorm.mode.single")}</option>
              <option value="multi">{t("brainstorm.mode.multi")}</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs text-white/40">{t("brainstorm.label.rounds")}</label>
            <select
              value={maxRounds}
              onChange={(e) => setMaxRounds(Number(e.target.value))}
              disabled={pending}
              className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-white outline-none"
            >
              {[1, 2, 3, 4, 5, 6, 9].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-xs text-white/40">{t("brainstorm.label.agents")}</label>

          {selectedAgentIds.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {selectedAgentIds.map((id) => {
                const agent = agents.find((a) => a.id === id);
                return (
                  <div
                    key={id}
                    className="flex items-center gap-1.5 rounded-full border border-white/12 bg-white/5 px-2.5 py-1"
                  >
                    <span className="text-xs text-white/80">{agent?.name ?? id}</span>
                    <button
                      type="button"
                      onClick={() => removeAgent(id)}
                      disabled={pending}
                      className="text-white/30 hover:text-white/70 text-xs leading-none"
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {availableAgents.length > 0 && (mode === "multi" || selectedAgentIds.length === 0) && (
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) addAgent(e.target.value);
              }}
              disabled={pending}
              className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-white outline-none"
            >
              <option value="">{t("brainstorm.label.selectAgent")}</option>
              {availableAgents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}

      <button
        type="button"
        disabled={pending}
        onClick={handleStart}
        className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-soft disabled:opacity-45 hover:bg-white/10"
      >
        {pending ? t("common.saving") : t("brainstorm.start")}
      </button>
    </div>
  );
}
