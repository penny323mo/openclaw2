"use client";

import { ActionButton } from "@/components/shared/action-button";
import { Badge } from "@/components/shared/badge";
import { CardListItem } from "@/components/shared/card-list-item";
import { Panel } from "@/components/shared/panel";
import { SectionHeader } from "@/components/shared/section-header";
import { usePendingApprovals } from "@/lib/dashboard/snapshot-selectors";
import type { Translator } from "@/lib/i18n";

/**
 * Reactive pending approvals panel for the overview 3-column grid.
 * Reads from the approvals store — updates via SSE without page refresh.
 *
 * Each pending approval shows Approve / Reject action buttons.
 * Mutations hit `/api/approvals/[id]/actions` → connector runs audited action
 * → SSE v2 picks up changed approval + audit event → store converges.
 */
export function LiveApprovalsList({ t }: { t: Translator }) {
  const pending = usePendingApprovals();
  const capped = pending.slice(0, 4);

  return (
    <Panel>
      <div className="space-y-4">
        <SectionHeader
          eyebrow={t("section.pendingApprovals")}
          trailing={<Badge tone={capped.length > 0 ? "warning" : "success"}>{capped.length}</Badge>}
        />
        {capped.length === 0 ? (
          <p className="text-sm text-soft">{t("common.noResults")}</p>
        ) : (
          capped.map((approval) => (
            <CardListItem
              key={approval.id}
              title={approval.action_type.replaceAll("_", " ")}
              subtitle={approval.reason}
              trailing={<Badge tone={approval.risk_level === "critical" ? "danger" : "warning"}>{t(`enum.risk.${approval.risk_level}`)}</Badge>}
            >
              <div className="mt-3 flex items-center gap-2">
                <ActionButton
                  endpoint={`/api/approvals/${approval.id}/actions`}
                  label={t("actions.approve")}
                  pendingLabel={t("common.working")}
                  body={{ action: "approve" }}
                  risk={approval.risk_level}
                  actionKey={`/api/approvals/${approval.id}/actions:${approval.id}:approve`}
                  confirm={approval.risk_level === "high" || approval.risk_level === "critical" ? t("actionResult.confirmHighRisk") : undefined}
                  sourcePath="/system"
                />
                <ActionButton
                  endpoint={`/api/approvals/${approval.id}/actions`}
                  label={t("actions.reject")}
                  pendingLabel={t("common.working")}
                  body={{ action: "reject" }}
                  risk={approval.risk_level}
                  tone="danger"
                  actionKey={`/api/approvals/${approval.id}/actions:${approval.id}:reject`}
                  sourcePath="/system"
                />
              </div>
            </CardListItem>
          ))
        )}
      </div>
    </Panel>
  );
}
