import { ActionButton } from "@/components/shared/action-button";
import { ActionHints } from "@/components/shared/action-hints";
import { Badge } from "@/components/shared/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { getActionMeta } from "@/lib/actions/registry";
import { labelApprovalStatus, labelRisk } from "@/lib/i18n/labels";
import { getServerTranslator } from "@/lib/i18n/server";
import { getApprovals } from "@/lib/openclaw/connector";

export default async function ApprovalsPage() {
  const t = await getServerTranslator();
  const approvals = await getApprovals();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("page.approvals.eyebrow")}
        title={t("page.approvals.title")}
        description={t("page.approvals.description")}
      />

      {approvals.length === 0 ? (
        <EmptyState title={t("empty.noApprovals.title")} description={t("empty.noApprovals.description")} />
      ) : (
        <div className="grid gap-4">
          {approvals.map((approval) => (
            <Panel key={approval.id}>
              <div className="grid gap-4 xl:grid-cols-[1.5fr_0.8fr]">
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <h2 className="font-display text-2xl tracking-[0.06em] text-white">{approval.action_type.replaceAll("_", " ")}</h2>
                    <Badge tone={approval.status === "pending" ? "warning" : approval.status === "approved" ? "success" : "danger"}>{labelApprovalStatus(t, approval.status)}</Badge>
                  </div>
                  <p className="text-sm text-soft">{t("label.requestId")}: {approval.id}</p>
                  <p className="text-sm leading-7 text-soft">{approval.reason}</p>
                  <div className="rounded-2xl border border-white/8 bg-black/20 p-4 text-sm leading-7 text-soft">{approval.preview}</div>
                </div>
                <div className="space-y-4 rounded-2xl border border-white/8 bg-black/20 p-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.agent")}</p>
                    <p className="mt-2 text-sm text-white">{approval.agent}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.risk")}</p>
                    <p className="mt-2 text-sm text-white">{labelRisk(t, approval.risk_level)}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.created")}</p>
                    <p className="mt-2 text-sm text-white">{new Date(approval.created_at).toLocaleString()}</p>
                  </div>
                  {approval.status === "pending" ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-2">
                        <ActionButton endpoint={`/api/approvals/${approval.id}/actions`} label={t("actions.approve")} body={{ action: "approve" }} risk="medium" actionKey={`/api/approvals/${approval.id}/actions:${approval.id}:approve`} sourcePath="/approvals" />
                        <ActionButton endpoint={`/api/approvals/${approval.id}/actions`} label={t("actions.reject")} body={{ action: "reject" }} risk="low" tone="danger" actionKey={`/api/approvals/${approval.id}/actions:${approval.id}:reject`} sourcePath="/approvals" />
                      </div>
                      {(() => {
                        const approveMeta = getActionMeta("approve_request");
                        return approveMeta ? <ActionHints meta={approveMeta} t={t} compact /> : null;
                      })()}
                    </div>
                  ) : null}
                </div>
              </div>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
