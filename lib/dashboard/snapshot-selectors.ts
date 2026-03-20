"use client";

import { useMemo } from "react";
import { useSnapshotStore } from "@/components/dashboard/snapshot-store-provider";
import type { Agent, Approval, AuditEvent, EventLog, Incident, Task } from "@/lib/types/openclaw";
import type { MetricSample, SSEConnectionStatus } from "@/lib/dashboard/snapshot-store";
import {
  correlateEvents,
  correlateEvent,
  auditChainForTask,
  auditChainForAgent,
  auditChainForApproval,
  auditChainForIncident,
  type CorrelatedAuditEntry,
} from "@/lib/dashboard/audit-correlation";

// ---------------------------------------------------------------------------
// Entity list selectors
// ---------------------------------------------------------------------------

/** All tasks as a stable array. Re-derives only when the tasks Map changes. */
export function useTasks(): Task[] {
  const { tasks } = useSnapshotStore();
  return useMemo(() => Array.from(tasks.values()), [tasks]);
}

/** All agents as a stable array. */
export function useAgents(): Agent[] {
  const { agents } = useSnapshotStore();
  return useMemo(() => Array.from(agents.values()), [agents]);
}

/** All incidents as a stable array. */
export function useIncidents(): Incident[] {
  const { incidents } = useSnapshotStore();
  return useMemo(() => Array.from(incidents.values()), [incidents]);
}

/** All approvals as a stable array. */
export function useApprovals(): Approval[] {
  const { approvals } = useSnapshotStore();
  return useMemo(() => Array.from(approvals.values()), [approvals]);
}

/** Pending approvals only (status === "pending"). */
export function usePendingApprovals(): Approval[] {
  const { approvals } = useSnapshotStore();
  return useMemo(
    () => Array.from(approvals.values()).filter((a) => a.status === "pending"),
    [approvals],
  );
}

/** Recent events (already an array in the store — returned as-is). */
export function useEvents(): EventLog[] {
  return useSnapshotStore().events;
}

// ---------------------------------------------------------------------------
// Audit timeline selectors
// ---------------------------------------------------------------------------

/** Full audit timeline (ascending timestamp order). */
export function useAuditEvents(): AuditEvent[] {
  return useSnapshotStore().audit;
}

/** Audit events filtered by task id. */
export function useAuditEventsByTask(taskId: string): AuditEvent[] {
  const audit = useSnapshotStore().audit;
  return useMemo(() => audit.filter((e) => e.task_id === taskId), [audit, taskId]);
}

/** Audit events filtered by agent id. */
export function useAuditEventsByAgent(agentId: string): AuditEvent[] {
  const audit = useSnapshotStore().audit;
  return useMemo(() => audit.filter((e) => e.agent_id === agentId), [audit, agentId]);
}

/** Most recent N audit events (newest first). */
export function useRecentAuditEvents(limit: number): AuditEvent[] {
  const audit = useSnapshotStore().audit;
  return useMemo(() => [...audit].reverse().slice(0, limit), [audit, limit]);
}

// ---------------------------------------------------------------------------
// Correlated audit selectors
// ---------------------------------------------------------------------------

/** Recent audit events with linked entity data resolved from store. */
export function useCorrelatedAuditEvents(limit: number): CorrelatedAuditEntry[] {
  const store = useSnapshotStore();
  return useMemo(() => {
    const recent = [...store.audit].reverse().slice(0, limit);
    return correlateEvents(recent, store.tasks, store.agents, store.approvals, store.incidents, store.audit);
  }, [store.audit, store.tasks, store.agents, store.approvals, store.incidents, limit]);
}

/** Single correlated audit event by id. */
export function useCorrelatedAuditEvent(eventId: string): CorrelatedAuditEntry | undefined {
  const store = useSnapshotStore();
  return useMemo(() => {
    const event = store.audit.find((e) => e.id === eventId);
    if (!event) return undefined;
    return correlateEvent(event, store.tasks, store.agents, store.approvals, store.incidents, store.audit);
  }, [store.audit, store.tasks, store.agents, store.approvals, store.incidents, eventId]);
}

/** Audit chain for a task — all events referencing this task, with entity resolution. */
export function useAuditChainForTask(taskId: string): AuditEvent[] {
  const audit = useSnapshotStore().audit;
  return useMemo(() => auditChainForTask(taskId, audit), [audit, taskId]);
}

/** Audit chain for an agent. */
export function useAuditChainForAgent(agentId: string): AuditEvent[] {
  const audit = useSnapshotStore().audit;
  return useMemo(() => auditChainForAgent(agentId, audit), [audit, agentId]);
}

/** Audit chain for an approval. */
export function useAuditChainForApproval(approvalId: string): AuditEvent[] {
  const audit = useSnapshotStore().audit;
  return useMemo(() => auditChainForApproval(approvalId, audit), [audit, approvalId]);
}

/** Audit chain for an incident. */
export function useAuditChainForIncident(incidentId: string): AuditEvent[] {
  const audit = useSnapshotStore().audit;
  return useMemo(() => auditChainForIncident(incidentId, audit), [audit, incidentId]);
}

// ---------------------------------------------------------------------------
// Single-entity selectors
// ---------------------------------------------------------------------------

/** Lookup a single task by id. Stable reference while the entity is unchanged. */
export function useTask(taskId: string): Task | undefined {
  const { tasks } = useSnapshotStore();
  return tasks.get(taskId);
}

/** Lookup a single agent by id. */
export function useAgent(agentId: string): Agent | undefined {
  const { agents } = useSnapshotStore();
  return agents.get(agentId);
}

/** Lookup a single incident by id. */
export function useIncident(incidentId: string): Incident | undefined {
  const { incidents } = useSnapshotStore();
  return incidents.get(incidentId);
}

/** Lookup a single approval by id. */
export function useApproval(approvalId: string): Approval | undefined {
  const { approvals } = useSnapshotStore();
  return approvals.get(approvalId);
}

// ---------------------------------------------------------------------------
// Metric history selector
// ---------------------------------------------------------------------------

const EMPTY_SAMPLES: MetricSample[] = [];

/** Metric ring-buffer for a given key. Returns a stable empty array on miss. */
export function useMetricHistory(metricKey: string): MetricSample[] {
  const { metricHistory } = useSnapshotStore();
  return metricHistory.get(metricKey) ?? EMPTY_SAMPLES;
}

// ---------------------------------------------------------------------------
// Store health selector
// ---------------------------------------------------------------------------

export function useSnapshotHealth(): { seq: number; lastFullSync: number } {
  const { seq, lastFullSync } = useSnapshotStore();
  return useMemo(() => ({ seq, lastFullSync }), [seq, lastFullSync]);
}

// ---------------------------------------------------------------------------
// Stream health selector (SSE status + freshness)
// ---------------------------------------------------------------------------

export type StreamHealthInfo = {
  seq: number;
  lastFullSync: number;
  lastDeltaAt: number;
  sseStatus: SSEConnectionStatus;
};

export function useStreamHealth(): StreamHealthInfo {
  const { seq, lastFullSync, lastDeltaAt, sseStatus } = useSnapshotStore();
  return useMemo(
    () => ({ seq, lastFullSync, lastDeltaAt, sseStatus }),
    [seq, lastFullSync, lastDeltaAt, sseStatus],
  );
}
