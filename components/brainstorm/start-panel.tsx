"use client";

import { useState } from "react";
import { useBrainstorm } from "./brainstorm-provider";
import { useI18n } from "@/components/i18n/language-provider";
import type { BrainstormMode, BrainstormStyle } from "@/lib/brainstorm/types";

const DURATION_PRESETS = [
  { labelKey: "brainstorm.duration.5m", ms: 5 * 60 * 1000 },
  { labelKey: "brainstorm.duration.15m", ms: 15 * 60 * 1000 },
  { labelKey: "brainstorm.duration.30m", ms: 30 * 60 * 1000 },
];

const STYLES: { key: BrainstormStyle; labelKey: string }[] = [
  { key: "creative", labelKey: "brainstorm.style.creative" },
  { key: "critical", labelKey: "brainstorm.style.critical" },
  { key: "strategic", labelKey: "brainstorm.style.strategic" },
  { key: "technical", labelKey: "brainstorm.style.technical" },
];

const pill =
  "rounded-full border px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] transition cursor-pointer";
const pillActive = "border-cyan-400/30 bg-cyan-400/12 text-white";
const pillInactive =
  "border-white/10 bg-white/4 text-muted hover:border-white/20 hover:text-soft";

export function StartPanel() {
  const { start } = useBrainstorm();
  const { t } = useI18n();
  const [mode, setMode] = useState<BrainstormMode>("single");
  const [durationMs, setDurationMs] = useState(DURATION_PRESETS[1].ms);
  const [style, setStyle] = useState<BrainstormStyle>("creative");
  const [topic, setTopic] = useState("");

  function handleStart() {
    start({
      mode,
      durationMs,
      tickIntervalMs: 4000,
      topic: topic.trim() || undefined,
      style,
    });
  }

  return (
    <div className="rounded-3xl border border-white/10 bg-black/20 p-6 space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("brainstorm.label.mode")}</p>
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            onClick={() => setMode("single")}
            className={`${pill} ${mode === "single" ? pillActive : pillInactive}`}
          >
            {t("brainstorm.mode.single")}
          </button>
          <button
            type="button"
            onClick={() => setMode("multi")}
            className={`${pill} ${mode === "multi" ? pillActive : pillInactive}`}
          >
            {t("brainstorm.mode.multi")}
          </button>
        </div>
      </div>

      <div>
        <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("brainstorm.label.duration")}</p>
        <div className="mt-2 flex gap-2">
          {DURATION_PRESETS.map((p) => (
            <button
              key={p.ms}
              type="button"
              onClick={() => setDurationMs(p.ms)}
              className={`${pill} ${durationMs === p.ms ? pillActive : pillInactive}`}
            >
              {t(p.labelKey)}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("brainstorm.label.style")}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {STYLES.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setStyle(s.key)}
              className={`${pill} ${style === s.key ? pillActive : pillInactive}`}
            >
              {t(s.labelKey)}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("brainstorm.label.topic")}</p>
        <input
          type="text"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder={t("brainstorm.topic.placeholder")}
          className="mt-2 w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted"
        />
      </div>

      <button
        type="button"
        onClick={handleStart}
        className="rounded-full border border-cyan-400/30 bg-cyan-400/12 px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.18em] text-white transition hover:bg-cyan-400/20"
      >
        {t("brainstorm.start")}
      </button>
    </div>
  );
}
