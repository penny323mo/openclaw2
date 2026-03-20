import "server-only";
import crypto from "node:crypto";
import { getDb } from "@/lib/db";
import { executeAgentTurn, writeOperationalEvent } from "@/lib/openclaw/connector";
import type {
  BrainstormMode,
  BrainstormPhase,
  BrainstormSession,
  BrainstormSessionDetail,
  BrainstormTurn,
} from "@/lib/types/brainstorm";

// ---------------------------------------------------------------------------
// Row mappers
// ---------------------------------------------------------------------------

type SessionRow = {
  id: string;
  topic: string;
  mode: string;
  agent_ids: string;
  status: string;
  max_rounds: number;
  current_round: number;
  created_at: string;
  updated_at: string;
  stopped_at: string | null;
  stop_reason: string | null;
};

type TurnRow = {
  id: string;
  session_id: string;
  round: number;
  agent_id: string;
  agent_name: string;
  phase: string | null;
  prompt: string;
  output: string | null;
  status: string;
  error: string | null;
  created_at: string;
  completed_at: string | null;
};

function mapSession(row: SessionRow): BrainstormSession {
  return {
    id: row.id,
    topic: row.topic,
    mode: row.mode as BrainstormMode,
    agentIds: JSON.parse(row.agent_ids) as string[],
    status: row.status as BrainstormSession["status"],
    maxRounds: row.max_rounds,
    currentRound: row.current_round,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    stoppedAt: row.stopped_at,
    stopReason: row.stop_reason,
  };
}

function mapTurn(row: TurnRow): BrainstormTurn {
  return {
    id: row.id,
    sessionId: row.session_id,
    round: row.round,
    agentId: row.agent_id,
    agentName: row.agent_name,
    phase: (row.phase ?? null) as BrainstormPhase,
    prompt: row.prompt,
    output: row.output,
    status: row.status as BrainstormTurn["status"],
    error: row.error,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  };
}

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------

export function getBrainstormSessions(): BrainstormSession[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM brainstorm_session ORDER BY created_at DESC LIMIT 50")
    .all() as SessionRow[];
  return rows.map(mapSession);
}

export function getBrainstormSession(id: string): BrainstormSession | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM brainstorm_session WHERE id = ?").get(id) as SessionRow | undefined;
  return row ? mapSession(row) : null;
}

export function getBrainstormTurns(sessionId: string): BrainstormTurn[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM brainstorm_turn WHERE session_id = ? ORDER BY round ASC, created_at ASC")
    .all(sessionId) as TurnRow[];
  return rows.map(mapTurn);
}

export function getBrainstormSessionDetail(id: string): BrainstormSessionDetail | null {
  const session = getBrainstormSession(id);
  if (!session) return null;
  return { ...session, turns: getBrainstormTurns(id) };
}

function createSessionRecord(
  id: string,
  topic: string,
  mode: BrainstormMode,
  agentIds: string[],
  maxRounds: number,
): void {
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `INSERT INTO brainstorm_session
        (id, topic, mode, agent_ids, status, max_rounds, current_round, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'pending', ?, 0, ?, ?)`,
    )
    .run(id, topic, mode, JSON.stringify(agentIds), maxRounds, now, now);
}

function setSessionStatus(
  id: string,
  status: BrainstormSession["status"],
  extras: { currentRound?: number; stoppedAt?: string; stopReason?: string } = {},
): void {
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `UPDATE brainstorm_session SET status = ?, current_round = COALESCE(?, current_round),
       stopped_at = COALESCE(?, stopped_at), stop_reason = COALESCE(?, stop_reason), updated_at = ?
       WHERE id = ?`,
    )
    .run(
      status,
      extras.currentRound ?? null,
      extras.stoppedAt ?? null,
      extras.stopReason ?? null,
      now,
      id,
    );
}

function createTurnRecord(
  sessionId: string,
  round: number,
  agentId: string,
  agentName: string,
  phase: BrainstormPhase,
  prompt: string,
): string {
  const id = `bst-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `INSERT INTO brainstorm_turn
        (id, session_id, round, agent_id, agent_name, phase, prompt, output, status, error, created_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'running', NULL, ?, NULL)`,
    )
    .run(id, sessionId, round, agentId, agentName, phase, prompt, now);
  return id;
}

function completeTurnRecord(
  turnId: string,
  status: "done" | "failed" | "blocked",
  output: string | null,
  error: string | null,
): void {
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `UPDATE brainstorm_turn SET status = ?, output = ?, error = ?, completed_at = ? WHERE id = ?`,
    )
    .run(status, output, error, now, turnId);
}

// ---------------------------------------------------------------------------
// Agent name lookup
// ---------------------------------------------------------------------------

function getAgentName(agentId: string): string {
  const row = getDb().prepare("SELECT name FROM agent WHERE id = ?").get(agentId) as
    | { name: string }
    | undefined;
  return row?.name ?? agentId;
}

// ---------------------------------------------------------------------------
// Prompt builders
// ---------------------------------------------------------------------------

const SINGLE_PHASES: BrainstormPhase[] = ["idea", "critique", "refinement"];

function buildSinglePrompt(topic: string, phase: BrainstormPhase, priorTurns: BrainstormTurn[]): string {
  const context =
    priorTurns.length > 0
      ? `\n\nPrior analysis:\n${priorTurns
          .map((t) => `[${t.phase ?? "turn"}]: ${t.output ?? "(no output)"}`)
          .join("\n\n")}`
      : "";

  switch (phase) {
    case "idea":
      return `You are a strategic ops planning assistant. Topic: "${topic}"${context}\n\nGenerate 3–5 concrete ideas addressing the topic above. Each idea should be distinct and actionable. Be direct and specific.`;
    case "critique":
      return `You are a critical reviewer. Topic: "${topic}"${context}\n\nEvaluate the ideas above. For each idea, identify its key weakness or assumption. Be direct and honest.`;
    case "refinement":
      return `You are a synthesis specialist. Topic: "${topic}"${context}\n\nBased on the ideas and critiques above, select the strongest idea. Outline a concrete implementation path in 3–5 steps.`;
    default:
      return `Topic: "${topic}"${context}\n\nContinue the analysis.`;
  }
}

/**
 * Build a personalized multi-agent prompt for one participant.
 * Each agent receives the same transcript but is addressed by name/role.
 */
function buildMultiPrompt(
  topic: string,
  agentName: string,
  priorTurns: BrainstormTurn[],
): string {
  // Include up to the last 8 completed turns from previous rounds as transcript
  const transcript =
    priorTurns.length > 0
      ? `\n\nConversation so far:\n${priorTurns
          .slice(-8)
          .map((t) => `[${t.agentName}]: ${t.output ?? "(no output)"}`)
          .join("\n\n")}`
      : "";

  return `You are ${agentName}, a participant in a multi-agent ops brainstorm. Topic: "${topic}"${transcript}\n\nContribute your perspective, building on or respectfully challenging prior contributions. Be concrete and specific. 3–5 sentences.`;
}

// ---------------------------------------------------------------------------
// Round runners
// ---------------------------------------------------------------------------

/**
 * Single-agent mode: one agent, sequential idea → critique → refinement phases.
 * Returns false if the session was stopped mid-round.
 */
async function runSingleRound(
  session: BrainstormSession,
  round: number,
): Promise<"ok" | "stopped" | "failed"> {
  const agentId = session.agentIds[0];
  const agentName = getAgentName(agentId);
  const phase = SINGLE_PHASES[round % SINGLE_PHASES.length];
  const priorTurns = getBrainstormTurns(session.id).filter((t) => t.status === "done");
  const prompt = buildSinglePrompt(session.topic, phase, priorTurns);

  const turnId = createTurnRecord(session.id, round, agentId, agentName, phase, prompt);

  let result: Awaited<ReturnType<typeof executeAgentTurn>>;
  try {
    result = await executeAgentTurn(agentId, prompt);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    completeTurnRecord(turnId, "failed", null, msg);
    setSessionStatus(session.id, "failed", {
      stopReason: `Agent turn failed: ${msg}`,
      stoppedAt: new Date().toISOString(),
    });
    return "failed";
  }

  if (result.blocked) {
    completeTurnRecord(turnId, "blocked", null, result.blockingReason);
    setSessionStatus(session.id, "failed", {
      stopReason: result.blockingReason ?? "CLI surface unavailable.",
      stoppedAt: new Date().toISOString(),
    });
    return "failed";
  }

  completeTurnRecord(turnId, "done", result.output, null);
  return "ok";
}

/**
 * Multi-agent mode: ALL agents in session receive the same round prompt simultaneously.
 * Creates one turn record per agent, fires all in parallel via Promise.allSettled.
 * Fails the session only if every agent is blocked — partial failures are logged and continue.
 */
async function runMultiBroadcastRound(
  session: BrainstormSession,
  round: number,
): Promise<"ok" | "stopped" | "failed"> {
  const priorTurns = getBrainstormTurns(session.id).filter((t) => t.status === "done");

  // Create a turn record for each agent in this round BEFORE firing
  const turnEntries = session.agentIds.map((agentId) => {
    const agentName = getAgentName(agentId);
    const prompt = buildMultiPrompt(session.topic, agentName, priorTurns);
    const turnId = createTurnRecord(session.id, round, agentId, agentName, null, prompt);
    return { agentId, agentName, turnId, prompt };
  });

  // Fire all agent turns in parallel — real broadcast
  const settled = await Promise.allSettled(
    turnEntries.map(({ agentId, prompt }) => executeAgentTurn(agentId, prompt)),
  );

  let allBlocked = true;
  settled.forEach((result, i) => {
    const { turnId, agentName } = turnEntries[i];

    if (result.status === "rejected") {
      const msg = result.reason instanceof Error ? result.reason.message : String(result.reason);
      completeTurnRecord(turnId, "failed", null, msg);
      // Not all blocked — a thrown error is a different failure
      allBlocked = false;
    } else {
      const value = result.value;
      if (value.blocked) {
        completeTurnRecord(turnId, "blocked", null, value.blockingReason);
        // allBlocked stays true for this agent
      } else {
        completeTurnRecord(turnId, "done", value.output, null);
        allBlocked = false;
        void agentName; // consumed
      }
    }
  });

  if (allBlocked) {
    setSessionStatus(session.id, "failed", {
      stopReason: "All agents blocked — CLI surface unavailable for all participants.",
      stoppedAt: new Date().toISOString(),
    });
    return "failed";
  }

  return "ok";
}

// ---------------------------------------------------------------------------
// Core runner — called via after() post-response
// ---------------------------------------------------------------------------

export async function runBrainstormSession(sessionId: string): Promise<void> {
  const session = getBrainstormSession(sessionId);
  if (!session) return;
  if (session.status !== "pending") return;

  setSessionStatus(sessionId, "running", { currentRound: 0 });
  writeOperationalEvent(
    "brainstorm",
    "info",
    "brainstorm_session_started",
    `Brainstorm session started: "${session.topic}" — ${session.mode} mode, ${session.maxRounds} rounds, ${session.agentIds.length} agent(s).`,
  );

  try {
    for (let round = 0; round < session.maxRounds; round++) {
      // Re-read from DB before each round to detect operator stop
      const current = getBrainstormSession(sessionId);
      if (!current || current.status !== "running") break;

      setSessionStatus(sessionId, "running", { currentRound: round });

      let result: "ok" | "stopped" | "failed";

      if (session.mode === "single") {
        result = await runSingleRound(session, round);
      } else {
        result = await runMultiBroadcastRound(session, round);
      }

      if (result === "failed") {
        writeOperationalEvent(
          "brainstorm",
          "error",
          "brainstorm_session_failed",
          `Brainstorm session failed at round ${round + 1}: "${session.topic}"`,
        );
        return;
      }
    }

    // Check final state — operator may have stopped it during last round
    const final = getBrainstormSession(sessionId);
    if (final?.status === "running") {
      setSessionStatus(sessionId, "done", { stoppedAt: new Date().toISOString() });
      writeOperationalEvent(
        "brainstorm",
        "info",
        "brainstorm_session_done",
        `Brainstorm session completed: "${session.topic}" — ${session.maxRounds} round(s) finished.`,
      );
    } else {
      writeOperationalEvent(
        "brainstorm",
        "info",
        "brainstorm_session_stopped",
        `Brainstorm session stopped by operator: "${session.topic}"`,
      );
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Unexpected error in brainstorm runner.";
    setSessionStatus(sessionId, "failed", {
      stopReason: reason,
      stoppedAt: new Date().toISOString(),
    });
    writeOperationalEvent(
      "brainstorm",
      "error",
      "brainstorm_session_error",
      `Brainstorm session error: "${session.topic}" — ${reason}`,
    );
  }
}

// ---------------------------------------------------------------------------
// Public control surface
// ---------------------------------------------------------------------------

export function createBrainstormSession(
  topic: string,
  mode: BrainstormMode,
  agentIds: string[],
  maxRounds: number,
): string {
  const id = `bsession-${crypto.randomUUID().slice(0, 8)}`;
  createSessionRecord(id, topic, mode, agentIds, maxRounds);
  return id;
}

export function stopBrainstormSession(id: string, reason = "Stopped by operator."): boolean {
  const session = getBrainstormSession(id);
  if (!session) return false;
  if (session.status !== "running" && session.status !== "pending") return false;
  setSessionStatus(id, "stopped", {
    stopReason: reason,
    stoppedAt: new Date().toISOString(),
  });
  writeOperationalEvent(
    "brainstorm",
    "info",
    "brainstorm_session_stopped",
    `Brainstorm session stopped by operator: "${session.topic}"`,
  );
  return true;
}
