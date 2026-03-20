"use client";

import { useI18n } from "@/components/i18n/language-provider";
import type { BrainstormTurn } from "@/lib/types/brainstorm";

function statusColor(status: BrainstormTurn["status"]) {
  switch (status) {
    case "done": return "text-green-400";
    case "running": return "text-blue-400 animate-pulse";
    case "failed": return "text-red-400";
    case "blocked": return "text-yellow-400";
    default: return "text-soft";
  }
}

function phaseLabel(phase: BrainstormTurn["phase"], t: (k: string) => string): string {
  if (!phase) return "";
  const map: Record<string, string> = {
    idea: t("brainstorm.phase.idea"),
    critique: t("brainstorm.phase.critique"),
    refinement: t("brainstorm.phase.refinement"),
  };
  return map[phase] ?? phase;
}

export function TurnCard({ turn }: { turn: BrainstormTurn }) {
  const { t } = useI18n();

  return (
    <div className="rounded-xl border border-white/8 bg-black/20 px-4 py-3 space-y-2">
      {/* Header row */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs font-semibold text-white/70">
          {t("brainstorm.label.round")} {turn.round + 1}
        </span>
        <span className="text-xs text-white/40">·</span>
        <span className="text-xs text-white/70">{turn.agentName}</span>
        {turn.phase && (
          <>
            <span className="text-xs text-white/40">·</span>
            <span className="text-xs text-white/50">{phaseLabel(turn.phase, t)}</span>
          </>
        )}
        <span className="ml-auto text-xs font-medium">
          <span className={statusColor(turn.status)}>
            {t(`brainstorm.turn.status.${turn.status}`)}
          </span>
        </span>
      </div>

      {/* Agent output — primary content */}
      {turn.output && (
        <p className="text-sm text-white/85 whitespace-pre-wrap leading-relaxed">{turn.output}</p>
      )}

      {/* Error */}
      {turn.error && (
        <p className="text-xs text-red-400 whitespace-pre-wrap">{turn.error}</p>
      )}

      {/* In-progress placeholder */}
      {turn.status === "running" && !turn.output && (
        <p className="text-xs text-blue-400/60 italic">{t("brainstorm.turn.status.running")}</p>
      )}

      {/* Prompt — collapsible, operators can inspect what was sent */}
      {turn.prompt && (
        <details>
          <summary className="cursor-pointer text-[10px] uppercase tracking-[0.14em] text-white/25 hover:text-white/50 select-none">
            {t("brainstorm.label.prompt")}
          </summary>
          <pre className="mt-1.5 text-[11px] text-white/35 whitespace-pre-wrap break-words leading-relaxed border-l-2 border-white/8 pl-3">
            {turn.prompt}
          </pre>
        </details>
      )}
    </div>
  );
}
