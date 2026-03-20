import { Badge } from "@/components/shared/badge";
import { ControlModeBadge } from "@/components/shared/control-mode-badge";
import { Panel } from "@/components/shared/panel";
import type { ControlCapabilityBundle } from "@/lib/types/openclaw";

export function CapabilityCompactPanel({
  bundle,
  locale,
  t,
}: {
  bundle: ControlCapabilityBundle;
  locale: string;
  t: (key: string) => string;
}) {
  return (
    <Panel>
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-muted">{t("section.capabilityCompact")}</p>
            <p className="mt-3 max-w-4xl text-sm leading-7 text-soft">{t("detail.capabilityCompact")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={`/api/reports/capabilities/export?format=md&locale=${locale}`} className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft">
              {t("label.capabilityExport")}
            </a>
            <a href={`/api/reports/capabilities/export?format=json&locale=${locale}`} className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft">
              JSON
            </a>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-4">
          {bundle.compactGroups.map((group) => (
            <article key={group.mode} className="rounded-2xl border border-white/8 bg-black/20 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-muted">
                {group.mode === "blocked" ? t("label.blocked") : t(`enum.controlMode.${group.mode}`)}
              </p>
              <p className="mt-2 text-2xl font-display text-white">{group.count}</p>
            </article>
          ))}
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          {bundle.compactGroups.map((group) => (
            <article key={`group-${group.mode}`} className="rounded-3xl border border-white/8 bg-black/20 p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-white">
                  {group.mode === "blocked" ? t("label.blocked") : t(`enum.controlMode.${group.mode}`)}
                </p>
                <Badge tone={group.mode === "blocked" ? "warning" : "info"}>{group.count}</Badge>
              </div>
              <div className="mt-4 space-y-3">
                {group.items.slice(0, 5).map((item) => (
                  <div key={`${group.mode}-${item.id}`} className="rounded-2xl border border-white/8 bg-black/30 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium text-white">{item.label}</p>
                      <div className="flex flex-wrap gap-2">
                        {group.mode === "blocked" ? <Badge tone="warning">{t("label.blocked")}</Badge> : <ControlModeBadge mode={item.controlMode} />}
                        <Badge tone={item.safeToExposeInDashboard ? "success" : "warning"}>
                          {item.safeToExposeInDashboard ? t("label.safeToExpose") : t("label.unsupported")}
                        </Badge>
                      </div>
                    </div>
                    <p className="mt-2 text-sm leading-6 text-soft">{item.reason}</p>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      </div>
    </Panel>
  );
}
