"use client";

import { useMemo } from "react";
import { ActionButton } from "@/components/shared/action-button";
import { Badge } from "@/components/shared/badge";
import { CardListItem } from "@/components/shared/card-list-item";
import { Panel } from "@/components/shared/panel";
import { SectionHeader } from "@/components/shared/section-header";
import { StatCard } from "@/components/shared/stat-card";
import { useAgents, useIncidents, useTasks } from "@/lib/dashboard/snapshot-selectors";
import type { Agent, Incident, Task } from "@/lib/types/openclaw";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const SEVERITY_TONE: Record<string, "danger" | "warning" | "info"> = {
  critical: "danger",
  high: "danger",
  medium: "warning",
  low: "info",
};

function severityTone(severity: string) {
  return SEVERITY_TONE[severity] ?? "info";
}

function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    });
  } catch {
    return iso;
  }
}

type CorrelatedIncident = {
  incident: Incident;
  relatedTask: Task | undefined;
  relatedAgent: Agent | undefined;
};

function correlate(
  incidents: Incident[],
  taskMap: Map<string, Task>,
  agentMap: Map<string, Agent>,
): CorrelatedIncident[] {
  return incidents.map((incident) => ({
    incident,
    relatedTask: incident.related_task ? taskMap.get(incident.related_task) : undefined,
    relatedAgent: incident.related_agent ? agentMap.get(incident.related_agent) : undefined,
  }));
}

type PerAgentCount = { agent: Agent; count: number };

function incidentsPerAgent(
  incidents: Incident[],
  agentMap: Map<string, Agent>,
): PerAgentCount[] {
  const counts = new Map<string, number>();
  for (const inc of incidents) {
    if (inc.related_agent) {
      counts.set(inc.related_agent, (counts.get(inc.related_agent) ?? 0) + 1);
    }
  }
  const result: PerAgentCount[] = [];
  for (const [id, count] of counts) {
    const agent = agentMap.get(id);
    if (agent) result.push({ agent, count });
  }
  return result.sort((a, b) => b.count - a.count);
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function IncidentCorrelationPanel() {
  const incidents = useIncidents();
  const tasks = useTasks();
  const agents = useAgents();

  const { taskMap, agentMap } = useMemo(() => {
    const tm = new Map<string, Task>();
    for (const t of tasks) tm.set(t.id, t);
    const am = new Map<string, Agent>();
    for (const a of agents) am.set(a.id, a);
    return { taskMap: tm, agentMap: am };
  }, [tasks, agents]);

  const active = useMemo(
    () => incidents.filter((i) => i.status !== "resolved"),
    [incidents],
  );
  const resolved = useMemo(
    () => incidents.filter((i) => i.status === "resolved"),
    [incidents],
  );
  const correlated = useMemo(
    () => correlate(active, taskMap, agentMap),
    [active, taskMap, agentMap],
  );
  const perAgent = useMemo(
    () => incidentsPerAgent(incidents, agentMap),
    [incidents, agentMap],
  );

  const statusBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const inc of active) {
      counts[inc.status] = (counts[inc.status] ?? 0) + 1;
    }
    return counts;
  }, [active]);

  return (
    <div className="space-y-6">
      {/* Section A — Quick summary */}
      <Panel>
        <div className="space-y-4">
          <SectionHeader
            eyebrow="Incident Summary"
            trailing={
              <Badge tone={active.length > 0 ? "danger" : "success"}>
                {active.length} active
              </Badge>
            }
          />
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Active" value={active.length} detail="Unresolved incidents" large />
            <StatCard label="Resolved" value={resolved.length} detail="Total resolved" />
            <StatCard
              label="By Status"
              value={active.length > 0 ? Object.entries(statusBreakdown).map(([s, c]) => `${s}: ${c}`).join(" · ") : "—"}
              detail={active.length > 0 ? "Open / ack / investigating / mitigated" : "No active incidents"}
            />
            <StatCard
              label="Agents Involved"
              value={perAgent.length}
              detail={
                perAgent.length > 0
                  ? perAgent.map((p) => `${p.agent.name} (${p.count})`).join(", ")
                  : "None"
              }
            />
          </div>
        </div>
      </Panel>

      {/* Section B — Incident list with correlation */}
      <Panel>
        <div className="space-y-4">
          <SectionHeader
            eyebrow="Incident Correlation"
            trailing={
              <Badge tone="info">{correlated.length}</Badge>
            }
          />
          {correlated.length === 0 ? (
            <p className="text-sm text-soft">No active incidents.</p>
          ) : (
            correlated.map(({ incident, relatedTask, relatedAgent }) => (
              <CardListItem
                key={incident.id}
                title={incident.title}
                subtitle={`${incident.type} · ${formatTimestamp(incident.created_at)}`}
                trailing={
                  <Badge tone={severityTone(incident.severity)}>
                    {incident.severity}
                  </Badge>
                }
              >
                <div className="mt-3 space-y-1.5 text-xs uppercase tracking-[0.16em] text-muted">
                  <div className="flex items-center gap-2">
                    <span className="text-soft">Status:</span>
                    <span>{incident.status}</span>
                    {incident.owner ? (
                      <>
                        <span className="text-soft">Owner:</span>
                        <span>{incident.owner}</span>
                      </>
                    ) : null}
                  </div>
                  {relatedTask ? (
                    <div className="flex items-center gap-2">
                      <span className="text-soft">Task:</span>
                      <span className="text-info">{relatedTask.title}</span>
                      <Badge tone={relatedTask.status === "failed" ? "danger" : "info"}>
                        {relatedTask.status}
                      </Badge>
                    </div>
                  ) : incident.related_task ? (
                    <div className="flex items-center gap-2">
                      <span className="text-soft">Task:</span>
                      <span>{incident.related_task}</span>
                    </div>
                  ) : null}
                  {relatedAgent ? (
                    <div className="flex items-center gap-2">
                      <span className="text-soft">Agent:</span>
                      <span className="text-info">{relatedAgent.name}</span>
                      <Badge tone={relatedAgent.status === "online" || relatedAgent.status === "idle" ? "success" : "warning"}>
                        {relatedAgent.status}
                      </Badge>
                    </div>
                  ) : incident.related_agent ? (
                    <div className="flex items-center gap-2">
                      <span className="text-soft">Agent:</span>
                      <span>{incident.related_agent}</span>
                    </div>
                  ) : null}
                </div>
                {incident.status === "open" ? (
                  <div className="mt-3">
                    <ActionButton
                      endpoint={`/api/incidents/${incident.id}/actions`}
                      label="Acknowledge"
                      pendingLabel="Acknowledging…"
                      body={{ action: "acknowledge" }}
                      risk="low"
                      allowInSafeMode
                    />
                  </div>
                ) : null}
              </CardListItem>
            ))
          )}
        </div>
      </Panel>
    </div>
  );
}
