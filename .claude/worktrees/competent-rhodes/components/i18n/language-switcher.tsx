"use client";

import clsx from "clsx";
import { useI18n } from "@/components/i18n/language-provider";

const options = [
  { id: "en", labelKey: "language.english" },
  { id: "zh-Hant", labelKey: "language.traditionalChinese" },
] as const;

export function LanguageSwitcher() {
  const { locale, setLocale, t, pending } = useI18n();

  return (
    <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/20 p-1">
      <span className="px-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">{t("language.label")}</span>
      {options.map((option) => {
        const active = locale === option.id;
        return (
          <button
            key={option.id}
            type="button"
            disabled={pending}
            className={clsx(
              "rounded-full px-3 py-2 text-xs font-semibold uppercase tracking-[0.16em] transition",
              active ? "bg-cyan-400/14 text-white" : "text-soft hover:bg-white/8 hover:text-white",
              pending && "cursor-not-allowed opacity-60",
            )}
            onClick={() => setLocale(option.id)}
          >
            {t(option.labelKey)}
          </button>
        );
      })}
    </div>
  );
}
