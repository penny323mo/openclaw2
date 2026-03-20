"use client";

import Link from "next/link";
import { useDeferredValue, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { ActionButton } from "@/components/shared/action-button";
import { Badge } from "@/components/shared/badge";
import { useControlState } from "@/components/dashboard/control-state-provider";
import { DisplayModeToggle } from "@/components/dashboard/display-mode-toggle";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { useI18n } from "@/components/i18n/language-provider";
import type { SearchResult } from "@/lib/types/openclaw";

function ModeToggle({
  labelKey,
  enabled,
  payload,
}: {
  labelKey: "mode.readOnly" | "mode.safeMode";
  enabled: boolean;
  payload: "readOnly" | "safeMode";
}) {
  const router = useRouter();
  const { state, updateState } = useControlState();
  const [pending, startTransition] = useTransition();
  const { t } = useI18n();

  return (
    <button
      type="button"
      disabled={pending || (state.readOnly && payload === "safeMode")}
      className={`rounded-full border px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] transition ${
        enabled ? "border-cyan-400/30 bg-cyan-400/12 text-white" : "border-white/12 bg-white/5 text-soft hover:bg-white/10"
      } ${(pending || (state.readOnly && payload === "safeMode")) ? "cursor-not-allowed opacity-45" : ""}`}
      onClick={() => {
        startTransition(async () => {
          const response = await fetch("/api/control/state", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ [payload]: !enabled }),
          });
          const next = await response.json();
          if (response.ok) {
            updateState(next);
            router.refresh();
            return;
          }
          window.alert(next.error ?? "Unable to update mode");
        });
      }}
    >
      {pending ? t("mode.applying") : `${t(labelKey)}: ${enabled ? t("mode.on") : t("mode.off")}`}
    </button>
  );
}

export function TopBar() {
  const pathname = usePathname();
  const { state, updateState } = useControlState();
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [resultScope, setResultScope] = useState(pathname);
  const scopedQuery = resultScope === pathname ? query : "";
  const deferredQuery = useDeferredValue(scopedQuery);
  const [results, setResults] = useState<SearchResult[]>([]);

  useEffect(() => {
    if (!deferredQuery.trim()) {
      return;
    }

    const controller = new AbortController();
    fetch(`/api/search?q=${encodeURIComponent(deferredQuery)}`, { signal: controller.signal })
      .then((response) => response.json())
      .then((payload) => {
        setResultScope(pathname);
        setResults(payload.results ?? []);
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, [deferredQuery, pathname]);

  return (
    <header className="panel relative z-20 flex flex-col gap-4 p-4">
      <div className="flex flex-col gap-4 2xl:flex-row 2xl:items-center 2xl:justify-between">
        <div className="relative max-w-xl flex-1">
          <input
            value={scopedQuery}
            onChange={(event) => {
              setResultScope(pathname);
              setQuery(event.target.value);
            }}
            placeholder={t("topbar.searchPlaceholder")}
            className="w-full rounded-full border border-white/12 bg-black/20 px-5 py-3 text-sm text-white outline-none ring-0 placeholder:text-muted focus:border-cyan-400/30"
          />
          {scopedQuery.trim().length > 0 && results.length > 0 ? (
            <div className="absolute left-0 right-0 top-[calc(100%+0.75rem)] z-20 rounded-3xl border border-white/10 bg-[#09131b]/98 p-3 shadow-2xl backdrop-blur">
              <div className="space-y-2">
                {results.map((result) => (
                  <Link
                    key={`${result.type}-${result.id}`}
                    href={result.href}
                    onClick={() => {
                      setQuery("");
                      setResults([]);
                    }}
                    className="flex items-center justify-between rounded-2xl border border-transparent bg-white/4 px-4 py-3 transition hover:border-white/10 hover:bg-white/8"
                  >
                    <div>
                      <p className="text-sm font-medium text-white">{result.title}</p>
                      <p className="text-xs uppercase tracking-[0.16em] text-muted">{result.subtitle}</p>
                    </div>
                    <Badge tone="info">{t(`search.type.${result.type}`)}</Badge>
                  </Link>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2">
          <DisplayModeToggle refreshOnChange compact className="min-w-[12rem]" />
          <LanguageSwitcher />
          <ModeToggle labelKey="mode.readOnly" enabled={state.readOnly} payload="readOnly" />
          <ModeToggle labelKey="mode.safeMode" enabled={state.safeMode} payload="safeMode" />
          <ActionButton
            endpoint="/api/control/pause-system"
            label={state.systemPaused ? t("actions.resumeAgents") : t("actions.pauseAllAgents")}
            risk="medium"
            onResult={(payload) => {
              if (payload && typeof payload === "object" && "data" in payload) {
                const data = payload.data;
                if (data && typeof data === "object") {
                  updateState(data as never);
                }
              }
            }}
          />
          <ActionButton endpoint="/api/control/ping-main-agent" label={t("actions.pingMainAgent")} risk="low" />
          <ActionButton endpoint="/api/control/restart-gateway" label={t("actions.restartGateway")} risk="critical" tone="danger" />
          <ActionButton endpoint="/api/control/run-doctor" label={t("actions.runDoctor")} risk="medium" />
        </div>
      </div>
    </header>
  );
}
