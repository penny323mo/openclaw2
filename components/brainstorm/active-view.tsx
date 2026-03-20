"use client";

import { useEffect, useState } from "react";
import { useBrainstorm } from "./brainstorm-provider";
import { useI18n } from "@/components/i18n/language-provider";
import type { AgentRole, BrainstormSession, ConversationMessage, ThoughtEntry } from "@/lib/brainstorm/types";

// ---------------------------------------------------------------------------
// Countdown hook
// ---------------------------------------------------------------------------

function useCountdown(expiresAt: number, active: boolean) {
  const [remaining, setRemaining] = useState(() => Math.max(0, expiresAt - Date.now()));

  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      setRemaining(Math.max(0, expiresAt - Date.now()));
    }, 500);
    return () => clearInterval(id);
  }, [expiresAt, active]);

  const totalSec = Math.ceil(remaining / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${sec.toString().padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Role colors
// ---------------------------------------------------------------------------

const ROLE_COLOR: Record<AgentRole, string> = {
  coder: "text-cyan-400",
  designer: "text-violet-400",
  reviewer: "text-rose-400",
  sprinter: "text-amber-400",
  main: "text-emerald-400",
};

const ROLE_BG: Record<AgentRole, string> = {
  coder: "border-cyan-400/20 bg-cyan-400/8",
  designer: "border-violet-400/20 bg-violet-400/8",
  reviewer: "border-rose-400/20 bg-rose-400/8",
  sprinter: "border-amber-400/20 bg-amber-400/8",
  main: "border-emerald-400/20 bg-emerald-400/8",
};

const TYPE_LABEL: Record<string, string> = {
  idea: "IDEA",
  critique: "CRITIQUE",
  refinement: "REFINEMENT",
  alternative: "ALT",
};

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function ThoughtCard({ entry, t }: { entry: ThoughtEntry; t: (k: string) => string }) {
  return (
    <div className="rounded-2xl border border-white/8 bg-black/20 p-4 space-y-3">
      <p className="text-[10px] uppercase tracking-[0.14em] text-muted">
        {t("brainstorm.round")} {entry.round}
      </p>
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-cyan-400">{t("brainstorm.thought.idea")}</p>
        <p className="mt-1 text-sm leading-relaxed text-soft">{entry.idea}</p>
      </div>
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-rose-400">{t("brainstorm.thought.critique")}</p>
        <p className="mt-1 text-sm leading-relaxed text-soft">{entry.critique}</p>
      </div>
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-400">{t("brainstorm.thought.refinement")}</p>
        <p className="mt-1 text-sm leading-relaxed text-soft">{entry.refinement}</p>
      </div>
    </div>
  );
}

function MessageBubble({ msg, t }: { msg: ConversationMessage; t: (k: string) => string }) {
  return (
    <div className={`rounded-2xl border p-4 ${ROLE_BG[msg.speaker]}`}>
      <div className="flex items-center gap-2">
        <span className={`text-[10px] font-bold uppercase tracking-[0.14em] ${ROLE_COLOR[msg.speaker]}`}>
          {t(`brainstorm.role.${msg.speaker}`)}
        </span>
        <span className="text-[10px] uppercase tracking-[0.14em] text-muted">
          {TYPE_LABEL[msg.type] ?? msg.type}
        </span>
        <span className="text-[10px] text-muted">R{msg.round}</span>
        {msg.rejected && (
          <span className="rounded-full border border-rose-400/30 bg-rose-400/12 px-2 py-0.5 text-[9px] font-bold uppercase text-rose-400">
            {t("brainstorm.rejected")}
          </span>
        )}
      </div>
      <p className="mt-2 text-sm leading-relaxed text-soft">{msg.content}</p>
    </div>
  );
}

function StatusBar({ session, countdown, t }: { session: BrainstormSession; countdown: string; t: (k: string) => string }) {
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-white/10 bg-black/30 px-4 py-3">
      <span className="text-sm font-medium text-white">
        {session.active ? t("brainstorm.active") : t(`brainstorm.stopped.${session.stopReason ?? "manual"}`)}
      </span>
      <span className="font-mono text-sm text-cyan-400">{countdown}</span>
      <span className="text-[11px] text-muted">
        {t("brainstorm.round")} {session.roundCount}
      </span>
      {session.mode === "multi" && session.lastSpeaker && (
        <span className={`text-[11px] font-semibold ${ROLE_COLOR[session.lastSpeaker]}`}>
          {t(`brainstorm.role.${session.lastSpeaker}`)}
        </span>
      )}
      <span className="text-[11px] text-muted">
        {t("brainstorm.idle")}: {session.consecutiveIdleCount}/{session.idleThreshold}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Active View
// ---------------------------------------------------------------------------

export function ActiveView() {
  const { session, stop } = useBrainstorm();
  const { t } = useI18n();
  const countdown = useCountdown(session?.expiresAt ?? 0, session?.active ?? false);

  if (!session) return null;

  return (
    <div className="space-y-4">
      <StatusBar session={session} countdown={countdown} t={t} />

      {session.active && (
        <button
          type="button"
          onClick={stop}
          className="rounded-full border border-rose-400/30 bg-rose-400/12 px-5 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-white transition hover:bg-rose-400/20"
        >
          {t("brainstorm.stop")}
        </button>
      )}

      {/* Live output stream */}
      <div className="space-y-3 max-h-[60vh] overflow-y-auto">
        {session.mode === "single"
          ? [...session.thoughtStack].reverse().map((entry) => (
              <ThoughtCard key={entry.id} entry={entry} t={t} />
            ))
          : [...session.conversationLog].reverse().map((msg) => (
              <MessageBubble key={msg.id} msg={msg} t={t} />
            ))}
      </div>

      {/* Pools summary */}
      {(session.openQuestions.length > 0 || session.rejectedIdeas.length > 0) && (
        <details className="rounded-2xl border border-white/8 bg-black/20 p-4">
          <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-[0.18em] text-muted">
            {t("brainstorm.pools")}
          </summary>
          <div className="mt-3 space-y-3">
            {session.openQuestions.length > 0 && (
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-400">{t("brainstorm.openQuestions")}</p>
                <ul className="mt-1 space-y-1">
                  {session.openQuestions.map((q, i) => (
                    <li key={i} className="text-sm text-soft">{q}</li>
                  ))}
                </ul>
              </div>
            )}
            {session.rejectedIdeas.length > 0 && (
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-rose-400">{t("brainstorm.rejectedIdeas")}</p>
                <ul className="mt-1 space-y-1">
                  {session.rejectedIdeas.map((r, i) => (
                    <li key={i} className="text-sm text-soft">{r}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
