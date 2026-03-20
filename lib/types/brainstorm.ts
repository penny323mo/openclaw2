export type BrainstormMode = "single" | "multi";

export type BrainstormSessionStatus = "pending" | "running" | "done" | "failed" | "stopped";

export type BrainstormTurnStatus = "pending" | "running" | "done" | "failed" | "blocked";

export type BrainstormPhase = "idea" | "critique" | "refinement" | null;

export type BrainstormSession = {
  id: string;
  topic: string;
  mode: BrainstormMode;
  agentIds: string[];
  status: BrainstormSessionStatus;
  maxRounds: number;
  currentRound: number;
  createdAt: string;
  updatedAt: string;
  stoppedAt: string | null;
  stopReason: string | null;
};

export type BrainstormTurn = {
  id: string;
  sessionId: string;
  round: number;
  agentId: string;
  agentName: string;
  phase: BrainstormPhase;
  prompt: string;
  output: string | null;
  status: BrainstormTurnStatus;
  error: string | null;
  createdAt: string;
  completedAt: string | null;
};

export type BrainstormSessionDetail = BrainstormSession & {
  turns: BrainstormTurn[];
};
