/**
 * Deterministic, local-only normalizer for task execution output.
 * No LLMs, no external services. Safe to call on any string.
 * Original output is always preserved — this only extracts a summary.
 */

export type ExecutionOutcome = "completed" | "failed" | "blocked" | "queued" | "running" | "unknown";

export type ExecutionNormalized = {
  summary: string | null;
  outcome: ExecutionOutcome;
};

const MAX_SUMMARY = 200;

function truncate(s: string, max = MAX_SUMMARY): string {
  const trimmed = s.trim().replace(/\s+/g, " ");
  return trimmed.length <= max ? trimmed : trimmed.slice(0, max - 1) + "…";
}

function extractJsonSummary(output: string): string | null {
  try {
    const parsed: unknown = JSON.parse(output);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    // Prefer dedicated summary/message fields over raw content
    for (const key of ["summary", "message", "result", "content", "text", "output", "response"]) {
      const val = obj[key];
      if (typeof val === "string" && val.trim()) {
        return truncate(val);
      }
    }
    // Fallback: stringify one level of the object compactly
    const keys = Object.keys(obj).slice(0, 3);
    if (keys.length > 0) {
      const snippet = keys.map((k) => `${k}: ${String(obj[k])}`).join(", ");
      return truncate(snippet);
    }
    return null;
  } catch {
    return null;
  }
}

function extractPlainSummary(output: string): string | null {
  const trimmed = output.trim();
  if (!trimmed) return null;
  // Take first meaningful line, then continue up to max
  const lines = trimmed.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return null;
  const joined = lines.slice(0, 4).join(" ");
  return truncate(joined);
}

export function normalizeExecutionOutput(
  output: string | null,
  error: string | null,
  status: string,
): ExecutionNormalized {
  const outcome = statusToOutcome(status);

  // Error takes priority for summary on failed/blocked
  if (error && error.trim()) {
    return { summary: truncate(error), outcome };
  }

  if (!output || !output.trim()) {
    return { summary: null, outcome };
  }

  // Try JSON extraction first
  const looksLikeJson = output.trimStart().startsWith("{") || output.trimStart().startsWith("[");
  const summary = looksLikeJson ? (extractJsonSummary(output) ?? extractPlainSummary(output)) : extractPlainSummary(output);

  return { summary, outcome };
}

function statusToOutcome(status: string): ExecutionOutcome {
  switch (status) {
    case "done": return "completed";
    case "failed": return "failed";
    case "blocked": return "blocked";
    case "queued": return "queued";
    case "running": return "running";
    default: return "unknown";
  }
}
