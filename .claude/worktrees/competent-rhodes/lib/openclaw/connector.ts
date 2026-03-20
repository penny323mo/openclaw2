import "server-only";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createTranslator, normalizeLocale, type Locale } from "@/lib/i18n";
import { getDb } from "@/lib/db";
import {
  getCachedValue,
  getCachedValueSyncWithDiagnostics,
  getCachedValueWithDiagnostics,
  invalidateCachedKeys,
} from "@/lib/openclaw/cache";
import { formatFreshness } from "@/lib/openclaw/truth";
import { renderPreview } from "@/lib/parsers/files";
import { readLogFiles } from "@/lib/parsers/logs";
import {
  DB_PATH,
  DOCS_DIR,
  LOGS_DIR,
  MEMORY_DIR,
  OPENCLAW_APPROVALS_PATH,
  OPENCLAW_CONFIG_PATH,
  OPENCLAW_CRON_PATH,
  OPENCLAW_DIR,
  OPENCLAW_LOGS_DIR,
} from "@/lib/store/constants";
import type {
  Agent,
  ActionHistoryFilters,
  ActionStatus,
  Approval,
  AuditLog,
  CacheDiagnostics,
  ControlCapability,
  ControlMode,
  ControlState,
  ControlActionResult,
  DocIndex,
  EndpointProbe,
  EventLog,
  FieldTruthMap,
  FilePreview,
  Incident,
  IncidentNote,
  IncidentNoteType,
  LogFilters,
  MemoryIndex,
  ModuleSnapshot,
  NativeControlDiscovery,
  NativeDiscoveryItem,
  NativeDiscoveryStatus,
  Project,
  PhaseReport,
  RecoveryAction,
  RecoveryHistoryEntry,
  RiskLevel,
  Runbook,
  Schedule,
  SearchResult,
  Severity,
  IncidentTimelineEvent,
  IncidentTimelineEventType,
  SnapshotDiagnostics,
  SnapshotFieldTruth,
  SourceTruthModule,
  SystemStatus,
  SystemSnapshot,
  Task,
  TaskStatus,
  TeamMember,
  TruthMeta,
} from "@/lib/types/openclaw";

type SqlParams = string | number | null | undefined;

type OpenClawConfig = {
  meta?: { lastTouchedAt?: string };
  tools?: {
    exec?: { security?: string; ask?: string };
    elevated?: { enabled?: boolean; allowFrom?: { local?: string[] } };
  };
  agents?: {
    defaults?: {
      workspace?: string;
      heartbeat?: { every?: string };
      model?: { primary?: string };
    };
    list?: Array<{
      id?: string;
      name?: string;
      workspace?: string;
      agentDir?: string;
      model?: { primary?: string };
    }>;
  };
  bindings?: Array<{ agentId?: string; match?: { channel?: string; accountId?: string } }>;
};

type ApprovalConfig = {
  defaults?: { ask?: string; security?: string };
  agents?: Record<string, { ask?: string; askFallback?: string; autoAllowSkills?: boolean; security?: string }>;
};

type SessionLedgerEntry = {
  agentId: string;
  key: string;
  updatedAt: string;
  sessionId: string;
  originLabel: string | null;
  provider: string | null;
  surface: string | null;
  chatType: string | null;
  accountId: string | null;
  systemSent: boolean;
  abortedLastRun: boolean;
  sessionFile: string | null;
};

type IndexedPath = {
  id: string;
  displayPath: string;
  absolutePath: string;
  title: string;
  modifiedAt: string;
  size: number;
  wordCount: number;
  kind: string;
  fileType: string;
  tags: string[];
};

type ActionExecutionResult<T> = {
  data?: T;
  message: string;
  sourcePath?: string | null;
  blockingReason?: string | null;
  status?: ActionStatus;
  targetLabel?: string | null;
  details?: string | null;
};

type ActionDefinition = {
  action: string;
  targetType: string;
  targetId: string;
  risk: RiskLevel;
  controlMode: ControlMode;
  sourcePath: string | null;
  targetLabel?: string | null;
};

type AuditWriteInput = {
  actor: string;
  action: string;
  targetType: string;
  targetId: string;
  result: string;
  status: ActionStatus;
  controlMode: ControlMode;
  sourcePath?: string | null;
  blockingReason?: string | null;
  details?: string | null;
  targetLabel?: string | null;
};

type IncidentWorkflowEventRow = {
  id: string;
  incident_id: string;
  event_type: IncidentTimelineEventType;
  actor: string | null;
  title: string;
  detail: string;
  owner: string | null;
  note_type: IncidentNoteType | null;
  from_status: string | null;
  to_status: string | null;
  control_mode: ControlMode | null;
  source: string;
  severity: Severity | null;
  related_target_type: string | null;
  related_target_id: string | null;
  created_at: string;
};

type IncidentWorkflowEntry = {
  notes: IncidentNote[];
  timeline: IncidentTimelineEvent[];
  linkedActions: AuditLog[];
  recoveryAttempts: RecoveryHistoryEntry[];
  relevantLogs: EventLog[];
};

const database = () => getDb();
const HOSTNAME = os.hostname();
const ROLE_BY_AGENT: Record<string, string> = {
  main: "Coordinator (inferred)",
  coder: "Implementation (inferred)",
  designer: "Design (inferred)",
  reviewer: "Review (inferred)",
  sprinter: "Rapid Response (inferred)",
};
const DOC_FILE_EXTENSIONS = new Set([".md", ".markdown", ".txt", ".json", ".jsonl", ".toml", ".yaml", ".yml", ".log"]);
const MEMORY_FILE_EXTENSIONS = new Set([".md", ".txt", ".jsonl"]);
const OPENCLAW_BIN = process.env.OPENCLAW_BIN ?? "openclaw";
const CACHE_WINDOWS = {
  endpointProbes: { staleAfterMs: 15_000, expireAfterMs: 120_000 },
  nativeDiscovery: { staleAfterMs: 60_000, expireAfterMs: 10 * 60_000 },
  agents: { staleAfterMs: 20_000, expireAfterMs: 120_000 },
  tasks: { staleAfterMs: 20_000, expireAfterMs: 120_000 },
  approvals: { staleAfterMs: 20_000, expireAfterMs: 120_000 },
  schedules: { staleAfterMs: 20_000, expireAfterMs: 120_000 },
  actionHistory: { staleAfterMs: 15_000, expireAfterMs: 120_000 },
  recoveryHistory: { staleAfterMs: 15_000, expireAfterMs: 120_000 },
  logs: { staleAfterMs: 10_000, expireAfterMs: 60_000 },
  incidents: { staleAfterMs: 20_000, expireAfterMs: 120_000 },
  incidentWorkflow: { staleAfterMs: 20_000, expireAfterMs: 120_000 },
  memory: { staleAfterMs: 90_000, expireAfterMs: 10 * 60_000 },
  docs: { staleAfterMs: 90_000, expireAfterMs: 10 * 60_000 },
  team: { staleAfterMs: 60_000, expireAfterMs: 10 * 60_000 },
  system: { staleAfterMs: 15_000, expireAfterMs: 90_000 },
  sourceTruth: { staleAfterMs: 20_000, expireAfterMs: 120_000 },
  runbooks: { staleAfterMs: 20_000, expireAfterMs: 120_000 },
  report: { staleAfterMs: 30_000, expireAfterMs: 5 * 60_000 },
} as const;

const CACHE_PREFIX = {
  endpointProbes: "snapshot:endpoint-probes",
  nativeDiscovery: "snapshot:native-discovery",
  agents: "snapshot:agents",
  tasks: "snapshot:tasks",
  approvals: "snapshot:approvals",
  schedules: "snapshot:schedules",
  actionHistory: "snapshot:actions",
  recoveryHistory: "snapshot:recovery-history",
  logs: "snapshot:logs",
  incidents: "snapshot:incidents",
  incidentWorkflow: "snapshot:incident-workflow",
  memory: "snapshot:memory",
  docs: "snapshot:docs",
  team: "snapshot:team",
  system: "snapshot:system",
  sourceTruth: "snapshot:source-truth",
  runbooks: "snapshot:runbooks",
  report: "snapshot:report",
} as const;

const STALE_THRESHOLDS = {
  system: 45_000,
  sourceTruth: 120_000,
  recovery: 60_000,
  actions: 60_000,
  logs: 30_000,
  incidents: 60_000,
  incidentWorkflow: 60_000,
  scheduler: 60_000,
  endpointProbes: 20_000,
  nativeDiscovery: 120_000,
  report: 5 * 60_000,
} as const;

function uid(prefix: string) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function shortHash(input: string) {
  return crypto.createHash("sha1").update(input).digest("hex").slice(0, 10);
}

function toBool(value: number) {
  return value === 1;
}

function timestamp() {
  return new Date().toISOString();
}

function normalizeIncidentStatus(status: string | null | undefined): Incident["status"] {
  if (status === "acknowledged" || status === "investigating" || status === "mitigated" || status === "resolved") {
    return status;
  }
  if (status === "monitoring") {
    return "investigating";
  }
  return "open";
}

function normalizeIncidentRecord(incident: Partial<Incident> & Pick<Incident, "id" | "title" | "type" | "severity" | "created_at">): Incident {
  return {
    id: incident.id,
    title: incident.title,
    type: incident.type,
    severity: incident.severity,
    status: normalizeIncidentStatus(incident.status),
    related_agent: incident.related_agent ?? null,
    related_task: incident.related_task ?? null,
    owner: incident.owner ?? null,
    acknowledged_at: incident.acknowledged_at ?? null,
    acknowledged_by: incident.acknowledged_by ?? null,
    created_at: incident.created_at,
    resolved_at: incident.resolved_at ?? null,
    updated_at: incident.updated_at ?? incident.resolved_at ?? incident.acknowledged_at ?? incident.created_at,
  };
}

function invalidateOperationalSnapshots(prefixes: string[]) {
  invalidateCachedKeys([
    ...prefixes,
    CACHE_PREFIX.system,
    CACHE_PREFIX.sourceTruth,
    CACHE_PREFIX.runbooks,
    CACHE_PREFIX.actionHistory,
    CACHE_PREFIX.recoveryHistory,
    CACHE_PREFIX.incidentWorkflow,
    CACHE_PREFIX.report,
  ]);
}

function latestTimestamp(values: Array<string | null | undefined>) {
  const sorted = values.filter((value): value is string => Boolean(value)).sort((a, b) => b.localeCompare(a));
  return sorted[0] ?? null;
}

function hasLogFilters(filters: LogFilters = {}) {
  return Boolean(filters.severity || filters.source || filters.agent || filters.query);
}

function normalizeLogFilters(filters: LogFilters = {}) {
  return {
    severity: filters.severity?.trim() || undefined,
    source: filters.source?.trim() || undefined,
    agent: filters.agent?.trim() || undefined,
    query: filters.query?.trim() || undefined,
  } satisfies LogFilters;
}

function filterLogs(entries: EventLog[], filters: LogFilters, agents: Agent[]) {
  return entries.filter((entry) => {
    const severityMatch = !filters.severity || entry.severity === filters.severity;
    const sourceMatch = !filters.source || entry.source === filters.source;
    const agentMatch = !filters.agent || entry.agent === filters.agent || entry.agent === normalizeAgentRef(filters.agent, agents);
    const queryMatch =
      !filters.query ||
      `${entry.message} ${entry.event_type} ${entry.source} ${entry.agent ?? ""} ${entry.task_id ?? ""} ${entry.incident_id ?? ""}`
        .toLowerCase()
        .includes(filters.query.toLowerCase());
    return severityMatch && sourceMatch && agentMatch && queryMatch;
  });
}

function summarizeJsonValue(value: unknown) {
  if (!value || typeof value !== "object") {
    return null;
  }
  if (Array.isArray(value)) {
    return `${value.length} entries`;
  }
  return Object.keys(value).length > 0 ? `${Object.keys(value).length} fields` : "Empty JSON object";
}

function nowMs() {
  return Date.now();
}

function makeTruthMeta(input: {
  label: string;
  sourceType: TruthMeta["sourceType"];
  path: string;
  authoritative: boolean;
  fallback: boolean;
  updateCadence: string | null;
  updatedAt: string | null;
  confidence: TruthMeta["confidence"];
  status?: TruthMeta["status"];
  note?: string | null;
}): TruthMeta {
  return {
    label: input.label,
    sourceType: input.sourceType,
    path: input.path,
    authoritative: input.authoritative,
    fallback: input.fallback,
    updateCadence: input.updateCadence,
    updatedAt: input.updatedAt,
    confidence: input.confidence,
    status: input.status,
    note: input.note ?? null,
  };
}

function buildSnapshotDiagnostics(meta: TruthMeta, cache: CacheDiagnostics, thresholdMs: number): SnapshotDiagnostics {
  const referenceUpdatedAt = meta.updatedAt ?? cache.lastSuccessfulRefreshAt ?? cache.lastSnapshotAt;
  const referenceAgeMs = referenceUpdatedAt ? Math.max(nowMs() - new Date(referenceUpdatedAt).getTime(), 0) : cache.ageMs;
  const normalizedCache =
    cache.ageMs === null && referenceUpdatedAt
      ? {
          ...cache,
          ageMs: Number.isFinite(referenceAgeMs ?? NaN) ? referenceAgeMs : null,
          lastSnapshotAt: cache.lastSnapshotAt ?? referenceUpdatedAt,
          lastSuccessfulRefreshAt: cache.lastSuccessfulRefreshAt ?? referenceUpdatedAt,
        }
      : cache;

  return {
    snapshotState: meta.fallback ? "fallback" : normalizedCache.deliveryState,
    cache: normalizedCache,
    warning: {
      thresholdMs,
      stale: Boolean(referenceAgeMs !== null && referenceAgeMs > thresholdMs),
    },
  };
}

function withSnapshotDiagnostics<TSnapshot extends ModuleSnapshot<unknown>>(snapshot: TSnapshot, cache: CacheDiagnostics, thresholdMs: number): TSnapshot {
  return {
    ...snapshot,
    diagnostics: buildSnapshotDiagnostics(snapshot.meta, cache, thresholdMs),
  } as TSnapshot;
}

function buildActionResult<T>(input: {
  action: string;
  targetType: string;
  targetId: string;
  message: string;
  controlMode: ControlMode;
  sourcePath?: string | null;
  blockingReason?: string | null;
  status?: ActionStatus;
  auditId?: string | null;
  data?: T;
}): ControlActionResult<T> {
  const nativeControl = input.controlMode === "native";
  const overlay = input.controlMode === "overlay";
  const capability = getActionCapability(input.action, { targetId: input.targetId });
  return {
    ok: true,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    message: input.message,
    nativeControl,
    overlay,
    controlMode: input.controlMode,
    sourcePath: input.sourcePath ?? null,
    blockingReason: input.blockingReason ?? null,
    status: input.status ?? "completed",
    auditId: input.auditId ?? null,
    controlExplanation: capability?.explanation ?? null,
    controlEvidence: capability?.evidence ?? [],
    data: input.data,
  };
}

function fieldTruthMap(entries: Array<[string, TruthMeta | null | undefined]>): FieldTruthMap {
  return Object.fromEntries(entries.filter((entry): entry is [string, TruthMeta] => Boolean(entry[1])));
}

function makeSnapshotFieldTruth(input: SnapshotFieldTruth): SnapshotFieldTruth {
  return input;
}

function textWordCount(text: string) {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

function stripLeadingHeading(line: string) {
  return line.replace(/^#+\s*/, "").trim();
}

function detectTitle(content: string, fallback: string) {
  const heading = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.startsWith("#") || /^[A-Z][\w\s:/.-]{6,}$/.test(line));
  return heading ? stripLeadingHeading(heading) : fallback;
}

function detectTags(content: string) {
  const match = content.match(/tags?:\s*(.+)$/im);
  if (!match) {
    return [] as string[];
  }
  return match[1]
    .split(/[;,]/)
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function parseJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) {
      return fallback;
    }
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return fallback;
  }
}

function exists(filePath: string) {
  return fs.existsSync(filePath);
}

function isTextFile(filePath: string, allowedExtensions: Set<string>) {
  return allowedExtensions.has(path.extname(filePath).toLowerCase());
}

function normalizeIsoFromMillis(value: number | null | undefined) {
  if (!value) {
    return null;
  }
  return new Date(value).toISOString();
}

function parseIntervalMs(value: string | null | undefined) {
  if (!value) {
    return null;
  }
  const match = value.trim().match(/^(\d+)\s*([smhd])$/i);
  if (!match) {
    return null;
  }
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (unit === "s") return amount * 1000;
  if (unit === "m") return amount * 60_000;
  if (unit === "h") return amount * 60 * 60_000;
  if (unit === "d") return amount * 24 * 60 * 60_000;
  return null;
}

function riskFromSeverity(severity: EventLog["severity"]): RiskLevel {
  if (severity === "critical") return "critical";
  if (severity === "error") return "high";
  if (severity === "warning") return "medium";
  return "low";
}

function severityFromTaskStatus(status: TaskStatus): EventLog["severity"] {
  if (status === "failed") return "error";
  if (status === "blocked" || status === "waiting_approval") return "warning";
  return "info";
}

function getControlStateRecord(): ControlState {
  const row = database()
    .prepare("SELECT read_only, safe_mode, system_paused, gateway_online, updated_at FROM control_state WHERE id = 1")
    .get() as {
    read_only: number;
    safe_mode: number;
    system_paused: number;
    gateway_online: number;
    updated_at: string;
  };

  return {
    readOnly: toBool(row.read_only),
    safeMode: toBool(row.safe_mode),
    systemPaused: toBool(row.system_paused),
    gatewayOnline: toBool(row.gateway_online),
    updatedAt: row.updated_at,
  };
}

function writeAudit(input: AuditWriteInput) {
  const id = uid("audit");
  database()
    .prepare(
      `
        INSERT INTO audit_log (
          id,
          actor,
          action,
          target_type,
          target_id,
          target_label,
          result,
          status,
          control_mode,
          source_path,
          blocking_reason,
          details,
          timestamp
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
    )
    .run(
      id,
      input.actor,
      input.action,
      input.targetType,
      input.targetId,
      input.targetLabel ?? null,
      input.result,
      input.status,
      input.controlMode,
      input.sourcePath ?? null,
      input.blockingReason ?? null,
      input.details ?? null,
      timestamp(),
    );
  invalidateOperationalSnapshots([]);
  return id;
}

function writeEvent(
  source: string,
  severity: EventLog["severity"],
  eventType: string,
  message: string,
  agent?: string | null,
  taskId?: string | null,
  incidentId?: string | null,
) {
  database()
    .prepare(
      "INSERT INTO event_log (id, timestamp, source, agent, severity, event_type, message, task_id, incident_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run(uid("evt"), timestamp(), source, agent ?? null, severity, eventType, message, taskId ?? null, incidentId ?? null);
  invalidateOperationalSnapshots([CACHE_PREFIX.logs, CACHE_PREFIX.tasks, CACHE_PREFIX.incidents, CACHE_PREFIX.schedules, CACHE_PREFIX.agents]);
}

function assertActionAllowed(risk: RiskLevel) {
  const state = getControlStateRecord();
  if (state.readOnly) {
    throw new Error("Read-only mode is enabled.");
  }
  if (state.safeMode && (risk === "high" || risk === "critical")) {
    throw new Error("Safe mode is blocking this high-risk action.");
  }
}

function writeRecoveryHistory(entry: Omit<RecoveryHistoryEntry, "id" | "timestamp">) {
  database()
    .prepare(
      `
        INSERT INTO recovery_history (
          id,
          runbook_id,
          action_id,
          actor,
          target_type,
          target_id,
          target_label,
          control_mode,
          result,
          status,
          source_path,
          timestamp
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
    )
    .run(
      uid("recovery"),
      entry.runbook_id,
      entry.action_id,
      entry.actor,
      entry.target_type,
      entry.target_id,
      entry.target_label ?? null,
      entry.control_mode,
      entry.result,
      entry.status,
      entry.source_path ?? null,
      timestamp(),
    );
  invalidateOperationalSnapshots([CACHE_PREFIX.runbooks]);
}

function writeIncidentWorkflowEvent(input: Omit<IncidentWorkflowEventRow, "id" | "created_at"> & { createdAt?: string | null }) {
  database()
    .prepare(
      `
        INSERT INTO incident_workflow_event (
          id,
          incident_id,
          event_type,
          actor,
          title,
          detail,
          owner,
          note_type,
          from_status,
          to_status,
          control_mode,
          source,
          severity,
          related_target_type,
          related_target_id,
          created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
    )
    .run(
      uid("incident-event"),
      input.incident_id,
      input.event_type,
      input.actor ?? null,
      input.title,
      input.detail,
      input.owner ?? null,
      input.note_type ?? null,
      input.from_status ?? null,
      input.to_status ?? null,
      input.control_mode ?? null,
      input.source,
      input.severity ?? null,
      input.related_target_type ?? null,
      input.related_target_id ?? null,
      input.createdAt ?? timestamp(),
    );
  invalidateOperationalSnapshots([CACHE_PREFIX.incidents]);
}

function queryMany<T>(sql: string, params: SqlParams[] = []) {
  return database().prepare(sql).all(...params) as T[];
}

function queryOne<T>(sql: string, params: SqlParams[] = []) {
  return database().prepare(sql).get(...params) as T | undefined;
}

function readOpenClawConfig() {
  return parseJsonFile<OpenClawConfig>(OPENCLAW_CONFIG_PATH, {});
}

function readApprovalConfig() {
  return parseJsonFile<ApprovalConfig>(OPENCLAW_APPROVALS_PATH, {});
}

function getConfiguredAgents() {
  const config = readOpenClawConfig();
  return config.agents?.list ?? [];
}

function getWorkspaceRoots() {
  const configured = getConfiguredAgents()
    .map((agent) => agent.workspace)
    .filter((workspace): workspace is string => Boolean(workspace) && exists(workspace!));
  const fallback = exists(OPENCLAW_DIR)
    ? fs
        .readdirSync(OPENCLAW_DIR)
        .filter((name) => name.startsWith("workspace"))
        .map((name) => path.join(OPENCLAW_DIR, name))
        .filter((workspace) => exists(workspace))
    : [];
  return [...new Set([...configured, ...fallback])];
}

function collectSessionLedger(): SessionLedgerEntry[] {
  const entries: SessionLedgerEntry[] = [];
  const agents = getConfiguredAgents();

  agents.forEach((agent) => {
    if (!agent.id) {
      return;
    }
    const ledgerPath = path.join(OPENCLAW_DIR, "agents", agent.id, "sessions", "sessions.json");
    const ledger = parseJsonFile<Record<string, Record<string, unknown>>>(ledgerPath, {});
    Object.entries(ledger).forEach(([key, value]) => {
      const origin = (value.origin ?? {}) as Record<string, unknown>;
      const updatedAt = normalizeIsoFromMillis(Number(value.updatedAt ?? 0));
      if (!updatedAt) {
        return;
      }

      entries.push({
        agentId: agent.id!,
        key,
        updatedAt,
        sessionId: String(value.sessionId ?? shortHash(key)),
        originLabel: typeof origin.label === "string" ? origin.label : null,
        provider: typeof origin.provider === "string" ? origin.provider : null,
        surface: typeof origin.surface === "string" ? origin.surface : null,
        chatType: typeof value.chatType === "string" ? value.chatType : null,
        accountId: typeof value.lastAccountId === "string" ? value.lastAccountId : typeof origin.accountId === "string" ? origin.accountId : null,
        systemSent: Boolean(value.systemSent),
        abortedLastRun: Boolean(value.abortedLastRun),
        sessionFile: typeof value.sessionFile === "string" ? value.sessionFile : null,
      });
    });
  });

  return entries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function normalizeAgentRef(value: string | null | undefined, agents: Agent[]) {
  if (!value) {
    return null;
  }
  const lower = value.toLowerCase();
  const byId = agents.find((agent) => agent.id.toLowerCase() === lower);
  if (byId) {
    return byId.id;
  }
  const byName = agents.find((agent) => agent.name.toLowerCase() === lower);
  return byName?.id ?? value;
}

function mergeAgentOverrides(realAgents: Agent[]) {
  const overrides = new Map(queryMany<Agent>("SELECT * FROM agent").map((agent) => [agent.id, agent]));
  const merged = realAgents.map((agent) => {
    const override = overrides.get(agent.id);
    if (!override) {
      return agent;
    }
    return {
      ...agent,
      status: override.status,
      last_active: override.last_active,
      heartbeat_at: override.heartbeat_at,
    };
  });

  const seen = new Set(merged.map((agent) => agent.id));
  queryMany<Agent>("SELECT * FROM agent")
    .filter((agent) => !seen.has(agent.id))
    .forEach((agent) => merged.push(agent));

  return merged;
}

function deriveAgentsReal(): Agent[] {
  const config = readOpenClawConfig();
  const approvalConfig = readApprovalConfig();
  const ledger = collectSessionLedger();
  const logs = readLogFiles();
  const state = getControlStateRecord();
  const defaultModel = config.agents?.defaults?.model?.primary ?? "unknown";
  const defaultHeartbeat = config.agents?.defaults?.heartbeat?.every ?? null;
  const execSecurity = config.tools?.exec?.security ?? approvalConfig.defaults?.security ?? "unknown";
  const execAsk = config.tools?.exec?.ask ?? approvalConfig.defaults?.ask ?? "unknown";
  const allowLoopback = config.tools?.elevated?.allowFrom?.local?.join(", ") ?? "none";

  const agents = (config.agents?.list ?? []).map((entry) => {
    const id = entry.id ?? shortHash(JSON.stringify(entry));
    const recentSession = ledger.find((item) => item.agentId === id);
    const recentLog = logs.find((item) => item.agent?.toLowerCase() === id.toLowerCase() || item.message.toLowerCase().includes(id.toLowerCase()));
    const lastActive = recentSession?.updatedAt ?? recentLog?.timestamp ?? config.meta?.lastTouchedAt ?? timestamp();
    const age = nowMs() - new Date(lastActive).getTime();
    let status: Agent["status"];

    if (state.systemPaused) {
      status = "paused";
    } else if (age <= 15 * 60_000) {
      status = "online";
    } else if (age <= 6 * 60 * 60_000) {
      status = "idle";
    } else if (age <= 48 * 60 * 60_000) {
      status = "degraded";
    } else {
      status = "offline";
    }

    const heartbeatAt = recentLog?.source === "heartbeat" ? recentLog.timestamp : lastActive;
    const heartbeatLabel = defaultHeartbeat ? `heartbeat:${defaultHeartbeat}` : "heartbeat:disabled";
    const workspaceName = entry.workspace ? path.basename(entry.workspace) : "workspace";

    return {
      id,
      name: entry.name ?? id,
      role: ROLE_BY_AGENT[id] ?? `Agent (${id}) (inferred)`,
      model: entry.model?.primary ?? defaultModel,
      machine: `${HOSTNAME} • ${workspaceName}`,
      permissions: `exec:${execSecurity} • ask:${execAsk} • local:${allowLoopback} • ${heartbeatLabel}`,
      status,
      last_active: lastActive,
      heartbeat_at: heartbeatAt,
    } satisfies Agent;
  });

  return mergeAgentOverrides(agents);
}

function readRealAgents() {
  const agents = deriveAgentsReal();
  return agents.length > 0 ? agents : queryMany<Agent>("SELECT * FROM agent ORDER BY name");
}

function upsertAgentRecord(agent: Agent) {
  database()
    .prepare(
      `
        INSERT INTO agent (id, name, role, model, machine, permissions, status, last_active, heartbeat_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          role = excluded.role,
          model = excluded.model,
          machine = excluded.machine,
          permissions = excluded.permissions,
          status = excluded.status,
          last_active = excluded.last_active,
          heartbeat_at = excluded.heartbeat_at
      `,
    )
    .run(agent.id, agent.name, agent.role, agent.model, agent.machine, agent.permissions, agent.status, agent.last_active, agent.heartbeat_at);
}

function deriveSessionTasks(agents: Agent[]): Task[] {
  const tasks: Task[] = [];
  const ledger = collectSessionLedger();
  const agentById = new Map(agents.map((agent) => [agent.id, agent]));

  ledger
    .filter((entry, index, items) => items.findIndex((item) => item.sessionId === entry.sessionId) === index)
    .slice(0, 12)
    .forEach((entry) => {
      const id = `session-${entry.agentId}-${shortHash(entry.sessionId)}`;
      const age = nowMs() - new Date(entry.updatedAt).getTime();
      const status: TaskStatus = entry.abortedLastRun ? "failed" : age <= 20 * 60_000 ? "in_progress" : "done";
      const agent = agentById.get(entry.agentId);
      const channel = entry.surface ?? entry.provider ?? "local";
      const title =
        entry.originLabel && entry.originLabel.trim().length > 0
          ? `Handle ${entry.originLabel}`
          : `Handle ${channel} session for ${agent?.name ?? entry.agentId}`;

      tasks.push({
        id,
        title,
        description: `${channel} • ${entry.chatType ?? "session"} • ${agent?.model ?? "model unknown"} • derived from OpenClaw session ledger`,
        created_by: "openclaw-derived",
        assigned_agent: entry.agentId,
        status,
        priority: status === "in_progress" ? 1 : 3,
        risk_level: status === "failed" ? "high" : "low",
        requires_approval: 0,
        retry_count: entry.abortedLastRun ? 1 : 0,
        last_error: entry.abortedLastRun ? "Session aborted on the last recorded run." : null,
        created_at: entry.updatedAt,
        updated_at: entry.updatedAt,
        project_id: channel,
      });
    });

  return tasks;
}

function deriveOperationalTasks(agents: Agent[], logs: EventLog[]) {
  const recentSignals = logs
    .filter((entry) => entry.severity !== "info")
    .filter((entry) => !["config-io"].includes(entry.source))
    .filter((entry) => {
      const message = entry.message.toLowerCase();
      return message.includes("timeout") || message.includes("failed") || message.includes("approval") || entry.severity !== "warning";
    })
    .filter((entry, index, items) => items.findIndex((item) => item.source === entry.source && item.message === entry.message) === index)
    .slice(0, 8);

  return recentSignals.map((entry) => {
    const status: TaskStatus =
      entry.message.toLowerCase().includes("approval") || entry.message.toLowerCase().includes("allow")
        ? "waiting_approval"
        : entry.severity === "warning"
          ? "blocked"
          : "failed";
    const normalizedAgent = normalizeAgentRef(entry.agent, agents);
    const title =
      status === "waiting_approval"
        ? `Review ${entry.source} approval gate`
        : status === "blocked"
          ? `Unblock ${entry.source} issue`
          : `Investigate ${entry.source} failure`;

    return {
      id: `signal-${shortHash(entry.id)}`,
      title,
      description: `${entry.message} • derived from local OpenClaw logs`,
      created_by: "openclaw-derived",
      assigned_agent: normalizedAgent,
      status,
      priority: status === "failed" ? 1 : 2,
      risk_level: riskFromSeverity(entry.severity),
      requires_approval: status === "waiting_approval" ? 1 : 0,
      retry_count: status === "failed" ? 1 : 0,
      last_error: status === "failed" || status === "blocked" ? entry.message : null,
      created_at: entry.timestamp,
      updated_at: entry.timestamp,
      project_id: entry.source,
    } satisfies Task;
  });
}

function mergeTaskRows(derivedTasks: Task[]) {
  const storedTasks = queryMany<Task>("SELECT * FROM task");
  const merged = new Map(derivedTasks.map((task) => [task.id, task]));
  storedTasks.forEach((task) => {
    const existing = merged.get(task.id);
    merged.set(task.id, existing ? { ...existing, ...task } : task);
  });

  return [...merged.values()].sort((a, b) => {
    if (a.priority !== b.priority) {
      return a.priority - b.priority;
    }
    return b.updated_at.localeCompare(a.updated_at);
  });
}

function readRealTasks() {
  const agents = readRealAgents();
  const logs = readLogFiles();
  const derivedTasks = [...deriveSessionTasks(agents), ...deriveOperationalTasks(agents, logs)];
  const tasks = mergeTaskRows(derivedTasks);
  return tasks.length > 0 ? tasks : queryMany<Task>("SELECT * FROM task ORDER BY priority ASC, updated_at DESC");
}

function upsertTaskRecord(task: Task) {
  database()
    .prepare(
      `
        INSERT INTO task (id, title, description, created_by, assigned_agent, status, priority, risk_level, requires_approval, retry_count, last_error, created_at, updated_at, project_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          description = excluded.description,
          created_by = excluded.created_by,
          assigned_agent = excluded.assigned_agent,
          status = excluded.status,
          priority = excluded.priority,
          risk_level = excluded.risk_level,
          requires_approval = excluded.requires_approval,
          retry_count = excluded.retry_count,
          last_error = excluded.last_error,
          updated_at = excluded.updated_at,
          project_id = excluded.project_id
      `,
    )
    .run(
      task.id,
      task.title,
      task.description,
      task.created_by,
      task.assigned_agent,
      task.status,
      task.priority,
      task.risk_level,
      task.requires_approval,
      task.retry_count,
      task.last_error,
      task.created_at,
      task.updated_at,
      task.project_id,
    );
}

function ensureTaskRecord(taskId: string) {
  const existing = queryOne<Task>("SELECT * FROM task WHERE id = ?", [taskId]);
  if (existing) {
    return existing;
  }
  const derived = readRealTasks().find((task) => task.id === taskId);
  if (!derived) {
    return null;
  }
  upsertTaskRecord(derived);
  return derived;
}

function updateTaskAndLog(taskId: string, status: TaskStatus, actor = "operator", message?: string) {
  ensureTaskRecord(taskId);
  database().prepare("UPDATE task SET status = ?, updated_at = ? WHERE id = ?").run(status, timestamp(), taskId);
  writeAudit({
    actor,
    action: "update_task_status",
    targetType: "task",
    targetId: taskId,
    result: status,
    status: "completed",
    controlMode: "overlay",
    sourcePath: `${DB_PATH}::task`,
  });
  writeEvent("tasks", severityFromTaskStatus(status), "task_status_changed", message ?? `Task moved to ${status}.`, undefined, taskId);
}

function parseHealthMonitorSchedule(logs: EventLog[]) {
  const entry = logs.find((log) => log.source === "health-monitor" && /interval:\s*\d+s/i.test(log.message));
  if (!entry) {
    return null;
  }
  const intervalMatch = entry.message.match(/interval:\s*(\d+)s/i);
  const intervalSeconds = intervalMatch ? Number(intervalMatch[1]) : null;
  return {
    lastRun: entry.timestamp,
    nextRun: intervalSeconds ? new Date(new Date(entry.timestamp).getTime() + intervalSeconds * 1000).toISOString() : null,
    failCount: logs.filter((log) => log.source === "health-monitor" && log.severity !== "info").length,
    lastError: logs.find((log) => log.source === "health-monitor" && log.severity !== "info")?.message ?? null,
    schedule: intervalSeconds ? `Every ${intervalSeconds}s` : "Derived from gateway logs",
  };
}

function mergeScheduleRows(derived: Schedule[]) {
  const overrides = new Map(queryMany<Schedule>("SELECT * FROM schedule").map((schedule) => [schedule.id, schedule]));
  const merged = derived.map((schedule) => {
    const override = overrides.get(schedule.id);
    if (!override) {
      return schedule;
    }
    return {
      ...schedule,
      enabled: override.enabled,
      last_run: override.last_run ?? schedule.last_run,
      next_run: override.next_run ?? schedule.next_run,
      fail_count: Math.max(schedule.fail_count, override.fail_count),
      last_error: override.last_error ?? schedule.last_error,
    };
  });

  const seen = new Set(merged.map((schedule) => schedule.id));
  queryMany<Schedule>("SELECT * FROM schedule")
    .filter((schedule) => !seen.has(schedule.id))
    .forEach((schedule) => merged.push(schedule));

  return merged;
}

function readRealSchedules() {
  const config = readOpenClawConfig();
  const agents = readRealAgents();
  const logs = readLogFiles();
  const cronJobs = parseJsonFile<{ jobs?: Array<Record<string, unknown>> }>(OPENCLAW_CRON_PATH, { jobs: [] }).jobs ?? [];
  const schedules: Schedule[] = cronJobs.map((job, index) => ({
    id: String(job.id ?? `cron-${index + 1}`),
    name: String(job.name ?? job.id ?? `Cron Job ${index + 1}`),
    agent: String(job.agentId ?? job.agent ?? "main"),
    schedule_type: typeof job.cron === "string" ? "cron" : "interval",
    schedule: String(job.cron ?? job.schedule ?? job.every ?? "configured"),
    enabled: job.enabled === false ? 0 : 1,
    last_run: typeof job.lastRunAt === "string" ? job.lastRunAt : null,
    next_run: typeof job.nextRunAt === "string" ? job.nextRunAt : null,
    fail_count: Number(job.failCount ?? 0),
    last_error: typeof job.lastError === "string" ? job.lastError : null,
  }));

  agents.forEach((agent) => {
    const defaultEvery = config.agents?.defaults?.heartbeat?.every ?? null;
    const intervalMs = parseIntervalMs(defaultEvery);
    const enabled = agent.id === "main" && Boolean(defaultEvery) ? 1 : 0;
    const recentError = logs.find((log) => log.agent?.toLowerCase() === agent.id.toLowerCase() && log.severity !== "info");

    schedules.push({
      id: `heartbeat-${agent.id}`,
      name: `${agent.name} heartbeat`,
      agent: agent.name,
      schedule_type: "interval",
      schedule: enabled ? `Every ${defaultEvery}` : "disabled",
      enabled,
      last_run: agent.last_active,
      next_run: enabled && intervalMs ? new Date(new Date(agent.last_active).getTime() + intervalMs).toISOString() : null,
      fail_count: logs.filter((log) => log.agent?.toLowerCase() === agent.id.toLowerCase() && log.severity !== "info").length,
      last_error: recentError?.message ?? null,
    });
  });

  const healthMonitor = parseHealthMonitorSchedule(logs);
  if (healthMonitor) {
    schedules.push({
      id: "runtime-health-monitor",
      name: "Gateway health monitor",
      agent: "gateway",
      schedule_type: "interval",
      schedule: healthMonitor.schedule,
      enabled: 1,
      last_run: healthMonitor.lastRun,
      next_run: healthMonitor.nextRun,
      fail_count: healthMonitor.failCount,
      last_error: healthMonitor.lastError,
    });
  }

  const merged = mergeScheduleRows(schedules);
  return merged.sort((a, b) => {
    if (a.enabled !== b.enabled) {
      return b.enabled - a.enabled;
    }
    return (a.next_run ?? "").localeCompare(b.next_run ?? "");
  });
}

function upsertScheduleRecord(schedule: Schedule) {
  database()
    .prepare(
      `
        INSERT INTO schedule (id, name, agent, schedule_type, schedule, enabled, last_run, next_run, fail_count, last_error)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          agent = excluded.agent,
          schedule_type = excluded.schedule_type,
          schedule = excluded.schedule,
          enabled = excluded.enabled,
          last_run = excluded.last_run,
          next_run = excluded.next_run,
          fail_count = excluded.fail_count,
          last_error = excluded.last_error
      `,
    )
    .run(
      schedule.id,
      schedule.name,
      schedule.agent,
      schedule.schedule_type,
      schedule.schedule,
      schedule.enabled,
      schedule.last_run,
      schedule.next_run,
      schedule.fail_count,
      schedule.last_error,
    );
}

function readRealIncidents() {
  const tasks = readRealTasks();
  const logs = readLogFiles();
  const incidents: Incident[] = [];

  const gatewayOffline = logs.length === 0 ? null : null;
  if (gatewayOffline) {
    incidents.push(gatewayOffline);
  }

  tasks
    .filter((task) => task.status === "failed" || task.status === "blocked" || task.status === "waiting_approval")
    .slice(0, 8)
    .forEach((task) => {
      const severity = task.risk_level === "critical" ? "critical" : task.risk_level === "high" ? "high" : task.status === "failed" ? "high" : "medium";
      incidents.push({
        id: `incident-${shortHash(task.id)}`,
        title:
          task.status === "waiting_approval"
            ? `${task.title} is awaiting approval`
            : task.status === "blocked"
              ? `${task.title} is blocked`
              : `${task.title} failed`,
        type: task.project_id ?? "runtime",
        severity,
        status: "open",
        related_agent: task.assigned_agent,
        related_task: task.id,
        owner: null,
        acknowledged_at: null,
        acknowledged_by: null,
        created_at: task.updated_at,
        resolved_at: null,
        updated_at: task.updated_at,
      });
    });

  const gatewayErrors = logs
    .filter((entry) => entry.source.includes("gateway") && (entry.severity === "critical" || entry.severity === "error"))
    .slice(0, 3);

  gatewayErrors.forEach((entry) => {
    incidents.push({
      id: `incident-${shortHash(entry.id)}`,
      title: `Gateway issue: ${entry.message.slice(0, 80)}`,
      type: "gateway",
      severity: entry.severity === "critical" ? "critical" : "high",
      status: "open",
      related_agent: normalizeAgentRef(entry.agent, readRealAgents()),
      related_task: `signal-${shortHash(entry.id)}`,
      owner: null,
      acknowledged_at: null,
      acknowledged_by: null,
      created_at: entry.timestamp,
      resolved_at: null,
      updated_at: entry.timestamp,
    });
  });

  const overrides = new Map(
    queryMany<Incident>("SELECT * FROM incident").map((incident) => {
      const normalized = normalizeIncidentRecord(incident);
      return [normalized.id, normalized] as const;
    }),
  );
  const merged = incidents.map((incident) => {
    const override = overrides.get(incident.id);
    return override ? normalizeIncidentRecord({ ...incident, ...override }) : normalizeIncidentRecord(incident);
  });
  const seen = new Set(merged.map((incident) => incident.id));
  queryMany<Incident>("SELECT * FROM incident")
    .filter((incident) => !seen.has(incident.id))
    .forEach((incident) => merged.push(normalizeIncidentRecord(incident)));

  return merged
    .filter((incident, index, items) => items.findIndex((item) => item.id === incident.id) === index)
    .sort((a, b) => {
      const severityOrder = { critical: 0, high: 1, medium: 2, low: 3 } as const;
      const diff = severityOrder[a.severity] - severityOrder[b.severity];
      return diff !== 0 ? diff : b.updated_at.localeCompare(a.updated_at);
    });
}

function upsertIncidentRecord(incident: Incident) {
  const normalized = normalizeIncidentRecord(incident);
  database()
    .prepare(
      `
        INSERT INTO incident (
          id,
          title,
          type,
          severity,
          status,
          related_agent,
          related_task,
          owner,
          acknowledged_at,
          acknowledged_by,
          created_at,
          resolved_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          type = excluded.type,
          severity = excluded.severity,
          status = excluded.status,
          related_agent = excluded.related_agent,
          related_task = excluded.related_task,
          owner = excluded.owner,
          acknowledged_at = excluded.acknowledged_at,
          acknowledged_by = excluded.acknowledged_by,
          created_at = excluded.created_at,
          resolved_at = excluded.resolved_at,
          updated_at = excluded.updated_at
      `,
    )
    .run(
      normalized.id,
      normalized.title,
      normalized.type,
      normalized.severity,
      normalized.status,
      normalized.related_agent,
      normalized.related_task,
      normalized.owner,
      normalized.acknowledged_at,
      normalized.acknowledged_by,
      normalized.created_at,
      normalized.resolved_at,
      normalized.updated_at,
    );
}

function ensureIncidentRecord(id: string) {
  const existing = queryOne<Incident>("SELECT * FROM incident WHERE id = ?", [id]);
  if (existing) {
    return normalizeIncidentRecord(existing);
  }
  const derived = readRealIncidents().find((incident) => incident.id === id);
  if (!derived) {
    return null;
  }
  upsertIncidentRecord(derived);
  return derived;
}

function readFileCandidates(filePath: string) {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return "";
  }
}

function listWorkspaceMemoryFiles() {
  const roots = getWorkspaceRoots()
    .map((workspace) => ({ label: path.basename(workspace), dir: path.join(workspace, "memory") }))
    .filter((root) => exists(root.dir));
  const fallback = exists(MEMORY_DIR) ? [{ label: "dashboard-memory", dir: MEMORY_DIR }] : [];
  const backupRoot = exists(path.join(OPENCLAW_DIR, "memory", "backups"))
    ? [{ label: "openclaw-backups", dir: path.join(OPENCLAW_DIR, "memory", "backups") }]
    : [];
  return [...roots, ...backupRoot, ...fallback];
}

function listDocumentFiles() {
  const workspaceDocs = getWorkspaceRoots()
    .flatMap((workspace) =>
      fs
        .readdirSync(workspace, { withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => ({ label: path.basename(workspace), absolutePath: path.join(workspace, entry.name) })),
    )
    .filter((file) => isTextFile(file.absolutePath, DOC_FILE_EXTENSIONS));
  const openClawDocs = exists(OPENCLAW_DIR)
    ? fs
        .readdirSync(OPENCLAW_DIR, { withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => ({ label: "openclaw", absolutePath: path.join(OPENCLAW_DIR, entry.name) }))
        .filter((file) => isTextFile(file.absolutePath, DOC_FILE_EXTENSIONS))
        .filter((file) => !["openclaw.json", "exec-approvals.json"].includes(path.basename(file.absolutePath)))
    : [];
  const dashboardDocs = exists(DOCS_DIR)
    ? fs
        .readdirSync(DOCS_DIR, { withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => ({ label: "dashboard-docs", absolutePath: path.join(DOCS_DIR, entry.name) }))
        .filter((file) => isTextFile(file.absolutePath, DOC_FILE_EXTENSIONS))
    : [];
  return [...workspaceDocs, ...openClawDocs, ...dashboardDocs];
}

function buildIndexedPaths(
  roots: Array<{ label: string; dir: string }>,
  allowedExtensions: Set<string>,
  kindResolver: (relativePath: string) => string,
) {
  const entries: IndexedPath[] = [];
  roots.forEach(({ label, dir }) => {
    if (!exists(dir)) {
      return;
    }
    fs.readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .forEach((entry) => {
        const absolutePath = path.join(dir, entry.name);
        if (!isTextFile(absolutePath, allowedExtensions)) {
          return;
        }
        const content = readFileCandidates(absolutePath);
        const stat = fs.statSync(absolutePath);
        const displayPath = `${label}/${entry.name}`;
        entries.push({
          id: displayPath,
          displayPath,
          absolutePath,
          title: detectTitle(content, entry.name),
          modifiedAt: stat.mtime.toISOString(),
          size: stat.size,
          wordCount: textWordCount(content),
          kind: kindResolver(displayPath),
          fileType: path.extname(entry.name).replace(".", "") || "txt",
          tags: detectTags(content),
        });
      });
  });
  return entries.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

function buildDocIndexes() {
  const docs = listDocumentFiles();
  return docs
    .map(({ label, absolutePath }) => {
      const content = readFileCandidates(absolutePath);
      const stat = fs.statSync(absolutePath);
      const displayPath = `${label}/${path.basename(absolutePath)}`;
      return {
        id: displayPath,
        displayPath,
        absolutePath,
        title: detectTitle(content, path.basename(absolutePath)),
        modifiedAt: stat.mtime.toISOString(),
        size: stat.size,
        wordCount: textWordCount(content),
        kind: path.extname(absolutePath).replace(".", "") || "txt",
        fileType: path.extname(absolutePath).replace(".", "") || "txt",
        tags: detectTags(content),
      } satisfies IndexedPath;
    })
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

function listMemoryFilesRaw() {
  const files = buildIndexedPaths(listWorkspaceMemoryFiles(), MEMORY_FILE_EXTENSIONS, (relativePath) =>
    relativePath.includes("backups") ? "backup" : relativePath.includes("daily") ? "daily-journal" : "workspace-memory",
  );
  return files.map(
    (file) =>
      ({
        id: file.id,
        path: file.displayPath,
        kind: file.kind,
        title: file.title,
        modified_at: file.modifiedAt,
        size: file.size,
        word_count: file.wordCount,
      }) satisfies MemoryIndex,
  );
}

function listDocsRaw() {
  return buildDocIndexes().map(
    (file) =>
      ({
        id: file.id,
        path: file.displayPath,
        file_type: file.fileType,
        title: file.title,
        tags: file.tags.join(", "),
        modified_at: file.modifiedAt,
        size: file.size,
        word_count: file.wordCount,
      }) satisfies DocIndex,
  );
}

function findMemoryEntry(filePath: string) {
  return buildIndexedPaths(listWorkspaceMemoryFiles(), MEMORY_FILE_EXTENSIONS, (relativePath) =>
    relativePath.includes("backups") ? "backup" : relativePath.includes("daily") ? "daily-journal" : "workspace-memory",
  ).find((entry) => entry.displayPath === filePath);
}

function findDocEntry(filePath: string) {
  return buildDocIndexes().find((entry) => entry.displayPath === filePath);
}

function runOpenClaw(args: string[]) {
  try {
    return execFileSync(OPENCLAW_BIN, args, {
      encoding: "utf8",
      timeout: 45_000,
      maxBuffer: 4 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (error) {
    const detail = error as { stdout?: string | Buffer; stderr?: string | Buffer; message?: string };
    const stdout = detail.stdout ? String(detail.stdout) : "";
    const stderr = detail.stderr ? String(detail.stderr) : "";
    throw new Error([stderr, stdout, detail.message].filter(Boolean).join("\n").trim() || `${OPENCLAW_BIN} ${args.join(" ")} failed`);
  }
}

function tryRunOpenClaw(args: string[]) {
  try {
    return { ok: true as const, output: runOpenClaw(args) };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "OpenClaw command failed.",
    };
  }
}

function tryRunOpenClawJson<T>(args: string[]) {
  const result = tryRunOpenClaw(args);
  if (!result.ok) {
    return result;
  }
  try {
    return {
      ok: true as const,
      output: result.output,
      data: JSON.parse(result.output) as T,
    };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "OpenClaw JSON parsing failed.",
    };
  }
}

async function probeEndpoint(id: string, url: string): Promise<EndpointProbe> {
  const updatedAt = timestamp();
  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(1_500),
    });
    const contentType = response.headers.get("content-type");
    const body = (await response.text()).slice(0, 220);
    const authRequired = response.status === 401;
    const htmlShell = contentType?.includes("text/html") && body.includes("<openclaw-app");
    const heartbeatOk = response.ok && body.trim().startsWith("OK");
    const usable = heartbeatOk;
    const integrated = id === "gateway-health" && usable;
    const summary = authRequired
      ? "Authentication required."
      : heartbeatOk
        ? "Health endpoint returned OK."
        : htmlShell
          ? "HTML control shell detected; no status JSON exposed."
          : response.ok
            ? `HTTP ${response.status} without a usable machine status payload.`
            : `HTTP ${response.status}.`;

    return {
      id,
      url,
      statusCode: response.status,
      ok: response.ok,
      contentType,
      summary,
      authRequired,
      usable,
      integrated,
      updatedAt,
    };
  } catch (error) {
    return {
      id,
      url,
      statusCode: null,
      ok: false,
      contentType: null,
      summary: error instanceof Error ? error.message : "Probe failed.",
      authRequired: false,
      usable: false,
      integrated: false,
      updatedAt,
    };
  }
}

async function computeEndpointProbesSnapshot(): Promise<ModuleSnapshot<EndpointProbe[]>> {
  const data = await Promise.all([
    probeEndpoint("control-ui", "http://127.0.0.1:18789/"),
    probeEndpoint("gateway-health", "http://127.0.0.1:18792/"),
    probeEndpoint("browser-service", "http://127.0.0.1:18791/"),
  ]);

  return {
    data,
    meta: makeTruthMeta({
      label: "Endpoint probes",
      sourceType: "local_endpoint",
      path: "http://127.0.0.1:18789/ + http://127.0.0.1:18792/ + http://127.0.0.1:18791/",
      authoritative: false,
      fallback: !data.some((probe) => probe.integrated),
      updateCadence: "On request",
      updatedAt: latestTimestamp(data.map((probe) => probe.updatedAt)),
      confidence: data.some((probe) => probe.integrated) ? "medium" : "derived",
      status: data.some((probe) => probe.integrated) ? "integrated" : "fallback",
      note: "Endpoint probes are safe local checks used to corroborate native runtime reachability.",
    }),
  };
}

export async function getEndpointProbesSnapshot(): Promise<ModuleSnapshot<EndpointProbe[]>> {
  const { value, diagnostics } = await getCachedValueWithDiagnostics(
    CACHE_PREFIX.endpointProbes,
    CACHE_WINDOWS.endpointProbes,
    computeEndpointProbesSnapshot,
  );
  return withSnapshotDiagnostics(value, diagnostics, STALE_THRESHOLDS.endpointProbes);
}

export async function getEndpointProbes() {
  return (await getEndpointProbesSnapshot()).data;
}

function computeNativeControlDiscoverySnapshot(): ModuleSnapshot<NativeControlDiscovery> {
  const cliVersionResult = tryRunOpenClaw(["--version"]);
  const gatewayStatus = tryRunOpenClawJson<Record<string, unknown>>(["gateway", "status", "--json"]);
  const gatewayHealth = tryRunOpenClawJson<Record<string, unknown>>(["gateway", "health", "--json"]);
  const gatewayProbe = tryRunOpenClawJson<Record<string, unknown>>(["gateway", "probe", "--json"]);
  const presence = tryRunOpenClawJson<Array<Record<string, unknown>>>(["system", "presence", "--json"]);
  const heartbeatLast = tryRunOpenClawJson<Record<string, unknown>>(["system", "heartbeat", "last", "--json"]);
  const approvalsSnapshot = tryRunOpenClawJson<Record<string, unknown>>(["approvals", "get", "--json"]);
  const cronStatus = tryRunOpenClawJson<Record<string, unknown>>(["cron", "status", "--json"]);
  const cronList = tryRunOpenClawJson<{ jobs?: unknown[] }>(["cron", "list", "--json", "--all"]);
  const agentsList = tryRunOpenClawJson<Array<Record<string, unknown>>>(["agents", "list", "--json"]);
  const heartbeatControls = tryRunOpenClaw(["system", "heartbeat", "--help"]);
  const systemEvent = tryRunOpenClaw(["system", "event", "--help"]);
  const cronRuns = tryRunOpenClaw(["cron", "runs", "--help"]);
  const cronEdit = tryRunOpenClaw(["cron", "edit", "--help"]);
  const approvalAllowlist = tryRunOpenClaw(["approvals", "allowlist", "--help"]);
  const approvalSet = tryRunOpenClaw(["approvals", "set", "--help"]);
  const agentTurn = tryRunOpenClaw(["agent", "--help"]);
  const agentsManage = tryRunOpenClaw(["agents", "--help"]);

  const makeItem = (input: {
    id: string;
    label: string;
    category: NativeDiscoveryItem["category"];
    command: string;
    controlMode: ControlMode;
    result:
      | { ok: true; output: string; data?: unknown }
      | { ok: false; error: string };
    sourcePath?: string;
    note?: string;
    details?: NativeDiscoveryItem["details"];
  }): NativeDiscoveryItem => {
    const available = input.result.ok;
    let status: NativeDiscoveryStatus = available ? "ok" : "unavailable";
    if (
      available &&
      ((input.id === "cron_list" && Array.isArray((input.result as { data?: { jobs?: unknown[] } }).data?.jobs) && (((input.result as { data?: { jobs?: unknown[] } }).data?.jobs?.length ?? 0) === 0)) ||
        (input.id === "gateway_health" && summarizeJsonValue((input.result as { data?: unknown }).data) === "Empty JSON object"))
    ) {
      status = "partial";
    }

    const note =
      input.note ??
      (available
        ? summarizeJsonValue((input.result as { data?: unknown }).data) ??
          ((input.result as { output: string }).output.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)[0] ?? "Command available.")
        : (input.result as { error: string }).error);

    return {
      id: input.id,
      label: input.label,
      category: input.category,
      command: input.command,
      controlMode: input.controlMode,
      available,
      status,
      sourcePath: input.sourcePath ?? input.command,
      note,
      details: input.details,
    };
  };

  const discoveredAt = timestamp();
  const data: NativeControlDiscovery = {
    cliVersion: cliVersionResult.ok ? cliVersionResult.output : null,
    discoveredAt,
    items: [
      makeItem({
        id: "gateway_status",
        label: "Gateway runtime status",
        category: "gateway",
        command: `${OPENCLAW_BIN} gateway status --json`,
        controlMode: "native",
        result: gatewayStatus,
        sourcePath: gatewayStatus.ok
          ? String((gatewayStatus.data.service as { command?: { sourcePath?: string } } | undefined)?.command?.sourcePath ?? `${OPENCLAW_BIN} gateway status --json`)
          : `${OPENCLAW_BIN} gateway status --json`,
        note: gatewayStatus.ok
          ? `rpc:${String((gatewayStatus.data.rpc as { ok?: boolean } | undefined)?.ok ?? false)} service:${String((gatewayStatus.data.service as { runtime?: { state?: string } } | undefined)?.runtime?.state ?? "unknown")}`
          : undefined,
        details: gatewayStatus.ok
          ? {
              rpcOk: Boolean((gatewayStatus.data.rpc as { ok?: boolean } | undefined)?.ok ?? false),
              serviceLoaded: Boolean((gatewayStatus.data.service as { loaded?: boolean } | undefined)?.loaded ?? false),
              serviceState: String((gatewayStatus.data.service as { runtime?: { state?: string } } | undefined)?.runtime?.state ?? "unknown"),
              pid: Number((gatewayStatus.data.service as { runtime?: { pid?: number } } | undefined)?.runtime?.pid ?? 0) || null,
              port: Number((gatewayStatus.data.gateway as { port?: number } | undefined)?.port ?? 0) || null,
              portStatus: String((gatewayStatus.data.port as { status?: string } | undefined)?.status ?? "unknown"),
            }
          : undefined,
      }),
      makeItem({
        id: "gateway_health",
        label: "Gateway health",
        category: "gateway",
        command: `${OPENCLAW_BIN} gateway health --json`,
        controlMode: "native",
        result: gatewayHealth,
        note: gatewayHealth.ok
          ? `health ok:${String((gatewayHealth.data as { ok?: boolean } | undefined)?.ok ?? false)}`
          : undefined,
        details: gatewayHealth.ok
          ? {
              ok: Boolean((gatewayHealth.data as { ok?: boolean } | undefined)?.ok ?? false),
            }
          : undefined,
      }),
      makeItem({
        id: "gateway_probe",
        label: "Gateway probe summary",
        category: "gateway",
        command: `${OPENCLAW_BIN} gateway probe --json`,
        controlMode: "native",
        result: gatewayProbe,
        note: gatewayProbe.ok
          ? `targets:${Array.isArray((gatewayProbe.data as { targets?: unknown[] } | undefined)?.targets) ? (gatewayProbe.data as { targets?: unknown[] }).targets?.length ?? 0 : 0} primary:${String((gatewayProbe.data as { primaryTargetId?: string } | undefined)?.primaryTargetId ?? "unknown")}`
          : undefined,
        details: gatewayProbe.ok
          ? {
              primaryTarget: String((gatewayProbe.data as { primaryTargetId?: string } | undefined)?.primaryTargetId ?? "unknown"),
              targets: Array.isArray((gatewayProbe.data as { targets?: unknown[] } | undefined)?.targets) ? (gatewayProbe.data as { targets?: unknown[] }).targets?.length ?? 0 : 0,
              warnings: Array.isArray((gatewayProbe.data as { warnings?: unknown[] } | undefined)?.warnings) ? (gatewayProbe.data as { warnings?: unknown[] }).warnings?.length ?? 0 : 0,
              presenceEntries: Array.isArray((gatewayProbe.data as { targets?: Array<{ presence?: unknown[] }> } | undefined)?.targets?.[0]?.presence)
                ? ((gatewayProbe.data as { targets?: Array<{ presence?: unknown[] }> }).targets?.[0]?.presence?.length ?? 0)
                : 0,
              defaultAgentId: String(
                (gatewayProbe.data as { targets?: Array<{ health?: { defaultAgentId?: string } }> } | undefined)?.targets?.[0]?.health?.defaultAgentId ?? "unknown",
              ),
            }
          : undefined,
      }),
      makeItem({
        id: "system_presence",
        label: "System presence",
        category: "system",
        command: `${OPENCLAW_BIN} system presence --json`,
        controlMode: "semi-native",
        result: presence,
        note: presence.ok ? `${presence.data.length} presence entries` : undefined,
        details: presence.ok
          ? {
              entries: presence.data.length,
            }
          : undefined,
      }),
      makeItem({
        id: "system_event",
        label: "System event wake path",
        category: "system",
        command: `${OPENCLAW_BIN} system event --mode now --json`,
        controlMode: "semi-native",
        result: systemEvent,
        note: systemEvent.ok ? "System event command is available for wake/run-now flows." : undefined,
      }),
      makeItem({
        id: "system_heartbeat",
        label: "Heartbeat controls",
        category: "system",
        command: `${OPENCLAW_BIN} system heartbeat enable|disable`,
        controlMode: "semi-native",
        result: heartbeatControls,
        note: heartbeatControls.ok ? "Heartbeat enable/disable commands are available." : undefined,
      }),
      makeItem({
        id: "heartbeat_last",
        label: "Last heartbeat event",
        category: "system",
        command: `${OPENCLAW_BIN} system heartbeat last --json`,
        controlMode: "semi-native",
        result: heartbeatLast,
        note: heartbeatLast.ok
          ? `status:${String((heartbeatLast.data as { status?: string } | undefined)?.status ?? "unknown")} reason:${String((heartbeatLast.data as { reason?: string } | undefined)?.reason ?? "none")}`
          : undefined,
        details: heartbeatLast.ok
          ? {
              status: String((heartbeatLast.data as { status?: string } | undefined)?.status ?? "unknown"),
              reason: String((heartbeatLast.data as { reason?: string } | undefined)?.reason ?? "none"),
              durationMs: Number((heartbeatLast.data as { durationMs?: number } | undefined)?.durationMs ?? 0) || null,
            }
          : undefined,
      }),
      makeItem({
        id: "agent_turn",
        label: "Main agent turn surface",
        category: "agents",
        command: `${OPENCLAW_BIN} agent --agent main --message <text> --json`,
        controlMode: "semi-native",
        result: agentTurn,
        note: agentTurn.ok ? "The CLI can send a direct main-agent turn via the gateway, but the dashboard does not use it as a lightweight ping." : undefined,
      }),
      makeItem({
        id: "agents_list",
        label: "Configured agent registry",
        category: "agents",
        command: `${OPENCLAW_BIN} agents list --json`,
        controlMode: "semi-native",
        result: agentsList,
        note: agentsList.ok ? `${agentsList.data.length} configured agents reported by native CLI` : undefined,
        details: agentsList.ok
          ? {
              agents: agentsList.data.length,
              mainPresent: agentsList.data.some((agent) => String(agent.id ?? "") === "main"),
            }
          : undefined,
      }),
      makeItem({
        id: "approvals_snapshot",
        label: "Native approval snapshot",
        category: "approvals",
        command: `${OPENCLAW_BIN} approvals get --json`,
        controlMode: "native",
        result: approvalsSnapshot,
        sourcePath: approvalsSnapshot.ok
          ? String((approvalsSnapshot.data as { path?: string } | undefined)?.path ?? `${OPENCLAW_BIN} approvals get --json`)
          : `${OPENCLAW_BIN} approvals get --json`,
        note: approvalsSnapshot.ok
          ? `policy:${String((approvalsSnapshot.data.file as { defaults?: { security?: string } } | undefined)?.defaults?.security ?? "unknown")}`
          : undefined,
        details: approvalsSnapshot.ok
          ? {
              exists: Boolean((approvalsSnapshot.data as { exists?: boolean } | undefined)?.exists ?? true),
              security: String((approvalsSnapshot.data.file as { defaults?: { security?: string } } | undefined)?.defaults?.security ?? "unknown"),
              askMode: String((approvalsSnapshot.data.file as { defaults?: { ask?: string } } | undefined)?.defaults?.ask ?? "unknown"),
            }
          : undefined,
      }),
      makeItem({
        id: "approvals_set",
        label: "Approval policy replace hook",
        category: "approvals",
        command: `${OPENCLAW_BIN} approvals set --file <path>`,
        controlMode: "native",
        result: approvalSet,
        note: approvalSet.ok ? "Native approval policy replacement exists, but per-request dashboard decisions still remain overlay-managed." : undefined,
      }),
      makeItem({
        id: "approvals_allowlist",
        label: "Approval allowlist hooks",
        category: "approvals",
        command: `${OPENCLAW_BIN} approvals allowlist add|remove`,
        controlMode: "native",
        result: approvalAllowlist,
        note: approvalAllowlist.ok ? "Native approval allowlist editing exists for policy-level hooks, but per-request approve/reject remains outside the CLI surface here." : undefined,
      }),
      makeItem({
        id: "cron_status",
        label: "Cron runtime status",
        category: "scheduler",
        command: `${OPENCLAW_BIN} cron status --json`,
        controlMode: "native",
        result: cronStatus,
        sourcePath: cronStatus.ok
          ? String((cronStatus.data as { storePath?: string } | undefined)?.storePath ?? `${OPENCLAW_BIN} cron status --json`)
          : `${OPENCLAW_BIN} cron status --json`,
        note: cronStatus.ok
          ? `enabled:${String((cronStatus.data as { enabled?: boolean } | undefined)?.enabled ?? false)} jobs:${String((cronStatus.data as { jobs?: number } | undefined)?.jobs ?? 0)}`
          : undefined,
        details: cronStatus.ok
          ? {
              enabled: Boolean((cronStatus.data as { enabled?: boolean } | undefined)?.enabled ?? false),
              jobs: Number((cronStatus.data as { jobs?: number } | undefined)?.jobs ?? 0),
              nextWakeAtMs: Number((cronStatus.data as { nextWakeAtMs?: number | null } | undefined)?.nextWakeAtMs ?? 0) || null,
            }
          : undefined,
      }),
      makeItem({
        id: "cron_list",
        label: "Cron job list",
        category: "scheduler",
        command: `${OPENCLAW_BIN} cron list --json --all`,
        controlMode: "native",
        result: cronList,
        note: cronList.ok ? `${cronList.data.jobs?.length ?? 0} jobs returned by runtime list` : undefined,
        details: cronList.ok
          ? {
              jobs: cronList.data.jobs?.length ?? 0,
            }
          : undefined,
      }),
      makeItem({
        id: "cron_edit",
        label: "Cron mutation surface",
        category: "scheduler",
        command: `${OPENCLAW_BIN} cron edit <jobId>`,
        controlMode: "native",
        result: cronEdit,
        note: cronEdit.ok ? "Native cron mutation commands exist for patching real scheduler jobs." : undefined,
      }),
      makeItem({
        id: "cron_runs",
        label: "Cron run history",
        category: "scheduler",
        command: `${OPENCLAW_BIN} cron runs --id <jobId> --limit 50`,
        controlMode: "native",
        result: cronRuns,
        note: cronRuns.ok ? "Native cron run history is available for specific job ids." : undefined,
      }),
      makeItem({
        id: "agents_manage",
        label: "Agent management surface",
        category: "agents",
        command: `${OPENCLAW_BIN} agents --help`,
        controlMode: "overlay",
        result: agentsManage,
        note: agentsManage.ok ? "Agent add/delete/bind management exists, but no direct agent pause or ping command was discovered." : undefined,
      }),
    ],
  };

  return {
    data,
    meta: makeTruthMeta({
      label: "Native discovery",
      sourceType: "composite",
      path: `${OPENCLAW_BIN} --version + gateway/system/cron/approvals/agents`,
      authoritative: false,
      fallback: !data.cliVersion,
      updateCadence: "On request",
      updatedAt: discoveredAt,
      confidence: data.cliVersion ? "high" : "derived",
      status: data.cliVersion ? "integrated" : "fallback",
      note: "Native discovery is probed directly from the local OpenClaw CLI and only reports surfaces that were actually verified.",
    }),
  };
}

function getNativeControlDiscoverySync() {
  return getCachedValueSyncWithDiagnostics(CACHE_PREFIX.nativeDiscovery, CACHE_WINDOWS.nativeDiscovery, computeNativeControlDiscoverySnapshot).value.data;
}

export function getNativeControlDiscoverySnapshotSync(): ModuleSnapshot<NativeControlDiscovery> {
  const { value, diagnostics } = getCachedValueSyncWithDiagnostics(
    CACHE_PREFIX.nativeDiscovery,
    CACHE_WINDOWS.nativeDiscovery,
    computeNativeControlDiscoverySnapshot,
  );
  return withSnapshotDiagnostics(value, diagnostics, STALE_THRESHOLDS.nativeDiscovery);
}

export async function getNativeControlDiscoverySnapshot(): Promise<ModuleSnapshot<NativeControlDiscovery>> {
  const { value, diagnostics } = await getCachedValueWithDiagnostics(
    CACHE_PREFIX.nativeDiscovery,
    CACHE_WINDOWS.nativeDiscovery,
    async () => computeNativeControlDiscoverySnapshot(),
  );
  return withSnapshotDiagnostics(value, diagnostics, STALE_THRESHOLDS.nativeDiscovery);
}

export async function getNativeControlDiscovery(): Promise<NativeControlDiscovery> {
  return (await getNativeControlDiscoverySnapshot()).data;
}

function getControlCapabilityMap() {
  const discovery = getNativeControlDiscoverySync();
  const discoveryById = new Map(discovery.items.map((item) => [item.id, item]));
  const hasCli = Boolean(discovery.cliVersion);
  const hasGateway = discoveryById.get("gateway_status")?.available ?? hasCli;
  const hasCronConfig = exists(OPENCLAW_CRON_PATH);
  const hasCronRuntime = discoveryById.get("cron_status")?.available ?? false;
  const heartbeatConfigured = Boolean(readOpenClawConfig().agents?.defaults?.heartbeat?.every);
  const hasApprovals = discoveryById.get("approvals_snapshot")?.available ?? exists(OPENCLAW_APPROVALS_PATH);
  const verifiedAt = discovery.discoveredAt;
  const evidence = (...ids: string[]) =>
    ids
      .map((id) => {
        const item = discoveryById.get(id);
        return item ? `${item.command}: ${item.note}` : null;
      })
      .filter((item): item is string => Boolean(item));

  return {
    ping_main_agent: {
      id: "ping_main_agent",
      label: "Ping Main Agent",
      description: "Queue a native system event and wake the default heartbeat loop.",
      explanation:
        "This remains semi-native because the CLI can wake the system event bus and heartbeat loop, but it is not a direct agent-targeted RPC.",
      controlMode: hasCli ? "semi-native" : "overlay",
      targetType: "agent",
      action: "ping_agent",
      available: hasCli,
      sourcePath: hasCli ? (discoveryById.get("system_event")?.sourcePath ?? `${OPENCLAW_BIN} system event --mode now --json`) : null,
      blockingReason: hasCli ? null : discoveryById.get("system_event")?.note ?? "OpenClaw CLI is unavailable.",
      risk: "low",
      evidence: evidence("system_event", "system_heartbeat"),
      verifiedAt,
    } satisfies ControlCapability,
    ping_agent: {
      id: "ping_agent",
      label: "Ping Agent",
      description: "Agent-targeted ping is not exposed by the local CLI, so the dashboard can only record operator intent.",
      explanation:
        "This is overlay-only because discovery found a main-system wake path and agent management helpers, but no agent-specific ping command for non-main agents.",
      controlMode: "overlay",
      targetType: "agent",
      action: "ping_agent",
      available: true,
      sourcePath: `${DB_PATH}::agent`,
      blockingReason: "No agent-targeted native ping command was found in the local OpenClaw CLI.",
      risk: "low",
      evidence: evidence("system_event", "agents_manage", "agent_turn"),
      verifiedAt,
    } satisfies ControlCapability,
    pause_agent: {
      id: "pause_agent",
      label: "Pause Agent",
      description: "Agent pause remains a dashboard overlay because isolated agent pause/resume is not exposed by the CLI.",
      explanation: "The CLI exposes agent inventory and binding management, but no isolated agent pause or resume control.",
      controlMode: "overlay",
      targetType: "agent",
      action: "pause_agent",
      available: true,
      sourcePath: `${DB_PATH}::agent`,
      blockingReason: "No native pause control exists for an isolated agent in the local CLI.",
      risk: "medium",
      evidence: evidence("agents_manage", "agents_list"),
      verifiedAt,
    } satisfies ControlCapability,
    run_doctor: {
      id: "run_doctor",
      label: "Run Doctor",
      description: "Execute OpenClaw's native doctor checks.",
      explanation: "This is native because the local CLI provides a first-party doctor command that performs actual OpenClaw diagnostics.",
      controlMode: hasCli ? "native" : "overlay",
      targetType: "system",
      action: "run_doctor",
      available: hasCli,
      sourcePath: hasCli ? `${OPENCLAW_BIN} doctor --non-interactive` : null,
      blockingReason: hasCli ? null : "OpenClaw CLI is unavailable.",
      risk: "medium",
      evidence: hasCli ? [`${OPENCLAW_BIN} doctor --non-interactive`] : [],
      verifiedAt,
    } satisfies ControlCapability,
    restart_gateway: {
      id: "restart_gateway",
      label: "Restart Gateway",
      description: "Restart the native OpenClaw gateway service.",
      explanation: "This is native because the CLI exposes gateway service restart directly and gateway runtime status can be verified locally.",
      controlMode: hasGateway ? "native" : "overlay",
      targetType: "gateway",
      action: "restart_gateway",
      available: hasGateway,
      sourcePath: hasGateway ? `${OPENCLAW_BIN} gateway restart` : null,
      blockingReason: hasGateway ? null : discoveryById.get("gateway_status")?.note ?? "Gateway service controls are unavailable because the CLI is missing.",
      risk: "critical",
      evidence: evidence("gateway_status", "gateway_health", "gateway_probe"),
      verifiedAt,
    } satisfies ControlCapability,
    rerun_task: {
      id: "rerun_task",
      label: "Rerun Task",
      description: "Task rerun currently updates dashboard state because no native task replay mapping exists.",
      explanation:
        "This is overlay-only because dashboard tasks are reconstructed from sessions and logs, and discovery found no safe native task replay command for those ids.",
      controlMode: "overlay",
      targetType: "task",
      action: "rerun_task",
      available: true,
      sourcePath: `${DB_PATH}::task`,
      blockingReason: "No local OpenClaw command exposes rerun for reconstructed dashboard tasks.",
      risk: "medium",
      evidence: evidence("agent_turn", "agents_manage"),
      verifiedAt,
    } satisfies ControlCapability,
    kill_task: {
      id: "kill_task",
      label: "Kill Task",
      description: "Task kill remains a dashboard overlay until native task lifecycle control exists.",
      explanation: "This is overlay-only because no discovered CLI command can terminate a reconstructed dashboard task by id.",
      controlMode: "overlay",
      targetType: "task",
      action: "kill_task",
      available: true,
      sourcePath: `${DB_PATH}::task`,
      blockingReason: "No local OpenClaw command exposes kill for reconstructed dashboard tasks.",
      risk: "high",
      evidence: evidence("agent_turn", "agents_manage"),
      verifiedAt,
    } satisfies ControlCapability,
    schedule_run_now: {
      id: "schedule_run_now",
      label: "Run Scheduler Job Now",
      description: "Run an OpenClaw cron job immediately.",
      explanation: "This is native when cron runtime or config is present because the CLI exposes `cron run <jobId>` against real scheduler jobs.",
      controlMode: hasCli && (hasCronConfig || hasCronRuntime) ? "native" : "overlay",
      targetType: "schedule",
      action: "run_job_now",
      available: hasCli && (hasCronConfig || hasCronRuntime),
      sourcePath: hasCli && (hasCronConfig || hasCronRuntime) ? `${OPENCLAW_BIN} cron run <jobId>` : null,
      blockingReason: hasCli && (hasCronConfig || hasCronRuntime) ? null : discoveryById.get("cron_status")?.note ?? "No native cron store was detected.",
      risk: "medium",
      evidence: evidence("cron_status", "cron_list", "cron_runs", "cron_edit"),
      verifiedAt,
    } satisfies ControlCapability,
    schedule_toggle: {
      id: "schedule_toggle",
      label: "Enable or Disable Scheduler Job",
      description: "Toggle an OpenClaw cron job.",
      explanation: "This is native when the cron store is present because enable and disable operate on real OpenClaw scheduler jobs.",
      controlMode: hasCli && (hasCronConfig || hasCronRuntime) ? "native" : "overlay",
      targetType: "schedule",
      action: "toggle_job",
      available: hasCli && (hasCronConfig || hasCronRuntime),
      sourcePath: hasCli && (hasCronConfig || hasCronRuntime) ? `${OPENCLAW_BIN} cron enable|disable <jobId>` : null,
      blockingReason: hasCli && (hasCronConfig || hasCronRuntime) ? null : discoveryById.get("cron_status")?.note ?? "No native cron store was detected.",
      risk: "low",
      evidence: evidence("cron_status", "cron_list", "cron_edit"),
      verifiedAt,
    } satisfies ControlCapability,
    heartbeat_run: {
      id: "heartbeat_run",
      label: "Run Heartbeat Now",
      description: "Use a native system event to wake the default heartbeat loop.",
      explanation: "This remains semi-native because it uses a real OpenClaw system event path, but not a dedicated scheduler job RPC.",
      controlMode: hasCli ? "semi-native" : "overlay",
      targetType: "schedule",
      action: "run_job_now",
      available: hasCli,
      sourcePath: hasCli ? (discoveryById.get("system_event")?.sourcePath ?? `${OPENCLAW_BIN} system event --mode now --json`) : null,
      blockingReason: hasCli ? null : discoveryById.get("system_event")?.note ?? "OpenClaw CLI is unavailable.",
      risk: "low",
      evidence: evidence("system_event", "system_heartbeat"),
      verifiedAt,
    } satisfies ControlCapability,
    heartbeat_toggle: {
      id: "heartbeat_toggle",
      label: "Enable or Disable Main Heartbeat",
      description: "Toggle the native main heartbeat loop.",
      explanation: "This remains semi-native because the CLI can enable or disable the default heartbeat loop, but only for the main heartbeat surface.",
      controlMode: hasCli && heartbeatConfigured ? "semi-native" : "overlay",
      targetType: "schedule",
      action: "toggle_job",
      available: hasCli && heartbeatConfigured,
      sourcePath: hasCli && heartbeatConfigured ? (discoveryById.get("system_heartbeat")?.sourcePath ?? `${OPENCLAW_BIN} system heartbeat enable|disable`) : null,
      blockingReason: hasCli && heartbeatConfigured ? null : discoveryById.get("system_heartbeat")?.note ?? "Heartbeat is not configured for native control.",
      risk: "low",
      evidence: evidence("system_heartbeat", "heartbeat_last"),
      verifiedAt,
    } satisfies ControlCapability,
    approval_snapshot: {
      id: "approval_snapshot",
      label: "Approval Snapshot",
      description: "Read native OpenClaw exec approval policy.",
      explanation: "This is native for policy inspection because the CLI reads the real exec-approvals file and exposes its current defaults.",
      controlMode: hasApprovals ? "native" : "overlay",
      targetType: "approval",
      action: "approvals_snapshot",
      available: hasApprovals,
      sourcePath: hasApprovals ? (discoveryById.get("approvals_snapshot")?.sourcePath ?? `${OPENCLAW_BIN} approvals get --json`) : OPENCLAW_APPROVALS_PATH,
      blockingReason: hasApprovals ? null : discoveryById.get("approvals_snapshot")?.note ?? "Native approval config is unavailable.",
      risk: "low",
      evidence: evidence("approvals_snapshot"),
      verifiedAt,
    } satisfies ControlCapability,
    approval_allowlist: {
      id: "approval_allowlist",
      label: "Approval Allowlist Hooks",
      description: "Edit the native approval allowlist policy for agents or nodes.",
      explanation:
        "This is native for policy hooks because the CLI can mutate the real allowlist, but it does not provide per-request approve or reject decisions for the dashboard queue.",
      controlMode: discoveryById.get("approvals_allowlist")?.available ? "native" : "overlay",
      targetType: "approval",
      action: "approval_policy_allowlist",
      available: Boolean(discoveryById.get("approvals_allowlist")?.available),
      sourcePath: discoveryById.get("approvals_allowlist")?.sourcePath ?? `${OPENCLAW_BIN} approvals allowlist add|remove`,
      blockingReason: discoveryById.get("approvals_allowlist")?.available
        ? "Policy editing is available, but dashboard approval decisions remain overlay-managed."
        : discoveryById.get("approvals_allowlist")?.note ?? "Approval allowlist hooks were not discovered.",
      risk: "medium",
      evidence: evidence("approvals_allowlist", "approvals_snapshot", "approvals_set"),
      verifiedAt,
    } satisfies ControlCapability,
    approval_decision: {
      id: "approval_decision",
      label: "Approval Decision",
      description: "Approve or reject a dashboard approval request.",
      explanation:
        "This remains overlay-only because the CLI exposes policy inspection and replacement hooks, but it does not expose a per-request approve or reject surface for the dashboard queue.",
      controlMode: "overlay",
      targetType: "approval",
      action: "approve_request",
      available: true,
      sourcePath: `${DB_PATH}::approval`,
      blockingReason: "No native per-request approval decision command was found in the local OpenClaw CLI.",
      risk: "medium",
      evidence: evidence("approvals_snapshot", "approvals_set", "approvals_allowlist"),
      verifiedAt,
    } satisfies ControlCapability,
    main_agent_turn: {
      id: "main_agent_turn",
      label: "Main Agent Turn Surface",
      description: "Send a direct main-agent turn through the native gateway CLI.",
      explanation:
        "This is semi-native because the CLI can drive a real agent turn through the gateway, but it is heavier and less predictable than a dashboard wake/ping control.",
      controlMode: discoveryById.get("agent_turn")?.available ? "semi-native" : "overlay",
      targetType: "agent",
      action: "main_agent_turn",
      available: Boolean(discoveryById.get("agent_turn")?.available),
      sourcePath: discoveryById.get("agent_turn")?.sourcePath ?? `${OPENCLAW_BIN} agent --agent main --message <text> --json`,
      blockingReason: discoveryById.get("agent_turn")?.available
        ? "Available as a verified gateway-mediated CLI path, but not wired into the lightweight dashboard controls."
        : discoveryById.get("agent_turn")?.note ?? "Direct agent-turn CLI surface was not discovered.",
      risk: "medium",
      evidence: evidence("agent_turn", "agents_list"),
      verifiedAt,
    } satisfies ControlCapability,
    cron_run_history: {
      id: "cron_run_history",
      label: "Scheduler Run History",
      description: "Read native cron run history for a specific job id.",
      explanation: "This is native because the CLI exposes JSONL-backed cron run history for real scheduler jobs.",
      controlMode: discoveryById.get("cron_runs")?.available ? "native" : "overlay",
      targetType: "schedule",
      action: "cron_run_history",
      available: Boolean(discoveryById.get("cron_runs")?.available),
      sourcePath: discoveryById.get("cron_runs")?.sourcePath ?? `${OPENCLAW_BIN} cron runs --id <jobId> --limit 50`,
      blockingReason: discoveryById.get("cron_runs")?.available ? null : discoveryById.get("cron_runs")?.note ?? "Cron run history surface was not discovered.",
      risk: "low",
      evidence: evidence("cron_runs", "cron_status"),
      verifiedAt,
    } satisfies ControlCapability,
  } as const;
}

export function getActionCapability(action: string, context?: { targetId?: string }) {
  const capabilities = getControlCapabilityMap();
  if (action === "run_job_now" && context?.targetId?.startsWith("heartbeat-")) {
    return capabilities.heartbeat_run;
  }
  if (action === "toggle_job" && context?.targetId?.startsWith("heartbeat-main")) {
    return capabilities.heartbeat_toggle;
  }
  if (action === "toggle_job" && context?.targetId?.startsWith("heartbeat-")) {
    return {
      ...capabilities.heartbeat_toggle,
      available: false,
      controlMode: "overlay" as const,
      blockingReason: "Only the default main heartbeat can be toggled through the native CLI.",
    };
  }
  if (action === "run_job_now" && context?.targetId === "runtime-health-monitor") {
    return {
      ...capabilities.heartbeat_run,
      id: "runtime_health_monitor_run",
      label: "Run Health Monitor Check",
      description: "Perform a native health probe now.",
      sourcePath: `${OPENCLAW_BIN} health --json`,
    };
  }
  if (action === "toggle_job" && context?.targetId === "runtime-health-monitor") {
    return {
      ...capabilities.schedule_toggle,
      controlMode: "overlay" as const,
      available: false,
      sourcePath: `${DB_PATH}::schedule`,
      blockingReason: "Gateway health monitor enable/disable is not exposed as a native toggle.",
    };
  }
  if (action === "ping_agent" && context?.targetId === "main") {
    return capabilities.ping_main_agent;
  }
  if (action === "ping_agent") {
    return capabilities.ping_agent;
  }
  if (action === "pause_agent") {
    return capabilities.pause_agent;
  }
  if (action === "run_doctor") {
    return capabilities.run_doctor;
  }
  if (action === "restart_gateway") {
    return capabilities.restart_gateway;
  }
  if (action === "rerun_task") {
    return capabilities.rerun_task;
  }
  if (action === "kill_task") {
    return capabilities.kill_task;
  }
  if (action === "run_job_now") {
    return capabilities.schedule_run_now;
  }
  if (action === "toggle_job") {
    return capabilities.schedule_toggle;
  }
  if (action === "approve_request" || action === "reject_request") {
    return capabilities.approval_decision;
  }
  return null;
}

export async function getControlCapabilities(): Promise<ControlCapability[]> {
  return Object.values(getControlCapabilityMap());
}

async function runAuditedAction<T>(
  options: ActionDefinition,
  execute: () => Promise<ActionExecutionResult<T>>,
) {
  try {
    assertActionAllowed(options.risk);
    const result = await execute();
    const auditId = writeAudit({
      actor: "operator",
      action: options.action,
      targetType: options.targetType,
      targetId: options.targetId,
      targetLabel: result.targetLabel ?? options.targetLabel ?? null,
      result: result.message,
      status: result.status ?? "completed",
      controlMode: options.controlMode,
      sourcePath: result.sourcePath ?? options.sourcePath,
      blockingReason: result.blockingReason ?? null,
      details: result.details ?? null,
    });
    return buildActionResult({
      action: options.action,
      targetType: options.targetType,
      targetId: options.targetId,
      message: result.message,
      controlMode: options.controlMode,
      sourcePath: result.sourcePath ?? options.sourcePath,
      blockingReason: result.blockingReason ?? null,
      status: result.status ?? "completed",
      auditId,
      data: result.data,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown action failure.";
    writeAudit({
      actor: "operator",
      action: options.action,
      targetType: options.targetType,
      targetId: options.targetId,
      targetLabel: options.targetLabel ?? null,
      result: `blocked:${message}`,
      status: "blocked",
      controlMode: options.controlMode,
      sourcePath: options.sourcePath,
      blockingReason: message,
    });
    throw error;
  }
}

function getApprovalStateForTask(taskId: string) {
  const approvals = queryMany<Approval>("SELECT * FROM approval WHERE task_id = ? ORDER BY created_at DESC", [taskId]);
  return approvals[0] ?? null;
}

function assertTaskExecutionApproval(task: Task, action: string, nextStatus?: TaskStatus) {
  if (!task.requires_approval) {
    return;
  }

  const latestApproval = getApprovalStateForTask(task.id);
  const releasesTask =
    action === "rerun" ||
    (action === "status" && Boolean(nextStatus) && !["waiting_approval", "blocked", "failed"].includes(nextStatus!));

  if (releasesTask && latestApproval?.status !== "approved") {
    throw new Error("Task requires approval before execution can proceed.");
  }
}

async function computeAgentsSnapshot(): Promise<ModuleSnapshot<Agent[]>> {
  const agents = deriveAgentsReal();
  const fallback = agents.length === 0;
  const data = fallback ? queryMany<Agent>("SELECT * FROM agent ORDER BY name") : agents;
  const inventoryMeta = makeTruthMeta({
    label: "Agent inventory",
    sourceType: fallback ? "dashboard_overlay" : "config_file",
    path: fallback ? `${DB_PATH}::agent` : OPENCLAW_CONFIG_PATH,
    authoritative: !fallback,
    fallback,
    updateCadence: "On request",
    updatedAt: latestTimestamp(data.map((agent) => agent.last_active)),
    confidence: fallback ? "overlay" : "high",
    status: fallback ? "fallback" : "integrated",
    note: fallback ? "Agent rows are coming from the dashboard overlay." : "Agent inventory is sourced from the local OpenClaw config.",
  });
  const liveStatusMeta = makeTruthMeta({
    label: "Agent live status",
    sourceType: fallback ? "dashboard_overlay" : "session_derived",
    path: fallback ? `${DB_PATH}::agent` : path.join(OPENCLAW_DIR, "agents/*/sessions/sessions.json"),
    authoritative: false,
    fallback,
    updateCadence: "On request",
    updatedAt: latestTimestamp(data.map((agent) => agent.heartbeat_at || agent.last_active)),
    confidence: fallback ? "overlay" : "medium",
    status: fallback ? "fallback" : "integrated",
    note: fallback ? "Live agent state is coming from dashboard overrides." : "Agent live state is inferred from session ledger timestamps and log activity.",
  });
  return {
    data,
    meta: makeTruthMeta({
      label: "Agents",
      sourceType: fallback ? "fallback_sample" : "composite",
      path: `${OPENCLAW_CONFIG_PATH} + ${path.join(OPENCLAW_DIR, "agents/*/sessions/sessions.json")} + ${OPENCLAW_LOGS_DIR}`,
      authoritative: !fallback,
      fallback,
      updateCadence: "On request",
      updatedAt: latestTimestamp(data.map((agent) => agent.heartbeat_at || agent.last_active)),
      confidence: fallback ? "overlay" : "medium",
      status: fallback ? "fallback" : "integrated",
      note: fallback ? "Fell back to dashboard agent records because no native OpenClaw agent config/session data was available." : "Agent identity comes from config; live status is inferred from session ledger and logs.",
    }),
    fieldTruth: makeSnapshotFieldTruth({
      byId: Object.fromEntries(
        data.map((agent) => [
          agent.id,
          fieldTruthMap([
            ["status", liveStatusMeta],
            ["last_active", liveStatusMeta],
            ["model", inventoryMeta],
            ["permissions", inventoryMeta],
            ["machine", inventoryMeta],
          ]),
        ]),
      ),
    }),
  };
}

export async function getAgentsSnapshot(): Promise<ModuleSnapshot<Agent[]>> {
  const { value, diagnostics } = await getCachedValueWithDiagnostics(CACHE_PREFIX.agents, CACHE_WINDOWS.agents, computeAgentsSnapshot);
  return withSnapshotDiagnostics(value, diagnostics, STALE_THRESHOLDS.system);
}

async function computeTasksSnapshot(): Promise<ModuleSnapshot<Task[]>> {
  const agents = readRealAgents();
  const logs = readLogFiles();
  const derivedTasks = [...deriveSessionTasks(agents), ...deriveOperationalTasks(agents, logs)];
  const fallback = derivedTasks.length === 0;
  const data = fallback ? queryMany<Task>("SELECT * FROM task ORDER BY priority ASC, updated_at DESC") : mergeTaskRows(derivedTasks);
  return {
    data,
    meta: makeTruthMeta({
      label: "Tasks",
      sourceType: fallback ? "fallback_sample" : "composite",
      path: `${path.join(OPENCLAW_DIR, "agents/*/sessions/sessions.json")} + ${OPENCLAW_LOGS_DIR} + ${DB_PATH}::task`,
      authoritative: false,
      fallback,
      updateCadence: "On request",
      updatedAt: latestTimestamp(data.map((task) => task.updated_at)),
      confidence: fallback ? "overlay" : "derived",
      status: fallback ? "fallback" : "integrated",
      note: fallback ? "No native task/session signals were available, so the dashboard task table is being used." : "Tasks are reconstructed from session ledger entries, operational logs, and dashboard overrides.",
    }),
    fieldTruth: makeSnapshotFieldTruth({
      byId: Object.fromEntries(
        data.map((task) => {
          const statusMeta = makeTruthMeta({
            label: "Task status",
            sourceType: fallback ? "dashboard_overlay" : "composite",
            path: fallback ? `${DB_PATH}::task.status` : `${path.join(OPENCLAW_DIR, "agents/*/sessions/sessions.json")} + ${OPENCLAW_LOGS_DIR} + ${DB_PATH}::task.status`,
            authoritative: false,
            fallback,
            updateCadence: "On request",
            updatedAt: task.updated_at,
            confidence: fallback ? "overlay" : "derived",
            status: fallback ? "fallback" : "integrated",
            note: "Task status is reconstructed from native signals and dashboard overrides.",
          });
          return [
            task.id,
            fieldTruthMap([
              ["status", statusMeta],
              ["assigned_agent", makeTruthMeta({ ...statusMeta, label: "Assigned agent", path: `${statusMeta.path}::assigned_agent` })],
              [
                "retry_count",
                makeTruthMeta({
                  label: "Retry count",
                  sourceType: "dashboard_overlay",
                  path: `${DB_PATH}::task.retry_count`,
                  authoritative: false,
                  fallback: false,
                  updateCadence: "Immediate on action",
                  updatedAt: task.updated_at,
                  confidence: "overlay",
                  status: "integrated",
                  note: "Retry count is tracked in the dashboard overlay whenever a rerun is requested.",
                }),
              ],
              [
                "last_error",
                makeTruthMeta({
                  label: "Last error",
                  sourceType: task.last_error && !fallback ? "log_derived" : "dashboard_overlay",
                  path: task.last_error && !fallback ? OPENCLAW_LOGS_DIR : `${DB_PATH}::task.last_error`,
                  authoritative: false,
                  fallback,
                  updateCadence: "On request",
                  updatedAt: task.updated_at,
                  confidence: task.last_error && !fallback ? "derived" : "overlay",
                  status: fallback ? "fallback" : "integrated",
                  note: "Last error is taken from native operational logs when available, otherwise from dashboard task state.",
                }),
              ],
              [
                "requires_approval",
                makeTruthMeta({
                  label: "Requires approval",
                  sourceType: "dashboard_overlay",
                  path: `${DB_PATH}::task.requires_approval + ${DB_PATH}::approval`,
                  authoritative: false,
                  fallback: false,
                  updateCadence: "Immediate on action",
                  updatedAt: task.updated_at,
                  confidence: "overlay",
                  status: "integrated",
                  note: "Approval gating is enforced by dashboard policy and tracked locally.",
                }),
              ],
            ]),
          ];
        }),
      ),
    }),
  };
}

export async function getTasksSnapshot(): Promise<ModuleSnapshot<Task[]>> {
  const { value, diagnostics } = await getCachedValueWithDiagnostics(CACHE_PREFIX.tasks, CACHE_WINDOWS.tasks, computeTasksSnapshot);
  return withSnapshotDiagnostics(value, diagnostics, STALE_THRESHOLDS.system);
}

async function computeApprovalsSnapshot(): Promise<ModuleSnapshot<Approval[]>> {
  const data = queryMany<Approval>("SELECT * FROM approval ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, created_at DESC");
  return {
    data,
    meta: makeTruthMeta({
      label: "Approvals",
      sourceType: "dashboard_overlay",
      path: `${DB_PATH}::approval`,
      authoritative: false,
      fallback: false,
      updateCadence: "Immediate on action",
      updatedAt: latestTimestamp(data.map((approval) => approval.decided_at ?? approval.created_at)),
      confidence: "overlay",
      status: "integrated",
      note: "Approvals are managed by the dashboard overlay and are not native OpenClaw approval records.",
    }),
  };
}

export async function getApprovalsSnapshot(): Promise<ModuleSnapshot<Approval[]>> {
  const { value, diagnostics } = await getCachedValueWithDiagnostics(CACHE_PREFIX.approvals, CACHE_WINDOWS.approvals, computeApprovalsSnapshot);
  return withSnapshotDiagnostics(value, diagnostics, STALE_THRESHOLDS.system);
}

async function computeSchedulesSnapshot(): Promise<ModuleSnapshot<Schedule[]>> {
  const data = readRealSchedules();
  const hasNativeCron = exists(OPENCLAW_CRON_PATH);
  const discovery = await getNativeControlDiscovery();
  const cronStatus = discovery.items.find((item) => item.id === "cron_status");
  return {
    data,
    meta: makeTruthMeta({
      label: "Scheduler",
      sourceType: hasNativeCron ? "composite" : "dashboard_overlay",
      path: `${OPENCLAW_CRON_PATH} + ${OPENCLAW_CONFIG_PATH} + ${DB_PATH}::schedule + ${cronStatus?.sourcePath ?? `${OPENCLAW_BIN} cron status --json`}`,
      authoritative: hasNativeCron,
      fallback: !hasNativeCron,
      updateCadence: "On request",
      updatedAt: latestTimestamp(data.flatMap((schedule) => [schedule.last_run, schedule.next_run])),
      confidence: hasNativeCron ? "medium" : "overlay",
      status: hasNativeCron ? "integrated" : "fallback",
      note: hasNativeCron
        ? `Cron jobs come from native OpenClaw config; runtime discovery says ${cronStatus?.note ?? "cron status is unknown"}, and run state may include dashboard overlay updates.`
        : "Native cron config was not found, so scheduler state is dashboard-managed.",
    }),
    fieldTruth: makeSnapshotFieldTruth({
      byId: Object.fromEntries(
        data.map((schedule) => {
          const capability = getActionCapability("toggle_job", { targetId: schedule.id });
          const nativeScheduleMeta = makeTruthMeta({
            label: "Scheduler state",
            sourceType: schedule.id.startsWith("heartbeat-")
              ? schedule.id === "heartbeat-main"
                ? "composite"
                : "dashboard_overlay"
              : hasNativeCron
                ? "composite"
                : "dashboard_overlay",
            path:
              schedule.id === "heartbeat-main"
                ? `${OPENCLAW_CONFIG_PATH} + ${OPENCLAW_BIN} system heartbeat last`
                : schedule.id.startsWith("heartbeat-")
                  ? `${DB_PATH}::schedule`
                  : `${OPENCLAW_CRON_PATH} + ${DB_PATH}::schedule`,
            authoritative: Boolean(hasNativeCron && !schedule.id.startsWith("heartbeat-")),
            fallback: capability?.controlMode === "overlay",
            updateCadence: "On request",
            updatedAt: latestTimestamp([schedule.last_run, schedule.next_run]),
            confidence: capability?.controlMode === "overlay" ? "overlay" : "medium",
            status: capability?.controlMode === "overlay" ? "fallback" : "integrated",
            note: "Schedule execution state can blend native cron/heartbeat state with dashboard overlays.",
          });
          return [
            schedule.id,
            fieldTruthMap([
              ["status", nativeScheduleMeta],
              ["last_run", nativeScheduleMeta],
              ["next_run", nativeScheduleMeta],
              ["fail_count", makeTruthMeta({ ...nativeScheduleMeta, label: "Schedule fail count", sourceType: "log_derived", path: `${OPENCLAW_LOGS_DIR} + ${DB_PATH}::schedule.fail_count`, authoritative: false, confidence: "derived" })],
              ["enabled", makeTruthMeta({ ...nativeScheduleMeta, label: "Schedule enabled state", path: `${nativeScheduleMeta.path}::enabled`, confidence: capability?.controlMode === "overlay" ? "overlay" : "medium" })],
            ]),
          ];
        }),
      ),
    }),
  };
}

export async function getSchedulesSnapshot(): Promise<ModuleSnapshot<Schedule[]>> {
  const { value, diagnostics } = await getCachedValueWithDiagnostics(CACHE_PREFIX.schedules, CACHE_WINDOWS.schedules, computeSchedulesSnapshot);
  return withSnapshotDiagnostics(value, diagnostics, STALE_THRESHOLDS.scheduler);
}

async function computeBaseLogsSnapshot(): Promise<ModuleSnapshot<EventLog[]>> {
  const databaseLogs = queryMany<EventLog>("SELECT * FROM event_log ORDER BY timestamp DESC LIMIT 200");
  const merged = [...databaseLogs, ...readLogFiles()]
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .filter((entry, index, items) => items.findIndex((item) => item.id === entry.id) === index);
  const hasOpenClawLogs = [
    path.join(OPENCLAW_LOGS_DIR, "gateway.log"),
    path.join(OPENCLAW_LOGS_DIR, "gateway.err.log"),
    path.join(OPENCLAW_LOGS_DIR, "config-audit.jsonl"),
  ].some((filePath) => exists(filePath));

  return {
    data: merged,
    meta: makeTruthMeta({
      label: "Logs",
      sourceType: hasOpenClawLogs ? "composite" : "fallback_sample",
      path: `${OPENCLAW_LOGS_DIR} + ${DB_PATH}::event_log + ${LOGS_DIR}`,
      authoritative: hasOpenClawLogs,
      fallback: !hasOpenClawLogs,
      updateCadence: "Near real-time",
      updatedAt: latestTimestamp(merged.map((entry) => entry.timestamp)),
      confidence: hasOpenClawLogs ? "medium" : "overlay",
      status: hasOpenClawLogs ? "integrated" : "fallback",
      note: hasOpenClawLogs ? "The console merges native OpenClaw logs with dashboard event overlays." : "Native OpenClaw log files were unavailable, so the console is showing dashboard-local logs only.",
    }),
    fieldTruth: makeSnapshotFieldTruth({
      byId: Object.fromEntries(
        merged.map((entry) => [
          entry.id,
          fieldTruthMap([
            [
              "source",
              makeTruthMeta({
                label: "Log source",
                sourceType: hasOpenClawLogs ? "composite" : "dashboard_overlay",
                path: hasOpenClawLogs ? `${OPENCLAW_LOGS_DIR} + ${DB_PATH}::event_log` : `${DB_PATH}::event_log + ${LOGS_DIR}`,
                authoritative: hasOpenClawLogs,
                fallback: !hasOpenClawLogs,
                updateCadence: "Near real-time",
                updatedAt: entry.timestamp,
                confidence: hasOpenClawLogs ? "medium" : "overlay",
                status: hasOpenClawLogs ? "integrated" : "fallback",
                note: "Log source is parsed from native files and dashboard event overlays.",
              }),
            ],
            ["severity", makeTruthMeta({ label: "Log severity", sourceType: "log_derived", path: `${OPENCLAW_LOGS_DIR} + ${DB_PATH}::event_log`, authoritative: false, fallback: !hasOpenClawLogs, updateCadence: "Near real-time", updatedAt: entry.timestamp, confidence: hasOpenClawLogs ? "medium" : "overlay", status: hasOpenClawLogs ? "integrated" : "fallback", note: "Severity is parsed from the log row payload." })],
            ["agent", makeTruthMeta({ label: "Parsed agent", sourceType: entry.agent ? "log_derived" : "dashboard_overlay", path: entry.agent ? OPENCLAW_LOGS_DIR : `${DB_PATH}::event_log.agent`, authoritative: false, fallback: !entry.agent, updateCadence: "Near real-time", updatedAt: entry.timestamp, confidence: entry.agent ? "derived" : "overlay", status: entry.agent ? "integrated" : "fallback", note: "Agent association is parsed from the log payload when available." })],
            ["task_id", makeTruthMeta({ label: "Parsed task reference", sourceType: entry.task_id ? "log_derived" : "dashboard_overlay", path: entry.task_id ? OPENCLAW_LOGS_DIR : `${DB_PATH}::event_log.task_id`, authoritative: false, fallback: !entry.task_id, updateCadence: "Near real-time", updatedAt: entry.timestamp, confidence: entry.task_id ? "derived" : "overlay", status: entry.task_id ? "integrated" : "fallback", note: "Task linkage is parsed from log content when present." })],
          ]),
        ]),
      ),
    }),
  };
}

export async function getLogsSnapshot(filters: LogFilters = {}): Promise<ModuleSnapshot<EventLog[]>> {
  const normalizedFilters = normalizeLogFilters(filters);
  const { value: baseSnapshot, diagnostics } = await getCachedValueWithDiagnostics(CACHE_PREFIX.logs, CACHE_WINDOWS.logs, computeBaseLogsSnapshot);
  const baseWithDiagnostics = withSnapshotDiagnostics(baseSnapshot, diagnostics, STALE_THRESHOLDS.logs);
  if (!hasLogFilters(normalizedFilters)) {
    return baseWithDiagnostics;
  }

  const agents = await getAgents();
  const filtered = filterLogs(baseWithDiagnostics.data, normalizedFilters, agents);
  return {
    ...baseWithDiagnostics,
    data: filtered,
    meta: {
      ...baseWithDiagnostics.meta,
      note: `${baseWithDiagnostics.meta.note ?? "Logs are cached from native and overlay sources."} Filtered in-memory for the current query.`,
    },
    fieldTruth: baseWithDiagnostics.fieldTruth
      ? {
          byId: Object.fromEntries(
            filtered
              .map((entry) => [entry.id, baseWithDiagnostics.fieldTruth?.byId?.[entry.id]])
              .filter((entry): entry is [string, FieldTruthMap] => Boolean(entry[1])),
          ),
        }
      : undefined,
  };
}

async function computeIncidentsSnapshot(): Promise<ModuleSnapshot<Incident[]>> {
  const data = readRealIncidents();
  return {
    data,
    meta: makeTruthMeta({
      label: "Incidents",
      sourceType: "log_derived",
      path: `${OPENCLAW_LOGS_DIR} + ${DB_PATH}::incident`,
      authoritative: false,
      fallback: false,
      updateCadence: "On request",
      updatedAt: latestTimestamp(data.flatMap((incident) => [incident.created_at, incident.updated_at, incident.resolved_at])),
      confidence: "derived",
      status: "integrated",
      note: "Incidents are derived from task states and gateway/log failure signals, then overlaid with workflow state, acknowledgement, and ownership in SQLite.",
    }),
    fieldTruth: makeSnapshotFieldTruth({
      byId: Object.fromEntries(
        data.map((incident) => [
          incident.id,
          fieldTruthMap([
            ["severity", makeTruthMeta({ label: "Incident severity", sourceType: "log_derived", path: OPENCLAW_LOGS_DIR, authoritative: false, fallback: false, updateCadence: "On request", updatedAt: incident.created_at, confidence: "derived", status: "integrated", note: "Incident severity is inferred from task failure and log severity patterns." })],
            ["status", makeTruthMeta({ label: "Incident status", sourceType: "dashboard_overlay", path: `${DB_PATH}::incident.status`, authoritative: false, fallback: false, updateCadence: "Immediate on action", updatedAt: incident.updated_at, confidence: "overlay", status: "integrated", note: "Incident lifecycle state is managed by the dashboard overlay workflow." })],
            ["owner", makeTruthMeta({ label: "Incident owner", sourceType: "dashboard_overlay", path: `${DB_PATH}::incident.owner`, authoritative: false, fallback: !incident.owner, updateCadence: "Immediate on action", updatedAt: incident.updated_at, confidence: "overlay", status: "integrated", note: "Incident ownership is captured in the local workflow overlay." })],
            ["acknowledged_at", makeTruthMeta({ label: "Incident acknowledgement", sourceType: "dashboard_overlay", path: `${DB_PATH}::incident.acknowledged_at`, authoritative: false, fallback: !incident.acknowledged_at, updateCadence: "Immediate on action", updatedAt: incident.acknowledged_at ?? incident.created_at, confidence: "overlay", status: "integrated", note: "Acknowledgement state is persisted in the local workflow overlay." })],
            ["related_task", makeTruthMeta({ label: "Related task", sourceType: incident.related_task ? "composite" : "log_derived", path: `${OPENCLAW_LOGS_DIR} + ${DB_PATH}::task`, authoritative: false, fallback: false, updateCadence: "On request", updatedAt: incident.created_at, confidence: incident.related_task ? "derived" : "overlay", status: "integrated", note: "Task linkage is inferred from derived task and log correlation." })],
            ["related_agent", makeTruthMeta({ label: "Related agent", sourceType: incident.related_agent ? "composite" : "log_derived", path: `${OPENCLAW_CONFIG_PATH} + ${OPENCLAW_LOGS_DIR}`, authoritative: false, fallback: false, updateCadence: "On request", updatedAt: incident.created_at, confidence: incident.related_agent ? "derived" : "overlay", status: "integrated", note: "Agent linkage is inferred from task ownership and log context." })],
            ["created_at", makeTruthMeta({ label: "Incident created time", sourceType: "log_derived", path: OPENCLAW_LOGS_DIR, authoritative: false, fallback: false, updateCadence: "On request", updatedAt: incident.created_at, confidence: "derived", status: "integrated", note: "Created time is derived from the earliest failure signal associated with the incident." })],
          ]),
        ]),
      ),
    }),
  };
}

export async function getIncidentsSnapshot(): Promise<ModuleSnapshot<Incident[]>> {
  const { value, diagnostics } = await getCachedValueWithDiagnostics(CACHE_PREFIX.incidents, CACHE_WINDOWS.incidents, computeIncidentsSnapshot);
  return withSnapshotDiagnostics(value, diagnostics, STALE_THRESHOLDS.incidents);
}

function buildIncidentRelationIndex(incidents: Incident[]) {
  const byIncidentId = new Map<string, string>();
  const byTaskId = new Map<string, string[]>();
  const byAgentId = new Map<string, string[]>();

  incidents.forEach((incident) => {
    byIncidentId.set(incident.id, incident.id);
    if (incident.related_task) {
      byTaskId.set(incident.related_task, [...(byTaskId.get(incident.related_task) ?? []), incident.id]);
    }
    if (incident.related_agent) {
      byAgentId.set(incident.related_agent, [...(byAgentId.get(incident.related_agent) ?? []), incident.id]);
    }
  });

  return { byIncidentId, byTaskId, byAgentId };
}

function getRelatedIncidentIds(
  index: ReturnType<typeof buildIncidentRelationIndex>,
  input: {
    incidentId?: string | null;
    taskId?: string | null;
    agentId?: string | null;
    targetType?: string | null;
    targetId?: string | null;
  },
) {
  const ids = new Set<string>();

  if (input.incidentId && index.byIncidentId.has(input.incidentId)) {
    ids.add(input.incidentId);
  }
  if (input.taskId) {
    (index.byTaskId.get(input.taskId) ?? []).forEach((id) => ids.add(id));
  }
  if (input.agentId) {
    (index.byAgentId.get(input.agentId) ?? []).forEach((id) => ids.add(id));
  }
  if (input.targetType === "incident" && input.targetId && index.byIncidentId.has(input.targetId)) {
    ids.add(input.targetId);
  }
  if (input.targetType === "task" && input.targetId) {
    (index.byTaskId.get(input.targetId) ?? []).forEach((id) => ids.add(id));
  }
  if (input.targetType === "agent" && input.targetId) {
    (index.byAgentId.get(input.targetId) ?? []).forEach((id) => ids.add(id));
  }

  return [...ids];
}

function workflowEventToTimelineEvent(event: IncidentWorkflowEventRow): IncidentTimelineEvent {
  return {
    id: event.id,
    incident_id: event.incident_id,
    event_type: event.event_type,
    timestamp: event.created_at,
    title: event.title,
    detail: event.detail,
    actor: event.actor,
    source: event.source,
    owner: event.owner,
    note_type: event.note_type,
    from_status: event.from_status ? normalizeIncidentStatus(event.from_status) : null,
    to_status: event.to_status ? normalizeIncidentStatus(event.to_status) : null,
    control_mode: event.control_mode ?? null,
    severity: event.severity ?? null,
    related_target_type: event.related_target_type ?? null,
    related_target_id: event.related_target_id ?? null,
  };
}

async function computeIncidentWorkflowSnapshot(): Promise<ModuleSnapshot<Record<string, IncidentWorkflowEntry>>> {
  const [incidentsSnapshot, logsSnapshot, recoveryHistorySnapshot, actionsSnapshot] = await Promise.all([
    getIncidentsSnapshot(),
    getLogsSnapshot(),
    getRecoveryHistorySnapshot(),
    getActionHistorySnapshot(),
  ]);
  const incidents = incidentsSnapshot.data;
  const relationIndex = buildIncidentRelationIndex(incidents);
  const workflowEvents = queryMany<IncidentWorkflowEventRow>(
    "SELECT * FROM incident_workflow_event ORDER BY created_at DESC LIMIT 800",
  );

  const data: Record<string, IncidentWorkflowEntry> = Object.fromEntries(
    incidents.map((incident) => [
      incident.id,
      {
        notes: [] as IncidentNote[],
        timeline: [
          {
            id: `${incident.id}:created`,
            incident_id: incident.id,
            event_type: "created",
            timestamp: incident.created_at,
            title: "Incident created",
            detail: incident.title,
            actor: null,
            source: "incident",
            owner: incident.owner,
            note_type: null,
            from_status: null,
            to_status: incident.status,
            control_mode: null,
            severity: incident.severity,
            related_target_type: "incident",
            related_target_id: incident.id,
          } as IncidentTimelineEvent,
        ] as IncidentTimelineEvent[],
        linkedActions: [],
        recoveryAttempts: [],
        relevantLogs: [],
      } satisfies IncidentWorkflowEntry,
    ]),
  ) as Record<string, IncidentWorkflowEntry>;

  workflowEvents.forEach((event) => {
    const entry = data[event.incident_id];
    if (!entry) {
      return;
    }
    entry.timeline.push(workflowEventToTimelineEvent(event));
    if (event.event_type === "note_added" && event.note_type) {
      entry.notes.push({
        id: event.id,
        incident_id: event.incident_id,
        note_type: event.note_type,
        body: event.detail,
        author: event.actor ?? "operator",
        created_at: event.created_at,
      });
    }
  });

  logsSnapshot.data.forEach((log) => {
    const relatedIds = getRelatedIncidentIds(relationIndex, {
      incidentId: log.incident_id,
      taskId: log.task_id,
      agentId: log.agent,
    });
    relatedIds.forEach((incidentId) => {
      const entry = data[incidentId];
      if (!entry) {
        return;
      }
      if (entry.relevantLogs.length < 12) {
        entry.relevantLogs.push(log);
      }
      entry.timeline.push({
        id: `log:${incidentId}:${log.id}`,
        incident_id: incidentId,
        event_type: "log",
        timestamp: log.timestamp,
        title: `${log.source} · ${log.event_type}`,
        detail: log.message,
        actor: log.agent,
        source: "logs",
        owner: null,
        note_type: null,
        from_status: null,
        to_status: null,
        control_mode: null,
        severity: log.severity,
        related_target_type: log.task_id ? "task" : log.incident_id ? "incident" : null,
        related_target_id: log.task_id ?? log.incident_id ?? null,
      });
    });
  });

  recoveryHistorySnapshot.data.forEach((recovery) => {
    const relatedIds = getRelatedIncidentIds(relationIndex, {
      targetType: recovery.target_type,
      targetId: recovery.target_id,
    });
    relatedIds.forEach((incidentId) => {
      const entry = data[incidentId];
      if (!entry) {
        return;
      }
      if (entry.recoveryAttempts.length < 12) {
        entry.recoveryAttempts.push(recovery);
      }
      entry.timeline.push({
        id: `recovery:${incidentId}:${recovery.id}`,
        incident_id: incidentId,
        event_type: "recovery",
        timestamp: recovery.timestamp,
        title: recovery.action_id.replaceAll("_", " "),
        detail: recovery.result,
        actor: recovery.actor,
        source: "recovery",
        owner: null,
        note_type: null,
        from_status: null,
        to_status: null,
        control_mode: recovery.control_mode,
        severity: null,
        related_target_type: recovery.target_type,
        related_target_id: recovery.target_id,
      });
    });
  });

  actionsSnapshot.data.forEach((action) => {
    const relatedIds = getRelatedIncidentIds(relationIndex, {
      targetType: action.target_type,
      targetId: action.target_id,
    });
    relatedIds.forEach((incidentId) => {
      const entry = data[incidentId];
      if (!entry) {
        return;
      }
      if (entry.linkedActions.length < 12) {
        entry.linkedActions.push(action);
      }
      entry.timeline.push({
        id: `action:${incidentId}:${action.id}`,
        incident_id: incidentId,
        event_type: "action",
        timestamp: action.timestamp,
        title: action.action.replaceAll("_", " "),
        detail: action.result,
        actor: action.actor,
        source: "audit",
        owner: null,
        note_type: null,
        from_status: null,
        to_status: null,
        control_mode: action.control_mode ?? null,
        severity: null,
        related_target_type: action.target_type,
        related_target_id: action.target_id,
      });
    });
  });

  Object.values(data).forEach((entry) => {
    entry.notes.sort((a, b) => b.created_at.localeCompare(a.created_at));
    entry.timeline.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    entry.timeline = entry.timeline.slice(0, 20);
  });

  return {
    data,
    meta: makeTruthMeta({
      label: "Incident workflow",
      sourceType: "composite",
      path: `${DB_PATH}::incident + ${DB_PATH}::incident_workflow_event + ${DB_PATH}::audit_log + ${DB_PATH}::recovery_history + ${OPENCLAW_LOGS_DIR}`,
      authoritative: false,
      fallback: false,
      updateCadence: "Immediate on workflow action",
      updatedAt: latestTimestamp([
        incidentsSnapshot.meta.updatedAt,
        actionsSnapshot.meta.updatedAt,
        recoveryHistorySnapshot.meta.updatedAt,
        logsSnapshot.meta.updatedAt,
        latestTimestamp(workflowEvents.map((event) => event.created_at)),
      ]),
      confidence: "derived",
      status: "integrated",
      note: "Incident workflow timelines combine incident overlay state, structured workflow events, logs, action history, and recovery attempts.",
    }),
  };
}

export async function getIncidentWorkflowSnapshot() {
  const { value, diagnostics } = await getCachedValueWithDiagnostics(
    CACHE_PREFIX.incidentWorkflow,
    CACHE_WINDOWS.incidentWorkflow,
    computeIncidentWorkflowSnapshot,
  );
  return withSnapshotDiagnostics(value, diagnostics, STALE_THRESHOLDS.incidentWorkflow);
}

export async function getIncidentWorkflow(incidentId: string) {
  const [incident, workflowSnapshot] = await Promise.all([getIncidentById(incidentId), getIncidentWorkflowSnapshot()]);
  if (!incident) {
    return null;
  }

  const workflow = workflowSnapshot.data[incidentId] ?? {
    notes: [],
    timeline: [],
    linkedActions: [],
    recoveryAttempts: [],
    relevantLogs: [],
  };

  return { incident, ...workflow, meta: workflowSnapshot.meta, diagnostics: workflowSnapshot.diagnostics };
}

export async function getIncidentTimeline(incidentId: string) {
  return (await getIncidentWorkflow(incidentId))?.timeline ?? [];
}

async function computeMemorySnapshot(): Promise<ModuleSnapshot<MemoryIndex[]>> {
  const data = listMemoryFilesRaw();
  return {
    data,
    meta: makeTruthMeta({
      label: "Memory",
      sourceType: "composite",
      path: `${path.join(OPENCLAW_DIR, "workspace*/memory")} + ${path.join(OPENCLAW_DIR, "memory/backups")} + ${MEMORY_DIR}`,
      authoritative: true,
      fallback: exists(MEMORY_DIR),
      updateCadence: "On request",
      updatedAt: latestTimestamp(data.map((file) => file.modified_at)),
      confidence: "high",
      status: "integrated",
      note: "Workspace memory and OpenClaw backups are indexed directly from the filesystem; dashboard memory remains as a fallback source.",
    }),
  };
}

export async function getMemorySnapshot(): Promise<ModuleSnapshot<MemoryIndex[]>> {
  return getCachedValue(CACHE_PREFIX.memory, CACHE_WINDOWS.memory, computeMemorySnapshot);
}

async function computeDocsSnapshot(): Promise<ModuleSnapshot<DocIndex[]>> {
  const data = listDocsRaw();
  return {
    data,
    meta: makeTruthMeta({
      label: "Docs",
      sourceType: "composite",
      path: `${OPENCLAW_DIR} + workspace roots + ${DOCS_DIR}`,
      authoritative: true,
      fallback: exists(DOCS_DIR),
      updateCadence: "On request",
      updatedAt: latestTimestamp(data.map((doc) => doc.modified_at)),
      confidence: "high",
      status: "integrated",
      note: "Documents are indexed directly from workspace and OpenClaw filesystem sources; dashboard docs remain as a fallback location.",
    }),
  };
}

export async function getDocsSnapshot(): Promise<ModuleSnapshot<DocIndex[]>> {
  return getCachedValue(CACHE_PREFIX.docs, CACHE_WINDOWS.docs, computeDocsSnapshot);
}

async function computeTeamProjection() {
  const agents = await getAgents();
  const tasks = await getTasks();
  const team = agents.map((agent) => {
    const currentTask = tasks.find((task) => task.assigned_agent === agent.id && task.status === "in_progress");
    return {
      id: `team-${agent.id}`,
      name: agent.name,
      title: agent.role,
      lead: agent.id === "main" ? null : "team-main",
      location: agent.machine,
      status: agent.status,
      focus: currentTask?.title ?? `Monitoring ${path.basename(agent.machine.split("•").at(-1)?.trim() || agent.id)}`,
    } satisfies TeamMember;
  });

  return team.length > 0 ? team : queryMany<TeamMember>("SELECT * FROM team_member ORDER BY name");
}

async function computeTeamSnapshot(): Promise<ModuleSnapshot<TeamMember[]>> {
  const data = await computeTeamProjection();
  return {
    data,
    meta: makeTruthMeta({
      label: "Team",
      sourceType: "composite",
      path: `${OPENCLAW_CONFIG_PATH} + session/task activity`,
      authoritative: false,
      fallback: false,
      updateCadence: "On request",
      updatedAt: timestamp(),
      confidence: "derived",
      status: "integrated",
      note: "The team view is a derived organizational projection over agents and current task activity.",
    }),
  };
}

export async function getTeamSnapshot(): Promise<ModuleSnapshot<TeamMember[]>> {
  return getCachedValue(CACHE_PREFIX.team, CACHE_WINDOWS.team, computeTeamSnapshot);
}

async function computeSystemSnapshot(): Promise<SystemSnapshot> {
  const state = getControlStateRecord();
  const [probesSnapshot, tasksSnapshot, approvalsSnapshot, incidentsSnapshot, logsSnapshot, agentsSnapshot, discoverySnapshot] = await Promise.all([
    getEndpointProbesSnapshot(),
    getTasksSnapshot(),
    getApprovalsSnapshot(),
    getIncidentsSnapshot(),
    getLogsSnapshot(),
    getAgentsSnapshot(),
    getNativeControlDiscoverySnapshot(),
  ]);
  const probes = probesSnapshot.data;
  const discovery = discoverySnapshot.data;
  const gatewayProbe = probes.find((entry) => entry.id === "gateway-health");
  const gatewayStatusDiscovery = discovery.items.find((item) => item.id === "gateway_status");
  const gatewayHealthDiscovery = discovery.items.find((item) => item.id === "gateway_health");
  const recentErrors = logsSnapshot.data.filter(
    (entry) => (entry.severity === "error" || entry.severity === "critical") && new Date(entry.timestamp).getTime() >= nowMs() - 24 * 60 * 60_000,
  );
  const connectedAgents = agentsSnapshot.data.filter((agent) => ["online", "idle", "degraded"].includes(agent.status)).length;
  const lastHeartbeat = agentsSnapshot.data
    .map((agent) => agent.heartbeat_at || agent.last_active)
    .sort((a, b) => b.localeCompare(a))[0] ?? null;

  const data: SystemStatus = {
    gatewayOnline: Boolean(gatewayStatusDiscovery?.available || gatewayProbe?.usable),
    gatewayRuntime: {
      serviceState: typeof gatewayStatusDiscovery?.details?.serviceState === "string" ? gatewayStatusDiscovery.details.serviceState : null,
      serviceLoaded: typeof gatewayStatusDiscovery?.details?.serviceLoaded === "boolean" ? gatewayStatusDiscovery.details.serviceLoaded : null,
      pid: typeof gatewayStatusDiscovery?.details?.pid === "number" ? gatewayStatusDiscovery.details.pid : null,
      rpcOk: typeof gatewayStatusDiscovery?.details?.rpcOk === "boolean" ? gatewayStatusDiscovery.details.rpcOk : null,
      port: typeof gatewayStatusDiscovery?.details?.port === "number" ? gatewayStatusDiscovery.details.port : null,
      portStatus: typeof gatewayStatusDiscovery?.details?.portStatus === "string" ? gatewayStatusDiscovery.details.portStatus : null,
      healthOk: typeof gatewayHealthDiscovery?.details?.ok === "boolean" ? gatewayHealthDiscovery.details.ok : gatewayProbe?.usable ?? null,
    },
    connectedAgents,
    activeTasks: tasksSnapshot.data.filter((task) => task.status === "in_progress").length,
    queuedTasks: tasksSnapshot.data.filter((task) => ["backlog", "waiting_approval", "blocked"].includes(task.status)).length,
    pendingApprovals: approvalsSnapshot.data.filter((approval) => approval.status === "pending").length,
    activeIncidents: incidentsSnapshot.data.filter((incident) => incident.status !== "resolved").length,
    errorCount24h: recentErrors.length,
    lastHeartbeat,
    readOnly: state.readOnly,
    safeMode: state.safeMode,
    systemPaused: state.systemPaused,
    failedTasks: tasksSnapshot.data.filter((task) => task.status === "failed").length,
  };

  return {
    data,
    probes,
    meta: makeTruthMeta({
      label: "System",
      sourceType: "composite",
      path: `${gatewayStatusDiscovery?.sourcePath ?? `${OPENCLAW_BIN} gateway status --json`} + http://127.0.0.1:18792/ + ${OPENCLAW_CONFIG_PATH} + ${OPENCLAW_LOGS_DIR} + ${DB_PATH}`,
      authoritative: false,
      fallback: !gatewayStatusDiscovery?.available && !gatewayProbe?.usable,
      updateCadence: "On request",
      updatedAt: latestTimestamp([
        discovery.discoveredAt,
        gatewayProbe?.updatedAt,
        tasksSnapshot.meta.updatedAt,
        approvalsSnapshot.meta.updatedAt,
        incidentsSnapshot.meta.updatedAt,
        logsSnapshot.meta.updatedAt,
        agentsSnapshot.meta.updatedAt,
      ]),
      confidence: gatewayStatusDiscovery?.available || gatewayProbe?.usable ? "medium" : "derived",
      status: gatewayStatusDiscovery?.available || gatewayProbe?.usable ? "integrated" : "fallback",
      note: gatewayStatusDiscovery?.available
        ? `Gateway runtime comes from native CLI discovery (${gatewayStatusDiscovery.note}); the remaining system counters are composed from connector snapshots.`
        : gatewayProbe?.usable
          ? "Gateway liveness comes from the native local endpoint; the remaining system counters are composed from connector snapshots."
          : "Native gateway health could not be confirmed, so system status falls back to connector-derived counters and overlays.",
    }),
    fieldTruth: makeSnapshotFieldTruth({
      global: fieldTruthMap([
        ["gatewayStatus", makeTruthMeta({
          label: "Gateway status",
          sourceType: gatewayStatusDiscovery?.available ? "gateway_api" : "local_endpoint",
          path: gatewayStatusDiscovery?.sourcePath ?? "http://127.0.0.1:18792/",
          authoritative: Boolean(gatewayStatusDiscovery?.available),
          fallback: !gatewayStatusDiscovery?.available && !gatewayProbe?.usable,
          updateCadence: "On request",
          updatedAt: gatewayStatusDiscovery?.available ? discovery.discoveredAt : gatewayProbe?.updatedAt ?? null,
          confidence: gatewayStatusDiscovery?.available ? "high" : gatewayProbe?.usable ? "high" : "medium",
          status: gatewayStatusDiscovery?.available || gatewayProbe?.usable ? "integrated" : "fallback",
          note: gatewayStatusDiscovery?.note ?? gatewayProbe?.summary ?? null,
        })],
        ["connectedAgents", agentsSnapshot.meta],
        ["activeTasks", tasksSnapshot.meta],
        ["queuedTasks", tasksSnapshot.meta],
        ["recentErrors", logsSnapshot.meta],
        ["pendingApprovals", approvalsSnapshot.meta],
        ["activeIncidents", incidentsSnapshot.meta],
        ["lastHeartbeat", agentsSnapshot.meta],
      ]),
    }),
    metrics: {
      gatewayOnline: makeTruthMeta({
        label: "Gateway",
        sourceType: gatewayStatusDiscovery?.available ? "gateway_api" : "local_endpoint",
        path: gatewayStatusDiscovery?.sourcePath ?? "http://127.0.0.1:18792/",
        authoritative: Boolean(gatewayStatusDiscovery?.available),
        fallback: !gatewayStatusDiscovery?.available && !gatewayProbe?.usable,
        updateCadence: "On request",
        updatedAt: gatewayStatusDiscovery?.available ? discovery.discoveredAt : gatewayProbe?.updatedAt ?? null,
        confidence: gatewayStatusDiscovery?.available ? "high" : gatewayProbe?.usable ? "high" : "medium",
        status: gatewayStatusDiscovery?.available || gatewayProbe?.usable ? "integrated" : "fallback",
        note: gatewayStatusDiscovery?.note ?? gatewayProbe?.summary ?? null,
      }),
      connectedAgents: agentsSnapshot.meta,
      pendingApprovals: approvalsSnapshot.meta,
      activeIncidents: incidentsSnapshot.meta,
      activeTasks: tasksSnapshot.meta,
      heartbeat: agentsSnapshot.meta,
      safeMode: makeTruthMeta({
        label: "Safe mode",
        sourceType: "dashboard_overlay",
        path: `${DB_PATH}::control_state`,
        authoritative: false,
        fallback: false,
        updateCadence: "Immediate on toggle",
        updatedAt: state.updatedAt,
        confidence: "overlay",
        status: "integrated",
        note: "This is a dashboard control overlay, not a native OpenClaw mode flag.",
      }),
      readOnly: makeTruthMeta({
        label: "Read-only",
        sourceType: "dashboard_overlay",
        path: `${DB_PATH}::control_state`,
        authoritative: false,
        fallback: false,
        updateCadence: "Immediate on toggle",
        updatedAt: state.updatedAt,
        confidence: "overlay",
        status: "integrated",
        note: "This is a dashboard control overlay, not a native OpenClaw mode flag.",
      }),
    },
  };
}

export async function getSystemSnapshot(): Promise<SystemSnapshot> {
  const { value, diagnostics } = await getCachedValueWithDiagnostics(CACHE_PREFIX.system, CACHE_WINDOWS.system, computeSystemSnapshot);
  return withSnapshotDiagnostics(value, diagnostics, STALE_THRESHOLDS.system);
}

async function computeSourceTruthRegistry(): Promise<SourceTruthModule[]> {
  const [system, agents, tasks, approvals, schedules, logs, incidents, memory, docs, team, capabilities, runbooksSnapshot, actionHistorySnapshot, recoveryHistorySnapshot, discoverySnapshot] = await Promise.all([
    getSystemSnapshot(),
    getAgentsSnapshot(),
    getTasksSnapshot(),
    getApprovalsSnapshot(),
    getSchedulesSnapshot(),
    getLogsSnapshot(),
    getIncidentsSnapshot(),
    getMemorySnapshot(),
    getDocsSnapshot(),
    getTeamSnapshot(),
    getControlCapabilities(),
    getRunbooksSnapshot(),
    getActionHistorySnapshot(),
    getRecoveryHistorySnapshot(),
    getNativeControlDiscoverySnapshot(),
  ]);
  const discovery = discoverySnapshot.data;
  const approvalsDiscovery = discovery.items.find((item) => item.id === "approvals_snapshot");
  const presenceDiscovery = discovery.items.find((item) => item.id === "system_presence");
  const cronStatusDiscovery = discovery.items.find((item) => item.id === "cron_status");

  return [
    {
      module: "system",
      meta: system.meta,
      fields: [
        { field: "gatewayOnline", meta: system.metrics.gatewayOnline },
        { field: "connectedAgents", meta: system.metrics.connectedAgents },
        ...(presenceDiscovery
          ? [
              {
                field: "system presence",
                meta: makeTruthMeta({
                  label: "System presence",
                  sourceType: "gateway_api",
                  path: presenceDiscovery.sourcePath ?? `${OPENCLAW_BIN} system presence --json`,
                  authoritative: true,
                  fallback: !presenceDiscovery.available,
                  updateCadence: "On request",
                  updatedAt: discovery.discoveredAt,
                  confidence: presenceDiscovery.available ? "high" : "medium",
                  status: presenceDiscovery.available ? "integrated" : "fallback",
                  note: presenceDiscovery.note,
                }),
              },
            ]
          : []),
        { field: "pendingApprovals", meta: system.metrics.pendingApprovals },
        { field: "activeIncidents", meta: system.metrics.activeIncidents },
        { field: "safeMode/readOnly/systemPaused", meta: system.metrics.safeMode },
      ],
    },
    {
      module: "agents",
      meta: agents.meta,
      fields: [
        {
          field: "agent inventory",
          meta: makeTruthMeta({
            label: "Agent inventory",
            sourceType: "config_file",
            path: OPENCLAW_CONFIG_PATH,
            authoritative: true,
            fallback: false,
            updateCadence: "Manual config updates",
            updatedAt: agents.meta.updatedAt,
            confidence: "high",
            status: "integrated",
            note: "Agent definitions are read from the local OpenClaw config.",
          }),
        },
        {
          field: "agent live status",
          meta: makeTruthMeta({
            label: "Agent live status",
            sourceType: "session_derived",
            path: path.join(OPENCLAW_DIR, "agents/*/sessions/sessions.json"),
            authoritative: false,
            fallback: agents.meta.fallback,
            updateCadence: "On request",
            updatedAt: agents.meta.updatedAt,
            confidence: "medium",
            status: agents.meta.status,
            note: "Status is inferred from session ledger timestamps and supporting log signals.",
          }),
        },
      ],
    },
    {
      module: "tasks",
      meta: tasks.meta,
      fields: [
        {
          field: "session tasks",
          meta: makeTruthMeta({
            label: "Session tasks",
            sourceType: "session_derived",
            path: path.join(OPENCLAW_DIR, "agents/*/sessions/sessions.json"),
            authoritative: false,
            fallback: false,
            updateCadence: "On request",
            updatedAt: tasks.meta.updatedAt,
            confidence: "derived",
            status: "integrated",
            note: "Active session entries are projected into task cards.",
          }),
        },
        {
          field: "operator tasks",
          meta: makeTruthMeta({
            label: "Operator tasks",
            sourceType: "dashboard_overlay",
            path: `${DB_PATH}::task`,
            authoritative: false,
            fallback: false,
            updateCadence: "Immediate on action",
            updatedAt: tasks.meta.updatedAt,
            confidence: "overlay",
            status: "integrated",
            note: "Dashboard-created and overridden tasks live in the local SQLite overlay.",
          }),
        },
      ],
    },
    {
      module: "scheduler",
      meta: schedules.meta,
      fields: [
        {
          field: "cron jobs",
          meta: makeTruthMeta({
            label: "Cron jobs",
            sourceType: exists(OPENCLAW_CRON_PATH) ? "config_file" : "dashboard_overlay",
            path: OPENCLAW_CRON_PATH,
            authoritative: exists(OPENCLAW_CRON_PATH),
            fallback: !exists(OPENCLAW_CRON_PATH),
            updateCadence: "Manual config updates",
            updatedAt: schedules.meta.updatedAt,
            confidence: exists(OPENCLAW_CRON_PATH) ? "high" : "overlay",
            status: exists(OPENCLAW_CRON_PATH) ? "integrated" : "fallback",
            note: "Cron definitions come from the native OpenClaw jobs file when present.",
          }),
        },
        {
          field: "schedule overrides",
          meta: makeTruthMeta({
            label: "Schedule overrides",
            sourceType: "dashboard_overlay",
            path: `${DB_PATH}::schedule`,
            authoritative: false,
            fallback: false,
            updateCadence: "Immediate on action",
            updatedAt: schedules.meta.updatedAt,
            confidence: "overlay",
            status: "integrated",
            note: "Run-now and enable/disable overlays are stored locally when native status is unavailable.",
          }),
        },
      ],
    },
    {
      module: "logs",
      meta: logs.meta,
      fields: [
        {
          field: "gateway logs",
          meta: makeTruthMeta({
            label: "Gateway logs",
            sourceType: "log_derived",
            path: `${path.join(OPENCLAW_LOGS_DIR, "gateway.log")} + ${path.join(OPENCLAW_LOGS_DIR, "gateway.err.log")}`,
            authoritative: true,
            fallback: !exists(path.join(OPENCLAW_LOGS_DIR, "gateway.log")),
            updateCadence: "Near real-time",
            updatedAt: logs.meta.updatedAt,
            confidence: exists(path.join(OPENCLAW_LOGS_DIR, "gateway.log")) ? "medium" : "overlay",
            status: exists(path.join(OPENCLAW_LOGS_DIR, "gateway.log")) ? "integrated" : "fallback",
            note: "Plain-text gateway logs are parsed into structured event rows.",
          }),
        },
        {
          field: "dashboard event log",
          meta: makeTruthMeta({
            label: "Dashboard event log",
            sourceType: "dashboard_overlay",
            path: `${DB_PATH}::event_log`,
            authoritative: false,
            fallback: false,
            updateCadence: "Immediate on action",
            updatedAt: logs.meta.updatedAt,
            confidence: "overlay",
            status: "integrated",
            note: "Operator actions are appended to the local event log overlay.",
          }),
        },
      ],
    },
    {
      module: "incidents",
      meta: incidents.meta,
      fields: [
        { field: "incident rollups", meta: incidents.meta },
        {
          field: "incident resolution state",
          meta: makeTruthMeta({
            label: "Incident resolution",
            sourceType: "dashboard_overlay",
            path: `${DB_PATH}::incident`,
            authoritative: false,
            fallback: false,
            updateCadence: "Immediate on action",
            updatedAt: incidents.meta.updatedAt,
            confidence: "overlay",
            status: "integrated",
            note: "Open/resolved flags are stored in the dashboard overlay.",
          }),
        },
      ],
    },
    {
      module: "approvals",
      meta: approvals.meta,
      fields: [
        { field: "approval queue", meta: approvals.meta },
        {
          field: "native approval policy snapshot",
          meta: makeTruthMeta({
            label: "Native approval policy snapshot",
            sourceType: approvalsDiscovery?.available ? "config_file" : "dashboard_overlay",
            path: approvalsDiscovery?.sourcePath ?? OPENCLAW_APPROVALS_PATH,
            authoritative: Boolean(approvalsDiscovery?.available),
            fallback: !approvalsDiscovery?.available,
            updateCadence: "On request",
            updatedAt: approvalsDiscovery?.available ? discovery.discoveredAt : approvals.meta.updatedAt,
            confidence: approvalsDiscovery?.available ? "high" : "overlay",
            status: approvalsDiscovery?.available ? "integrated" : "fallback",
            note: approvalsDiscovery?.note ?? "No native approval snapshot was discovered.",
          }),
        },
      ],
    },
    {
      module: "recovery",
      meta: makeTruthMeta({
        label: "Recovery",
        sourceType: "composite",
        path: `${DB_PATH}::recovery_history + connector runbook registry + ${OPENCLAW_LOGS_DIR}`,
        authoritative: false,
        fallback: false,
        updateCadence: "On request",
        updatedAt: latestTimestamp([runbooksSnapshot.meta.updatedAt, recoveryHistorySnapshot.meta.updatedAt]),
        confidence: "derived",
        status: "integrated",
        note: "Runbooks are built from connector logic, native control capability inspection, and local recovery history.",
      }),
      fields: [
        {
          field: "runbook registry",
          meta: makeTruthMeta({
            label: "Runbook registry",
            sourceType: "composite",
            path: `${OPENCLAW_LOGS_DIR} + ${DB_PATH}::incident + ${DB_PATH}::task`,
            authoritative: false,
            fallback: false,
            updateCadence: "On request",
            updatedAt: system.meta.updatedAt,
            confidence: "derived",
            status: "integrated",
            note: "Runbook triggers are evaluated from incidents, schedules, tasks, approvals, and logs.",
          }),
        },
        {
          field: "recovery history",
          meta: makeTruthMeta({
            label: "Recovery history",
            sourceType: "dashboard_overlay",
            path: `${DB_PATH}::recovery_history`,
            authoritative: false,
            fallback: false,
            updateCadence: "Immediate on action",
            updatedAt: recoveryHistorySnapshot.meta.updatedAt,
            confidence: "overlay",
            status: "integrated",
            note: "Recovery attempts are appended to the local SQLite history table.",
          }),
        },
        ...(cronStatusDiscovery
          ? [
              {
                field: "native scheduler runtime",
                meta: makeTruthMeta({
                  label: "Native scheduler runtime",
                  sourceType: "gateway_api",
                  path: cronStatusDiscovery.sourcePath ?? `${OPENCLAW_BIN} cron status --json`,
                  authoritative: true,
                  fallback: !cronStatusDiscovery.available,
                  updateCadence: "On request",
                  updatedAt: discovery.discoveredAt,
                  confidence: cronStatusDiscovery.available ? "high" : "medium",
                  status: cronStatusDiscovery.available ? "integrated" : "fallback",
                  note: cronStatusDiscovery.note,
                }),
              },
            ]
          : []),
      ],
    },
    {
      module: "actions",
      meta: makeTruthMeta({
        label: "Action History",
        sourceType: "composite",
        path: `${DB_PATH}::audit_log + native control classification`,
        authoritative: false,
        fallback: false,
        updateCadence: "Immediate on action",
        updatedAt: latestTimestamp([actionHistorySnapshot.meta.updatedAt, discovery.discoveredAt]),
        confidence: "derived",
        status: "integrated",
        note: "Action history combines audited control attempts with connector-derived native, semi-native, or overlay classification.",
      }),
      fields: [
        {
          field: "action audit log",
          meta: makeTruthMeta({
            label: "Action audit log",
            sourceType: "dashboard_overlay",
            path: `${DB_PATH}::audit_log`,
            authoritative: false,
            fallback: false,
            updateCadence: "Immediate on action",
            updatedAt: actionHistorySnapshot.meta.updatedAt,
            confidence: "overlay",
            status: "integrated",
            note: "All operator actions are stored in SQLite with control mode and result classification.",
          }),
        },
        {
          field: "control capability inspection",
          meta: makeTruthMeta({
            label: "Control capability inspection",
            sourceType: "composite",
            path: capabilities.map((capability) => capability.sourcePath).filter(Boolean).join(" + "),
            authoritative: false,
            fallback: false,
            updateCadence: "On request",
            updatedAt: latestTimestamp(capabilities.map((capability) => capability.verifiedAt)),
            confidence: "derived",
            status: "integrated",
            note: "Native, semi-native, and overlay classifications are derived from local CLI, endpoint, and file capabilities.",
          }),
        },
      ],
    },
    {
      module: "memory",
      meta: memory.meta,
      fields: [{ field: "memory files", meta: memory.meta }],
    },
    {
      module: "docs",
      meta: docs.meta,
      fields: [{ field: "document files", meta: docs.meta }],
    },
    {
      module: "team",
      meta: team.meta,
      fields: [{ field: "team projection", meta: team.meta }],
    },
  ];
}

async function computeSourceTruthRegistrySnapshot(): Promise<ModuleSnapshot<SourceTruthModule[]>> {
  const data = await computeSourceTruthRegistry();
  return {
    data,
    meta: makeTruthMeta({
      label: "Source Truth",
      sourceType: "composite",
      path: "connector truth registry",
      authoritative: false,
      fallback: data.length === 0,
      updateCadence: "On request",
      updatedAt: latestTimestamp(data.map((entry) => entry.meta.updatedAt)),
      confidence: "derived",
      status: data.length > 0 ? "integrated" : "fallback",
      note: "Source Truth is a connector-generated registry over all module provenance, freshness, and capability evidence.",
    }),
  };
}

export async function getSourceTruthRegistrySnapshot(): Promise<ModuleSnapshot<SourceTruthModule[]>> {
  const { value, diagnostics } = await getCachedValueWithDiagnostics(
    CACHE_PREFIX.sourceTruth,
    CACHE_WINDOWS.sourceTruth,
    computeSourceTruthRegistrySnapshot,
  );
  return withSnapshotDiagnostics(value, diagnostics, STALE_THRESHOLDS.sourceTruth);
}

export async function getSourceTruthRegistry(): Promise<SourceTruthModule[]> {
  return (await getSourceTruthRegistrySnapshot()).data;
}

export async function getCacheDiagnostics() {
  const [system, sourceTruth, runbooks, actions, recoveryHistory, logs, incidents, incidentWorkflow, schedules, probes, discovery] = await Promise.all([
    getSystemSnapshot(),
    getSourceTruthRegistrySnapshot(),
    getRunbooksSnapshot(),
    getActionHistorySnapshot(),
    getRecoveryHistorySnapshot(),
    getLogsSnapshot(),
    getIncidentsSnapshot(),
    getIncidentWorkflowSnapshot(),
    getSchedulesSnapshot(),
    getEndpointProbesSnapshot(),
    getNativeControlDiscoverySnapshot(),
  ]);

  return [
    { key: "system", label: "System", diagnostics: system.diagnostics ?? null, updatedAt: system.meta.updatedAt, sourcePath: system.meta.path },
    { key: "source-truth", label: "Source Truth", diagnostics: sourceTruth.diagnostics ?? null, updatedAt: sourceTruth.meta.updatedAt, sourcePath: sourceTruth.meta.path },
    { key: "recovery", label: "Recovery", diagnostics: runbooks.diagnostics ?? null, updatedAt: runbooks.meta.updatedAt, sourcePath: runbooks.meta.path },
    { key: "actions", label: "Actions", diagnostics: actions.diagnostics ?? null, updatedAt: actions.meta.updatedAt, sourcePath: actions.meta.path },
    { key: "recovery-history", label: "Recovery History", diagnostics: recoveryHistory.diagnostics ?? null, updatedAt: recoveryHistory.meta.updatedAt, sourcePath: recoveryHistory.meta.path },
    { key: "logs", label: "Logs", diagnostics: logs.diagnostics ?? null, updatedAt: logs.meta.updatedAt, sourcePath: logs.meta.path },
    { key: "incidents", label: "Incidents", diagnostics: incidents.diagnostics ?? null, updatedAt: incidents.meta.updatedAt, sourcePath: incidents.meta.path },
    {
      key: "incident-workflow",
      label: "Incident workflow",
      diagnostics: incidentWorkflow.diagnostics ?? null,
      updatedAt: incidentWorkflow.meta.updatedAt,
      sourcePath: incidentWorkflow.meta.path,
    },
    { key: "scheduler", label: "Scheduler", diagnostics: schedules.diagnostics ?? null, updatedAt: schedules.meta.updatedAt, sourcePath: schedules.meta.path },
    { key: "endpoint-probes", label: "Endpoint probes", diagnostics: probes.diagnostics ?? null, updatedAt: probes.meta.updatedAt, sourcePath: probes.meta.path },
    { key: "native-discovery", label: "Native discovery", diagnostics: discovery.diagnostics ?? null, updatedAt: discovery.meta.updatedAt, sourcePath: discovery.meta.path },
  ];
}

export async function getPerformanceDiagnostics() {
  const cache = await getCacheDiagnostics();
  return {
    generatedAt: timestamp(),
    optimizedScopes: [
      "logs parsing now reuses file-level parse cache until mtime/size changes",
      "incident workflow now builds once per refresh window and is reused by /incidents and incident export",
      "incident refresh invalidates only incident-adjacent caches instead of forcing unrelated pages to recompute",
    ],
    pages: ["system", "source-truth", "recovery", "actions", "logs", "scheduler", "incidents", "incident export"],
    remainingExpensiveScopes: [
      "native OpenClaw CLI discovery still depends on external command latency",
      "cold source-truth refresh remains the heaviest multi-snapshot path",
    ],
    cacheHints: cache
      .filter(
        (entry) =>
          entry.diagnostics?.cache.backgroundRefresh || entry.diagnostics?.cache.deliveryState === "stale-while-revalidate",
      )
      .map((entry) => ({
        key: entry.key,
        deliveryState: entry.diagnostics?.cache.deliveryState ?? null,
        backgroundRefresh: entry.diagnostics?.cache.backgroundRefresh ?? false,
      })),
  };
}

export async function refreshSnapshot(scope: string) {
  if (scope === "system") {
    invalidateCachedKeys([
      CACHE_PREFIX.endpointProbes,
      CACHE_PREFIX.nativeDiscovery,
      CACHE_PREFIX.agents,
      CACHE_PREFIX.tasks,
      CACHE_PREFIX.approvals,
      CACHE_PREFIX.logs,
      CACHE_PREFIX.incidents,
      CACHE_PREFIX.system,
    ]);
    return getSystemSnapshot();
  }

  if (scope === "source-truth") {
    invalidateCachedKeys([
      CACHE_PREFIX.endpointProbes,
      CACHE_PREFIX.nativeDiscovery,
      CACHE_PREFIX.agents,
      CACHE_PREFIX.tasks,
      CACHE_PREFIX.approvals,
      CACHE_PREFIX.schedules,
      CACHE_PREFIX.logs,
      CACHE_PREFIX.incidents,
      CACHE_PREFIX.memory,
      CACHE_PREFIX.docs,
      CACHE_PREFIX.team,
      CACHE_PREFIX.runbooks,
      CACHE_PREFIX.actionHistory,
      CACHE_PREFIX.recoveryHistory,
      CACHE_PREFIX.system,
      CACHE_PREFIX.sourceTruth,
    ]);
    return getSourceTruthRegistrySnapshot();
  }

  if (scope === "recovery") {
    invalidateCachedKeys([
      CACHE_PREFIX.agents,
      CACHE_PREFIX.tasks,
      CACHE_PREFIX.approvals,
      CACHE_PREFIX.schedules,
      CACHE_PREFIX.logs,
      CACHE_PREFIX.incidents,
      CACHE_PREFIX.system,
      CACHE_PREFIX.runbooks,
      CACHE_PREFIX.recoveryHistory,
    ]);
    return getRunbooksSnapshot();
  }

  if (scope === "incidents") {
    invalidateCachedKeys([
      CACHE_PREFIX.incidents,
      CACHE_PREFIX.incidentWorkflow,
      CACHE_PREFIX.actionHistory,
      CACHE_PREFIX.recoveryHistory,
      CACHE_PREFIX.logs,
    ]);
    return getIncidentsSnapshot();
  }

  if (scope === "actions") {
    invalidateCachedKeys([CACHE_PREFIX.actionHistory]);
    return getActionHistorySnapshot();
  }

  if (scope === "logs") {
    invalidateCachedKeys([CACHE_PREFIX.logs]);
    return getLogsSnapshot();
  }

  if (scope === "scheduler") {
    invalidateCachedKeys([CACHE_PREFIX.nativeDiscovery, CACHE_PREFIX.schedules]);
    return getSchedulesSnapshot();
  }

  throw new Error("Unsupported refresh scope.");
}

export async function getSystemStatus(): Promise<SystemStatus> {
  return (await getSystemSnapshot()).data;
}

export async function getControlState() {
  return getControlStateRecord();
}

export async function setControlState(partial: Partial<ControlState>) {
  const current = getControlStateRecord();
  const updatedAt = timestamp();
  database()
    .prepare(
      "UPDATE control_state SET read_only = ?, safe_mode = ?, system_paused = ?, gateway_online = ?, updated_at = ? WHERE id = 1",
    )
    .run(
      (partial.readOnly ?? current.readOnly) ? 1 : 0,
      (partial.safeMode ?? current.safeMode) ? 1 : 0,
      (partial.systemPaused ?? current.systemPaused) ? 1 : 0,
      (partial.gatewayOnline ?? current.gatewayOnline) ? 1 : 0,
      updatedAt,
    );
  invalidateOperationalSnapshots([CACHE_PREFIX.system, CACHE_PREFIX.agents]);
  writeAudit({
    actor: "operator",
    action: "set_control_state",
    targetType: "control_state",
    targetId: "1",
    result: JSON.stringify(partial),
    status: "completed",
    controlMode: "overlay",
    sourcePath: `${DB_PATH}::control_state`,
  });
  return getControlStateRecord();
}

export async function getAgents() {
  return (await getAgentsSnapshot()).data.sort((a, b) => {
    const order = { degraded: 0, online: 1, idle: 2, paused: 3, offline: 4 } as const;
    const diff = order[a.status] - order[b.status];
    return diff !== 0 ? diff : a.name.localeCompare(b.name);
  });
}

export async function getAgentById(id: string) {
  return (await getAgents()).find((agent) => agent.id === id) ?? null;
}

export async function pingAgent(id: string) {
  const current = await getAgentById(id);
  if (!current) {
    throw new Error("Agent not found");
  }
  const capability = getActionCapability("ping_agent", { targetId: id }) ?? {
    controlMode: "overlay" as const,
    sourcePath: `${DB_PATH}::agent`,
    blockingReason: null,
  };
  return runAuditedAction(
    {
      action: "ping_agent",
      targetType: "agent",
      targetId: id,
      risk: "low",
      controlMode: capability.controlMode,
      sourcePath: capability.sourcePath,
      targetLabel: current.name,
    },
    async () => {
      if (id === "main" && capability.controlMode !== "overlay") {
        runOpenClaw(["system", "event", "--text", `Operator ping requested for ${current.name}`, "--mode", "now", "--json"]);
      }
      const updated: Agent = {
        ...current,
        status: "online",
        last_active: timestamp(),
        heartbeat_at: timestamp(),
      };
      upsertAgentRecord(updated);
      writeEvent("agents", "info", "ping_agent", `Recorded operator ping for ${current.name}.`, current.name);
      return {
        data: updated,
        message:
          id === "main" && capability.controlMode !== "overlay"
            ? `Semi-native ping queued for ${current.name} through the OpenClaw heartbeat event bus.`
            : `Dashboard overlay recorded a ping for ${current.name}.`,
        sourcePath: capability.sourcePath,
        targetLabel: current.name,
        details: capability.blockingReason ?? null,
      };
    },
  );
}

export async function pauseAgent(id: string) {
  const current = await getAgentById(id);
  if (!current) {
    throw new Error("Agent not found");
  }
  const capability = getActionCapability("pause_agent", { targetId: id }) ?? {
    controlMode: "overlay" as const,
    sourcePath: `${DB_PATH}::agent`,
    blockingReason: null,
  };
  return runAuditedAction(
    {
      action: "pause_agent",
      targetType: "agent",
      targetId: id,
      risk: "medium",
      controlMode: capability.controlMode,
      sourcePath: capability.sourcePath,
      targetLabel: current.name,
    },
    async () => {
      const updated: Agent = {
        ...current,
        status: "paused",
        last_active: timestamp(),
      };
      upsertAgentRecord(updated);
      writeEvent("agents", "warning", "pause_agent", `${current.name} paused via dashboard override.`, current.name);
      return {
        data: updated,
        message: `${current.name} was marked paused in the dashboard overlay.`,
        sourcePath: capability.sourcePath,
        blockingReason: capability.blockingReason,
        targetLabel: current.name,
      };
    },
  );
}

export async function getTasks() {
  return (await getTasksSnapshot()).data;
}

export async function getTaskById(id: string) {
  return (await getTasks()).find((task) => task.id === id) ?? null;
}

export async function createTask(input: {
  title: string;
  description: string;
  assignedAgent?: string;
  priority: number;
  riskLevel: RiskLevel;
  projectId?: string;
}) {
  return runAuditedAction(
    {
      action: "create_task",
      targetType: "task",
      targetId: "pending",
      risk: "low",
      controlMode: "overlay",
      sourcePath: `${DB_PATH}::task`,
    },
    async () => {
      const createdAt = timestamp();
      const requiresApproval = input.riskLevel === "high" || input.riskLevel === "critical";
      const taskId = uid("task");
      const status: TaskStatus = requiresApproval ? "waiting_approval" : "backlog";

      upsertTaskRecord({
        id: taskId,
        title: input.title,
        description: input.description,
        created_by: "operator",
        assigned_agent: input.assignedAgent ?? null,
        status,
        priority: input.priority,
        risk_level: input.riskLevel,
        requires_approval: requiresApproval ? 1 : 0,
        retry_count: 0,
        last_error: null,
        created_at: createdAt,
        updated_at: createdAt,
        project_id: input.projectId ?? null,
      });

      writeEvent("tasks", "info", "task_created", `Task ${input.title} created.`, input.assignedAgent ?? null, taskId);

      if (requiresApproval) {
        database()
          .prepare(
            "INSERT INTO approval (id, task_id, agent, action_type, risk_level, reason, preview, status, created_at, decided_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, NULL)",
          )
          .run(
            uid("approval"),
            taskId,
            input.assignedAgent ?? "Unassigned",
            "execute_task",
            input.riskLevel,
            "High-risk dashboard task requires operator approval before execution.",
            `${input.title}: ${input.description}`,
            createdAt,
          );
        writeEvent("approvals", "warning", "approval_required", `Approval required for ${input.title}.`, input.assignedAgent ?? null, taskId);
      }

      return {
        data: await getTaskById(taskId),
        message: requiresApproval ? `Task ${input.title} created and gated behind approval.` : `Task ${input.title} created in the dashboard overlay.`,
        sourcePath: `${DB_PATH}::task`,
        targetLabel: input.title,
      };
    },
  );
}

export async function updateTaskStatus(taskId: string, status: TaskStatus) {
  return runAuditedAction(
    {
      action: "update_task_status",
      targetType: "task",
      targetId: taskId,
      risk: status === "failed" ? "high" : "medium",
      controlMode: "overlay",
      sourcePath: `${DB_PATH}::task`,
    },
    async () => {
      const task = ensureTaskRecord(taskId);
      if (!task) {
        throw new Error("Task not found");
      }
      assertTaskExecutionApproval(task, "status", status);
      updateTaskAndLog(taskId, status);
      return {
        data: await getTaskById(taskId),
        message: `Task moved to ${status}.`,
        sourcePath: `${DB_PATH}::task`,
        targetLabel: task.title,
      };
    },
  );
}

export async function assignTask(taskId: string, agentId: string) {
  return runAuditedAction(
    {
      action: "assign_task",
      targetType: "task",
      targetId: taskId,
      risk: "low",
      controlMode: "overlay",
      sourcePath: `${DB_PATH}::task`,
    },
    async () => {
      const current = ensureTaskRecord(taskId);
      if (!current) {
        throw new Error("Task not found");
      }
      const assignedAgent = agentId || null;
      database().prepare("UPDATE task SET assigned_agent = ?, updated_at = ? WHERE id = ?").run(assignedAgent, timestamp(), taskId);
      writeEvent("tasks", "info", "assign_task", `Task assigned to ${assignedAgent ?? "unassigned"}.`, assignedAgent, taskId);
      return {
        data: await getTaskById(taskId),
        message: `Task assignment updated to ${assignedAgent ?? "unassigned"}.`,
        sourcePath: `${DB_PATH}::task`,
        targetLabel: current.title,
      };
    },
  );
}

export async function rerunTask(taskId: string) {
  const capability = getActionCapability("rerun_task", { targetId: taskId }) ?? {
    controlMode: "overlay" as const,
    sourcePath: `${DB_PATH}::task`,
    blockingReason: null,
  };
  return runAuditedAction(
    {
      action: "rerun_task",
      targetType: "task",
      targetId: taskId,
      risk: "medium",
      controlMode: capability.controlMode,
      sourcePath: capability.sourcePath,
    },
    async () => {
      const task = ensureTaskRecord(taskId);
      if (!task) {
        throw new Error("Task not found");
      }
      assertTaskExecutionApproval(task, "rerun");
      database()
        .prepare("UPDATE task SET status = 'in_progress', retry_count = retry_count + 1, last_error = NULL, updated_at = ? WHERE id = ?")
        .run(timestamp(), taskId);
      writeEvent("tasks", "warning", "rerun_task", "Operator reran task.", null, taskId);
      return {
        data: await getTaskById(taskId),
        message: "Task rerun recorded in the dashboard overlay.",
        sourcePath: capability.sourcePath,
        blockingReason: capability.blockingReason,
        targetLabel: task.title,
      };
    },
  );
}

export async function killTask(taskId: string) {
  const capability = getActionCapability("kill_task", { targetId: taskId }) ?? {
    controlMode: "overlay" as const,
    sourcePath: `${DB_PATH}::task`,
    blockingReason: null,
  };
  return runAuditedAction(
    {
      action: "kill_task",
      targetType: "task",
      targetId: taskId,
      risk: "high",
      controlMode: capability.controlMode,
      sourcePath: capability.sourcePath,
    },
    async () => {
      const task = ensureTaskRecord(taskId);
      if (!task) {
        throw new Error("Task not found");
      }
      database()
        .prepare("UPDATE task SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?")
        .run("Killed by operator", timestamp(), taskId);
      writeEvent("tasks", "critical", "kill_task", "Task killed by operator.", null, taskId);
      return {
        data: await getTaskById(taskId),
        message: "Task marked failed in the dashboard overlay.",
        sourcePath: capability.sourcePath,
        blockingReason: capability.blockingReason,
        targetLabel: task.title,
      };
    },
  );
}

export async function getApprovals() {
  return (await getApprovalsSnapshot()).data;
}

export async function getApprovalById(id: string) {
  return queryOne<Approval>("SELECT * FROM approval WHERE id = ?", [id]) ?? null;
}

export async function approveRequest(id: string) {
  const approval = await getApprovalById(id);
  if (!approval) {
    throw new Error("Approval not found");
  }

  return runAuditedAction(
    {
      action: "approve_request",
      targetType: "approval",
      targetId: id,
      risk: "medium",
      controlMode: "overlay",
      sourcePath: `${DB_PATH}::approval`,
      targetLabel: approval.action_type,
    },
    async () => {
      if (approval.status !== "pending") {
        throw new Error("Approval is no longer pending.");
      }
      database().prepare("UPDATE approval SET status = 'approved', decided_at = ? WHERE id = ?").run(timestamp(), id);
      if (approval.task_id) {
        updateTaskAndLog(approval.task_id, "in_progress", "operator", "Task released after approval.");
      }
      writeEvent("approvals", "info", "approval_granted", `Approval ${id} approved.`, approval.agent, approval.task_id);
      return {
        data: await getApprovalById(id),
        message: `Approval ${id} was approved.`,
        sourcePath: `${DB_PATH}::approval`,
        status: "approved",
        targetLabel: approval.action_type,
      };
    },
  );
}

export async function rejectRequest(id: string) {
  const approval = await getApprovalById(id);
  if (!approval) {
    throw new Error("Approval not found");
  }

  return runAuditedAction(
    {
      action: "reject_request",
      targetType: "approval",
      targetId: id,
      risk: "low",
      controlMode: "overlay",
      sourcePath: `${DB_PATH}::approval`,
      targetLabel: approval.action_type,
    },
    async () => {
      if (approval.status !== "pending") {
        throw new Error("Approval is no longer pending.");
      }
      database().prepare("UPDATE approval SET status = 'rejected', decided_at = ? WHERE id = ?").run(timestamp(), id);
      if (approval.task_id) {
        ensureTaskRecord(approval.task_id);
        database().prepare("UPDATE task SET status = 'blocked', updated_at = ? WHERE id = ?").run(timestamp(), approval.task_id);
      }
      writeEvent("approvals", "warning", "approval_rejected", `Approval ${id} rejected.`, approval.agent, approval.task_id);
      return {
        data: await getApprovalById(id),
        message: `Approval ${id} was rejected.`,
        sourcePath: `${DB_PATH}::approval`,
        status: "rejected",
        targetLabel: approval.action_type,
      };
    },
  );
}

export async function getSchedules() {
  return (await getSchedulesSnapshot()).data;
}

export async function getScheduleById(id: string) {
  return (await getSchedules()).find((schedule) => schedule.id === id) ?? null;
}

export async function runJobNow(jobId: string) {
  const schedule = await getScheduleById(jobId);
  if (!schedule) {
    throw new Error("Schedule not found");
  }
  const capability = getActionCapability("run_job_now", { targetId: jobId }) ?? {
    controlMode: "overlay" as const,
    sourcePath: `${DB_PATH}::schedule`,
    blockingReason: null,
  };

  return runAuditedAction(
    {
      action: "run_job_now",
      targetType: "schedule",
      targetId: jobId,
      risk: "medium",
      controlMode: capability.controlMode,
      sourcePath: capability.sourcePath,
      targetLabel: schedule.name,
    },
    async () => {
      if (jobId.startsWith("heartbeat-main")) {
        runOpenClaw(["system", "event", "--text", `Heartbeat check requested for ${schedule.agent}`, "--mode", "now", "--json"]);
      } else if (jobId === "runtime-health-monitor") {
        runOpenClaw(["health", "--json"]);
      } else if (capability.controlMode !== "overlay") {
        runOpenClaw(["cron", "run", jobId]);
      }

      const intervalMs =
        schedule.schedule_type === "interval" && schedule.schedule.startsWith("Every ")
          ? parseIntervalMs(schedule.schedule.replace(/^Every\s+/i, ""))
          : null;
      const updated: Schedule = {
        ...schedule,
        last_run: timestamp(),
        next_run: intervalMs ? new Date(Date.now() + intervalMs).toISOString() : schedule.next_run,
        last_error: null,
      };
      upsertScheduleRecord(updated);
      writeEvent("scheduler", "info", "run_job_now", `Schedule ${jobId} triggered manually.`);
      return {
        data: await getScheduleById(jobId),
        message:
          capability.controlMode === "native"
            ? `Native OpenClaw cron job ${jobId} was triggered.`
            : capability.controlMode === "semi-native"
              ? `Semi-native scheduler check for ${schedule.name} was triggered through OpenClaw system controls.`
              : `Schedule ${jobId} run recorded in the dashboard overlay.`,
        sourcePath: capability.sourcePath,
        blockingReason: capability.blockingReason,
        targetLabel: schedule.name,
      };
    },
  );
}

export async function toggleJob(jobId: string, enabled: boolean) {
  const schedule = await getScheduleById(jobId);
  if (!schedule) {
    throw new Error("Schedule not found");
  }
  const capability = getActionCapability("toggle_job", { targetId: jobId }) ?? {
    controlMode: "overlay" as const,
    sourcePath: `${DB_PATH}::schedule`,
    blockingReason: null,
  };

  return runAuditedAction(
    {
      action: "toggle_job",
      targetType: "schedule",
      targetId: jobId,
      risk: "low",
      controlMode: capability.controlMode,
      sourcePath: capability.sourcePath,
      targetLabel: schedule.name,
    },
    async () => {
      if (jobId.startsWith("heartbeat-main") && capability.controlMode === "semi-native") {
        runOpenClaw(["system", "heartbeat", enabled ? "enable" : "disable"]);
      } else if (capability.controlMode === "native") {
        runOpenClaw(["cron", enabled ? "enable" : "disable", jobId]);
      }

      upsertScheduleRecord({ ...schedule, enabled: enabled ? 1 : 0 });
      writeEvent("scheduler", enabled ? "info" : "warning", "toggle_job", `Schedule ${jobId} ${enabled ? "enabled" : "disabled"}.`);
      return {
        data: await getScheduleById(jobId),
        message:
          capability.controlMode === "native"
            ? `Native OpenClaw cron job ${jobId} was ${enabled ? "enabled" : "disabled"}.`
            : capability.controlMode === "semi-native"
              ? `Semi-native heartbeat control set ${schedule.name} to ${enabled ? "enabled" : "disabled"}.`
              : `Schedule ${jobId} was ${enabled ? "enabled" : "disabled"} in the dashboard overlay.`,
        sourcePath: capability.sourcePath,
        blockingReason: capability.blockingReason,
        targetLabel: schedule.name,
      };
    },
  );
}

export async function getLogs(filters: LogFilters = {}) {
  return (await getLogsSnapshot(filters)).data;
}

export async function exportLogs(filters: LogFilters = {}) {
  const logs = await getLogs(filters);
  const header = ["timestamp", "source", "agent", "severity", "event_type", "message", "task_id", "incident_id"];
  const rows = logs.map((entry) =>
    [entry.timestamp, entry.source, entry.agent ?? "", entry.severity, entry.event_type, entry.message, entry.task_id ?? "", entry.incident_id ?? ""]
      .map((value) => `"${String(value).replaceAll('"', '""')}"`)
      .join(","),
  );
  return [header.join(","), ...rows].join("\n");
}

export async function getMemoryFiles() {
  return (await getMemorySnapshot()).data;
}

export async function readMemoryFile(filePath: string): Promise<FilePreview> {
  const entry = findMemoryEntry(filePath);
  if (!entry) {
    throw new Error("Memory file not found");
  }
  const content = readFileCandidates(entry.absolutePath);
  return {
    path: entry.displayPath,
    title: entry.title,
    content,
    html: await renderPreview(entry.displayPath, content),
    meta: { kind: entry.kind, modified: entry.modifiedAt, size: entry.size, words: entry.wordCount },
  };
}

export async function getDocs() {
  return (await getDocsSnapshot()).data;
}

export async function readDoc(filePath: string): Promise<FilePreview> {
  const entry = findDocEntry(filePath);
  if (!entry) {
    throw new Error("Document not found");
  }
  const content = readFileCandidates(entry.absolutePath);
  return {
    path: entry.displayPath,
    title: entry.title,
    content,
    html: await renderPreview(entry.displayPath, content),
    meta: { fileType: entry.fileType, tags: entry.tags.join(", "), modified: entry.modifiedAt, size: entry.size, words: entry.wordCount },
  };
}

export async function getProjects() {
  const agents = await getAgents();
  const tasks = await getTasks();
  const projects = agents.map((agent) => {
    const agentTasks = tasks.filter((task) => task.assigned_agent === agent.id);
    const doneCount = agentTasks.filter((task) => task.status === "done").length;
    const progress = agentTasks.length > 0 ? Math.round((doneCount / agentTasks.length) * 100) : 0;
    const lastUpdated = agentTasks.map((task) => task.updated_at).sort((a, b) => b.localeCompare(a))[0] ?? agent.last_active;
    const status = agentTasks.some((task) => task.status === "failed" || task.status === "blocked") ? "attention" : agentTasks.some((task) => task.status === "in_progress") ? "active" : "stable";
    return {
      id: `project-${agent.id}`,
      name: `${agent.name} workspace`,
      description: `Derived from ${agent.name}'s local OpenClaw workspace and recent task/session activity.`,
      owner_agent: agent.name,
      priority: agent.status === "online" ? 1 : 2,
      progress,
      status,
      last_updated: lastUpdated,
    } satisfies Project;
  });

  return projects.length > 0 ? projects : queryMany<Project>("SELECT * FROM project ORDER BY priority ASC, last_updated DESC");
}

export async function getProjectById(id: string) {
  return (await getProjects()).find((project) => project.id === id) ?? null;
}

export async function getProjectTasks(projectId: string) {
  return (await getTasks()).filter((task) => task.project_id === projectId || `project-${task.assigned_agent}` === projectId);
}

export async function getTeam() {
  return (await getTeamSnapshot()).data;
}

export async function getIncidents() {
  return (await getIncidentsSnapshot()).data;
}

export async function getIncidentById(id: string) {
  return (await getIncidents()).find((incident) => incident.id === id) ?? null;
}

async function persistIncidentMutation(
  id: string,
  options: {
    action: string;
    actor?: string;
    title: string;
    detail: string;
    eventType: IncidentTimelineEventType;
    apply: (incident: Incident, now: string) => Incident;
  },
) {
  return runAuditedAction(
    {
      action: options.action,
      targetType: "incident",
      targetId: id,
      risk: "low",
      controlMode: "overlay",
      sourcePath: `${DB_PATH}::incident`,
    },
    async () => {
      const current = ensureIncidentRecord(id);
      if (!current) {
        throw new Error("Incident not found");
      }
      const now = timestamp();
      const updated = normalizeIncidentRecord(options.apply(current, now));
      upsertIncidentRecord(updated);
      writeIncidentWorkflowEvent({
        incident_id: id,
        event_type: options.eventType,
        actor: options.actor ?? "operator",
        title: options.title,
        detail: options.detail,
        owner: updated.owner,
        note_type: null,
        from_status: current.status,
        to_status: updated.status,
        control_mode: "overlay",
        source: "incident_workflow",
        severity: null,
        related_target_type: "incident",
        related_target_id: id,
        createdAt: now,
      });
      writeEvent("incidents", "info", options.action, options.detail, undefined, updated.related_task, id);
      return {
        data: updated,
        message: options.detail,
        sourcePath: `${DB_PATH}::incident`,
        targetLabel: current.title,
      };
    },
  );
}

export async function acknowledgeIncident(id: string, actor = "operator") {
  return persistIncidentMutation(id, {
    action: "acknowledge_incident",
    actor,
    title: "Incident acknowledged",
    detail: `Incident ${id} acknowledged by ${actor}.`,
    eventType: "acknowledged",
    apply: (incident, now) => ({
      ...incident,
      status: incident.status === "resolved" ? "resolved" : incident.status === "mitigated" ? "mitigated" : "acknowledged",
      acknowledged_at: incident.acknowledged_at ?? now,
      acknowledged_by: incident.acknowledged_by ?? actor,
      updated_at: now,
    }),
  });
}

export async function updateIncidentOwner(id: string, owner: string, actor = "operator") {
  const normalizedOwner = owner.trim();
  if (!normalizedOwner) {
    throw new Error("Owner is required.");
  }
  return persistIncidentMutation(id, {
    action: "set_incident_owner",
    actor,
    title: "Incident owner updated",
    detail: `Incident ${id} owner set to ${normalizedOwner}.`,
    eventType: "owner_changed",
    apply: (incident, now) => ({
      ...incident,
      owner: normalizedOwner,
      updated_at: now,
    }),
  });
}

export async function addIncidentNote(
  id: string,
  input: { note: string; noteType?: IncidentNoteType; actor?: string },
) {
  const body = input.note.trim();
  if (!body) {
    throw new Error("Note is required.");
  }

  return runAuditedAction(
    {
      action: "add_incident_note",
      targetType: "incident",
      targetId: id,
      risk: "low",
      controlMode: "overlay",
      sourcePath: `${DB_PATH}::incident_workflow_event`,
    },
    async () => {
      const incident = ensureIncidentRecord(id);
      if (!incident) {
        throw new Error("Incident not found");
      }
      const now = timestamp();
      const updated = normalizeIncidentRecord({ ...incident, updated_at: now });
      upsertIncidentRecord(updated);
      writeIncidentWorkflowEvent({
        incident_id: id,
        event_type: "note_added",
        actor: input.actor ?? "operator",
        title: "Incident note added",
        detail: body,
        owner: incident.owner,
        note_type: input.noteType ?? "observation",
        from_status: incident.status,
        to_status: incident.status,
        control_mode: "overlay",
        source: "incident_notes",
        severity: null,
        related_target_type: "incident",
        related_target_id: id,
        createdAt: now,
      });
      writeEvent("incidents", "info", "add_incident_note", `Incident ${id} note added.`, undefined, incident.related_task, id);
      const workflow = await getIncidentWorkflow(id);
      return {
        data: workflow,
        message: `Incident ${id} note saved.`,
        sourcePath: `${DB_PATH}::incident_workflow_event`,
        targetLabel: incident.title,
      };
    },
  );
}

export async function updateIncidentStatus(id: string, status: Incident["status"], actor = "operator") {
  const nextStatus = normalizeIncidentStatus(status);
  return persistIncidentMutation(id, {
    action: "set_incident_status",
    actor,
    title: "Incident status updated",
    detail: `Incident ${id} moved to ${nextStatus}.`,
    eventType: "status_changed",
    apply: (incident, now) => ({
      ...incident,
      status: nextStatus,
      acknowledged_at: nextStatus === "open" ? incident.acknowledged_at : incident.acknowledged_at ?? now,
      acknowledged_by: nextStatus === "open" ? incident.acknowledged_by : incident.acknowledged_by ?? actor,
      resolved_at: nextStatus === "resolved" ? now : null,
      updated_at: now,
    }),
  });
}

export async function resolveIncident(id: string) {
  return updateIncidentStatus(id, "resolved");
}

export async function getRecoveryActions(incidentId: string): Promise<RecoveryAction[]> {
  const incident = await getIncidentById(incidentId);
  if (!incident) {
    return [];
  }
  const restartCapability = getActionCapability("restart_gateway");
  const doctorCapability = getActionCapability("run_doctor");
  const actions: RecoveryAction[] = [
    {
      id: "restart_gateway",
      label: "Restart Gateway",
      description: "Restart the local OpenClaw gateway service.",
      risk: "critical",
      controlMode: restartCapability?.controlMode ?? "native",
      sourcePath: restartCapability?.sourcePath ?? null,
      kind: "action",
      readOnly: false,
      endpoint: "/api/control/restart-gateway",
      body: {},
      blockingReason: restartCapability?.blockingReason ?? null,
    },
    {
      id: "run_doctor",
      label: "Run Doctor",
      description: "Run local OpenClaw health checks.",
      risk: "medium",
      controlMode: doctorCapability?.controlMode ?? "native",
      sourcePath: doctorCapability?.sourcePath ?? null,
      kind: "action",
      readOnly: false,
      endpoint: "/api/control/run-doctor",
      body: {},
      blockingReason: doctorCapability?.blockingReason ?? null,
    },
    {
      id: "open_logs",
      label: "Open Related Logs",
      description: "Review log context before changing state.",
      risk: "low",
      controlMode: "overlay",
      sourcePath: `${OPENCLAW_LOGS_DIR} + ${DB_PATH}::event_log`,
      kind: "check",
      readOnly: true,
      href: `/logs?query=${encodeURIComponent(incident.related_task ?? incident.id)}`,
    },
  ];
  if (incident.related_task) {
    const rerunCapability = getActionCapability("rerun_task", { targetId: incident.related_task });
    const killCapability = getActionCapability("kill_task", { targetId: incident.related_task });
    actions.push(
      {
        id: "rerun_task",
        label: "Rerun Related Task",
        description: "Retry the derived or dashboard task.",
        risk: "medium",
        controlMode: rerunCapability?.controlMode ?? "overlay",
        sourcePath: rerunCapability?.sourcePath ?? `${DB_PATH}::task`,
        kind: "action",
        readOnly: false,
        endpoint: `/api/tasks/${incident.related_task}/actions`,
        body: { action: "rerun" },
        blockingReason: rerunCapability?.blockingReason ?? null,
      },
      {
        id: "kill_task",
        label: "Kill Related Task",
        description: "Force the related task into failed state.",
        risk: "high",
        controlMode: killCapability?.controlMode ?? "overlay",
        sourcePath: killCapability?.sourcePath ?? `${DB_PATH}::task`,
        kind: "action",
        readOnly: false,
        endpoint: `/api/tasks/${incident.related_task}/actions`,
        body: { action: "kill" },
        blockingReason: killCapability?.blockingReason ?? null,
      },
    );
  }
  if (incident.related_agent) {
    const pingCapability = getActionCapability("ping_agent", { targetId: incident.related_agent });
    actions.push({
      id: "ping_agent",
      label: "Ping Related Agent",
      description: "Attempt to re-wake the related agent before escalating.",
      risk: "low",
      controlMode: pingCapability?.controlMode ?? "overlay",
      sourcePath: pingCapability?.sourcePath ?? `${DB_PATH}::agent`,
      kind: "action",
      readOnly: false,
      endpoint: `/api/agents/${incident.related_agent}/actions`,
      body: { action: "ping" },
      blockingReason: pingCapability?.blockingReason ?? null,
    });
  }
  return actions;
}

function normalizeAuditLog(entry: AuditLog): AuditLog {
  const status =
    entry.status ??
    (entry.result.startsWith("blocked:")
      ? "blocked"
      : entry.action === "approve_request"
        ? "approved"
        : entry.action === "reject_request"
          ? "rejected"
          : "completed");
  return {
    ...entry,
    status,
    control_mode: entry.control_mode ?? "overlay",
    target_label: entry.target_label ?? null,
    source_path: entry.source_path ?? null,
    blocking_reason: entry.blocking_reason ?? (status === "blocked" ? entry.result.replace(/^blocked:/, "") : null),
    details: entry.details ?? null,
  };
}

export async function getAuditLogs(filters: { targetType?: string; targetId?: string } = {}) {
  const rows = queryMany<AuditLog>("SELECT * FROM audit_log ORDER BY timestamp DESC LIMIT 400").map(normalizeAuditLog);
  return rows.filter((entry) => {
    const typeMatch = !filters.targetType || entry.target_type === filters.targetType;
    const idMatch = !filters.targetId || entry.target_id === filters.targetId;
    return typeMatch && idMatch;
  });
}

function applyActionHistoryFilters(rows: AuditLog[], filters: ActionHistoryFilters = {}) {
  return rows.filter((entry) => {
    const actionMatch = !filters.action || entry.action === filters.action;
    const statusMatch = !filters.status || entry.status === filters.status;
    const controlModeMatch = !filters.controlMode || entry.control_mode === filters.controlMode;
    const targetMatch =
      !filters.target ||
      `${entry.target_type} ${entry.target_id} ${entry.target_label ?? ""}`.toLowerCase().includes(filters.target.toLowerCase());
    const sinceMatch = !filters.since || entry.timestamp >= filters.since;
    return actionMatch && statusMatch && controlModeMatch && targetMatch && sinceMatch;
  });
}

async function computeActionHistorySnapshot(): Promise<ModuleSnapshot<AuditLog[]>> {
  const data = queryMany<AuditLog>("SELECT * FROM audit_log ORDER BY timestamp DESC LIMIT 400").map(normalizeAuditLog);
  return {
    data,
    meta: makeTruthMeta({
      label: "Action History",
      sourceType: "composite",
      path: `${DB_PATH}::audit_log + native control classification`,
      authoritative: false,
      fallback: false,
      updateCadence: "Immediate on action",
      updatedAt: latestTimestamp(data.map((entry) => entry.timestamp)),
      confidence: "derived",
      status: "integrated",
      note: "Action history combines audited control attempts with connector-derived native, semi-native, or overlay classification.",
    }),
  };
}

export async function getActionHistorySnapshot(filters: ActionHistoryFilters = {}): Promise<ModuleSnapshot<AuditLog[]>> {
  const { value, diagnostics } = await getCachedValueWithDiagnostics(
    CACHE_PREFIX.actionHistory,
    CACHE_WINDOWS.actionHistory,
    computeActionHistorySnapshot,
  );
  const baseSnapshot = withSnapshotDiagnostics(value, diagnostics, STALE_THRESHOLDS.actions);
  if (!filters.action && !filters.status && !filters.controlMode && !filters.target && !filters.since) {
    return baseSnapshot;
  }

  return {
    ...baseSnapshot,
    data: applyActionHistoryFilters(baseSnapshot.data, filters),
    meta: {
      ...baseSnapshot.meta,
      note: `${baseSnapshot.meta.note ?? ""}${baseSnapshot.meta.note ? " " : ""}Filtered in-memory for the current action history query.`,
    },
  };
}

export async function getActionHistory(filters: ActionHistoryFilters = {}) {
  return (await getActionHistorySnapshot(filters)).data;
}

async function computeRecoveryHistorySnapshot(): Promise<ModuleSnapshot<RecoveryHistoryEntry[]>> {
  const data = queryMany<RecoveryHistoryEntry>("SELECT * FROM recovery_history ORDER BY timestamp DESC LIMIT 200");
  return {
    data,
    meta: makeTruthMeta({
      label: "Recovery history",
      sourceType: "dashboard_overlay",
      path: `${DB_PATH}::recovery_history`,
      authoritative: false,
      fallback: false,
      updateCadence: "Immediate on action",
      updatedAt: latestTimestamp(data.map((entry) => entry.timestamp)),
      confidence: "overlay",
      status: "integrated",
      note: "Recovery attempts are appended to the local SQLite history table.",
    }),
  };
}

export async function getRecoveryHistorySnapshot(runbookId?: string): Promise<ModuleSnapshot<RecoveryHistoryEntry[]>> {
  const { value, diagnostics } = await getCachedValueWithDiagnostics(
    CACHE_PREFIX.recoveryHistory,
    CACHE_WINDOWS.recoveryHistory,
    computeRecoveryHistorySnapshot,
  );
  const baseSnapshot = withSnapshotDiagnostics(value, diagnostics, STALE_THRESHOLDS.recovery);
  if (!runbookId) {
    return baseSnapshot;
  }
  return {
    ...baseSnapshot,
    data: baseSnapshot.data.filter((entry) => entry.runbook_id === runbookId),
  };
}

export async function getRecoveryHistory(runbookId?: string) {
  return (await getRecoveryHistorySnapshot(runbookId)).data;
}

async function computePhaseReport(): Promise<PhaseReport> {
  const [system, registry, discovery, actions, recoveryHistory, runbooks] = await Promise.all([
    getSystemStatus(),
    getSourceTruthRegistry(),
    getNativeControlDiscovery(),
    getActionHistory(),
    getRecoveryHistory(),
    getRunbooks(),
  ]);

  const byMode: Record<ControlMode, number> = {
    native: 0,
    "semi-native": 0,
    overlay: 0,
  };
  actions.forEach((entry) => {
    byMode[entry.control_mode ?? "overlay"] += 1;
  });

  return {
    generatedAt: timestamp(),
    system,
    modules: registry.map((entry) => ({
      module: entry.module,
      sourceType: entry.meta.sourceType,
      fallback: entry.meta.fallback,
      confidence: entry.meta.confidence,
      updatedAt: entry.meta.updatedAt,
    })),
    nativeDiscovery: discovery,
    actions: {
      total: actions.length,
      blocked: actions.filter((entry) => entry.status === "blocked").length,
      failed: actions.filter((entry) => entry.status === "failed").length,
      byMode,
      recent: actions.slice(0, 12),
    },
    recovery: {
      activeRunbooks: runbooks.filter((runbook) => runbook.triggerActive).length,
      totalRunbooks: runbooks.length,
      recent: recoveryHistory.slice(0, 12),
    },
    limitations: [
      "Non-main agent ping remains overlay-only.",
      "Task rerun and kill still operate through dashboard overlay controls.",
      "Approval decisions remain dashboard-managed even though native approval policy inspection is available.",
      "System status is still a composed view over native and overlay sources.",
    ],
  };
}

export async function getPhaseReport(): Promise<PhaseReport> {
  return getCachedValue(CACHE_PREFIX.report, CACHE_WINDOWS.report, computePhaseReport);
}

export async function exportPhaseReport(format: "json" | "md" = "md") {
  const report = await getPhaseReport();
  if (format === "json") {
    return JSON.stringify(report, null, 2);
  }

  const lines = [
    "# OpenClaw Phase 5 Operational Report",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## System",
    "",
    `- Gateway online: ${report.system.gatewayOnline}`,
    `- Connected agents: ${report.system.connectedAgents}`,
    `- Active tasks: ${report.system.activeTasks}`,
    `- Queued tasks: ${report.system.queuedTasks}`,
    `- Pending approvals: ${report.system.pendingApprovals}`,
    `- Active incidents: ${report.system.activeIncidents}`,
    `- Errors (24h): ${report.system.errorCount24h}`,
    `- Last heartbeat: ${report.system.lastHeartbeat ?? "unknown"}`,
    "",
    "## Module Freshness",
    "",
    "| Module | Source | Fallback | Confidence | Updated |",
    "| --- | --- | --- | --- | --- |",
    ...report.modules.map(
      (module) => `| ${module.module} | ${module.sourceType} | ${module.fallback ? "yes" : "no"} | ${module.confidence} | ${module.updatedAt ?? "unknown"} |`,
    ),
    "",
    "## Native Discovery",
    "",
    `CLI version: ${report.nativeDiscovery.cliVersion ?? "unavailable"}`,
    "",
    "| Surface | Mode | Status | Command | Note |",
    "| --- | --- | --- | --- | --- |",
    ...report.nativeDiscovery.items.map(
      (item) => `| ${item.label} | ${item.controlMode} | ${item.status} | \`${item.command}\` | ${item.note.replaceAll("|", "/")} |`,
    ),
    "",
    "## Action Summary",
    "",
    `- Total actions: ${report.actions.total}`,
    `- Blocked: ${report.actions.blocked}`,
    `- Failed: ${report.actions.failed}`,
    `- Native actions: ${report.actions.byMode.native}`,
    `- Semi-native actions: ${report.actions.byMode["semi-native"]}`,
    `- Overlay actions: ${report.actions.byMode.overlay}`,
    "",
    "### Recent Actions",
    "",
    ...report.actions.recent.map(
      (entry) => `- ${entry.timestamp} | ${entry.action} | ${entry.control_mode ?? "overlay"} | ${entry.status ?? "completed"} | ${entry.target_label ?? entry.target_id}`,
    ),
    "",
    "## Recovery",
    "",
    `- Active runbooks: ${report.recovery.activeRunbooks}/${report.recovery.totalRunbooks}`,
    "",
    "### Recent Recovery Attempts",
    "",
    ...report.recovery.recent.map(
      (entry) => `- ${entry.timestamp} | ${entry.action_id} | ${entry.control_mode} | ${entry.status} | ${entry.target_label ?? entry.target_id}`,
    ),
    "",
    "## Known Limits",
    "",
    ...report.limitations.map((item) => `- ${item}`),
    "",
  ];

  return lines.join("\n");
}

function formatTimestampForLocale(value: string | null | undefined, locale: Locale) {
  if (!value) {
    return null;
  }
  return new Date(value).toLocaleString(locale === "zh-Hant" ? "zh-Hant" : "en");
}

function summarizeSnapshot(meta: TruthMeta, diagnostics: SnapshotDiagnostics | undefined, locale: Locale) {
  return {
    state: diagnostics?.snapshotState ?? (meta.fallback ? "fallback" : "live"),
    lastUpdated: meta.updatedAt,
    lastUpdatedLabel: formatTimestampForLocale(meta.updatedAt, locale),
    ageLabel: diagnostics?.cache.ageMs != null ? formatFreshness(new Date(Date.now() - diagnostics.cache.ageMs).toISOString(), locale) : null,
    stale: diagnostics?.warning.stale ?? false,
    confidence: meta.confidence,
    fallback: meta.fallback,
    sourceType: meta.sourceType,
  };
}

function buildReportHelpers(localeInput?: string | Locale) {
  const locale = normalizeLocale(localeInput ?? "en");
  const t = createTranslator(locale);
  return {
    locale,
    t,
    yesNo(value: boolean) {
      return value ? t("enum.yes") : t("enum.no");
    },
    timestamp(value: string | null | undefined) {
      return formatTimestampForLocale(value, locale) ?? t("truth.updatedUnknown");
    },
  };
}

function labelIncidentStatus(status: Incident["status"], t: ReturnType<typeof createTranslator>) {
  return t(`enum.incidentStatus.${status}`);
}

function labelActionStatusValue(status: ActionStatus | null | undefined, t: ReturnType<typeof createTranslator>) {
  return t(`enum.actionStatus.${status ?? "completed"}`);
}

function labelControlModeValue(mode: ControlMode | null | undefined, t: ReturnType<typeof createTranslator>) {
  return t(`enum.controlMode.${mode ?? "overlay"}`);
}

function labelRiskValue(risk: RiskLevel | Incident["severity"], t: ReturnType<typeof createTranslator>) {
  return t(`enum.risk.${risk}`);
}

function labelSourceTypeValue(sourceType: TruthMeta["sourceType"], t: ReturnType<typeof createTranslator>) {
  return t(`truth.source.${sourceType}`);
}

function labelModuleValue(module: string, t: ReturnType<typeof createTranslator>) {
  return t(`nav.${module}`);
}

function labelFreshnessState(snapshot: ReturnType<typeof summarizeSnapshot>, t: ReturnType<typeof createTranslator>) {
  return t(`ops.state.${snapshot.state}`);
}

function markdownList(items: string[]) {
  return items.length > 0 ? items.map((item) => `- ${item}`) : ["- None"];
}

async function collectOperationalWarnings(locale: Locale) {
  const t = createTranslator(locale);
  const [system, sourceTruth, runbooks, actions, logs, scheduler] = await Promise.all([
    getSystemSnapshot(),
    getSourceTruthRegistrySnapshot(),
    getRunbooksSnapshot(),
    getActionHistorySnapshot(),
    getLogsSnapshot(),
    getSchedulesSnapshot(),
  ]);

  return [
    system.diagnostics?.warning.stale ? t("warning.systemStale") : null,
    sourceTruth.diagnostics?.warning.stale ? t("warning.sourceTruthStale") : null,
    runbooks.diagnostics?.warning.stale ? t("warning.recoveryStale") : null,
    actions.diagnostics?.warning.stale ? t("warning.actionsStale") : null,
    logs.diagnostics?.warning.stale ? t("warning.logsStale") : null,
    scheduler.diagnostics?.warning.stale ? t("warning.schedulerStale") : null,
  ].filter((item): item is string => Boolean(item));
}

export async function exportActionHistoryReport(
  format: "json" | "md" = "md",
  filters: ActionHistoryFilters = {},
  localeInput?: string | Locale,
) {
  const { locale, t, yesNo, timestamp: ts } = buildReportHelpers(localeInput);
  const snapshot = await getActionHistorySnapshot(filters);
  const byMode: Record<ControlMode, number> = { native: 0, "semi-native": 0, overlay: 0 };
  snapshot.data.forEach((entry) => {
    byMode[entry.control_mode ?? "overlay"] += 1;
  });

  const report = {
    generatedAt: timestamp(),
    locale,
    filters,
    freshness: summarizeSnapshot(snapshot.meta, snapshot.diagnostics, locale),
    total: snapshot.data.length,
    byMode,
    actions: snapshot.data,
  };

  if (format === "json") {
    return JSON.stringify(report, null, 2);
  }

  const filterLines = Object.entries(filters)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => `${key}: ${String(value)}`);

  const lines = [
    `# ${t("ops.actionExport")}`,
    "",
    `${t("label.created")}: ${ts(report.generatedAt)}`,
    `${t("label.lastUpdated")}: ${report.freshness.lastUpdatedLabel ?? t("truth.updatedUnknown")}`,
    `${t("ops.snapshotAge")}: ${report.freshness.ageLabel ?? t("truth.updatedUnknown")}`,
    `${t("ops.stale")}: ${yesNo(report.freshness.stale)}`,
    `${t("label.snapshotState")}: ${labelFreshnessState(report.freshness, t)}`,
    "",
    `## ${t("label.filters")}`,
    "",
    ...markdownList(filterLines),
    "",
    `## ${t("nav.actions")}`,
    "",
    `- ${t("label.summary")}: ${report.total}`,
    `- ${t("enum.controlMode.native")}: ${report.byMode.native}`,
    `- ${t("enum.controlMode.semi-native")}: ${report.byMode["semi-native"]}`,
    `- ${t("enum.controlMode.overlay")}: ${report.byMode.overlay}`,
    "",
    `## ${t("label.actionHistory")}`,
    "",
    ...markdownList(
      report.actions.map(
        (entry) =>
          `${ts(entry.timestamp)} | ${entry.action} | ${labelControlModeValue(entry.control_mode, t)} | ${labelActionStatusValue(entry.status, t)} | ${entry.target_label ?? entry.target_id}`,
      ),
    ),
    "",
  ];

  return lines.join("\n");
}

export async function exportIncidentReport(
  format: "json" | "md" = "md",
  options: { incidentId?: string; locale?: string | Locale } = {},
) {
  const { locale, t, yesNo, timestamp: ts } = buildReportHelpers(options.locale);
  const [incidentsSnapshot, workflowSnapshot, logsSnapshot, recoveryHistorySnapshot, sourceTruthSnapshot, actionsSnapshot] = await Promise.all([
    getIncidentsSnapshot(),
    getIncidentWorkflowSnapshot(),
    getLogsSnapshot(),
    getRecoveryHistorySnapshot(),
    getSourceTruthRegistrySnapshot(),
    getActionHistorySnapshot(),
  ]);
  const incidents = options.incidentId
    ? incidentsSnapshot.data.filter((incident) => incident.id === options.incidentId)
    : incidentsSnapshot.data;

  const reportIncidents = await Promise.all(
    incidents.map(async (incident) => {
      const workflow = workflowSnapshot.data[incident.id] ?? {
        notes: [],
        timeline: [],
        linkedActions: [],
        recoveryAttempts: [],
        relevantLogs: [],
      };
      const recoveryActions = await getRecoveryActions(incident.id);

      return {
        ...incident,
        summary: incident.title,
        acknowledged: Boolean(incident.acknowledged_at),
        notes: workflow.notes.slice(0, 12),
        timeline: workflow.timeline.slice(0, 20),
        sourceTruthSummary: sourceTruthSnapshot.data
          .filter((entry) => ["system", "incidents", "logs", "recovery", "actions"].includes(entry.module))
          .map((entry) => ({
            module: entry.module,
            sourceType: entry.meta.sourceType,
            confidence: entry.meta.confidence,
            fallback: entry.meta.fallback,
            updatedAt: entry.meta.updatedAt,
          })),
        freshnessSummary: {
          incidents: summarizeSnapshot(incidentsSnapshot.meta, incidentsSnapshot.diagnostics, locale),
          workflow: summarizeSnapshot(workflowSnapshot.meta, workflowSnapshot.diagnostics, locale),
          logs: summarizeSnapshot(logsSnapshot.meta, logsSnapshot.diagnostics, locale),
          recovery: summarizeSnapshot(recoveryHistorySnapshot.meta, recoveryHistorySnapshot.diagnostics, locale),
          actions: summarizeSnapshot(actionsSnapshot.meta, actionsSnapshot.diagnostics, locale),
        },
        relevantLogs: workflow.relevantLogs.slice(0, 8),
        recentRecoveryActions: workflow.recoveryAttempts.slice(0, 8),
        recentActions: workflow.linkedActions.slice(0, 8),
        controlModeNotes: recoveryActions.map((action) => ({
          action: action.id,
          controlMode: action.controlMode,
          sourcePath: action.sourcePath,
          blockingReason: action.blockingReason,
          explanation: getActionCapability(action.id === "ping_agent" ? "ping_agent" : action.id, {
            targetId:
              action.id === "ping_agent"
                ? incident.related_agent ?? undefined
                : action.id === "rerun_task" || action.id === "kill_task"
                  ? incident.related_task ?? undefined
                  : undefined,
          })?.explanation ?? null,
        })),
      };
    }),
  );

  const report = {
    generatedAt: timestamp(),
    locale,
    freshness: {
      incidents: summarizeSnapshot(incidentsSnapshot.meta, incidentsSnapshot.diagnostics, locale),
      workflow: summarizeSnapshot(workflowSnapshot.meta, workflowSnapshot.diagnostics, locale),
      logs: summarizeSnapshot(logsSnapshot.meta, logsSnapshot.diagnostics, locale),
      recovery: summarizeSnapshot(recoveryHistorySnapshot.meta, recoveryHistorySnapshot.diagnostics, locale),
      actions: summarizeSnapshot(actionsSnapshot.meta, actionsSnapshot.diagnostics, locale),
    },
    incidents: reportIncidents,
  };

  if (format === "json") {
    return JSON.stringify(report, null, 2);
  }

  const lines = [
    `# ${t("ops.incidentReport")}`,
    "",
    `${t("label.created")}: ${ts(report.generatedAt)}`,
    "",
    `## ${t("label.freshness")}`,
    "",
    ...markdownList([
      `${t("nav.incidents")} | ${labelFreshnessState(report.freshness.incidents, t)} | ${report.freshness.incidents.ageLabel ?? t("truth.updatedUnknown")} | ${yesNo(report.freshness.incidents.stale)}`,
      `${t("section.incidentWorkflow")} | ${labelFreshnessState(report.freshness.workflow, t)} | ${report.freshness.workflow.ageLabel ?? t("truth.updatedUnknown")} | ${yesNo(report.freshness.workflow.stale)}`,
      `${t("nav.logs")} | ${labelFreshnessState(report.freshness.logs, t)} | ${report.freshness.logs.ageLabel ?? t("truth.updatedUnknown")} | ${yesNo(report.freshness.logs.stale)}`,
      `${t("page.recovery.title")} | ${labelFreshnessState(report.freshness.recovery, t)} | ${report.freshness.recovery.ageLabel ?? t("truth.updatedUnknown")} | ${yesNo(report.freshness.recovery.stale)}`,
      `${t("nav.actions")} | ${labelFreshnessState(report.freshness.actions, t)} | ${report.freshness.actions.ageLabel ?? t("truth.updatedUnknown")} | ${yesNo(report.freshness.actions.stale)}`,
    ]),
    "",
  ];

  report.incidents.forEach((incident) => {
    lines.push(`## ${incident.title}`);
    lines.push("");
    lines.push(`- ${t("label.severity")}: ${labelRiskValue(incident.severity, t)}`);
    lines.push(`- ${t("label.status")}: ${labelIncidentStatus(incident.status, t)}`);
    lines.push(`- ${t("label.acknowledged")}: ${yesNo(incident.acknowledged)}`);
    lines.push(`- ${t("label.owner")}: ${incident.owner ?? "-"}`);
    lines.push(`- ${t("label.agent")}: ${incident.related_agent ?? "-"}`);
    lines.push(`- ${t("label.taskRef")}: ${incident.related_task ?? "-"}`);
    lines.push(`- ${t("label.lastUpdated")}: ${ts(incident.resolved_at ?? incident.created_at)}`);
    lines.push("");
    lines.push(`### ${t("label.exportSummary")}`);
    lines.push("");
    lines.push(
      ...markdownList([
        `${t("label.status")}: ${labelIncidentStatus(incident.status, t)}`,
        `${t("label.owner")}: ${incident.owner ?? "-"}`,
        `${t("label.acknowledged")}: ${yesNo(incident.acknowledged)}`,
        `${t("label.notes")}: ${incident.notes.length}`,
        `${t("label.timeline")}: ${incident.timeline.length}`,
        `${t("label.recoveryHistory")}: ${incident.recentRecoveryActions.length}`,
        `${t("label.recentActions")}: ${incident.recentActions.length}`,
        `${t("label.freshness")}: ${labelFreshnessState(incident.freshnessSummary.workflow, t)}`,
      ]),
    );
    lines.push("");
    lines.push(`### ${t("label.sourceTruth")}`);
    lines.push("");
    lines.push(
      ...markdownList(
        incident.sourceTruthSummary.map(
          (entry) =>
            `${labelModuleValue(entry.module, t)} | ${labelSourceTypeValue(entry.sourceType, t)} | ${entry.confidence} | ${entry.fallback ? t("ops.state.fallback") : t("ops.state.live")} | ${ts(entry.updatedAt)}`,
        ),
      ),
    );
    lines.push("");
    lines.push(`### ${t("label.incidentNotes")}`);
    lines.push("");
    lines.push(
      ...markdownList(
        incident.notes.map((note) => `${ts(note.created_at)} | ${t(`enum.incidentNoteType.${note.note_type}`)} | ${note.author} | ${note.body}`),
      ),
    );
    lines.push("");
    lines.push(`### ${t("label.timeline")}`);
    lines.push("");
    lines.push(
      ...markdownList(
        incident.timeline.map((entry) => `${ts(entry.timestamp)} | ${entry.event_type} | ${entry.title} | ${entry.detail}`),
      ),
    );
    lines.push("");
    lines.push(`### ${t("nav.logs")}`);
    lines.push("");
    lines.push(...markdownList(incident.relevantLogs.map((entry) => `${ts(entry.timestamp)} | ${entry.severity} | ${entry.source} | ${entry.message}`)));
    lines.push("");
    lines.push(`### ${t("page.recovery.title")}`);
    lines.push("");
    lines.push(
      ...markdownList(
        incident.recentRecoveryActions.map(
          (entry) => `${ts(entry.timestamp)} | ${entry.action_id} | ${labelControlModeValue(entry.control_mode, t)} | ${labelActionStatusValue(entry.status, t)} | ${entry.result}`,
        ),
      ),
    );
    lines.push("");
    lines.push(`### ${t("label.recentActions")}`);
    lines.push("");
    lines.push(
      ...markdownList(
        incident.recentActions.map(
          (entry) => `${ts(entry.timestamp)} | ${entry.action} | ${labelControlModeValue(entry.control_mode, t)} | ${labelActionStatusValue(entry.status, t)} | ${entry.target_label ?? entry.target_id}`,
        ),
      ),
    );
    lines.push("");
    lines.push(`### ${t("label.controlNotes")}`);
    lines.push("");
    lines.push(
      ...markdownList(
        incident.controlModeNotes.map(
          (entry) =>
            `${entry.action} | ${labelControlModeValue(entry.controlMode, t)} | ${entry.explanation ?? entry.blockingReason ?? entry.sourcePath ?? "-"}`,
        ),
      ),
    );
    lines.push("");
  });

  return lines.join("\n");
}

export async function exportRecoveryReport(
  format: "json" | "md" = "md",
  options: { runbookId?: string; incidentId?: string; locale?: string | Locale } = {},
) {
  const { locale, t, yesNo, timestamp: ts } = buildReportHelpers(options.locale);
  const [runbooksSnapshot, recoveryHistorySnapshot, incidentsSnapshot, sourceTruthSnapshot] = await Promise.all([
    getRunbooksSnapshot(),
    getRecoveryHistorySnapshot(),
    getIncidentsSnapshot(),
    getSourceTruthRegistrySnapshot(),
  ]);
  const runbooks = options.runbookId
    ? runbooksSnapshot.data.filter((runbook) => runbook.id === options.runbookId || runbook.slug === options.runbookId)
    : runbooksSnapshot.data;
  const incidents = options.incidentId ? incidentsSnapshot.data.filter((incident) => incident.id === options.incidentId) : incidentsSnapshot.data;

  const report = {
    generatedAt: timestamp(),
    locale,
    freshness: {
      recovery: summarizeSnapshot(runbooksSnapshot.meta, runbooksSnapshot.diagnostics, locale),
      history: summarizeSnapshot(recoveryHistorySnapshot.meta, recoveryHistorySnapshot.diagnostics, locale),
    },
    runbooks,
    recentRecoveryActions: recoveryHistorySnapshot.data.slice(0, 20),
    incidents: incidents.map((incident) => ({
      id: incident.id,
      title: incident.title,
      severity: incident.severity,
      status: incident.status,
    })),
    sourceTruthSummary: sourceTruthSnapshot.data
      .filter((entry) => ["system", "recovery", "scheduler", "logs", "incidents"].includes(entry.module))
      .map((entry) => ({
        module: entry.module,
        sourceType: entry.meta.sourceType,
        confidence: entry.meta.confidence,
        fallback: entry.meta.fallback,
        updatedAt: entry.meta.updatedAt,
      })),
  };

  if (format === "json") {
    return JSON.stringify(report, null, 2);
  }

  const lines = [
    `# ${t("ops.recoveryReport")}`,
    "",
    `${t("label.created")}: ${ts(report.generatedAt)}`,
    `${t("label.lastUpdated")}: ${report.freshness.recovery.lastUpdatedLabel ?? t("truth.updatedUnknown")}`,
    "",
    `## ${t("label.freshness")}`,
    "",
    ...markdownList([
      `${t("page.recovery.title")} | ${labelFreshnessState(report.freshness.recovery, t)} | ${report.freshness.recovery.ageLabel ?? t("truth.updatedUnknown")} | ${yesNo(report.freshness.recovery.stale)}`,
      `${t("label.recoveryHistory")} | ${labelFreshnessState(report.freshness.history, t)} | ${report.freshness.history.ageLabel ?? t("truth.updatedUnknown")} | ${yesNo(report.freshness.history.stale)}`,
    ]),
    "",
    `## ${t("page.recovery.title")}`,
    "",
    ...markdownList(
      report.runbooks.map(
        (runbook) => `${runbook.title} | ${runbook.triggerActive ? t("recovery.triggerActive") : t("recovery.triggerStable")} | ${labelRiskValue(runbook.severity, t)} | ${runbook.triggerReason}`,
      ),
    ),
    "",
    `## ${t("label.recoveryHistory")}`,
    "",
    ...markdownList(
      report.recentRecoveryActions.map(
        (entry) =>
          `${ts(entry.timestamp)} | ${entry.action_id} | ${labelControlModeValue(entry.control_mode, t)} | ${labelActionStatusValue(entry.status, t)} | ${entry.target_label ?? entry.target_id}`,
      ),
    ),
    "",
    `## ${t("nav.incidents")}`,
    "",
    ...markdownList(report.incidents.map((incident) => `${incident.title} | ${labelRiskValue(incident.severity, t)} | ${labelIncidentStatus(incident.status, t)}`)),
    "",
    `## ${t("label.sourceTruth")}`,
    "",
    ...markdownList(
      report.sourceTruthSummary.map(
        (entry) =>
          `${labelModuleValue(entry.module, t)} | ${labelSourceTypeValue(entry.sourceType, t)} | ${entry.confidence} | ${entry.fallback ? t("ops.state.fallback") : t("ops.state.live")} | ${ts(entry.updatedAt)}`,
      ),
    ),
    "",
  ];

  return lines.join("\n");
}

export async function exportOpsSummary(format: "json" | "md" = "md", localeInput?: string | Locale) {
  const { locale, t, yesNo, timestamp: ts } = buildReportHelpers(localeInput);
  const [systemSnapshot, incidentsSnapshot, approvalsSnapshot, actionsSnapshot, discoverySnapshot, sourceTruthSnapshot, warnings, runbooksSnapshot] =
    await Promise.all([
      getSystemSnapshot(),
      getIncidentsSnapshot(),
      getApprovalsSnapshot(),
      getActionHistorySnapshot(),
      getNativeControlDiscoverySnapshot(),
      getSourceTruthRegistrySnapshot(),
      collectOperationalWarnings(locale),
      getRunbooksSnapshot(),
    ]);

  const report = {
    generatedAt: timestamp(),
    locale,
    freshness: summarizeSnapshot(systemSnapshot.meta, systemSnapshot.diagnostics, locale),
    system: systemSnapshot.data,
    incidentCounts: {
      open: incidentsSnapshot.data.filter((incident) => incident.status === "open").length,
      acknowledged: incidentsSnapshot.data.filter((incident) => incident.status === "acknowledged").length,
      investigating: incidentsSnapshot.data.filter((incident) => incident.status === "investigating").length,
      mitigated: incidentsSnapshot.data.filter((incident) => incident.status === "mitigated").length,
      resolved: incidentsSnapshot.data.filter((incident) => incident.status === "resolved").length,
    },
    pendingApprovals: approvalsSnapshot.data.filter((approval) => approval.status === "pending").length,
    recentActions: actionsSnapshot.data.slice(0, 10),
    staleWarnings: warnings,
    nativeDiscoverySummary: {
      available: discoverySnapshot.data.items.filter((item) => item.available).length,
      unavailable: discoverySnapshot.data.items.filter((item) => !item.available).length,
      partial: discoverySnapshot.data.items.filter((item) => item.status === "partial").length,
    },
    activeRunbooks: runbooksSnapshot.data.filter((runbook) => runbook.triggerActive).length,
    sourceTruthSummary: sourceTruthSnapshot.data.map((entry) => ({
      module: entry.module,
      sourceType: entry.meta.sourceType,
      confidence: entry.meta.confidence,
      fallback: entry.meta.fallback,
    })),
  };

  if (format === "json") {
    return JSON.stringify(report, null, 2);
  }

  const lines = [
    `# ${t("ops.opsSummary")}`,
    "",
    `${t("label.created")}: ${ts(report.generatedAt)}`,
    `${t("label.lastUpdated")}: ${report.freshness.lastUpdatedLabel ?? t("truth.updatedUnknown")}`,
    `${t("ops.snapshotAge")}: ${report.freshness.ageLabel ?? t("truth.updatedUnknown")}`,
    `${t("ops.stale")}: ${yesNo(report.freshness.stale)}`,
    `${t("label.snapshotState")}: ${labelFreshnessState(report.freshness, t)}`,
    "",
    `## ${t("nav.system")}`,
    "",
    `- ${t("label.gateway")}: ${yesNo(report.system.gatewayOnline)}`,
    `- ${t("label.connectedAgents")}: ${report.system.connectedAgents}`,
    `- ${t("label.pendingApprovals")}: ${report.pendingApprovals}`,
    `- ${t("label.openIncidents")}: ${report.system.activeIncidents}`,
    `- ${t("label.recentErrors")}: ${report.system.errorCount24h}`,
    "",
    `## ${t("nav.incidents")}`,
    "",
    `- ${labelIncidentStatus("open", t)}: ${report.incidentCounts.open}`,
    `- ${labelIncidentStatus("acknowledged", t)}: ${report.incidentCounts.acknowledged}`,
    `- ${labelIncidentStatus("investigating", t)}: ${report.incidentCounts.investigating}`,
    `- ${labelIncidentStatus("mitigated", t)}: ${report.incidentCounts.mitigated}`,
    `- ${labelIncidentStatus("resolved", t)}: ${report.incidentCounts.resolved}`,
    "",
    `## ${t("label.staleWarnings")}`,
    "",
    ...markdownList(report.staleWarnings),
    "",
    `## ${t("section.nativeDiscovery")}`,
    "",
    `- ${t("label.available")}: ${report.nativeDiscoverySummary.available}`,
    `- ${t("label.partial")}: ${report.nativeDiscoverySummary.partial}`,
    `- ${t("label.unavailable")}: ${report.nativeDiscoverySummary.unavailable}`,
    `- ${t("page.recovery.title")}: ${report.activeRunbooks}`,
    "",
    `## ${t("label.actionHistory")}`,
    "",
    ...markdownList(
      report.recentActions.map(
        (entry) => `${ts(entry.timestamp)} | ${entry.action} | ${labelControlModeValue(entry.control_mode, t)} | ${labelActionStatusValue(entry.status, t)} | ${entry.target_label ?? entry.target_id}`,
      ),
    ),
    "",
    `## ${t("label.sourceTruth")}`,
    "",
    ...markdownList(
      report.sourceTruthSummary.map(
        (entry) => `${labelModuleValue(entry.module, t)} | ${labelSourceTypeValue(entry.sourceType, t)} | ${entry.confidence} | ${entry.fallback ? t("ops.state.fallback") : t("ops.state.live")}`,
      ),
    ),
    "",
  ];

  return lines.join("\n");
}

function getLocalRunbookReferences() {
  const candidates = [
    { label: "Recovery map", path: "dashboard-docs/recovery-map.json", href: "/docs?path=dashboard-docs/recovery-map.json" },
    { label: "Release readiness", path: "dashboard-docs/release-readiness.md", href: "/docs?path=dashboard-docs/release-readiness.md" },
  ];
  return candidates;
}

async function computeRunbooks(): Promise<Runbook[]> {
  const [system, agents, tasks, approvals, schedules, logs, incidents] = await Promise.all([
    getSystemSnapshot(),
    getAgentsSnapshot(),
    getTasksSnapshot(),
    getApprovalsSnapshot(),
    getSchedulesSnapshot(),
    getLogsSnapshot(),
    getIncidentsSnapshot(),
  ]);
  const references = getLocalRunbookReferences();
  const noisyLogSpike = logs.data.filter((entry) => entry.severity === "error" || entry.severity === "critical").length >= 5;
  const staleAgent = agents.data.find((agent) => Date.now() - new Date(agent.last_active).getTime() > 30 * 60_000);
  const repeatedTaskFailures = tasks.data.filter((task) => task.status === "failed" || task.retry_count >= 2);
  const heartbeatIssue = schedules.data.find((schedule) => schedule.id.startsWith("heartbeat-") && schedule.enabled && schedule.fail_count > 0);
  const approvalBacklog = approvals.data.filter((approval) => approval.status === "pending");
  const gatewayIncident = incidents.data.find((incident) => incident.type === "gateway" && incident.status !== "resolved");
  const schedulerIncident = incidents.data.find((incident) => incident.type === "cron_failure" && incident.status !== "resolved");

  return [
    {
      id: "gateway-offline",
      slug: "gateway-offline",
      title: "Gateway Offline",
      condition: "Gateway health probe is unreachable or not usable.",
      severity: "critical",
      summary: "Recover the gateway before attempting downstream agent or scheduler actions.",
      triggerActive: !system.data.gatewayOnline,
      triggerReason: system.data.gatewayOnline ? "Gateway probe is healthy." : "Gateway health probe is offline or unusable.",
      sourcePath: "http://127.0.0.1:18792/ + openclaw gateway status",
      steps: [
        { id: "gw-check-health", title: "Verify gateway health", detail: "Check native health and service status before changing state.", readOnly: true, risk: "low", controlMode: "native", actionId: null },
        { id: "gw-run-doctor", title: "Run doctor", detail: "Collect native repair guidance and warnings.", readOnly: false, risk: "medium", controlMode: "native", actionId: "run_doctor" },
        { id: "gw-restart", title: "Restart gateway", detail: "Restart the gateway service if health is still bad.", readOnly: false, risk: "critical", controlMode: "native", actionId: "restart_gateway" },
      ],
      actions: [
        ...(await getRecoveryActions(gatewayIncident?.id ?? "inc-401")).filter((action) => ["restart_gateway", "run_doctor", "open_logs"].includes(action.id)),
      ],
      relatedLinks: [
        { label: "System", href: "/system" },
        { label: "Logs", href: "/logs?source=gateway" },
        references[0],
      ],
    },
    {
      id: "gateway-unhealthy",
      slug: "gateway-unhealthy",
      title: "Gateway Unhealthy",
      condition: "Gateway responds, but incidents or recent critical errors indicate instability.",
      severity: "high",
      summary: "Use health checks and incident context to stabilize the gateway without restarting blindly.",
      triggerActive: Boolean(gatewayIncident || system.data.errorCount24h > 0),
      triggerReason: gatewayIncident ? gatewayIncident.title : `${system.data.errorCount24h} recent errors were detected.`,
      sourcePath: `${OPENCLAW_LOGS_DIR} + openclaw health --json`,
      steps: [
        { id: "gwh-logs", title: "Inspect related logs", detail: "Confirm whether failures are isolated or systemic.", readOnly: true, risk: "low", controlMode: "overlay", actionId: "open_logs" },
        { id: "gwh-doctor", title: "Run doctor", detail: "Capture warnings and repair guidance.", readOnly: false, risk: "medium", controlMode: "native", actionId: "run_doctor" },
        { id: "gwh-restart", title: "Restart gateway if doctor points to service drift", detail: "Use restart only after a quick diagnostic pass.", readOnly: false, risk: "critical", controlMode: "native", actionId: "restart_gateway" },
      ],
      actions: [
        ...(await getRecoveryActions(gatewayIncident?.id ?? "inc-401")).filter((action) => ["run_doctor", "restart_gateway", "open_logs"].includes(action.id)),
      ],
      relatedLinks: [
        { label: "Incidents", href: "/incidents" },
        { label: "Logs", href: "/logs?severity=error" },
      ],
    },
    {
      id: "agent-stale",
      slug: "agent-stale",
      title: "Agent Not Active Recently",
      condition: "An agent has not updated its session or heartbeat recently.",
      severity: "medium",
      summary: "Try a lightweight ping first, then inspect the agent's logs and current task.",
      triggerActive: Boolean(staleAgent),
      triggerReason: staleAgent ? `${staleAgent.name} has not been active recently.` : "No stale agent detected.",
      sourcePath: `${OPENCLAW_CONFIG_PATH} + ${path.join(OPENCLAW_DIR, "agents/*/sessions/sessions.json")}`,
      steps: [
        { id: "agent-inspect", title: "Inspect agent timeline", detail: "Review logs and current task before intervention.", readOnly: true, risk: "low", controlMode: "overlay", actionId: null },
        { id: "agent-ping", title: "Ping agent", detail: "Wake the main agent semi-natively, or record operator intent for other agents.", readOnly: false, risk: "low", controlMode: staleAgent?.id === "main" ? "semi-native" : "overlay", actionId: "ping_agent" },
      ],
      actions: staleAgent
        ? [
            {
              id: "ping_agent",
              label: staleAgent.id === "main" ? "Ping Main Agent" : "Ping Agent",
              description: "Attempt to re-wake the agent or at least record intervention intent.",
              risk: "low",
              controlMode: (getActionCapability("ping_agent", { targetId: staleAgent.id })?.controlMode ?? "overlay"),
              sourcePath: getActionCapability("ping_agent", { targetId: staleAgent.id })?.sourcePath ?? `${DB_PATH}::agent`,
              kind: "action",
              readOnly: false,
              endpoint: staleAgent.id === "main" ? "/api/control/ping-main-agent" : `/api/agents/${staleAgent.id}/actions`,
              body: { agentId: staleAgent.id },
              blockingReason: getActionCapability("ping_agent", { targetId: staleAgent.id })?.blockingReason ?? null,
            },
            {
              id: "open_agent_logs",
              label: "Open Agent Logs",
              description: "Inspect the agent's recent event stream.",
              risk: "low",
              controlMode: "overlay",
              sourcePath: `${OPENCLAW_LOGS_DIR} + ${DB_PATH}::event_log`,
              kind: "check",
              readOnly: true,
              href: `/logs?agent=${encodeURIComponent(staleAgent.name)}`,
            },
          ]
        : [],
      relatedLinks: staleAgent ? [{ label: "Agent", href: `/agents?focus=${staleAgent.id}` }] : [{ label: "Agents", href: "/agents" }],
    },
    {
      id: "repeated-task-failures",
      slug: "repeated-task-failures",
      title: "Repeated Task Failures",
      condition: "Tasks are failed or have been retried multiple times.",
      severity: "high",
      summary: "Decide whether to rerun, reassign, or contain a failing task.",
      triggerActive: repeatedTaskFailures.length > 0,
      triggerReason: repeatedTaskFailures.length > 0 ? `${repeatedTaskFailures.length} failing or repeatedly retried tasks detected.` : "No repeated task failures detected.",
      sourcePath: `${OPENCLAW_LOGS_DIR} + ${DB_PATH}::task`,
      steps: [
        { id: "task-read", title: "Read failure context", detail: "Review last error and related logs first.", readOnly: true, risk: "low", controlMode: "overlay", actionId: null },
        { id: "task-rerun", title: "Rerun when safe", detail: "Rerun only if approval and safety policy allow it.", readOnly: false, risk: "medium", controlMode: "overlay", actionId: "rerun_task" },
        { id: "task-kill", title: "Kill if impact is increasing", detail: "Contain the failure if retries are causing damage.", readOnly: false, risk: "high", controlMode: "overlay", actionId: "kill_task" },
      ],
      actions: repeatedTaskFailures[0]
        ? [
            {
              id: "rerun_task",
              label: "Rerun Task",
              description: "Retry the selected failing task.",
              risk: "medium",
              controlMode: "overlay",
              sourcePath: `${DB_PATH}::task`,
              kind: "action",
              readOnly: false,
              endpoint: `/api/tasks/${repeatedTaskFailures[0].id}/actions`,
              body: { taskId: repeatedTaskFailures[0].id },
              blockingReason: getActionCapability("rerun_task", { targetId: repeatedTaskFailures[0].id })?.blockingReason ?? null,
            },
            {
              id: "kill_task",
              label: "Kill Task",
              description: "Force the task into failed state to stop further retries.",
              risk: "high",
              controlMode: "overlay",
              sourcePath: `${DB_PATH}::task`,
              kind: "action",
              readOnly: false,
              endpoint: `/api/tasks/${repeatedTaskFailures[0].id}/actions`,
              body: { taskId: repeatedTaskFailures[0].id },
              blockingReason: getActionCapability("kill_task", { targetId: repeatedTaskFailures[0].id })?.blockingReason ?? null,
            },
            {
              id: "open_task_logs",
              label: "Open Related Logs",
              description: "Inspect failures before retrying.",
              risk: "low",
              controlMode: "overlay",
              sourcePath: `${OPENCLAW_LOGS_DIR} + ${DB_PATH}::event_log`,
              kind: "check",
              readOnly: true,
              href: `/logs?query=${encodeURIComponent(repeatedTaskFailures[0].id)}`,
            },
          ]
        : [],
      relatedLinks: [{ label: "Tasks", href: "/tasks" }, { label: "Incidents", href: "/incidents" }],
    },
    {
      id: "scheduler-heartbeat-failure",
      slug: "scheduler-heartbeat-failure",
      title: "Scheduler or Heartbeat Failure",
      condition: "A cron job or heartbeat loop shows failures or missed executions.",
      severity: "high",
      summary: "Use native cron controls where available and semi-native heartbeat controls for the main agent.",
      triggerActive: Boolean(schedulerIncident || heartbeatIssue || schedules.data.some((schedule) => schedule.fail_count > 0)),
      triggerReason: schedulerIncident?.title ?? heartbeatIssue?.name ?? "A schedule reported failures.",
      sourcePath: `${OPENCLAW_CRON_PATH} + ${OPENCLAW_LOGS_DIR}`,
      steps: [
        { id: "sched-check", title: "Inspect scheduler status", detail: "Review recent run history and last error.", readOnly: true, risk: "low", controlMode: "native", actionId: null },
        { id: "sched-run", title: "Run the affected job now", detail: "Use native cron run-now or a semi-native heartbeat wake if supported.", readOnly: false, risk: "medium", controlMode: "native", actionId: "run_job_now" },
        { id: "sched-toggle", title: "Contain or re-enable the schedule", detail: "Disable noisy jobs, or re-enable a recovered heartbeat.", readOnly: false, risk: "low", controlMode: "native", actionId: "toggle_job" },
      ],
      actions: (heartbeatIssue ?? schedules.data[0])
        ? [
            {
              id: "run_job_now",
              label: "Run Now",
              description: "Trigger the selected schedule immediately.",
              risk: "medium",
              controlMode: getActionCapability("run_job_now", { targetId: (heartbeatIssue ?? schedules.data[0]).id })?.controlMode ?? "overlay",
              sourcePath: getActionCapability("run_job_now", { targetId: (heartbeatIssue ?? schedules.data[0]).id })?.sourcePath ?? `${DB_PATH}::schedule`,
              kind: "action",
              readOnly: false,
              endpoint: `/api/schedules/${(heartbeatIssue ?? schedules.data[0]).id}/actions`,
              body: { scheduleId: (heartbeatIssue ?? schedules.data[0]).id },
              blockingReason: getActionCapability("run_job_now", { targetId: (heartbeatIssue ?? schedules.data[0]).id })?.blockingReason ?? null,
            },
            {
              id: "toggle_job",
              label: "Toggle Schedule",
              description: "Disable or re-enable the selected schedule.",
              risk: "low",
              controlMode: getActionCapability("toggle_job", { targetId: (heartbeatIssue ?? schedules.data[0]).id })?.controlMode ?? "overlay",
              sourcePath: getActionCapability("toggle_job", { targetId: (heartbeatIssue ?? schedules.data[0]).id })?.sourcePath ?? `${DB_PATH}::schedule`,
              kind: "action",
              readOnly: false,
              endpoint: `/api/schedules/${(heartbeatIssue ?? schedules.data[0]).id}/actions`,
              body: { scheduleId: (heartbeatIssue ?? schedules.data[0]).id, enabled: !Boolean((heartbeatIssue ?? schedules.data[0]).enabled) },
              blockingReason: getActionCapability("toggle_job", { targetId: (heartbeatIssue ?? schedules.data[0]).id })?.blockingReason ?? null,
            },
          ]
        : [],
      relatedLinks: [{ label: "Scheduler", href: "/scheduler" }, { label: "Logs", href: "/logs?source=scheduler" }],
    },
    {
      id: "approval-backlog",
      slug: "approval-backlog",
      title: "Approval Queue Backlog",
      condition: "Pending approvals are building up and slowing down execution.",
      severity: "medium",
      summary: "Review the oldest pending approvals and confirm whether work should proceed or be blocked.",
      triggerActive: approvalBacklog.length > 0,
      triggerReason: approvalBacklog.length > 0 ? `${approvalBacklog.length} approvals are pending.` : "No approval backlog detected.",
      sourcePath: `${DB_PATH}::approval + ${OPENCLAW_APPROVALS_PATH}`,
      steps: [
        { id: "approval-read", title: "Review approval context", detail: "Inspect the risk, preview, and task impact first.", readOnly: true, risk: "low", controlMode: "overlay", actionId: null },
        { id: "approval-resolve", title: "Approve or reject", detail: "Release blocked work or explicitly reject it.", readOnly: false, risk: "medium", controlMode: "overlay", actionId: null },
      ],
      actions: approvalBacklog[0]
        ? [
            {
              id: "open_approvals",
              label: "Open Approval Queue",
              description: "Review pending approvals.",
              risk: "low",
              controlMode: "overlay",
              sourcePath: `${DB_PATH}::approval`,
              kind: "check",
              readOnly: true,
              href: "/approvals",
            },
          ]
        : [],
      relatedLinks: [{ label: "Approvals", href: "/approvals" }, { label: "Tasks", href: "/tasks" }],
    },
    {
      id: "noisy-log-spike",
      slug: "noisy-log-spike",
      title: "Noisy Log Spike",
      condition: "High error volume appears in the recent log stream.",
      severity: "medium",
      summary: "Use logs and action history to decide whether this is a real incident or an expected maintenance side-effect.",
      triggerActive: noisyLogSpike,
      triggerReason: noisyLogSpike ? "Recent log volume contains multiple errors or critical events." : "No unusual log spike detected.",
      sourcePath: `${OPENCLAW_LOGS_DIR} + ${DB_PATH}::event_log`,
      steps: [
        { id: "logs-filter", title: "Filter recent errors", detail: "Identify the dominant source and target before acting.", readOnly: true, risk: "low", controlMode: "overlay", actionId: null },
        { id: "logs-history", title: "Compare with recent actions", detail: "Check whether operator actions explain the spike.", readOnly: true, risk: "low", controlMode: "overlay", actionId: null },
      ],
      actions: [
        {
          id: "open_error_logs",
          label: "Open Error Logs",
          description: "Inspect current error and critical events.",
          risk: "low",
          controlMode: "overlay",
          sourcePath: `${OPENCLAW_LOGS_DIR} + ${DB_PATH}::event_log`,
          kind: "check",
          readOnly: true,
          href: "/logs?severity=error",
        },
        {
          id: "open_action_history",
          label: "Open Action History",
          description: "Review recent actions around the spike window.",
          risk: "low",
          controlMode: "overlay",
          sourcePath: `${DB_PATH}::audit_log`,
          kind: "check",
          readOnly: true,
          href: "/actions",
        },
      ],
      relatedLinks: [{ label: "Logs", href: "/logs" }, { label: "Action History", href: "/actions" }],
    },
  ];
}

async function computeRunbooksSnapshot(): Promise<ModuleSnapshot<Runbook[]>> {
  const [data, system, approvals, schedules, logs, incidents, recoveryHistorySnapshot] = await Promise.all([
    computeRunbooks(),
    getSystemSnapshot(),
    getApprovalsSnapshot(),
    getSchedulesSnapshot(),
    getLogsSnapshot(),
    getIncidentsSnapshot(),
    getRecoveryHistorySnapshot(),
  ]);

  return {
    data,
    meta: makeTruthMeta({
      label: "Recovery",
      sourceType: "composite",
      path: `${DB_PATH}::recovery_history + connector runbook registry + ${OPENCLAW_LOGS_DIR}`,
      authoritative: false,
      fallback: false,
      updateCadence: "On request",
      updatedAt: latestTimestamp([
        system.meta.updatedAt,
        approvals.meta.updatedAt,
        schedules.meta.updatedAt,
        logs.meta.updatedAt,
        incidents.meta.updatedAt,
        recoveryHistorySnapshot.meta.updatedAt,
      ]),
      confidence: "derived",
      status: "integrated",
      note: "Recovery guidance is derived from system, approval, scheduler, incident, log, and recovery-history snapshots.",
    }),
  };
}

export async function getRunbooksSnapshot(): Promise<ModuleSnapshot<Runbook[]>> {
  const { value, diagnostics } = await getCachedValueWithDiagnostics(CACHE_PREFIX.runbooks, CACHE_WINDOWS.runbooks, computeRunbooksSnapshot);
  return withSnapshotDiagnostics(value, diagnostics, STALE_THRESHOLDS.recovery);
}

export async function getRunbooks(): Promise<Runbook[]> {
  return (await getRunbooksSnapshot()).data;
}

export async function runRecoveryAction(runbookId: string, actionId: string, params?: Record<string, unknown>) {
  const runbooks = await getRunbooks();
  const runbook = runbooks.find((entry) => entry.id === runbookId || entry.slug === runbookId);
  if (!runbook) {
    throw new Error("Runbook not found");
  }
  const action = runbook.actions.find((entry) => entry.id === actionId);
  if (!action || action.kind !== "action") {
    throw new Error("Recovery action not found");
  }

  try {
    let result: ControlActionResult;
    if (action.id === "restart_gateway") {
      result = await restartGateway();
    } else if (action.id === "run_doctor") {
      result = await runDoctor();
    } else if (action.id === "rerun_task") {
      const taskId = String(params?.taskId ?? "");
      result = await rerunTask(taskId);
    } else if (action.id === "kill_task") {
      const taskId = String(params?.taskId ?? "");
      result = await killTask(taskId);
    } else if (action.id === "ping_agent") {
      const agentId = String(params?.agentId ?? "main");
      result = await pingAgent(agentId);
    } else if (action.id === "run_job_now") {
      const scheduleId = String(params?.scheduleId ?? "");
      result = await runJobNow(scheduleId);
    } else if (action.id === "toggle_job") {
      const scheduleId = String(params?.scheduleId ?? "");
      result = await toggleJob(scheduleId, Boolean(params?.enabled));
    } else {
      throw new Error("Unsupported recovery action");
    }

    writeRecoveryHistory({
      runbook_id: runbook.id,
      action_id: action.id,
      actor: "operator",
      target_type: result.targetType,
      target_id: result.targetId,
      target_label: action.label,
      control_mode: result.controlMode,
      result: result.message,
      status: result.status ?? "completed",
      source_path: result.sourcePath ?? action.sourcePath,
    });

    return result;
  } catch (error) {
    writeRecoveryHistory({
      runbook_id: runbook.id,
      action_id: action.id,
      actor: "operator",
      target_type: action.id.includes("task") ? "task" : action.id.includes("job") ? "schedule" : "system",
      target_id:
        String(params?.taskId ?? params?.scheduleId ?? params?.agentId ?? action.id),
      target_label: action.label,
      control_mode: action.controlMode,
      result: error instanceof Error ? error.message : "Recovery action failed.",
      status: "failed",
      source_path: action.sourcePath,
    });
    throw error;
  }
}

export async function pauseSystem() {
  return runAuditedAction(
    {
      action: "pause_system",
      targetType: "control_state",
      targetId: "1",
      risk: "medium",
      controlMode: "overlay",
      sourcePath: `${DB_PATH}::control_state`,
    },
    async () => {
      const current = getControlStateRecord();
      database().prepare("UPDATE control_state SET system_paused = ?, updated_at = ? WHERE id = 1").run(current.systemPaused ? 0 : 1, timestamp());
      writeEvent("system", current.systemPaused ? "info" : "warning", "pause_system", current.systemPaused ? "System resumed." : "System pause requested.");
      const state = getControlStateRecord();
      return {
        data: state,
        message: current.systemPaused ? "System resume overlay recorded." : "System pause overlay recorded.",
        sourcePath: `${DB_PATH}::control_state`,
      };
    },
  );
}

export async function restartGateway() {
  const capability = getActionCapability("restart_gateway") ?? {
    controlMode: "native" as const,
    sourcePath: `${OPENCLAW_BIN} gateway restart`,
  };
  return runAuditedAction(
    {
      action: "restart_gateway",
      targetType: "gateway",
      targetId: "local",
      risk: "critical",
      controlMode: capability.controlMode,
      sourcePath: capability.sourcePath,
      targetLabel: "Gateway",
    },
    async () => {
      runOpenClaw(["gateway", "restart"]);
      database().prepare("UPDATE control_state SET gateway_online = 1, system_paused = 0, updated_at = ? WHERE id = 1").run(timestamp());
      writeEvent("gateway", "critical", "restart_gateway", "OpenClaw gateway restart requested via CLI.");
      return {
        message: "Native OpenClaw gateway restart requested via CLI.",
        sourcePath: capability.sourcePath,
        targetLabel: "Gateway",
      };
    },
  );
}

export async function runDoctor() {
  const capability = getActionCapability("run_doctor") ?? {
    controlMode: "native" as const,
    sourcePath: `${OPENCLAW_BIN} doctor --non-interactive`,
  };
  return runAuditedAction(
    {
      action: "run_doctor",
      targetType: "system",
      targetId: "doctor",
      risk: "medium",
      controlMode: capability.controlMode,
      sourcePath: capability.sourcePath,
      targetLabel: "Doctor",
    },
    async () => {
      const output = runOpenClaw(["doctor", "--non-interactive"]);
      const summary =
        output
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
          .slice(-6)
          .join(" | ") || "Doctor completed without output.";
      writeEvent("system", "info", "run_doctor", summary, "openclaw");
      return {
        data: { summary, output },
        message: summary,
        sourcePath: capability.sourcePath,
        targetLabel: "Doctor",
        details: output,
      };
    },
  );
}

export async function getLiveEvents() {
  const logs = await getLogs();
  if (logs.length > 0) {
    return logs.slice(0, 20);
  }
  return [
    {
      id: uid("fallback"),
      timestamp: timestamp(),
      source: "fallback",
      agent: null,
      severity: "info",
      event_type: "heartbeat_fallback",
      message: "No real OpenClaw logs were available; showing fallback live activity.",
      task_id: null,
      incident_id: null,
    } satisfies EventLog,
  ];
}

export async function searchWorkspace(query: string) {
  const q = query.trim().toLowerCase();
  if (!q) {
    return [] as SearchResult[];
  }

  const [agents, tasks, approvals, incidents, memory, docs, projects] = await Promise.all([
    getAgents(),
    getTasks(),
    getApprovals(),
    getIncidents(),
    getMemoryFiles(),
    getDocs(),
    getProjects(),
  ]);

  const results: SearchResult[] = [];
  agents.forEach((agent) => {
    if (`${agent.name} ${agent.role} ${agent.machine}`.toLowerCase().includes(q)) {
      results.push({ id: agent.id, type: "agent", title: agent.name, subtitle: `${agent.role} • ${agent.status}`, href: `/agents?focus=${agent.id}` });
    }
  });
  tasks.forEach((task) => {
    if (`${task.title} ${task.description}`.toLowerCase().includes(q)) {
      results.push({
        id: task.id,
        type: "task",
        title: task.title,
        subtitle: `${task.status.replaceAll("_", " ")} • ${task.assigned_agent ?? "Unassigned"}`,
        href: `/tasks?focus=${task.id}`,
      });
    }
  });
  approvals.forEach((approval) => {
    if (`${approval.action_type} ${approval.reason}`.toLowerCase().includes(q)) {
      results.push({
        id: approval.id,
        type: "approval",
        title: approval.action_type.replaceAll("_", " "),
        subtitle: `${approval.agent} • ${approval.status}`,
        href: `/approvals?focus=${approval.id}`,
      });
    }
  });
  incidents.forEach((incident) => {
    if (`${incident.title} ${incident.type}`.toLowerCase().includes(q)) {
      results.push({
        id: incident.id,
        type: "incident",
        title: incident.title,
        subtitle: `${incident.severity} • ${incident.status}`,
        href: `/incidents?focus=${incident.id}`,
      });
    }
  });
  memory.forEach((file) => {
    if (`${file.title} ${file.path}`.toLowerCase().includes(q)) {
      results.push({
        id: file.id,
        type: "memory",
        title: file.title,
        subtitle: `${file.kind} • ${file.path}`,
        href: `/memory?selected=${encodeURIComponent(file.path)}`,
      });
    }
  });
  docs.forEach((doc) => {
    if (`${doc.title} ${doc.path} ${doc.tags}`.toLowerCase().includes(q)) {
      results.push({
        id: doc.id,
        type: "doc",
        title: doc.title,
        subtitle: `${doc.file_type} • ${doc.tags || "No tags"}`,
        href: `/docs?selected=${encodeURIComponent(doc.path)}`,
      });
    }
  });
  projects.forEach((project) => {
    if (`${project.name} ${project.description}`.toLowerCase().includes(q)) {
      results.push({
        id: project.id,
        type: "project",
        title: project.name,
        subtitle: `${project.status} • ${project.progress}%`,
        href: `/projects?focus=${project.id}`,
      });
    }
  });

  return results.slice(0, 14);
}
