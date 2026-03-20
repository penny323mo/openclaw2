import { CapabilityCompactPanel } from "@/components/source-truth/capability-compact-panel";
import { Badge } from "@/components/shared/badge";
import { ControlModeBadge } from "@/components/shared/control-mode-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { SnapshotStatusRail } from "@/components/shared/snapshot-status-rail";
import { TruthBadges } from "@/components/shared/truth-badges";
import { getCurrentDashboardDisplayMode } from "@/lib/dashboard/display-mode-server";
import { labelTruthStatus } from "@/lib/i18n/labels";
import { getCurrentLocale, getServerTranslator } from "@/lib/i18n/server";
import { getCacheDiagnostics, getSourceTruthBundleSnapshot } from "@/lib/openclaw/connector";

const linkClass =
  "rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft transition hover:border-white/20 hover:bg-white/[0.09] hover:text-white";

export default async function SourceTruthPage() {
  const t = await getServerTranslator();
  const locale = await getCurrentLocale();
  const displayMode = await getCurrentDashboardDisplayMode();
  const isLite = displayMode === "lite";
  const [bundleSnapshot, cacheDiagnostics] = await Promise.all([getSourceTruthBundleSnapshot(), getCacheDiagnostics()]);
  const { registrySnapshot, probesSnapshot, discoverySnapshot, capabilityBundle } = bundleSnapshot.data;
  const registry = registrySnapshot.data;
  const probes = probesSnapshot.data;
  const discovery = discoverySnapshot.data;
  const integratedProbes = probes.filter((probe) => probe.integrated).length;
  const availableCapabilities = capabilityBundle.capabilities.filter((capability) => capability.available).length;

  function explain(text: string | null | undefined) {
    if (!text || locale !== "zh-Hant") {
      return text;
    }

    const translations: Record<string, string> = {
      "Gateway liveness comes from the native local endpoint; the remaining system counters are composed from connector snapshots.":
        "Gateway 存活狀態來自原生本機端點；其餘系統計數由 connector snapshots 組合而成。",
      "Agent identity comes from config; live status is inferred from session ledger and logs.":
        "代理身份來自設定檔；即時狀態由 session ledger 與日誌推導。",
      "Tasks are reconstructed from session ledger entries, operational logs, and dashboard overrides.":
        "任務由 session ledger、營運日誌與 dashboard override 重建而成。",
      "Cron jobs come from native OpenClaw config; run state may include dashboard overlay updates.":
        "Cron 工作來自原生 OpenClaw 設定；執行狀態可能混入 dashboard overlay 更新。",
      "The console merges native OpenClaw logs with dashboard event overlays.":
        "主控台會合併原生 OpenClaw 日誌與 dashboard 事件 overlay。",
      "Incidents are derived from task states and gateway/log failure signals, then can be overlaid by dashboard resolution state.":
        "事故由任務狀態與 gateway / 日誌失敗訊號推導，之後可被 dashboard 解決狀態覆寫。",
      "Approvals are managed by the dashboard overlay and are not native OpenClaw approval records.":
        "審批由 dashboard overlay 管理，並不是原生 OpenClaw 審批紀錄。",
      "Workspace memory and OpenClaw backups are indexed directly from the filesystem; dashboard memory remains as a fallback source.":
        "工作區記憶與 OpenClaw 備份直接從檔案系統索引；dashboard memory 保留作為 fallback 來源。",
      "Documents are indexed directly from workspace and OpenClaw filesystem sources; dashboard docs remain as a fallback location.":
        "文件直接從工作區與 OpenClaw 檔案系統來源索引；dashboard docs 保留為 fallback 位置。",
      "The team view is a derived organizational projection over agents and current task activity.":
        "團隊視圖是建立在代理與目前任務活動上的推導式組織投影。",
      "HTTP 200 without a usable machine status payload.": "HTTP 200，但沒有可直接使用的機器狀態 payload。",
      "Health endpoint returned OK.": "健康檢查端點回傳 OK。",
      "Authentication required.": "需要認證。",
    };

    return translations[text] ?? text;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("page.sourceTruth.eyebrow")}
        title={t("page.sourceTruth.title")}
        description={t("page.sourceTruth.description")}
        actions={
          <>
            <a href={`/api/reports/capabilities/export?format=md&locale=${locale}`} className={linkClass}>
              {t("label.capabilityExport")}
            </a>
            <a href={`/api/reports/ops-summary/export?format=md&locale=${locale}`} className={linkClass}>
              {t("actions.exportOpsSummary")}
            </a>
          </>
        }
      />

      <SnapshotStatusRail meta={bundleSnapshot.meta} diagnostics={bundleSnapshot.diagnostics} refreshScope="source-truth" staleMessage={t("warning.sourceTruthStale")} />

      {registry.length === 0 ? (
        <EmptyState title={t("empty.noSourceTruth.title")} description={t("empty.noSourceTruth.description")} />
      ) : (
        <>
          <Panel>
            <div className="grid gap-3 md:grid-cols-3">
              <article className="rounded-3xl border border-white/8 bg-black/20 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("section.sourceTruthOverview")}</p>
                <p className="mt-2 text-2xl font-display text-white">{registry.length}</p>
              </article>
              <article className="rounded-3xl border border-white/8 bg-black/20 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("section.endpointProbes")}</p>
                <p className="mt-2 text-2xl font-display text-white">{integratedProbes}</p>
              </article>
              <article className="rounded-3xl border border-white/8 bg-black/20 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("section.capabilityMatrix")}</p>
                <p className="mt-2 text-2xl font-display text-white">{availableCapabilities}</p>
              </article>
            </div>
          </Panel>

          <CapabilityCompactPanel bundle={capabilityBundle} locale={locale} t={t} />

          <Panel>
            <div className="space-y-4">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-muted">{t("section.sourceTruthOverview")}</p>
                <p className="mt-3 max-w-4xl text-sm leading-7 text-soft">{t("detail.sourceTruthModule")}</p>
              </div>

              <div className="grid gap-4">
                {registry.map((moduleEntry) => (
                  <article key={moduleEntry.module} className="rounded-3xl border border-white/8 bg-black/20 p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="font-display text-2xl tracking-[0.06em] text-white">{t(`nav.${moduleEntry.module}`)}</h2>
                        {moduleEntry.meta.note ? <p className="mt-2 text-sm leading-7 text-soft">{explain(moduleEntry.meta.note)}</p> : null}
                      </div>
                      <Badge tone={moduleEntry.meta.authoritative ? "success" : "warning"}>
                        {moduleEntry.meta.authoritative ? t("enum.authority.authoritative") : t("enum.authority.derived")}
                      </Badge>
                    </div>

                    {!isLite ? (
                      <div className="mt-4">
                        <TruthBadges meta={moduleEntry.meta} />
                      </div>
                    ) : null}

                    {!isLite ? (
                      <details className="mt-4 rounded-3xl border border-white/8 bg-black/30 p-4">
                        <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-[0.18em] text-muted">
                          {t("common.viewDetails")}
                        </summary>
                        <div className="mt-4 overflow-x-auto">
                          <table className="min-w-full text-left text-sm">
                            <thead className="text-xs uppercase tracking-[0.18em] text-muted">
                              <tr>
                                <th className="pb-3 pr-4">{t("label.field")}</th>
                                <th className="pb-3 pr-4">{t("label.source")}</th>
                                <th className="pb-3 pr-4">{t("label.exactPath")}</th>
                                <th className="pb-3 pr-4">{t("label.authority")}</th>
                                <th className="pb-3 pr-4">{t("label.fallback")}</th>
                                <th className="pb-3 pr-4">{t("label.updateCadence")}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {moduleEntry.fields.map((field) => (
                                <tr key={`${moduleEntry.module}-${field.field}`} className="border-t border-white/8 align-top">
                                  <td className="py-3 pr-4 text-white">{field.field}</td>
                                  <td className="py-3 pr-4 text-soft">{t(`truth.source.${field.meta.sourceType}`)}</td>
                                  <td className="py-3 pr-4 font-mono text-xs text-soft">{field.meta.path}</td>
                                  <td className="py-3 pr-4 text-soft">{field.meta.authoritative ? t("truth.authoritative") : t("truth.derived")}</td>
                                  <td className="py-3 pr-4 text-soft">{field.meta.fallback ? t("enum.yes") : t("enum.no")}</td>
                                  <td className="py-3 pr-4 text-soft">{field.meta.updateCadence ?? "-"}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </details>
                    ) : null}
                  </article>
                ))}
              </div>
            </div>
          </Panel>

          {!isLite ? (
            <>
              <Panel>
                <details open>
                  <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-[0.2em] text-muted">
                    {t("section.endpointProbes")}
                  </summary>
                  <div className="mt-4 space-y-4">
                    <p className="max-w-4xl text-sm leading-7 text-soft">{t("detail.endpointProbe")}</p>
                    <SnapshotStatusRail
                      meta={probesSnapshot.meta}
                      diagnostics={probesSnapshot.diagnostics}
                      staleMessage={t("warning.sourceTruthStale")}
                      showDiagnostics={false}
                    />

                    <div className="grid gap-3">
                      {probes.map((probe) => (
                        <article key={probe.id} className="rounded-3xl border border-white/8 bg-black/20 p-4">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-medium text-white">{probe.id}</p>
                              <p className="mt-1 font-mono text-xs text-soft">{probe.url}</p>
                            </div>
                            <Badge tone={probe.integrated ? "success" : probe.authRequired ? "warning" : "default"}>
                              {labelTruthStatus(t, probe.integrated ? "integrated" : probe.authRequired ? "auth_required" : "probed_unusable")}
                            </Badge>
                          </div>
                          <p className="mt-3 text-sm leading-7 text-soft">{explain(probe.summary)}</p>
                        </article>
                      ))}
                    </div>
                  </div>
                </details>
              </Panel>

              <Panel>
                <details>
                  <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-[0.2em] text-muted">
                    {t("section.nativeDiscovery")}
                  </summary>
                  <div className="mt-4 space-y-4">
                    <p className="max-w-4xl text-sm leading-7 text-soft">{t("detail.nativeDiscovery")}</p>
                    <SnapshotStatusRail
                      meta={discoverySnapshot.meta}
                      diagnostics={discoverySnapshot.diagnostics}
                      refreshScope="native-discovery"
                      staleMessage={t("warning.sourceTruthStale")}
                      showDiagnostics={false}
                    />
                    <div className="grid gap-3">
                      {discovery.items.map((item) => (
                        <article key={item.id} className="rounded-3xl border border-white/8 bg-black/20 p-4">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-medium text-white">{item.label}</p>
                              <p className="mt-1 font-mono text-xs text-soft">{item.command}</p>
                            </div>
                            <Badge tone={item.available ? (item.status === "partial" ? "warning" : "success") : "danger"}>{item.status}</Badge>
                          </div>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <ControlModeBadge mode={item.controlMode} />
                            {item.sourcePath && item.sourcePath !== item.command ? <Badge tone="default">{item.sourcePath}</Badge> : null}
                          </div>
                          <p className="mt-3 text-sm leading-7 text-soft">{item.note}</p>
                        </article>
                      ))}
                    </div>
                  </div>
                </details>
              </Panel>

              <Panel>
                <details>
                  <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-[0.2em] text-muted">
                    {t("section.capabilityMatrix")}
                  </summary>
                  <div className="mt-4 grid gap-3">
                    {capabilityBundle.capabilities.map((capability) => (
                      <article key={capability.id} className="rounded-3xl border border-white/8 bg-black/20 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-medium text-white">{capability.label}</p>
                            <p className="mt-2 text-sm leading-7 text-soft">{capability.explanation}</p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <ControlModeBadge mode={capability.controlMode} />
                            <Badge tone={capability.available ? "success" : "warning"}>{capability.available ? t("enum.yes") : t("enum.no")}</Badge>
                          </div>
                        </div>
                        {capability.blockingReason ? <p className="mt-3 text-sm text-warn">{capability.blockingReason}</p> : null}
                        {capability.evidence.length > 0 ? (
                          <details className="mt-3 rounded-2xl border border-white/8 bg-black/30 px-3 py-2">
                            <summary className="cursor-pointer text-xs uppercase tracking-[0.18em] text-muted">{t("label.verificationEvidence")}</summary>
                            <div className="mt-2 space-y-2">
                              {capability.evidence.map((item) => (
                                <p key={`${capability.id}-${item}`} className="text-xs leading-6 text-soft">{item}</p>
                              ))}
                            </div>
                          </details>
                        ) : null}
                      </article>
                    ))}
                  </div>
                </details>
              </Panel>

              <Panel>
                <details>
                  <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-[0.2em] text-muted">
                    {t("section.cacheDiagnostics")}
                  </summary>
                  <div className="mt-4 grid gap-3 md:grid-cols-2">
                    {cacheDiagnostics.map((entry) => (
                      <article key={entry.key} className="rounded-3xl border border-white/8 bg-black/20 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <p className="text-sm font-medium text-white">{entry.label}</p>
                          {entry.diagnostics ? <Badge tone={entry.diagnostics.warning.stale ? "warning" : "info"}>{t(`ops.state.${entry.diagnostics.snapshotState}`)}</Badge> : null}
                        </div>
                        <div className="mt-3 grid gap-2 text-sm text-soft">
                          <p>{t("label.lastUpdated")}: {entry.updatedAt ? new Date(entry.updatedAt).toLocaleString() : t("truth.updatedUnknown")}</p>
                          <p>{t("label.cacheState")}: {entry.diagnostics ? (entry.diagnostics.cache.cacheState === "hit" ? t("ops.cacheHit") : t("ops.cacheMiss")) : t("truth.updatedUnknown")}</p>
                          <p>{t("label.snapshotSource")}: {entry.diagnostics ? t(`ops.cacheOrigin.${entry.diagnostics.cache.origin}`) : t("truth.updatedUnknown")}</p>
                        </div>
                      </article>
                    ))}
                  </div>
                </details>
              </Panel>
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
