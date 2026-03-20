"use client";

import { useState, useTransition } from "react";
import { useI18n } from "@/components/i18n/language-provider";
import { TurnCard } from "@/components/brainstorm/turn-card";
import type { BrainstormSessionDetail, BrainstormTurn } from "@/lib/types/brainstorm";

function sessionStatusColor(status: BrainstormSessionDetail["status"]) {
  switch (status) {
    case "running": return "text-blue-400";
    case "done": return "text-green-400";
    case "failed": return "text-red-400";
    case "stopped": return "text-yellow-400";
    default: return "text-soft";
  }
}

/** Group turns by round number for display clarity */
function groupByRound(turns: BrainstormTurn[]): Map<number, BrainstormTurn[]> {
  const map = new Map<number, BrainstormTurn[]>();
  for (const turn of turns) {
    const existing = map.get(turn.round) ?? [];
    existing.push(turn);
    map.set(turn.round, existing);
  }
  return map;
}

export function SessionView({
  session,
  onStop,
}: {
  session: BrainstormSessionDetail;
  onStop?: () => void;
}) {
  const { t } = useI18n();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const isActive = session.status === "running" || session.status === "pending";

  async function handleStop() {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    startTransition(async () => {
      await fetch(`/api/brainstorm/sessions/${session.id}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "stop" }),
      });
      setConfirming(false);
      onStop?.();
    });
  }

  const roundGroups = groupByRound(session.turns);
  const roundNumbers = Array.from(roundGroups.keys()).sort((a, b) => a - b);
  const isMulti = session.mode === "multi";

  return (
    <div className="space-y-4">
      {/* Session header */}
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-0.5">
          <p className="text-sm font-medium text-white">{session.topic}</p>
          <p className="text-xs text-white/40">
            {t(`brainstorm.mode.${session.mode}`)} ·{" "}
            <span className={sessionStatusColor(session.status)}>
              {t(`brainstorm.session.status.${session.status}`)}
            </span>
            {isActive && (
              <span className="ml-2 text-white/40">
                {t("brainstorm.label.round")} {session.currentRound + 1} {t("brainstorm.label.of")} {session.maxRounds}
              </span>
            )}
          </p>
          {session.stopReason && (
            <p className="text-xs text-white/35 italic">{session.stopReason}</p>
          )}
        </div>

        {isActive && (
          <div className="flex items-center gap-2 shrink-0">
            {confirming && (
              <span className="text-xs text-yellow-400">{t("brainstorm.label.stopConfirm")}</span>
            )}
            <button
              type="button"
              disabled={pending}
              onClick={handleStop}
              className="rounded-full border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-400 disabled:opacity-45 hover:bg-red-500/20"
            >
              {confirming ? t("common.confirm") : t("brainstorm.label.stopSession")}
            </button>
            {confirming && (
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="text-xs text-white/40 hover:text-white/70"
              >
                {t("common.cancel")}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Turns grouped by round */}
      <div className="space-y-4">
        {session.turns.length === 0 && isActive && (
          <p className="text-xs text-white/40 italic">{t("brainstorm.turn.status.running")}</p>
        )}

        {roundNumbers.map((roundNum) => {
          const roundTurns = roundGroups.get(roundNum) ?? [];
          return (
            <div key={roundNum} className="space-y-2">
              {/* Round header — only show if multi-agent or more than 1 turn in round */}
              {(isMulti || roundTurns.length > 1) && (
                <p className="text-[10px] uppercase tracking-[0.14em] text-white/30 px-1">
                  {isMulti
                    ? t("brainstorm.label.broadcastRound")
                    : t("brainstorm.label.round")}{" "}
                  {roundNum + 1}
                  {isMulti && (
                    <span className="ml-2 text-white/20">
                      · {roundTurns.length} {t("brainstorm.label.agentsThisRound")}
                    </span>
                  )}
                </p>
              )}
              {roundTurns.map((turn) => (
                <TurnCard key={turn.id} turn={turn} />
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
