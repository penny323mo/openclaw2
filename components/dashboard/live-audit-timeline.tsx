"use client";

import { useMemo, useState } from "react";
import { Badge } from "@/components/shared/badge";
import { CardListItem } from "@/components/shared/card-list-item";
import { DetailsDisclosure } from "@/components/shared/details-disclosure";
import { Panel } from "@/components/shared/panel";
import { SectionHeader } from "@/components/shared/section-header";
import { StatCard } from "@/components/shared/stat-card";
import { useCorrelatedAuditEvents } from "@/lib/dashboard/snapshot-selectors";
import {
  applyAuditFilter,
  computeFrequencySummary,
  EMPTY_FILTER,
  type AuditFilter,
  type AuditFilterEntityKind,
  type CorrelatedAuditEntry,
} from "@/lib/dashboard/audit-correlation";
import type { AuditEvent, AuditEventType, RiskLevel } from "@/lib/types/openclaw";

// ---------------------------------------------------------------------------
// Display helpers
// ---------------------------------------------------------------------------

const TYPE_LABEL: Record<string, string> = {
  task_created: "Task Created",
  task_started: "Task Started",
  task_completed: "Task Completed",
  task_failed: "Task Failed",
  task_retry: "Task Retry",
  task_cancelled: "Task Cancelled",
  approval_requested: "Approval Requested",
  approval_approved: "Approval Approved",
  approval_rejected: "Approval Rejected",
  incident_created: "Incident Created",
  incident_resolved: "Incident Resolved",
  agent_connected: "Agent Connected",
  agent_disconnected: "Agent Disconnected",
  system_action: "System Action",
};

const TYPE_TONE: Record<string, "success" | "warning" | "danger" | "info"> = {
  task_completed: "success",
  task_failed: "danger",
  task_cancelled: "warning",
  approval_approved: "success",
  approval_rejected: "danger",
  incident_created: "danger",
  incident_resolved: "success",
  agent_disconnected: "warning",
};

const RISK_TONE: Record<RiskLevel, "success" | "warning" | "danger" | "info"> = {
  low: "info",
  medium: "warning",
  high: "danger",
  critical: "danger",
};

function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      timeZone: "UTC",
    });
  } catch {
    return iso;
  }
}

function hasMetadata(event: AuditEvent): boolean {
  return event.metadata != null && Object.keys(event.metadata).length > 0;
}

// ---------------------------------------------------------------------------
// Filter bar
// ---------------------------------------------------------------------------

const ENTITY_OPTIONS: { value: AuditFilterEntityKind; label: string }[] = [
  { value: "all", label: "All" },
  { value: "task", label: "Tasks" },
  { value: "agent", label: "Agents" },
  { value: "approval", label: "Approvals" },
  { value: "incident", label: "Incidents" },
];

const EVENT_TYPE_OPTIONS: { value: AuditEventType | "all"; label: string }[] = [
  { value: "all", label: "All Types" },
  { value: "task_created", label: "Task Created" },
  { value: "task_started", label: "Task Started" },
  { value: "task_completed", label: "Task Completed" },
  { value: "task_failed", label: "Task Failed" },
  { value: "approval_approved", label: "Approved" },
  { value: "approval_rejected", label: "Rejected" },
  { value: "incident_created", label: "Incident Created" },
  { value: "incident_resolved", label: "Incident Resolved" },
  { value: "system_action", label: "System Action" },
];

const selectClass =
  "rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-soft focus:border-sky-400/40 focus:outline-none";

function FilterBar({
  filter,
  onChange,
}: {
  filter: AuditFilter;
  onChange: (f: AuditFilter) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <select
        className={selectClass}
        value={filter.entityKind}
        onChange={(e) => onChange({ ...filter, entityKind: e.target.value as AuditFilterEntityKind })}
      >
        {ENTITY_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      <select
        className={selectClass}
        value={filter.eventType}
        onChange={(e) => onChange({ ...filter, eventType: e.target.value as AuditEventType | "all" })}
      >
        {EVENT_TYPE_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Focus detail panel — shown when an entry is selected
// ---------------------------------------------------------------------------

function FocusDetail({ entry }: { entry: CorrelatedAuditEntry }) {
  const { event, task, agent, approval, incident, relatedEvents } = entry;

  return (
    <div className="space-y-4 rounded-3xl border border-sky-400/20 bg-sky-400/5 p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-info">Event Detail</p>

      {/* Summary row */}
      <div className="grid gap-2 text-sm">
        <p className="text-white">{TYPE_LABEL[event.type] ?? event.type}: <span className="text-soft">{event.action.replaceAll("_", " ")}</span></p>
        {event.result ? <p className="text-soft">{event.result}</p> : null}
        <p className="text-xs text-muted">{formatTimestamp(event.timestamp)}</p>
      </div>

      {/* Linked entities */}
      <div className="grid gap-3 md:grid-cols-2">
        {task ? (
          <CardListItem
            title={task.title}
            subtitle={`Task · ${task.status} · ${task.risk_level}`}
            trailing={<Badge tone={task.status === "done" ? "success" : task.status === "failed" ? "danger" : "info"}>{task.status}</Badge>}
          />
        ) : null}
        {agent ? (
          <CardListItem
            title={agent.name}
            subtitle={`Agent · ${agent.role} · ${agent.machine}`}
            trailing={<Badge tone={agent.status === "online" || agent.status === "idle" ? "success" : agent.status === "offline" ? "danger" : "warning"}>{agent.status}</Badge>}
          />
        ) : null}
        {approval ? (
          <CardListItem
            title={approval.action_type.replaceAll("_", " ")}
            subtitle={`Approval · ${approval.reason}`}
            trailing={<Badge tone={approval.status === "approved" ? "success" : approval.status === "rejected" ? "danger" : "warning"}>{approval.status}</Badge>}
          />
        ) : null}
        {incident ? (
          <CardListItem
            title={incident.title}
            subtitle={`Incident · ${incident.type} · ${incident.severity}`}
            trailing={<Badge tone={incident.status === "resolved" ? "success" : "danger"}>{incident.status}</Badge>}
          />
        ) : null}
      </div>

      {/* Related events chain */}
      {relatedEvents.length > 0 ? (
        <DetailsDisclosure summary={`Related events (${relatedEvents.length})`}>
          <div className="space-y-2">
            {relatedEvents.slice(0, 6).map((re) => (
              <div key={re.id} className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <Badge tone={TYPE_TONE[re.type] ?? "info"}>
                    {TYPE_LABEL[re.type] ?? re.type}
                  </Badge>
                  <span className="text-soft">{re.action.replaceAll("_", " ")}</span>
                </div>
                <span className="text-muted">{formatTimestamp(re.timestamp)}</span>
              </div>
            ))}
          </div>
        </DetailsDisclosure>
      ) : null}

      {/* Metadata */}
      {hasMetadata(event) ? (
        <DetailsDisclosure summary="Metadata">
          <pre className="whitespace-pre-wrap text-xs text-soft">
            {JSON.stringify(event.metadata, null, 2)}
          </pre>
        </DetailsDisclosure>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

const TIMELINE_LIMIT = 40;

export function LiveAuditTimeline() {
  const correlated = useCorrelatedAuditEvents(TIMELINE_LIMIT);
  const [filter, setFilter] = useState<AuditFilter>(EMPTY_FILTER);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const events = applyAuditFilter(correlated.map((c) => c.event), filter);
    const idSet = new Set(events.map((e) => e.id));
    return correlated.filter((c) => idSet.has(c.event.id));
  }, [correlated, filter]);

  const freq = useMemo(
    () => computeFrequencySummary(correlated.map((c) => c.event)),
    [correlated],
  );

  const focused = focusedId ? filtered.find((c) => c.event.id === focusedId) : null;

  return (
    <Panel>
      <div className="space-y-4">
        <SectionHeader
          eyebrow="Audit Timeline"
          trailing={<Badge tone="info">{filtered.length}</Badge>}
        />

        {/* Frequency summary */}
        <div className="grid gap-3 md:grid-cols-4">
          <StatCard label="Total" value={freq.total} detail="Recent events" />
          <StatCard label="Approvals" value={freq.approvals} detail="Requested / decided" />
          <StatCard label="Incidents" value={freq.incidents} detail="Created / resolved" />
          <StatCard label="Failures" value={freq.failures} detail="Task failures" />
        </div>

        {/* Filters */}
        <FilterBar filter={filter} onChange={setFilter} />

        {/* Focus detail */}
        {focused ? <FocusDetail entry={focused} /> : null}

        {/* Event list */}
        {filtered.length === 0 ? (
          <p className="text-sm text-soft">No matching audit events.</p>
        ) : (
          <div className="space-y-3">
            {filtered.map((entry) => {
              const { event } = entry;
              const isFocused = focusedId === event.id;
              return (
                <article
                  key={event.id}
                  className={`cursor-pointer rounded-3xl border p-4 transition-colors ${
                    isFocused
                      ? "border-sky-400/30 bg-sky-400/5"
                      : "border-white/8 bg-black/20 hover:border-white/15"
                  }`}
                  onClick={() => setFocusedId(isFocused ? null : event.id)}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={TYPE_TONE[event.type] ?? "info"}>
                          {TYPE_LABEL[event.type] ?? event.type}
                        </Badge>
                        {event.risk_level ? (
                          <Badge tone={RISK_TONE[event.risk_level]}>
                            {event.risk_level}
                          </Badge>
                        ) : null}
                        {entry.relatedEvents.length > 0 ? (
                          <span className="text-[10px] uppercase tracking-[0.16em] text-muted">
                            +{entry.relatedEvents.length} related
                          </span>
                        ) : null}
                      </div>
                      <p className="text-sm font-medium text-white">{event.action.replaceAll("_", " ")}</p>
                      {event.result ? (
                        <p className="text-sm text-soft">{event.result}</p>
                      ) : null}
                    </div>
                    <div className="text-right">
                      <p className="text-xs uppercase tracking-[0.16em] text-muted">
                        {formatTimestamp(event.timestamp)}
                      </p>
                      {entry.agent ? (
                        <p className="mt-1 text-xs text-info">{entry.agent.name}</p>
                      ) : event.agent_id ? (
                        <p className="mt-1 text-xs text-muted">{event.agent_id}</p>
                      ) : null}
                    </div>
                  </div>

                  {/* Entity chips — resolved names instead of raw IDs */}
                  {(entry.task || entry.approval || entry.incident) ? (
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs uppercase tracking-[0.16em] text-muted">
                      {entry.task ? (
                        <span className="text-info">Task: {entry.task.title}</span>
                      ) : null}
                      {entry.approval ? (
                        <span className="text-warn">Approval: {entry.approval.action_type.replaceAll("_", " ")}</span>
                      ) : null}
                      {entry.incident ? (
                        <span className="text-danger">Incident: {entry.incident.title}</span>
                      ) : null}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </Panel>
  );
}
