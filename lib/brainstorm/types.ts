export type BrainstormMode = "single" | "multi";
export type BrainstormStyle = "creative" | "critical" | "strategic" | "technical";
export type AgentRole = "main" | "coder" | "designer" | "reviewer" | "sprinter";
export type StopReason = "expired" | "manual" | "idle" | "maxRounds";
export type MessageType = "idea" | "critique" | "refinement" | "alternative";

export type ThoughtEntry = {
  id: string;
  round: number;
  timestamp: number;
  idea: string;
  critique: string;
  refinement: string;
};

export type ConversationMessage = {
  id: string;
  round: number;
  timestamp: number;
  speaker: AgentRole;
  content: string;
  type: MessageType;
  extractedIdea: string | null;
  rejected: boolean;
};

export type BrainstormConfig = {
  mode: BrainstormMode;
  durationMs: number;
  tickIntervalMs: number;
  topic?: string;
  style?: BrainstormStyle;
  maxRounds?: number;
  idleThreshold?: number;
};

export type BrainstormSession = {
  id: string;
  mode: BrainstormMode;
  active: boolean;
  startedAt: number;
  expiresAt: number;
  durationMs: number;
  tickIntervalMs: number;
  topic: string | null;
  style: BrainstormStyle;
  roundCount: number;
  consecutiveIdleCount: number;
  lastProgressAt: number;
  stopReason: StopReason | null;

  // Shared pools
  ideaPool: string[];
  rejectedIdeas: string[];
  openQuestions: string[];

  // Single-only
  thoughtStack: ThoughtEntry[];

  // Multi-only
  conversationLog: ConversationMessage[];
  lastSpeaker: AgentRole | null;

  // Limits
  maxRounds: number;
  idleThreshold: number;
};

export type BrainstormState = {
  session: BrainstormSession | null;
};

export type BrainstormAction =
  | { type: "START"; session: BrainstormSession }
  | { type: "STOP"; reason: StopReason }
  | { type: "TICK_SINGLE"; entry: ThoughtEntry; idle: boolean; openQuestion: string | null }
  | {
      type: "TICK_MULTI";
      message: ConversationMessage;
      idle: boolean;
      openQuestion: string | null;
    };
