"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useI18n } from "@/components/i18n/language-provider";
import { SessionCreator } from "@/components/brainstorm/session-creator";
import { SessionView } from "@/components/brainstorm/session-view";
import type { BrainstormSession, BrainstormSessionDetail } from "@/lib/types/brainstorm";
import type { Agent } from "@/lib/types/openclaw";

const TERMINAL_STATUSES = new Set<BrainstormSession["status"]>(["done", "failed", "stopped"]);
const POLL_INTERVAL_MS = 3000;

function sessionStatusColor(status: BrainstormSession["status"]) {
  switch (status) {
    case "running": return "text-blue-400";
    case "done": return "text-green-400";
    case "failed": return "text-red-400";
    case "stopped": return "text-yellow-400";
    default: return "text-soft";
  }
}

export function BrainstormPanel({
  agents,
  initialSessions,
}: {
  agents: Agent[];
  initialSessions: BrainstormSession[];
}) {
  const { t } = useI18n();
  const [sessions, setSessions] = useState<BrainstormSession[]>(initialSessions);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeDetail, setActiveDetail] = useState<BrainstormSessionDetail | null>(null);
  const [pollError, setPollError] = useState<string | null>(null);

  // Track whether the currently active session has reached a terminal state.
  // We use a ref here so the interval callback always sees the latest value
  // without needing to be recreated.
  const isTerminalRef = useRef(false);

  const pollActive = useCallback(async (id: string) => {
    try {
      const response = await fetch(`/api/brainstorm/sessions/${id}`);
      if (!response.ok) {
        setPollError("Failed to load session.");
        return;
      }
      const payload = (await response.json()) as { session: BrainstormSessionDetail };
      const detail = payload.session;
      setActiveDetail(detail);
      setSessions((prev) =>
        prev.map((s) => (s.id === id ? { ...s, ...detail } : s)),
      );
      // Update ref so the interval callback can self-stop without a re-render
      isTerminalRef.current = TERMINAL_STATUSES.has(detail.status);
    } catch {
      setPollError("Polling error.");
    }
  }, []);

  const refreshList = useCallback(async () => {
    try {
      const response = await fetch("/api/brainstorm/sessions");
      if (!response.ok) return;
      const payload = (await response.json()) as { sessions: BrainstormSession[] };
      setSessions(payload.sessions);
    } catch {
      // ignore
    }
  }, []);

  // Start polling whenever activeId changes.
  // The interval self-terminates once a terminal status is detected via isTerminalRef.
  // Using a ref (not state) means the interval fires unconditionally — no missed window
  // between creation and the first successful fetch setting session state.
  useEffect(() => {
    if (!activeId) return;

    isTerminalRef.current = false;
    void pollActive(activeId);

    const interval = setInterval(() => {
      if (isTerminalRef.current) {
        clearInterval(interval);
        return;
      }
      void pollActive(activeId);
    }, POLL_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [activeId, pollActive]);

  async function handleCreated(sessionId: string) {
    await refreshList();
    setActiveId(sessionId);
    setActiveDetail(null);
    setPollError(null);
  }

  async function handleStop() {
    if (activeId) {
      await pollActive(activeId);
    }
  }

  function selectSession(id: string) {
    setActiveId(id);
    setActiveDetail(null);
    setPollError(null);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
      {/* Left column: creator + session list */}
      <div className="space-y-4">
        <SessionCreator agents={agents} onCreated={handleCreated} />

        {sessions.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-soft px-1">
              {t("brainstorm.label.pastSessions")}
            </p>
            {sessions.map((session) => (
              <button
                key={session.id}
                type="button"
                onClick={() => selectSession(session.id)}
                className={`w-full text-left rounded-xl border px-3 py-2.5 transition-colors ${
                  activeId === session.id
                    ? "border-white/20 bg-white/8"
                    : "border-white/8 bg-black/15 hover:bg-black/25"
                }`}
              >
                <p className="text-sm text-white/85 truncate">{session.topic}</p>
                <p className="text-xs mt-0.5">
                  <span className={sessionStatusColor(session.status)}>
                    {t(`brainstorm.session.status.${session.status}`)}
                  </span>
                  <span className="text-white/30 ml-2">
                    {t(`brainstorm.mode.${session.mode}`)} · {session.maxRounds}{" "}
                    {t("brainstorm.label.rounds")}
                  </span>
                </p>
              </button>
            ))}
          </div>
        )}

        {sessions.length === 0 && (
          <p className="text-xs text-white/35 px-1">{t("brainstorm.label.noSessions")}</p>
        )}
      </div>

      {/* Right column: active session detail */}
      <div>
        {pollError && <p className="text-xs text-red-400 mb-3">{pollError}</p>}
        {activeDetail ? (
          <SessionView session={activeDetail} onStop={handleStop} />
        ) : activeId ? (
          <p className="text-xs text-white/40 italic">{t("brainstorm.turn.status.running")}</p>
        ) : (
          <p className="text-xs text-white/35">{t("brainstorm.label.noSessions")}</p>
        )}
      </div>
    </div>
  );
}
