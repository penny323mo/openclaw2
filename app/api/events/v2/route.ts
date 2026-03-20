import {
  getAgentsSnapshot,
  getApprovalsSnapshot,
  getAuditSnapshot,
  getIncidentsSnapshot,
  getLiveEvents,
  getTasksSnapshot,
} from "@/lib/openclaw/connector";
import type {
  SSEv2AuditAppendPayload,
  SSEv2DeltaPayload,
  SSEv2MetricPayload,
  StoreModuleKey,
} from "@/lib/dashboard/snapshot-store";
import { obsNextSeq, obsTrackEmit, sseV2Obs } from "@/lib/dashboard/sse-v2-obs";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const encoder = new TextEncoder();

function sseFrame(event: string, data: unknown): Uint8Array {
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

// ---------------------------------------------------------------------------
// Sequence counter — delegated to shared obs module (per-process, monotonic).
// ---------------------------------------------------------------------------

const nextSeq = obsNextSeq;

// ---------------------------------------------------------------------------
// Snapshot diffing — produces deltas by comparing previous vs current
// ---------------------------------------------------------------------------

type EntityRecord = Record<string, unknown>;

function diffEntities(
  module: StoreModuleKey,
  prev: Map<string, EntityRecord>,
  curr: Map<string, EntityRecord>,
): SSEv2DeltaPayload[] {
  const deltas: SSEv2DeltaPayload[] = [];

  // Changed or added
  for (const [id, entity] of curr) {
    const old = prev.get(id);
    if (!old || JSON.stringify(old) !== JSON.stringify(entity)) {
      deltas.push({
        event: "snapshot_delta",
        module,
        action: "patch",
        entityId: id,
        fields: entity,
        seq: nextSeq(),
      });
    }
  }

  // Removed
  for (const id of prev.keys()) {
    if (!curr.has(id)) {
      deltas.push({
        event: "snapshot_delta",
        module,
        action: "remove",
        entityId: id,
        seq: nextSeq(),
      });
    }
  }

  return deltas;
}

function toMap(arr: Array<{ id: string } & Record<string, unknown>>): Map<string, EntityRecord> {
  const map = new Map<string, EntityRecord>();
  for (const item of arr) {
    map.set(item.id, item as EntityRecord);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Metric extraction from system status
// ---------------------------------------------------------------------------

function extractMetrics(
  tasks: Array<{ status: string }>,
  agents: Array<{ status: string }>,
  incidents: Array<{ status: string }>,
  approvals: Array<{ status: string }>,
): SSEv2MetricPayload {
  const activeTasks = tasks.filter((t) => t.status === "in_progress").length;
  const queuedTasks = tasks.filter((t) =>
    ["backlog", "waiting_approval", "blocked"].includes(t.status),
  ).length;
  const failedTasks = tasks.filter((t) => t.status === "failed").length;
  const connectedAgents = agents.filter((a) =>
    ["online", "idle", "degraded"].includes(a.status),
  ).length;
  const activeIncidents = incidents.filter((i) => i.status !== "resolved").length;
  const pendingApprovals = approvals.filter((a) => a.status === "pending").length;

  return {
    event: "metric_tick",
    metrics: {
      activeTasks,
      queuedTasks,
      failedTasks,
      connectedAgents,
      totalAgents: agents.length,
      activeIncidents,
      totalIncidents: incidents.length,
      pendingApprovals,
    },
    ts: Date.now(),
    seq: nextSeq(),
  };
}

// ---------------------------------------------------------------------------
// SSE v2 stream
// ---------------------------------------------------------------------------

const POLL_INTERVAL_MS = 5_000;

export async function GET(request: Request) {
  let interval: ReturnType<typeof setInterval> | undefined;
  let closed = false;
  // Guard: ensures activeConnections is decremented exactly once regardless of
  // whether the disconnect is detected via request.signal or ReadableStream.cancel().
  let decremented = false;

  function cleanup() {
    if (decremented) return;
    decremented = true;
    closed = true;
    if (interval) clearInterval(interval);
    sseV2Obs.activeConnections = Math.max(0, sseV2Obs.activeConnections - 1);
    sseV2Obs.totalClosed += 1;
  }

  const stream = new ReadableStream({
    async start(controller) {
      sseV2Obs.activeConnections += 1;
      sseV2Obs.totalOpened += 1;

      // Primary disconnect detection: request.signal fires on abrupt client
      // disconnect (browser crash, network drop, fetch abort) in addition to
      // clean closes. This is more reliable than ReadableStream.cancel() alone,
      // which only fires when the framework explicitly calls it.
      request.signal.addEventListener("abort", cleanup, { once: true });

      const emit = (event: string, payload: SSEv2DeltaPayload | SSEv2MetricPayload | SSEv2AuditAppendPayload) => {
        if (closed) return;
        try {
          controller.enqueue(sseFrame(event, payload));
          obsTrackEmit(event);
        } catch {
          cleanup();
        }
      };

      // --- Initial snapshots (baseline for diffing) ---
      let prevTasks: Map<string, EntityRecord>;
      let prevAgents: Map<string, EntityRecord>;
      let prevIncidents: Map<string, EntityRecord>;
      let prevApprovals: Map<string, EntityRecord>;
      let prevEventIds: Set<string>;
      let prevAuditIds: Set<string>;

      try {
        const [tasksSnap, agentsSnap, incidentsSnap, approvalsSnap, events, auditEvents] = await Promise.all([
          getTasksSnapshot(),
          getAgentsSnapshot(),
          getIncidentsSnapshot(),
          getApprovalsSnapshot(),
          getLiveEvents(),
          getAuditSnapshot(),
        ]);
        prevTasks = toMap(tasksSnap.data as Array<{ id: string } & Record<string, unknown>>);
        prevAgents = toMap(agentsSnap.data as Array<{ id: string } & Record<string, unknown>>);
        prevIncidents = toMap(incidentsSnap.data as Array<{ id: string } & Record<string, unknown>>);
        prevApprovals = toMap(approvalsSnap.data as Array<{ id: string } & Record<string, unknown>>);
        prevEventIds = new Set(events.map((e) => e.id));
        prevAuditIds = new Set(auditEvents.map((e) => e.id));

        // Emit initial metric tick
        emit("metric_tick", extractMetrics(tasksSnap.data, agentsSnap.data, incidentsSnap.data, approvalsSnap.data));
      } catch {
        prevTasks = new Map();
        prevAgents = new Map();
        prevIncidents = new Map();
        prevApprovals = new Map();
        prevEventIds = new Set();
        prevAuditIds = new Set();
      }

      // --- Poll for diffs ---
      interval = setInterval(async () => {
        if (closed) return;
        try {
          const [tasksSnap, agentsSnap, incidentsSnap, approvalsSnap, events, auditEvents] = await Promise.all([
            getTasksSnapshot(),
            getAgentsSnapshot(),
            getIncidentsSnapshot(),
            getApprovalsSnapshot(),
            getLiveEvents(),
            getAuditSnapshot(),
          ]);

          const currTasks = toMap(tasksSnap.data as Array<{ id: string } & Record<string, unknown>>);
          const currAgents = toMap(agentsSnap.data as Array<{ id: string } & Record<string, unknown>>);
          const currIncidents = toMap(incidentsSnap.data as Array<{ id: string } & Record<string, unknown>>);
          const currApprovals = toMap(approvalsSnap.data as Array<{ id: string } & Record<string, unknown>>);

          // Diff tasks, agents, incidents, and approvals
          for (const delta of diffEntities("tasks", prevTasks, currTasks)) {
            emit("snapshot_delta", delta);
          }
          for (const delta of diffEntities("agents", prevAgents, currAgents)) {
            emit("snapshot_delta", delta);
          }
          for (const delta of diffEntities("incidents", prevIncidents, currIncidents)) {
            emit("snapshot_delta", delta);
          }
          for (const delta of diffEntities("approvals", prevApprovals, currApprovals)) {
            emit("snapshot_delta", delta);
          }

          // New events (append-only — no diffing, just emit unseen ids)
          for (const event of events) {
            if (!prevEventIds.has(event.id)) {
              const delta: SSEv2DeltaPayload = {
                event: "snapshot_delta",
                module: "events",
                action: "patch",
                entityId: event.id,
                fields: event as unknown as Record<string, unknown>,
                seq: nextSeq(),
              };
              emit("snapshot_delta", delta);
              prevEventIds.add(event.id);
            }
          }
          // Cap prevEventIds to prevent unbounded growth
          if (prevEventIds.size > 500) {
            const keep = events.map((e) => e.id);
            prevEventIds = new Set(keep);
          }

          // Audit timeline — emit new events since last cursor
          const newAudit = auditEvents.filter((e) => !prevAuditIds.has(e.id));
          if (newAudit.length > 0) {
            const payload: SSEv2AuditAppendPayload = {
              event: "audit_append",
              events: newAudit,
              seq: nextSeq(),
            };
            emit("audit_append", payload);
            for (const e of newAudit) prevAuditIds.add(e.id);
          }
          // Cap prevAuditIds
          if (prevAuditIds.size > 1000) {
            prevAuditIds = new Set(auditEvents.map((e) => e.id));
          }

          // Metric tick every cycle
          emit("metric_tick", extractMetrics(tasksSnap.data, agentsSnap.data, incidentsSnap.data, approvalsSnap.data));

          // Update baselines
          prevTasks = currTasks;
          prevAgents = currAgents;
          prevIncidents = currIncidents;
          prevApprovals = currApprovals;
        } catch {
          // Swallow errors — next cycle will retry.
        }
      }, POLL_INTERVAL_MS);
    },
    // Fallback: some runtimes call cancel() on clean stream close.
    // cleanup() is idempotent — safe to call from both paths.
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
