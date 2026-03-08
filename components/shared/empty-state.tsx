"use client";

import { useI18n } from "@/components/i18n/language-provider";
import { Panel } from "@/components/shared/panel";

export function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  const { t } = useI18n();

  return (
    <Panel className="flex min-h-52 items-center justify-center">
      <div className="max-w-md space-y-3 text-center">
        <p className="text-xs uppercase tracking-[0.22em] text-muted">{t("common.noResults")}</p>
        <h2 className="font-display text-xl tracking-[0.06em] text-white">{title}</h2>
        <p className="text-sm leading-7 text-soft">{description}</p>
      </div>
    </Panel>
  );
}
