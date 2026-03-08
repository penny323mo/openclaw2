import { Badge } from "@/components/shared/badge";
import { PageHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { labelAgentStatus } from "@/lib/i18n/labels";
import { getServerTranslator } from "@/lib/i18n/server";
import { getTeam } from "@/lib/openclaw/connector";

export default async function TeamPage() {
  const t = await getServerTranslator();
  const team = await getTeam();
  const byLead = new Map<string | null, typeof team>();
  team.forEach((member) => {
    const list = byLead.get(member.lead) ?? [];
    list.push(member);
    byLead.set(member.lead, list);
  });

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t("page.team.eyebrow")} title={t("page.team.title")} description={t("page.team.description")} />
      <div className="grid gap-4 xl:grid-cols-2">
        {(byLead.get(null) ?? []).map((lead) => (
          <Panel key={lead.id}>
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <h2 className="font-display text-2xl tracking-[0.06em] text-white">{lead.name}</h2>
                <Badge tone="info">{labelAgentStatus(t, lead.status as never)}</Badge>
              </div>
              <p className="text-sm text-soft">{lead.title}</p>
              <p className="text-sm text-soft">{lead.focus}</p>
              <div className="space-y-3">
                {(byLead.get(lead.id) ?? []).map((member) => (
                  <div key={member.id} className="rounded-2xl border border-white/8 bg-black/20 p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-white">{member.name}</p>
                        <p className="text-sm text-soft">{member.title}</p>
                      </div>
                      <Badge tone="default">{member.location}</Badge>
                    </div>
                    <p className="mt-2 text-sm text-soft">{member.focus}</p>
                  </div>
                ))}
              </div>
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}
