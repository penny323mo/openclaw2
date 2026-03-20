import Link from "next/link";
import { BroadcastMessageForm } from "@/components/agents/broadcast-message-form";
import { SendMessageForm } from "@/components/agents/send-message-form";
import { ActionButton } from "@/components/shared/action-button";
import { Badge } from "@/components/shared/badge";
import { ControlModeBadge } from "@/components/shared/control-mode-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldTruthDetails } from "@/components/shared/field-truth";
import { PageHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { TruthBadges } from "@/components/shared/truth-badges";
import { labelAgentStatus, labelTaskStatus } from "@/lib/i18n/labels";
import { getServerTranslator } from "@/lib/i18n/server";
import { getAgentsSnapshot, getControlCapabilities, getTasksSnapshot } from "@/lib/openclaw/connector";

export default async function AgentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getServerTranslator();
  const params = await searchParams;
  const focus = typeof params.focus === "string" ? params.focus : undefined;
  const [agentsSnapshot, tasksSnapshot, capabilities] = await Promise.all([getAgentsSnapshot(), getTasksSnapshot(), getControlCapabilities()]);
  const agents = agentsSnapshot.data;
  const tasks = tasksSnapshot.data;
  const pingMainCapability = capabilities.find((entry) => entry.id === "ping_main_agent");
  const pingAgentCapability = capabilities.find((entry) => entry.id === "ping_agent");
  const pauseAgentCapability = capabilities.find((entry) => entry.id === "pause_agent");
  const agentTurnCapability = capabilities.find((entry) => entry.id === "main_agent_turn");

  const currentTaskByAgent = new Map(
    tasks.filter((task) => task.assigned_agent).map((task) => [task.assigned_agent as string, task]),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("page.agents.eyebrow")}
        title={t("page.agents.title")}
        description={t("page.agents.description")}
      />
      <TruthBadges meta={agentsSnapshot.meta} />

      {agents.length === 0 ? (
        <EmptyState title={t("empty.noAgents.title")} description={t("empty.noAgents.description")} />
      ) : (
        <div className="grid gap-4">
          {agents.map((agent) => {
            const currentTask = currentTaskByAgent.get(agent.id);
            const highlighted = focus === agent.id;
            const truth = agentsSnapshot.fieldTruth?.byId?.[agent.id];
            const pingCapability = agent.id === "main" ? pingMainCapability : pingAgentCapability;

            return (
              <Panel key={agent.id} className={highlighted ? "border-cyan-400/30" : ""}>
                <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="font-display text-2xl tracking-[0.06em] text-white">{agent.name}</h2>
                      <Badge tone={agent.status === "online" ? "success" : agent.status === "degraded" ? "warning" : "default"}>
                        {labelAgentStatus(t, agent.status)}
                      </Badge>
                    </div>
                    <TruthBadges meta={agentsSnapshot.meta} />
                    <div className="grid gap-4 md:grid-cols-3">
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.role")}</p>
                        <p className="mt-2 text-sm text-soft">{agent.role}</p>
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.model")}</p>
                        <p className="mt-2 text-sm text-soft">{agent.model}</p>
                        <FieldTruthDetails meta={truth?.model} className="mt-2" />
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.machine")}</p>
                        <p className="mt-2 text-sm text-soft">{agent.machine}</p>
                        <FieldTruthDetails meta={truth?.machine} className="mt-2" />
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.permissions")}</p>
                        <p className="mt-2 text-sm text-soft">{agent.permissions}</p>
                        <FieldTruthDetails meta={truth?.permissions} className="mt-2" />
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.lastActive")}</p>
                        <p className="mt-2 text-sm text-soft">{new Date(agent.last_active).toLocaleString()}</p>
                        <FieldTruthDetails meta={truth?.last_active} className="mt-2" />
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.heartbeat")}</p>
                        <p className="mt-2 text-sm text-soft">{new Date(agent.heartbeat_at).toLocaleString()}</p>
                        <FieldTruthDetails meta={truth?.status} className="mt-2" />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4 rounded-2xl border border-white/8 bg-black/20 p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("section.controls")}</p>
                    <div className="flex flex-wrap gap-2">
                      {pingCapability ? <ControlModeBadge mode={pingCapability.controlMode} /> : null}
                      {pauseAgentCapability ? <ControlModeBadge mode={pauseAgentCapability.controlMode} /> : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <ActionButton endpoint={`/api/agents/${agent.id}/actions`} label={t("actions.ping")} body={{ action: "ping" }} risk="low" />
                      <ActionButton endpoint={`/api/agents/${agent.id}/actions`} label={t("actions.pause")} body={{ action: "pause" }} risk="medium" />
                      <Link href={`/logs?agent=${encodeURIComponent(agent.name)}`} className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft">
                        {t("actions.viewLogs")}
                      </Link>
                      {currentTask ? (
                        <Link href={`/tasks?focus=${currentTask.id}`} className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft">
                          {t("actions.currentTask")}
                        </Link>
                      ) : null}
                    </div>
                    <div className="rounded-2xl border border-white/8 bg-white/4 p-4">
                      <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("actions.currentTask")}</p>
                      {currentTask ? (
                        <>
                          <p className="mt-2 text-sm font-medium text-white">{currentTask.title}</p>
                          <p className="text-sm text-soft">{labelTaskStatus(t, currentTask.status)}</p>
                        </>
                      ) : (
                        <p className="mt-2 text-sm text-soft">{t("detail.currentTask.none")}</p>
                      )}
                    </div>
                  </div>
                </div>
              </Panel>
            );
          })}
        </div>
      )}

      {agents.length > 0 && (
        <Panel>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("agentMessage.panelTitle")}</p>
              {agentTurnCapability ? <ControlModeBadge mode={agentTurnCapability.controlMode} /> : null}
            </div>
            <p className="text-sm text-soft">{t("agentMessage.panelDescription")}</p>
            <SendMessageForm agents={agents.map((a) => ({ id: a.id, name: a.name }))} />
          </div>
        </Panel>
      )}

      {agents.length > 1 && (
        <Panel>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("broadcast.panelTitle")}</p>
              {agentTurnCapability ? <ControlModeBadge mode={agentTurnCapability.controlMode} /> : null}
            </div>
            <p className="text-sm text-soft">{t("broadcast.panelDescription")}</p>
            <BroadcastMessageForm agents={agents.map((a) => ({ id: a.id, name: a.name }))} />
          </div>
        </Panel>
      )}
    </div>
  );
}
