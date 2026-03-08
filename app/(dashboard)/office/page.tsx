import { ActionButton } from "@/components/shared/action-button";
import { Badge } from "@/components/shared/badge";
import { PageHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { labelAgentStatus } from "@/lib/i18n/labels";
import { getServerTranslator } from "@/lib/i18n/server";
import { getAgents } from "@/lib/openclaw/connector";

export default async function OfficePage() {
  const t = await getServerTranslator();
  const agents = await getAgents();

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t("page.office.eyebrow")} title={t("page.office.title")} description={t("page.office.description")} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {agents.map((agent) => (
          <Panel key={agent.id}>
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl tracking-[0.06em] text-white">{agent.name}</h2>
                  <p className="text-sm text-soft">{agent.machine}</p>
                </div>
                <Badge tone={agent.status === "online" ? "success" : agent.status === "degraded" ? "warning" : "default"}>
                  {labelAgentStatus(t, agent.status)}
                </Badge>
              </div>
              <div className="rounded-[2rem] border border-dashed border-white/10 bg-black/20 p-6">
                <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.presenceCell")}</p>
                <div className="mt-6 flex items-center justify-center rounded-full border border-cyan-400/20 bg-cyan-400/10 px-6 py-8 text-sm text-white">
                  {agent.role}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <ActionButton endpoint={`/api/agents/${agent.id}/actions`} label={t("actions.ping")} body={{ action: "ping" }} risk="low" />
                <ActionButton endpoint={`/api/agents/${agent.id}/actions`} label={t("actions.pause")} body={{ action: "pause" }} risk="medium" />
              </div>
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}
