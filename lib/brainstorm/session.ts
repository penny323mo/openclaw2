import type { BrainstormConfig, BrainstormSession } from "./types";

let counter = 0;

export function generateId(): string {
  counter += 1;
  return `bs_${Date.now()}_${counter}`;
}

const DEFAULT_TICK_INTERVAL_MS = 4000;
const DEFAULT_MAX_ROUNDS = 50;
const DEFAULT_IDLE_THRESHOLD = 5;

export function createSession(config: BrainstormConfig): BrainstormSession {
  const now = Date.now();
  return {
    id: generateId(),
    mode: config.mode,
    active: true,
    startedAt: now,
    expiresAt: now + config.durationMs,
    durationMs: config.durationMs,
    tickIntervalMs: config.tickIntervalMs || DEFAULT_TICK_INTERVAL_MS,
    topic: config.topic ?? null,
    style: config.style ?? "creative",
    roundCount: 0,
    consecutiveIdleCount: 0,
    lastProgressAt: now,
    stopReason: null,

    ideaPool: [],
    rejectedIdeas: [],
    openQuestions: [],

    thoughtStack: [],

    conversationLog: [],
    lastSpeaker: null,

    maxRounds: config.maxRounds ?? DEFAULT_MAX_ROUNDS,
    idleThreshold: config.idleThreshold ?? DEFAULT_IDLE_THRESHOLD,
  };
}
