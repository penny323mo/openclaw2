"use client";

import { useI18n } from "@/components/i18n/language-provider";
import { TruthBadges } from "@/components/shared/truth-badges";
import type { TruthMeta } from "@/lib/types/openclaw";

export function FieldTruthDetails({
  meta,
  className,
}: {
  meta?: TruthMeta | null;
  className?: string;
}) {
  const { t } = useI18n();
  if (!meta) {
    return null;
  }

  return (
    <details className={className}>
      <summary className="cursor-pointer text-[11px] uppercase tracking-[0.18em] text-muted hover:text-white">
        {t("fieldTruth.summary")}
      </summary>
      <div className="mt-3 rounded-2xl border border-white/8 bg-black/20 p-3">
        <TruthBadges meta={meta} />
        <div className="mt-3 space-y-2 text-sm text-soft">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-muted">{t("label.fieldSource")}</p>
            <p className="mt-1 break-all font-mono text-[11px] text-soft">{meta.path}</p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-muted">{t("label.updatedTime")}</p>
            <p className="mt-1">{meta.updatedAt ?? t("truth.updatedUnknown")}</p>
          </div>
        </div>
      </div>
    </details>
  );
}
