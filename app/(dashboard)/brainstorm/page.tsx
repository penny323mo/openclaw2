import { PageHeader } from "@/components/shared/page-header";
import { BrainstormPanel } from "@/components/brainstorm/brainstorm-panel";
import { getServerTranslator } from "@/lib/i18n/server";
import { getAgentsSnapshot } from "@/lib/openclaw/connector";
import { getBrainstormSessions } from "@/lib/openclaw/brainstorm";

export default async function BrainstormPage() {
  const t = await getServerTranslator();
  const [agentsSnap, sessions] = await Promise.all([
    getAgentsSnapshot(),
    Promise.resolve(getBrainstormSessions()),
  ]);

  const agents = agentsSnap.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("brainstorm.eyebrow")}
        title={t("brainstorm.title")}
        description={t("brainstorm.description")}
      />
      <BrainstormPanel agents={agents} initialSessions={sessions} />
    </div>
  );
}
