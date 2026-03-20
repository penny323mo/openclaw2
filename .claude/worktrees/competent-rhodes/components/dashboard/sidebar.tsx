"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { useI18n } from "@/components/i18n/language-provider";
import type { SystemStatus } from "@/lib/types/openclaw";

const sections = [
  ["nav.system", "/system"],
  ["nav.sourceTruth", "/source-truth"],
  ["nav.agents", "/agents"],
  ["nav.tasks", "/tasks"],
  ["nav.approvals", "/approvals"],
  ["nav.scheduler", "/scheduler"],
  ["nav.recovery", "/recovery"],
  ["nav.actions", "/actions"],
  ["nav.logs", "/logs"],
  ["nav.memory", "/memory"],
  ["nav.docs", "/docs"],
  ["nav.incidents", "/incidents"],
  ["nav.team", "/team"],
  ["nav.projects", "/projects"],
  ["nav.office", "/office"],
] as const;

export function Sidebar({ status }: { status: SystemStatus }) {
  const pathname = usePathname();
  const { t } = useI18n();

  return (
    <aside className="panel hidden min-h-[calc(100vh-2rem)] w-72 flex-col justify-between p-5 lg:flex">
      <div className="space-y-8">
        <div className="space-y-3">
          <p className="text-xs uppercase tracking-[0.28em] text-muted">{t("brand.name")}</p>
          <div>
            <h1 className="font-display text-2xl tracking-[0.08em] text-white">{t("brand.title")}</h1>
            <p className="mt-2 text-sm leading-6 text-soft">{t("brand.description")}</p>
          </div>
        </div>

        <nav className="space-y-2">
          {sections.map(([labelKey, href], index) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                className={clsx(
                  "group flex items-center justify-between rounded-2xl border px-4 py-3 transition",
                  active
                    ? "border-cyan-400/25 bg-cyan-400/10 text-white"
                    : "border-transparent bg-white/4 text-soft hover:border-white/10 hover:bg-white/8 hover:text-white",
                )}
              >
                <span className="text-xs uppercase tracking-[0.22em] text-muted">{String(index + 1).padStart(2, "0")}</span>
                <span className="font-medium">{t(labelKey)}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-4 rounded-2xl border border-white/8 bg-black/20 p-4">
        <p className="text-xs uppercase tracking-[0.24em] text-muted">{t("sidebar.statusFeed")}</p>
        <div className="space-y-3 text-sm text-soft">
          <div className="flex items-center justify-between">
            <span>{t("sidebar.gateway")}</span>
            <span className={status.gatewayOnline ? "text-ok" : "text-danger"}>{status.gatewayOnline ? t("enum.agentStatus.online") : t("enum.agentStatus.offline")}</span>
          </div>
          <div className="flex items-center justify-between">
            <span>{t("sidebar.agents")}</span>
            <span>{status.connectedAgents}</span>
          </div>
          <div className="flex items-center justify-between">
            <span>{t("sidebar.approvals")}</span>
            <span>{status.pendingApprovals}</span>
          </div>
          <div className="flex items-center justify-between">
            <span>{t("sidebar.incidents")}</span>
            <span className={status.activeIncidents > 0 ? "text-danger" : "text-ok"}>{status.activeIncidents}</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
