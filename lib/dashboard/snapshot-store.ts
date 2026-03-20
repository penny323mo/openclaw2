/**
 * Reactive Snapshot Store — Phase 3.3 foundation
 *
 * Client-side store that holds entity maps hydrated from server snapshots
 * and updated incrementally via SSE deltas (wired in Step 3.5).
 *
 * Supported entity sets (initial): tasks, agents, events.
 * Extensible to: incidents, approvals, schedules (add module key + map).
 */

import type { Agent, Approval, AuditEvent, Incident, Task, EventLog } from "@/lib/types/openclaw";

// ---------------------------------------------------------------------------
// SSE v2 payload types (shared between server endpoint and client consumer)
// ---------------------------------------------------------------------------

export type SSEv2DeltaPayload = {
  event: "snapshot_delta";
  module: StoreModuleKey;
  /** "patch" upserts fields, "remove" deletes by id. */
  action: "patch" | "remove";
  entityId: string;
  fields?: Record<string, unknown>;
  seq: number;
};

export type SSEv2MetricPayload = {
  event: "metric_tick";
  metrics: Record<string, number>;
  ts: number;
  seq: number;
};

export type SSEv2AuditAppendPayload = {
  event: "audit_append";
  events: AuditEvent[];
  seq: number;
};

// ---------------------------------------------------------------------------
// Module registry — add a key here to extend the store to a new entity type
// ---------------------------------------------------------------------------

/** Modules currently tracked in the store. */
export type StoreModuleKey = "tasks" | "agents" | "incidents" | "approvals" | "events";

/** Map from module key to its entity type. */
export type StoreEntityMap = {
  tasks: Task;
  agents: Agent;
  incidents: Incident;
  approvals: Approval;
  events: EventLog;
};

// ---------------------------------------------------------------------------
// Metric history (type-level placeholder — populated in Step 3.5+)
// ---------------------------------------------------------------------------

export type MetricSample = {
  /** Metric key, e.g. "system.cpuPercent" */
  key: string;
  value: number;
  ts: number; // epoch ms
};

// ---------------------------------------------------------------------------
// Store state
// ---------------------------------------------------------------------------

export type SSEConnectionStatus = "connecting" | "open" | "error" | "closed";

export type SnapshotStoreState = {
  /** Entity maps keyed by id. */
  tasks: Map<string, Task>;
  agents: Map<string, Agent>;
  incidents: Map<string, Incident>;
  approvals: Map<string, Approval>;

  /**
   * Events are append-only and capped.
   * Using an array (not a Map) because events are consumed chronologically
   * and the activity stream reads them in order.
   */
  events: EventLog[];

  /**
   * Audit timeline — append-only, capped, ordered by timestamp ascending.
   * Separate from entity stores; powers causality inspection.
   */
  audit: AuditEvent[];

  /** Ring-buffer metric history per metric key. */
  metricHistory: Map<string, MetricSample[]>;

  /** Last applied sequence number from the SSE channel. */
  seq: number;

  /** Epoch ms of the last full snapshot hydration / sync. */
  lastFullSync: number;

  /** Current SSE EventSource connection status. */
  sseStatus: SSEConnectionStatus;

  /** Epoch ms of the last received delta or metric tick. */
  lastDeltaAt: number;
};

/** Max events retained in the store. */
const MAX_EVENTS = 200;

/** Max audit events retained in the store. */
const MAX_AUDIT_EVENTS = 500;

/** Max metric samples per key. */
const MAX_METRIC_SAMPLES = 120;

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export type StoreAction =
  | HydrateAction
  | PatchAction
  | RemoveAction
  | MetricTickAction
  | FullSyncAction
  | SSEStatusAction
  | DeltaReceivedAction
  | HydrateAuditAction
  | AuditAppendAction;

/** Bulk-load entities from a server snapshot. */
type HydrateAction = {
  type: "HYDRATE";
  module: StoreModuleKey;
  data: StoreEntityMap[StoreModuleKey][];
};

/** Apply a partial update to a single entity. */
type PatchAction = {
  type: "PATCH";
  module: StoreModuleKey;
  entityId: string;
  fields: Record<string, unknown>;
};

/** Remove a single entity by id. */
type RemoveAction = {
  type: "REMOVE";
  module: StoreModuleKey;
  entityId: string;
};

/** Append a metric sample. */
type MetricTickAction = {
  type: "METRIC_TICK";
  key: string;
  value: number;
  ts: number;
};

/** Mark a full resync (e.g. after a seq gap). Resets seq and timestamp. */
type FullSyncAction = {
  type: "FULL_SYNC";
  seq: number;
};

/** Update SSE connection status. */
type SSEStatusAction = {
  type: "SSE_STATUS";
  status: SSEConnectionStatus;
};

/** Mark that a delta or metric was received (updates lastDeltaAt). */
type DeltaReceivedAction = {
  type: "DELTA_RECEIVED";
};

/** Bulk-load audit events from server snapshot. */
type HydrateAuditAction = {
  type: "HYDRATE_AUDIT";
  events: AuditEvent[];
};

/** Append new audit events from SSE. */
type AuditAppendAction = {
  type: "AUDIT_APPEND";
  events: AuditEvent[];
};

// ---------------------------------------------------------------------------
// Initial state factory
// ---------------------------------------------------------------------------

export function createInitialState(): SnapshotStoreState {
  return {
    tasks: new Map(),
    agents: new Map(),
    incidents: new Map(),
    approvals: new Map(),
    events: [],
    audit: [],
    metricHistory: new Map(),
    seq: 0,
    lastFullSync: 0,
    sseStatus: "connecting",
    lastDeltaAt: 0,
  };
}

// ---------------------------------------------------------------------------
// Reducer
// ---------------------------------------------------------------------------

export function snapshotReducer(
  state: SnapshotStoreState,
  action: StoreAction,
): SnapshotStoreState {
  switch (action.type) {
    case "HYDRATE":
      return handleHydrate(state, action);
    case "PATCH":
      return handlePatch(state, action);
    case "REMOVE":
      return handleRemove(state, action);
    case "METRIC_TICK":
      return handleMetricTick(state, action);
    case "FULL_SYNC":
      return handleFullSync(state, action);
    case "SSE_STATUS":
      return { ...state, sseStatus: action.status };
    case "DELTA_RECEIVED":
      return { ...state, lastDeltaAt: Date.now() };
    case "HYDRATE_AUDIT":
      return { ...state, audit: action.events.slice(-MAX_AUDIT_EVENTS), lastFullSync: Date.now() };
    case "AUDIT_APPEND": {
      const audit = [...state.audit, ...action.events].slice(-MAX_AUDIT_EVENTS);
      return { ...state, audit };
    }
    default:
      return state;
  }
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

function handleHydrate(
  state: SnapshotStoreState,
  action: HydrateAction,
): SnapshotStoreState {
  const { module, data } = action;

  if (module === "events") {
    const events = (data as EventLog[]).slice(-MAX_EVENTS);
    return { ...state, events, lastFullSync: Date.now() };
  }

  // For map-based modules (tasks, agents)
  const map = new Map<string, StoreEntityMap[typeof module]>();
  for (const entity of data as Array<{ id: string }>) {
    map.set(entity.id, entity as StoreEntityMap[typeof module]);
  }

  return { ...state, [module]: map, lastFullSync: Date.now() };
}

function handlePatch(
  state: SnapshotStoreState,
  action: PatchAction,
): SnapshotStoreState {
  const { module, entityId, fields } = action;

  if (module === "events") {
    // Patch on events = append a new event
    const incoming = { id: entityId, ...fields } as EventLog;
    const events = [...state.events, incoming].slice(-MAX_EVENTS);
    return { ...state, events };
  }

  const map = state[module] as Map<string, Record<string, unknown>>;
  const existing = map.get(entityId);
  if (!existing) return state; // cannot patch unknown entity

  const updated = new Map(map);
  updated.set(entityId, { ...existing, ...fields });
  return { ...state, [module]: updated };
}

function handleRemove(
  state: SnapshotStoreState,
  action: RemoveAction,
): SnapshotStoreState {
  const { module, entityId } = action;

  if (module === "events") {
    const events = state.events.filter((e) => e.id !== entityId);
    return { ...state, events };
  }

  const map = state[module] as Map<string, unknown>;
  if (!map.has(entityId)) return state;

  const updated = new Map(map);
  updated.delete(entityId);
  return { ...state, [module]: updated };
}

function handleMetricTick(
  state: SnapshotStoreState,
  action: MetricTickAction,
): SnapshotStoreState {
  const { key, value, ts } = action;
  const history = new Map(state.metricHistory);
  const samples = [...(history.get(key) ?? []), { key, value, ts }].slice(
    -MAX_METRIC_SAMPLES,
  );
  history.set(key, samples);
  return { ...state, metricHistory: history };
}

function handleFullSync(
  state: SnapshotStoreState,
  action: FullSyncAction,
): SnapshotStoreState {
  return {
    ...state,
    seq: action.seq,
    lastFullSync: Date.now(),
  };
}
