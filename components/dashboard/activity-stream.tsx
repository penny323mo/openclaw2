"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { Badge } from "@/components/shared/badge";
import { useI18n } from "@/components/i18n/language-provider";
import { useSelection } from "@/components/dashboard/selection-provider";
import { useEvents } from "@/lib/dashboard/snapshot-selectors";
import type { EventLog } from "@/lib/types/openclaw";

const SUBSYSTEM_FILTERS = ["all", "system", "agent", "task", "incident", "scheduler"] as const;
type SubsystemFilter = (typeof SUBSYSTEM_FILTERS)[number];

const SUBSYSTEM_BADGE_CLASSES: Record<SubsystemFilter, string> = {
  all: "border-white/12 bg-white/6 text-soft",
  system: "border-info/25 bg-info/10 text-info",
  agent: "border-ok/25 bg-ok/10 text-ok",
  task: "border-warn/25 bg-warn/10 text-warn",
  incident: "border-danger/25 bg-danger/10 text-danger",
  scheduler: "border-fuchsia-300/25 bg-fuchsia-300/10 text-fuchsia-200",
};

function classifyEvent(event: EventLog): SubsystemFilter {
  const src = event.source?.toLowerCase() ?? "";
  const type = event.event_type?.toLowerCase() ?? "";
  if (src.includes("incident") || type.includes("incident")) return "incident";
  if (src.includes("agent") || type.includes("agent") || event.agent) return "agent";
  if (src.includes("task") || type.includes("task") || event.task_id) return "task";
  if (src.includes("sched") || type.includes("sched") || type.includes("cron")) return "scheduler";
  return "system";
}

function deriveSelectable(event: EventLog): { type: "task" | "incident" | "agent"; id: string } | null {
  if (event.task_id) return { type: "task", id: event.task_id };
  if (event.incident_id) return { type: "incident", id: event.incident_id };
  if (event.agent) return { type: "agent", id: event.agent };
  return null;
}

export function ActivityStream() {
  const storeEvents = useEvents();
  const [filter, setFilter] = useState<SubsystemFilter>("all");
  const { locale, t } = useI18n();
  const { select, selected } = useSelection();

  // Store events are chronological (oldest first) — reverse for display (newest first).
  // Limit to 40 for display parity with previous implementation.
  const events = useMemo(() => [...storeEvents].reverse().slice(0, 40), [storeEvents]);

  const filteredEvents = useMemo(
    () => (filter === "all" ? events : events.filter((e) => classifyEvent(e) === filter)),
    [events, filter],
  );

  const timeFormatter = new Intl.DateTimeFormat(locale === "zh-Hant" ? "zh-Hant" : "en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: locale !== "zh-Hant",
    timeZone: "UTC",
  });

  return (
    <aside className="panel sticky top-4 z-20 hidden max-h-[calc(100vh-2rem)] w-full self-start overflow-hidden xl:flex xl:flex-col">
      <div className="border-b border-white/8 px-5 py-4">
        <p className="text-xs uppercase tracking-[0.24em] text-muted">{t("stream.eyebrow")}</p>
        <h2 className="mt-2 font-display text-xl tracking-[0.06em] text-white">{t("stream.title")}</h2>
      </div>

      {/* Subsystem filters */}
      <div className="flex flex-wrap gap-1.5 border-b border-white/8 px-5 py-3">
        {SUBSYSTEM_FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={clsx(
              "rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] transition",
              filter === f
                ? SUBSYSTEM_BADGE_CLASSES[f]
                : "border-white/6 bg-transparent text-muted hover:border-white/12 hover:text-soft",
            )}
          >
            {t(`stream.filter.${f}`)}
          </button>
        ))}
      </div>

      <div className="scrollbar-thin flex-1 space-y-3 overflow-y-auto px-5 py-4">
        {filteredEvents.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm text-muted">{t("stream.empty")}</p>
          </div>
        ) : (
          filteredEvents.map((event) => {
            const subsystem = classifyEvent(event);
            const selectable = deriveSelectable(event);
            const isSelected = selectable && selected?.type === selectable.type && selected?.id === selectable.id;

            return (
              <article
                key={event.id}
                role={selectable ? "button" : undefined}
                tabIndex={selectable ? 0 : undefined}
                onClick={selectable ? () => select({ ...selectable, label: event.message }) : undefined}
                onKeyDown={
                  selectable
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          select({ ...selectable, label: event.message });
                        }
                      }
                    : undefined
                }
                className={clsx(
                  "rounded-2xl border bg-black/20 p-4 transition",
                  selectable && "cursor-pointer hover:border-white/16 hover:bg-white/[0.04]",
                  isSelected ? "border-info/30 bg-info/[0.06]" : "border-white/8",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={clsx(
                          "inline-block h-1.5 w-1.5 shrink-0 rounded-full",
                          subsystem === "incident"
                            ? "bg-danger"
                            : subsystem === "agent"
                              ? "bg-ok"
                              : subsystem === "task"
                                ? "bg-warn"
                                : subsystem === "scheduler"
                                  ? "bg-fuchsia-300"
                                  : "bg-info",
                        )}
                      />
                      <p className="truncate text-xs uppercase tracking-[0.18em] text-muted">{event.source}</p>
                    </div>
                    <p className="mt-2 text-sm leading-6 text-soft">{event.message}</p>
                  </div>
                  <Badge
                    tone={
                      event.severity === "critical" || event.severity === "error"
                        ? "danger"
                        : event.severity === "warning"
                          ? "warning"
                          : "info"
                    }
                  >
                    {event.severity}
                  </Badge>
                </div>
                <div className="mt-3 flex items-center justify-between text-xs uppercase tracking-[0.16em] text-muted">
                  <span>{event.agent ?? t("nav.system")}</span>
                  <span>{timeFormatter.format(new Date(event.timestamp))} UTC</span>
                </div>
              </article>
            );
          })
        )}
      </div>
    </aside>
  );
}
