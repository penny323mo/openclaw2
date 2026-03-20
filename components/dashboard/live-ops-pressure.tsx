"use client";

import { useMemo } from "react";
import { Badge } from "@/components/shared/badge";
import { SectionHeader } from "@/components/shared/section-header";
import { StatCard } from "@/components/shared/stat-card";
import { useTasks } from "@/lib/dashboard/snapshot-selectors";
import type { Translator } from "@/lib/i18n";

/**
 * Reactive operational pressure summary.
 *
 * Reads active/queued task counts from the Snapshot Store.
 * Heartbeat, safe mode, read-only, and error count remain server-prop-driven.
 */
export function LiveOpsPressure({
  t,
  lastHeartbeat,
  safeMode,
  readOnly,
  errorCount24h,
}: {
  t: Translator;
  lastHeartbeat: string | null;
  safeMode: boolean;
  readOnly: boolean;
  errorCount24h: number;
}) {
  const tasks = useTasks();

  const activeTasks = useMemo(
    () => tasks.filter((task) => task.status === "in_progress").length,
    [tasks],
  );
  const queuedTasks = useMemo(
    () => tasks.filter((task) => ["backlog", "waiting_approval", "blocked"].includes(task.status)).length,
    [tasks],
  );

  return (
    <>
      <SectionHeader
        eyebrow={t("section.systemSnapshot")}
        title={t("section.operationalPressure")}
        description={t("detail.taskQueue", { queued: queuedTasks })}
        trailing={<Badge tone={errorCount24h > 0 ? "warning" : "success"}>{errorCount24h}</Badge>}
      />

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t("label.taskQueue")} value={activeTasks} detail={t("detail.taskQueue", { queued: queuedTasks })} large />
        <StatCard label={t("label.heartbeat")} value={lastHeartbeat ? new Date(lastHeartbeat).toLocaleString() : t("common.noSignal")} detail={t("detail.latestHeartbeat")} />
        <StatCard label={t("label.safeMode")} value={safeMode ? t("enum.boolean.enabled") : t("enum.boolean.disabled")} detail={t("detail.safeMode", { state: safeMode ? t("enum.boolean.blocked") : t("enum.boolean.allowed") })} />
        <StatCard label={t("label.readOnly")} value={readOnly ? t("enum.readOnly.inspectionOnly") : t("enum.readOnly.interactive")} detail={t("detail.readOnly", { state: readOnly ? t("enum.boolean.blocked") : t("enum.boolean.allowed") })} />
      </div>
    </>
  );
}
