/**
 * Audit correlation — pure helpers for joining audit events with entity stores.
 *
 * All functions are pure (no hooks). They accept store data as arguments
 * and return derived correlation structures. Hook wrappers live in selectors.
 */

import type {
  Agent,
  Approval,
  AuditEvent,
  AuditEventType,
  Incident,
  Task,
} from "@/lib/types/openclaw";

// ---------------------------------------------------------------------------
// Correlated entry
// ---------------------------------------------------------------------------

export type CorrelatedAuditEntry = {
  event: AuditEvent;
  task?: Task;
  agent?: Agent;
  approval?: Approval;
  incident?: Incident;
  relatedEvents: AuditEvent[];
};

// ---------------------------------------------------------------------------
// Core correlation
// ---------------------------------------------------------------------------

export function correlateEvent(
  event: AuditEvent,
  tasks: Map<string, Task>,
  agents: Map<string, Agent>,
  approvals: Map<string, Approval>,
  incidents: Map<string, Incident>,
  audit: AuditEvent[],
): CorrelatedAuditEntry {
  return {
    event,
    task: event.task_id ? tasks.get(event.task_id) : undefined,
    agent: event.agent_id ? agents.get(event.agent_id) : undefined,
    approval: event.approval_id ? approvals.get(event.approval_id) : undefined,
    incident: event.incident_id ? incidents.get(event.incident_id) : undefined,
    relatedEvents: findRelatedEvents(event, audit),
  };
}

export function correlateEvents(
  events: AuditEvent[],
  tasks: Map<string, Task>,
  agents: Map<string, Agent>,
  approvals: Map<string, Approval>,
  incidents: Map<string, Incident>,
  audit: AuditEvent[],
): CorrelatedAuditEntry[] {
  return events.map((e) => correlateEvent(e, tasks, agents, approvals, incidents, audit));
}

// ---------------------------------------------------------------------------
// Related events — events sharing any entity reference with the source
// ---------------------------------------------------------------------------

function findRelatedEvents(source: AuditEvent, audit: AuditEvent[]): AuditEvent[] {
  const refs = new Set<string>();
  if (source.task_id) refs.add(`task:${source.task_id}`);
  if (source.agent_id) refs.add(`agent:${source.agent_id}`);
  if (source.approval_id) refs.add(`approval:${source.approval_id}`);
  if (source.incident_id) refs.add(`incident:${source.incident_id}`);

  if (refs.size === 0) return [];

  const related: AuditEvent[] = [];
  for (const e of audit) {
    if (e.id === source.id) continue;
    if (
      (e.task_id && refs.has(`task:${e.task_id}`)) ||
      (e.agent_id && refs.has(`agent:${e.agent_id}`)) ||
      (e.approval_id && refs.has(`approval:${e.approval_id}`)) ||
      (e.incident_id && refs.has(`incident:${e.incident_id}`))
    ) {
      related.push(e);
      if (related.length >= 10) break; // cap to avoid scanning huge chains
    }
  }
  return related;
}

// ---------------------------------------------------------------------------
// Audit chain — all events for a given entity
// ---------------------------------------------------------------------------

export function auditChainForTask(taskId: string, audit: AuditEvent[]): AuditEvent[] {
  return audit.filter((e) => e.task_id === taskId);
}

export function auditChainForAgent(agentId: string, audit: AuditEvent[]): AuditEvent[] {
  return audit.filter((e) => e.agent_id === agentId);
}

export function auditChainForApproval(approvalId: string, audit: AuditEvent[]): AuditEvent[] {
  return audit.filter((e) => e.approval_id === approvalId);
}

export function auditChainForIncident(incidentId: string, audit: AuditEvent[]): AuditEvent[] {
  return audit.filter((e) => e.incident_id === incidentId);
}

// ---------------------------------------------------------------------------
// Filter types
// ---------------------------------------------------------------------------

export type AuditFilterEntityKind = "all" | "task" | "agent" | "approval" | "incident";

export type AuditFilter = {
  entityKind: AuditFilterEntityKind;
  eventType: AuditEventType | "all";
};

export const EMPTY_FILTER: AuditFilter = { entityKind: "all", eventType: "all" };

export function applyAuditFilter(events: AuditEvent[], filter: AuditFilter): AuditEvent[] {
  let result = events;

  if (filter.entityKind !== "all") {
    result = result.filter((e) => {
      switch (filter.entityKind) {
        case "task": return e.task_id != null;
        case "agent": return e.agent_id != null;
        case "approval": return e.approval_id != null;
        case "incident": return e.incident_id != null;
        default: return true;
      }
    });
  }

  if (filter.eventType !== "all") {
    result = result.filter((e) => e.type === filter.eventType);
  }

  return result;
}

// ---------------------------------------------------------------------------
// Frequency summary
// ---------------------------------------------------------------------------

export type AuditFrequencySummary = {
  total: number;
  approvals: number;
  incidents: number;
  failures: number;
};

export function computeFrequencySummary(events: AuditEvent[]): AuditFrequencySummary {
  let approvals = 0;
  let incidents = 0;
  let failures = 0;
  for (const e of events) {
    if (e.type === "approval_requested" || e.type === "approval_approved" || e.type === "approval_rejected") approvals++;
    if (e.type === "incident_created" || e.type === "incident_resolved") incidents++;
    if (e.type === "task_failed") failures++;
  }
  return { total: events.length, approvals, incidents, failures };
}
