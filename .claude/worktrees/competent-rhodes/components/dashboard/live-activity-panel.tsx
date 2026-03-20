"use client";

import { useEffect, useState } from "react";
import { useEffectEvent } from "react";
import { Badge } from "@/components/shared/badge";
import { useI18n } from "@/components/i18n/language-provider";
import type { EventLog } from "@/lib/types/openclaw";

export function LiveActivityPanel({ initialEvents }: { initialEvents: EventLog[] }) {
  const [events, setEvents] = useState(initialEvents);
  const { locale, t } = useI18n();
  const appendEvent = useEffectEvent((event: EventLog) => {
    setEvents((current) => [event, ...current.filter((item) => item.id !== event.id)].slice(0, 20));
  });

  useEffect(() => {
    const stream = new EventSource("/api/events");
    stream.onmessage = (message) => {
      appendEvent(JSON.parse(message.data) as EventLog);
    };
    return () => stream.close();
  }, []);

  const timeFormatter = new Intl.DateTimeFormat(locale === "zh-Hant" ? "zh-Hant" : "en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: locale !== "zh-Hant",
    timeZone: "UTC",
  });

  return (
    <aside className="panel hidden max-h-[calc(100vh-2rem)] w-[22rem] flex-col overflow-hidden xl:flex">
      <div className="border-b border-white/8 px-5 py-4">
        <p className="text-xs uppercase tracking-[0.24em] text-muted">{t("section.liveActivity")}</p>
        <h2 className="mt-2 font-display text-xl tracking-[0.06em] text-white">{t("section.realtimeRail")}</h2>
      </div>
      <div className="scrollbar-thin flex-1 space-y-4 overflow-y-auto px-5 py-5">
        {events.map((event) => (
          <article key={event.id} className="rounded-2xl border border-white/8 bg-black/20 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.18em] text-muted">{event.source}</p>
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
        ))}
      </div>
    </aside>
  );
}
