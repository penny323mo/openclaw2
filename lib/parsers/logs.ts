import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { LOGS_DIR, OPENCLAW_LOGS_DIR } from "@/lib/store/constants";
import type { EventLog, Severity } from "@/lib/types/openclaw";

const MAX_LINES_PER_FILE = 600;
const MAX_TAIL_BYTES = 256 * 1024;
const parsedFileCache = new Map<string, { signature: string; entries: EventLog[] }>();

function parseSeverity(input: string | undefined, fallback: Severity = "info"): Severity {
  const value = (input ?? "").toLowerCase();
  if (value.includes("critical") || value.includes("fatal")) {
    return "critical";
  }
  if (value.includes("error") || value.includes("err")) {
    return "error";
  }
  if (value.includes("warn")) {
    return "warning";
  }
  if (value.includes("info")) {
    return "info";
  }
  return fallback;
}

function safeReadLines(filePath: string) {
  if (!fs.existsSync(filePath)) {
    return [] as string[];
  }

  const stat = fs.statSync(filePath);
  let content = "";

  if (stat.size > MAX_TAIL_BYTES) {
    const fd = fs.openSync(filePath, "r");
    try {
      const length = Math.min(stat.size, MAX_TAIL_BYTES);
      const start = Math.max(stat.size - length, 0);
      const buffer = Buffer.alloc(length);
      fs.readSync(fd, buffer, 0, length, start);
      content = buffer.toString("utf8");
      const firstNewline = content.indexOf("\n");
      if (firstNewline >= 0) {
        content = content.slice(firstNewline + 1);
      }
    } finally {
      fs.closeSync(fd);
    }
  } else {
    content = fs.readFileSync(filePath, "utf8");
  }

  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(-MAX_LINES_PER_FILE);
}

function getFileSignature(filePath: string) {
  try {
    const stat = fs.statSync(filePath);
    return `${stat.size}:${stat.mtimeMs}`;
  } catch {
    return "missing";
  }
}

function makeId(filePath: string, seed: string) {
  return crypto.createHash("sha1").update(`${filePath}:${seed}`).digest("hex").slice(0, 12);
}

function normalizeAgent(agent?: string | null) {
  if (!agent) {
    return null;
  }
  const value = agent.trim();
  return value.length > 0 ? value : null;
}

function parseStructuredJsonLine(filePath: string, line: string, index: number): EventLog | null {
  try {
    const parsed = JSON.parse(line) as Partial<EventLog> & {
      ts?: string;
      source?: string;
      event?: string;
      detail?: string;
      message?: string;
      severity?: string;
      agent?: string;
      agentId?: string;
    };

    const timestamp = parsed.timestamp ?? parsed.ts;
    if (!timestamp) {
      return null;
    }

    return {
      id: parsed.id ?? makeId(filePath, `${index}:${line}`),
      timestamp,
      source: parsed.source ?? path.basename(filePath, path.extname(filePath)),
      agent: normalizeAgent(parsed.agent ?? parsed.agentId),
      severity: parseSeverity(parsed.severity, "info"),
      event_type: parsed.event_type ?? parsed.event ?? "log",
      message: parsed.message ?? parsed.detail ?? parsed.event ?? "OpenClaw log event",
      task_id: parsed.task_id ?? null,
      incident_id: parsed.incident_id ?? null,
    };
  } catch {
    return null;
  }
}

function parsePlainTextLine(filePath: string, line: string, index: number): EventLog | null {
  const match = line.match(/^(\d{4}-\d{2}-\d{2}T[0-9:.+-Z]+)\s+(?:\[([^\]]+)\]\s*)?(?:(ERROR|WARN|INFO|CRITICAL|DEBUG)\s+)?(.+)$/i);
  if (!match) {
    return null;
  }

  const [, capturedTimestamp, capturedSource, capturedMarker, capturedMessage] = match;
  const rawMessage = capturedMessage.trim();
  const fileBase = path.basename(filePath, path.extname(filePath));
  const bracketSeverity = rawMessage.match(/^\[(warn|error|critical|info)\]\s*/i)?.[1];
  const derivedSeverity = parseSeverity(bracketSeverity ?? capturedMarker, fileBase.includes(".err") ? "error" : "info");
  const normalizedMessage = rawMessage.replace(/^\[(warn|error|critical|info)\]\s*/i, "").trim();
  const source = (capturedSource ?? fileBase).trim();
  const agentMatch =
    normalizedMessage.match(/\bagent[:=\s]+([a-z0-9_-]+)/i) ??
    normalizedMessage.match(/\b(accountId|agentId)[:=\s"]+([a-z0-9_-]+)/i);
  const agent = normalizeAgent(agentMatch?.[2] ?? agentMatch?.[1] ?? null);
  const eventType = source.replaceAll(/[^\w]+/g, "_").replace(/^_+|_+$/g, "") || "log";

  return {
    id: makeId(filePath, `${index}:${line}`),
    timestamp: capturedTimestamp,
    source,
    agent,
    severity: derivedSeverity,
    event_type: eventType,
    message: normalizedMessage,
    task_id: null,
    incident_id: null,
  };
}

function readDashboardJsonLogs() {
  if (!fs.existsSync(LOGS_DIR)) {
    return [] as EventLog[];
  }

  const files = fs
    .readdirSync(LOGS_DIR)
    .filter((file) => file.endsWith(".jsonl"))
    .map((file) => path.join(LOGS_DIR, file));

  return files.flatMap((filePath) =>
    safeReadLines(filePath)
      .map((line, index) => parseStructuredJsonLine(filePath, line, index))
      .filter((entry): entry is EventLog => Boolean(entry)),
  );
}

function readOpenClawFileLogs() {
  const files = [
    path.join(OPENCLAW_LOGS_DIR, "gateway.log"),
    path.join(OPENCLAW_LOGS_DIR, "gateway.err.log"),
    path.join(OPENCLAW_LOGS_DIR, "config-audit.jsonl"),
  ];

  return files.flatMap((filePath) => {
    const signature = getFileSignature(filePath);
    const cached = parsedFileCache.get(filePath);
    if (cached && cached.signature === signature) {
      return cached.entries;
    }

    const parser = filePath.endsWith(".jsonl") ? parseStructuredJsonLine : parsePlainTextLine;
    const entries = safeReadLines(filePath)
      .map((line, index) => parser(filePath, line, index))
      .filter((entry): entry is EventLog => Boolean(entry));
    parsedFileCache.set(filePath, { signature, entries });
    return entries;
  });
}

export function readLogFiles(): EventLog[] {
  const openClawLogs = readOpenClawFileLogs();
  const merged = openClawLogs.length > 0 ? openClawLogs : readDashboardJsonLogs();
  const seen = new Set<string>();

  return merged
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .filter((entry) => {
      if (seen.has(entry.id)) {
        return false;
      }
      seen.add(entry.id);
      return true;
    });
}
