"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import clsx from "clsx";
import { useDashboardDisplayMode } from "@/components/dashboard/display-mode-provider";
import { useI18n } from "@/components/i18n/language-provider";
import type { DashboardDisplayMode } from "@/lib/dashboard/display-mode";

export function DisplayModeToggle({
  refreshOnChange = false,
  compact = false,
  className,
}: {
  refreshOnChange?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const { mode, setMode } = useDashboardDisplayMode();
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();

  function handleModeChange(nextMode: DashboardDisplayMode) {
    if (nextMode === mode || pending) {
      return;
    }

    setMode(nextMode);
    if (refreshOnChange) {
      startTransition(() => {
        router.refresh();
      });
    }
  }

  return (
    <div
      className={clsx(
        "rounded-[1.35rem] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.12),rgba(255,255,255,0.04))] shadow-[0_12px_22px_rgba(0,0,0,0.18),inset_0_1px_0_rgba(255,255,255,0.08)]",
        compact ? "px-2.5 py-2" : "px-3 py-2.5",
        className,
      )}
    >
      <div className={clsx("flex items-center justify-between gap-3", compact && "gap-2")}>
        <div className="min-w-0">
          <p className="text-[9px] uppercase tracking-[0.18em] text-muted">{t("displayMode.currentMode")}</p>
          <p className={clsx("mt-1 text-xs text-soft", compact ? "leading-4" : "leading-5")}>
            {mode === "lite" ? t("displayMode.dailyView") : t("displayMode.debugView")}
          </p>
        </div>

        <div className="inline-flex rounded-full border border-white/10 bg-[#101a28] p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
          {(["lite", "dev"] as const).map((item) => {
            const active = mode === item;
            return (
              <button
                key={item}
                type="button"
                disabled={pending}
                onClick={() => handleModeChange(item)}
                className={clsx(
                  "rounded-full px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] transition",
                  active
                    ? "bg-[linear-gradient(180deg,rgba(255,230,183,1),rgba(255,205,126,1))] text-slate-950 shadow-[0_8px_14px_rgba(0,0,0,0.18)]"
                    : "text-soft hover:bg-white/[0.08] hover:text-white",
                  pending && "cursor-not-allowed opacity-60",
                )}
                aria-pressed={active}
              >
                {t(`displayMode.${item}`)}
              </button>
            );
          })}
        </div>
      </div>

      <div className={clsx("mt-2 text-[11px] text-soft", compact ? "leading-4" : "leading-5")}>
        {mode === "lite" ? t("displayMode.minimalView") : t("displayMode.fullDetail")}
      </div>
    </div>
  );
}
