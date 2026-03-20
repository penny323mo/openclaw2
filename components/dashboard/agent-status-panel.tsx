"use client";

import { useMemo } from "react";
import { Badge } from "@/components/shared/badge";
import { CardListItem } from "@/components/shared/card-list-item";
import { Panel } from "@/components/shared/panel";
import { SectionHeader } from "@/components/shared/section-header";
import { StatCard } from "@/components/shared/stat-card";
import { useAgents, useTasks } from "@/lib/dashboard/snapshot-selectors";
import type { Agent, Task } from "@/lib/types/openclaw";

// ---------------------------------------------------------------------------
// Status helpers
// ---------------------------------------------------------------------------

const STATUS_TONE: Record<string, "success" | "warning" | "danger" | "info"> = {
  online: "success",
  idle: "info",
  paused: "warning",
  degraded: "danger",
  offline: "danger",
};

function agentStatusTone(status: string) {
  return STATUS_TONE[status] ?? "info";
}

function formatAge(isoOrMs: string | number): string {
  const ms = typeof isoOrMs === "number" ? Date.now() - isoOrMs : Date.now() - new Date(isoOrMs).getTime();
  if (ms < 1_000) return "<1s";
  if (ms < 60_000) return `${Math.round(ms / 1_000)}s`;
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m`;
  return `${Math.round(ms / 3_600_000)}h`;
}

// ---------------------------------------------------------------------------
// Derived data
// ---------------------------------------------------------------------------

function deriveAgentTask(agent: Agent, tasks: Task[]): Task | undefined {
  return tasks.find(
    (t) => t.assigned_agent === agent.id && t.status === "in_progress",
  );
}

type QueueSummary = {
  executing: number;
  queued: number;
  blocked: number;
  failed: number;
  activeAgents: number;
  degradedAgents: number;
  offlineAgents: number;
};

function deriveQueueSummary(tasks: Task[], agents: Agent[]): QueueSummary {
  return {
    executing: tasks.filter((t) => t.status === "in_progress").length,
    queued: tasks.filter((t) => t.status === "backlog" || t.status === "waiting_approval").length,
    blocked: tasks.filter((t) => t.status === "blocked").length,
    failed: tasks.filter((t) => t.status === "failed").length,
    activeAgents: agents.filter((a) => a.status === "online" || a.status === "idle").length,
    degradedAgents: agents.filter((a) => a.status === "degraded" || a.status === "paused").length,
    offlineAgents: agents.filter((a) => a.status === "offline").length,
  };
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function AgentStatusPanel() {
  const agents = useAgents();
  const tasks = useTasks();

  const queue = useMemo(() => deriveQueueSummary(tasks, agents), [tasks, agents]);

  return (
    <div className="space-y-6">
      {/* Section A — Agent list */}
      <Panel>
        <div className="space-y-4">
          <SectionHeader
            eyebrow="Agent Roster"
            trailing={
              <Badge tone={queue.offlineAgents > 0 ? "danger" : "success"}>
                {queue.activeAgents}/{agents.length}
              </Badge>
            }
          />
          {agents.length === 0 ? (
            <p className="text-sm text-soft">No agents in store yet.</p>
          ) : (
            agents.map((agent) => {
              const activeTask = deriveAgentTask(agent, tasks);
              return (
                <CardListItem
                  key={agent.id}
                  title={agent.name}
                  subtitle={agent.role}
                  trailing={
                    <Badge tone={agentStatusTone(agent.status)}>
                      {agent.status}
                    </Badge>
                  }
                >
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs uppercase tracking-[0.16em] text-muted">
                    <span>Heartbeat: {formatAge(agent.heartbeat_at)} ago</span>
                    <span>Machine: {agent.machine}</span>
                    <span>Model: {agent.model}</span>
                    {activeTask ? (
                      <span className="text-info">
                        Task: {activeTask.title} ({activeTask.id.slice(0, 8)})
                      </span>
                    ) : (
                      <span>Task: idle</span>
                    )}
                  </div>
                </CardListItem>
              );
            })
          )}
        </div>
      </Panel>

      {/* Section B — Queue / workload summary */}
      <Panel>
        <div className="space-y-4">
          <SectionHeader eyebrow="Queue &amp; Workload" />
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Executing" value={queue.executing} detail={`${queue.queued} queued`} large />
            <StatCard label="Blocked" value={queue.blocked} detail={queue.blocked > 0 ? "Needs attention" : "Clear"} />
            <StatCard label="Failed" value={queue.failed} detail={queue.failed > 0 ? "Review required" : "None"} />
            <StatCard
              label="Agents"
              value={`${queue.activeAgents} active`}
              detail={
                queue.degradedAgents > 0 || queue.offlineAgents > 0
                  ? `${queue.degradedAgents} degraded · ${queue.offlineAgents} offline`
                  : "All healthy"
              }
            />
          </div>
        </div>
      </Panel>

    </div>
  );
}
