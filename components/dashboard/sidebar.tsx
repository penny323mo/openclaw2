"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useEffectEvent } from "react";
import clsx from "clsx";
import { useI18n } from "@/components/i18n/language-provider";
import type { SystemStatus } from "@/lib/types/openclaw";

const sections = [
  {
    headingKey: "sidebar.homeSection",
    items: [["nav.office", "/office"]] as const,
  },
  {
    headingKey: "sidebar.operationsSection",
    items: [
      ["nav.system", "/system"],
      ["nav.sourceTruth", "/source-truth"],
      ["nav.incidents", "/incidents"],
      ["nav.recovery", "/recovery"],
      ["nav.actions", "/actions"],
      ["nav.agents", "/agents"],
      ["nav.tasks", "/tasks"],
      ["nav.approvals", "/approvals"],
      ["nav.scheduler", "/scheduler"],
      ["nav.logs", "/logs"],
      ["nav.memory", "/memory"],
      ["nav.docs", "/docs"],
      ["nav.team", "/team"],
      ["nav.projects", "/projects"],
    ] as const,
  },
  {
    headingKey: "sidebar.toolsSection",
    items: [["nav.brainstorm", "/brainstorm"]] as const,
  },
] as const;

const navVisuals: Record<string, { orbClass: string; badgeClass: string; cardClass?: string }> = {
  "/office": {
    orbClass: "bg-[radial-gradient(circle_at_35%_35%,#fff6dd_0%,#ffd97d_34%,#f39a5d_78%,#7d3d26_100%)] shadow-[0_0_22px_rgba(255,196,98,0.35)]",
    badgeClass: "border-amber-200/35 bg-amber-300/18 text-amber-100",
    cardClass: "bg-[linear-gradient(180deg,rgba(255,207,133,0.16),rgba(255,207,133,0.05))]",
  },
  "/system": {
    orbClass: "bg-[radial-gradient(circle_at_35%_35%,#eff6ff_0%,#93c5fd_40%,#2563eb_100%)]",
    badgeClass: "border-sky-200/25 bg-sky-300/10 text-sky-100",
  },
  "/source-truth": {
    orbClass: "bg-[radial-gradient(circle_at_35%_35%,#f0fdf4_0%,#86efac_40%,#16a34a_100%)]",
    badgeClass: "border-emerald-200/25 bg-emerald-300/10 text-emerald-100",
  },
  "/incidents": {
    orbClass: "bg-[radial-gradient(circle_at_35%_35%,#fff1f2_0%,#fda4af_38%,#e11d48_100%)]",
    badgeClass: "border-rose-200/25 bg-rose-300/10 text-rose-100",
  },
  "/recovery": {
    orbClass: "bg-[radial-gradient(circle_at_35%_35%,#fffbeb_0%,#fcd34d_38%,#d97706_100%)]",
    badgeClass: "border-amber-200/25 bg-amber-300/10 text-amber-100",
  },
  "/actions": {
    orbClass: "bg-[radial-gradient(circle_at_35%_35%,#fdf4ff_0%,#f0abfc_38%,#c026d3_100%)]",
    badgeClass: "border-fuchsia-200/25 bg-fuchsia-300/10 text-fuchsia-100",
  },
};

function isSystemStatus(value: unknown): value is SystemStatus {
  return Boolean(
    value &&
      typeof value === "object" &&
      "gatewayOnline" in value &&
      "connectedAgents" in value &&
      "pendingApprovals" in value &&
      "activeIncidents" in value,
  );
}

const PREFETCH_ROUTES = new Set(["/system", "/source-truth", "/recovery", "/actions", "/office"]);

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useI18n();
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const loadStatus = useEffectEvent(async (signal: AbortSignal) => {
    const response = await fetch("/api/system/status", { signal, cache: "no-store" });
    if (!response.ok) {
      return;
    }

    const payload = (await response.json().catch(() => null)) as unknown;
    if (!signal.aborted && isSystemStatus(payload)) {
      setStatus(payload);
    }
  });
  const prefetchRoute = useCallback((href: string) => {
    if (PREFETCH_ROUTES.has(href)) {
      router.prefetch(href);
    }
  }, [router]);

  useEffect(() => {
    const controller = new AbortController();
    void loadStatus(controller.signal).catch(() => undefined);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        const refreshController = new AbortController();
        void loadStatus(refreshController.signal).catch(() => undefined);
      }
    };

    const idleCallback =
      typeof window.requestIdleCallback === "function"
        ? window.requestIdleCallback(() => {
            sections.forEach((section) => {
              section.items.forEach(([, href]) => prefetchRoute(href));
            });
          })
        : window.setTimeout(() => {
            sections.forEach((section) => {
              section.items.forEach(([, href]) => prefetchRoute(href));
            });
          }, 150);

    window.addEventListener("focus", handleVisibilityChange);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      controller.abort();
      window.removeEventListener("focus", handleVisibilityChange);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (typeof idleCallback === "number") {
        window.clearTimeout(idleCallback);
      } else {
        window.cancelIdleCallback(idleCallback);
      }
    };
  }, [prefetchRoute]);

  return (
    <aside className="panel sticky top-4 z-40 hidden h-[calc(100vh-2rem)] w-full self-start overflow-hidden border-white/8 bg-[linear-gradient(180deg,rgba(24,31,45,0.94),rgba(11,17,28,0.96))] p-4 shadow-[0_24px_40px_rgba(0,0,0,0.34)] lg:flex lg:flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-6">
        <div className="space-y-3 rounded-[1.6rem] border border-white/8 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-[1rem] border border-white/10 bg-[radial-gradient(circle_at_35%_30%,rgba(255,246,221,0.95),rgba(255,199,104,0.85)_36%,rgba(80,132,255,0.5)_70%,rgba(26,35,64,0.95)_100%)] shadow-[0_10px_24px_rgba(255,190,97,0.18)]">
              <span className="h-4 w-4 rounded-full border border-white/20 bg-white/85" />
            </span>
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-[0.28em] text-muted">{t("brand.name")}</p>
              <h1 className="font-display text-xl tracking-[0.08em] text-white">{t("brand.title")}</h1>
            </div>
          </div>
          <div>
            <p className="max-w-xs text-sm leading-6 text-soft">{t("brand.description")}</p>
          </div>
        </div>

        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto pr-1">
          <nav className="space-y-5">
            {sections.map((section, sectionIndex) => (
              <div
                key={section.headingKey}
                className={clsx(
                  "rounded-[1.5rem] border p-3",
                  sectionIndex === 0
                    ? "border-white/10 bg-[linear-gradient(180deg,rgba(255,208,142,0.12),rgba(255,208,142,0.04))] shadow-[0_12px_26px_rgba(255,180,90,0.08)]"
                    : "border-white/6 bg-white/[0.03]",
                )}
              >
                <p className="px-2 text-[10px] font-semibold uppercase tracking-[0.24em] text-muted">
                  {t(section.headingKey)}
                </p>
                <div className="mt-2 space-y-2">
                  {section.items.map(([labelKey, href], index) => {
                    const active = pathname === href;
                    const visual = navVisuals[href] ?? {
                      orbClass: "bg-[radial-gradient(circle_at_35%_35%,#ffffff_0%,#94a3b8_40%,#334155_100%)]",
                      badgeClass: "border-white/12 bg-white/[0.06] text-soft",
                    };
                    return (
                      <Link
                        key={href}
                        href={href}
                        onMouseEnter={() => prefetchRoute(href)}
                        onFocus={() => prefetchRoute(href)}
                        aria-current={active ? "page" : undefined}
                        className={clsx(
                          "group office-press relative flex items-center gap-3 rounded-[1.25rem] border px-3 py-3 transition",
                          active
                            ? "border-white/14 bg-white/[0.12] text-white shadow-[0_10px_20px_rgba(2,8,18,0.22)]"
                            : "border-white/6 bg-black/10 text-soft hover:border-white/12 hover:bg-white/[0.06] hover:text-white",
                          visual.cardClass,
                        )}
                      >
                        <span
                          className={clsx(
                            "relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[0.95rem] border border-white/10 bg-white/[0.04] transition",
                            active && "border-white/16 bg-white/[0.08]",
                          )}
                        >
                          <span className={clsx("h-3.5 w-3.5 rounded-full border border-white/20", visual.orbClass)} />
                          <span className="absolute bottom-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-white/75" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-3">
                            <span className="truncate font-medium">{t(labelKey)}</span>
                            <div className="flex items-center gap-2">
                              {href === "/office" ? (
                                <span className={clsx("rounded-full border px-2 py-0.5 text-[9px] uppercase tracking-[0.18em]", visual.badgeClass)}>
                                  {t("displayMode.home")}
                                </span>
                              ) : null}
                              <span className={clsx("rounded-full border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.22em]", visual.badgeClass)}>
                                {String(index + 1).padStart(2, "0")}
                              </span>
                            </div>
                          </div>
                          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.05]">
                            <div
                              className={clsx(
                                "h-full rounded-full transition-all",
                                active ? "w-[82%] bg-white/80" : sectionIndex === 0 ? "w-[64%] bg-amber-200/75" : "w-[36%] bg-white/25",
                              )}
                            />
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>
      </div>

      <div className="mt-4 shrink-0 space-y-3 rounded-[1.5rem] border border-white/8 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
        <p className="text-xs uppercase tracking-[0.24em] text-muted">{t("sidebar.statusFeed")}</p>
        <div className="grid gap-2 text-sm text-soft">
          <div className="flex items-center justify-between rounded-[1rem] border border-white/8 bg-black/15 px-3 py-2">
            <span>{t("sidebar.gateway")}</span>
            {status ? (
              <span className={status.gatewayOnline ? "text-ok" : "text-danger"}>
                {status.gatewayOnline ? t("enum.agentStatus.online") : t("enum.agentStatus.offline")}
              </span>
            ) : (
              <span className="text-muted">...</span>
            )}
          </div>
          <div className="flex items-center justify-between rounded-[1rem] border border-white/8 bg-black/15 px-3 py-2">
            <span>{t("sidebar.agents")}</span>
            <span>{status?.connectedAgents ?? "..."}</span>
          </div>
          <div className="flex items-center justify-between rounded-[1rem] border border-white/8 bg-black/15 px-3 py-2">
            <span>{t("sidebar.approvals")}</span>
            <span>{status?.pendingApprovals ?? "..."}</span>
          </div>
          <div className="flex items-center justify-between rounded-[1rem] border border-white/8 bg-black/15 px-3 py-2">
            <span>{t("sidebar.incidents")}</span>
            <span className={status && status.activeIncidents > 0 ? "text-danger" : "text-ok"}>{status?.activeIncidents ?? "..."}</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
