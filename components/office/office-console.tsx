"use client";

import type { CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import { startTransition, useDeferredValue, useState } from "react";
import clsx from "clsx";
import { DisplayModeToggle } from "@/components/dashboard/display-mode-toggle";
import { useDashboardDisplayMode } from "@/components/dashboard/display-mode-provider";
import { CopyHandoffButton } from "@/components/incidents/copy-handoff-button";
import { useI18n } from "@/components/i18n/language-provider";
import { ActionButton } from "@/components/shared/action-button";
import { Badge } from "@/components/shared/badge";
import { ControlModeBadge } from "@/components/shared/control-mode-badge";
import { EmptyState } from "@/components/shared/empty-state";
import {
  labelActionName,
  labelActionStatus,
  labelAgentStatus,
  labelIncidentStatus,
  labelOfficePresenceStatus,
  labelRisk,
  labelTaskStatus,
} from "@/lib/i18n/labels";
import { formatFreshness } from "@/lib/openclaw/truth";
import type {
  AgentOfficeState,
  OfficePresenceStatus,
  OfficeSnapshot,
  SnapshotDiagnostics,
  TruthMeta,
} from "@/lib/types/openclaw";

type OfficeFilter = "all" | "active" | "working" | "warning" | "recovery" | "idle-offline";
type SceneRole = "main" | "coder" | "designer" | "reviewer" | "sprinter";

type StationDefinition = {
  role: SceneRole;
  sprite: string;
  left: number;
  top: number;
  spriteWidth: number;
  bubbleClassName: string;
  labelPlacement?: "below" | "left" | "right";
  labelPositionClassName?: string;
  labelShift?: string;
  layerClassName?: string;
  bubbleWidthClassName?: string;
  labelClassName?: string;
};

type AgentAssignment = {
  agent: AgentOfficeState;
  station: StationDefinition;
};

type SceneBubble = {
  icon: string;
  title: string;
  subtitle: string;
  tone: "neutral" | "info" | "warning" | "danger";
};

const FILTER_ORDER: OfficeFilter[] = ["all", "active", "working", "warning", "recovery", "idle-offline"];
const ROLE_ORDER: SceneRole[] = ["main", "coder", "designer", "reviewer", "sprinter"];

const STATIONS: Record<SceneRole, StationDefinition> = {
  main: {
    role: "main",
    sprite: "/office-scene/char-wickedman.png",
    left: 50.2,
    top: 41.4,
    spriteWidth: 17.9,
    bubbleClassName: "-top-18 left-1/2 -translate-x-1/2",
    bubbleWidthClassName: "w-[min(7.6rem,18.5vw)]",
    labelPlacement: "below",
    labelPositionClassName: undefined,
    labelClassName: "scale-[0.98]",
    layerClassName: "z-20",
  },
  coder: {
    role: "coder",
    sprite: "/office-scene/char-vigil.png",
    left: 77.6,
    top: 43.8,
    spriteWidth: 17.5,
    bubbleClassName: "-top-11 right-[68%]",
    bubbleWidthClassName: "w-[min(8.8rem,22vw)]",
    labelShift: "ml-5",
    layerClassName: "z-12",
  },
  designer: {
    role: "designer",
    sprite: "/office-scene/char-quill.png",
    left: 28,
    top: 70.6,
    spriteWidth: 17.4,
    bubbleClassName: "-top-[4.35rem] left-[84%]",
    bubbleWidthClassName: "w-[min(7.4rem,18vw)]",
    labelPlacement: "left",
    labelPositionClassName: "left-[-4.9rem] top-[45%] -translate-y-[62%]",
    labelClassName: "scale-[0.95]",
    layerClassName: "z-13",
  },
  reviewer: {
    role: "reviewer",
    sprite: "/office-scene/char-savy.png",
    left: 56,
    top: 70.9,
    spriteWidth: 23.2,
    bubbleClassName: "-top-[4.35rem] right-[73%]",
    bubbleWidthClassName: "w-[min(10.75rem,26vw)]",
    labelPlacement: "right",
    labelPositionClassName: "right-[-5rem] top-[44%] -translate-y-[60%]",
    labelClassName: "scale-[1.04]",
    layerClassName: "z-14",
  },
  sprinter: {
    role: "sprinter",
    sprite: "/office-scene/char-py.png",
    left: 35,
    top: 57,
    spriteWidth: 16.8,
    bubbleClassName: "-top-11 left-[78%]",
    bubbleWidthClassName: "w-[min(8.8rem,22vw)]",
    labelShift: "-ml-5",
    layerClassName: "z-12",
  },
};

const AGENT_ROLE_PREFERENCE: Record<string, SceneRole> = {
  "agent-main": "main",
  "agent-watch": "coder",
  "agent-build": "designer",
  "agent-archive": "reviewer",
  "agent-recover": "sprinter",
  main: "main",
  coder: "coder",
  designer: "designer",
  reviewer: "reviewer",
  sprinter: "sprinter",
};

const ROLE_HINTS: Array<{ role: SceneRole; patterns: RegExp[] }> = [
  { role: "main", patterns: [/\bmain\b/i, /lead/i, /coord/i, /chief/i] },
  { role: "coder", patterns: [/\bcoder\b/i, /build/i, /dev/i, /engineer/i, /terminal/i] },
  { role: "reviewer", patterns: [/\breviewer\b/i, /review/i, /valid/i, /watch/i, /audit/i, /qa/i] },
  { role: "designer", patterns: [/\bdesigner\b/i, /design/i, /creative/i, /proto/i, /visual/i] },
  { role: "sprinter", patterns: [/\bsprinter\b/i, /recover/i, /dispatch/i, /response/i, /ops/i, /delivery/i] },
];

function filterAgent(agent: AgentOfficeState, filter: OfficeFilter) {
  if (filter === "active") {
    return ["working", "waiting", "warning", "recovery"].includes(agent.officeStatus);
  }
  if (filter === "working") {
    return agent.officeStatus === "working";
  }
  if (filter === "warning") {
    return agent.officeStatus === "warning";
  }
  if (filter === "recovery") {
    return agent.officeStatus === "recovery";
  }
  if (filter === "idle-offline") {
    return agent.officeStatus === "idle" || agent.officeStatus === "offline";
  }
  return true;
}

function attentionScore(agent: AgentOfficeState) {
  const statusScore: Record<OfficePresenceStatus, number> = {
    recovery: 150,
    warning: 125,
    working: 90,
    waiting: 72,
    idle: 36,
    offline: 18,
  };
  const incidentScore = agent.activeIncidentCount * 18 + (agent.recentIncident && agent.recentIncident.status !== "resolved" ? 12 : 0);
  const taskScore =
    agent.recentTask?.status === "failed"
      ? 18
      : agent.recentTask?.status === "blocked" || agent.recentTask?.status === "waiting_approval"
        ? 10
        : agent.recentTask?.status === "in_progress"
          ? 7
          : 0;
  const actionScore =
    agent.recentAction?.status === "failed" || agent.recentAction?.status === "blocked"
      ? 7
      : agent.recentAction
        ? 2
        : 0;

  return statusScore[agent.officeStatus] + incidentScore + taskScore + actionScore;
}

function rankAgentsForAttention(agents: AgentOfficeState[]) {
  return [...agents].sort((left, right) => {
    const scoreDiff = attentionScore(right) - attentionScore(left);
    if (scoreDiff !== 0) {
      return scoreDiff;
    }
    return left.agent.name.localeCompare(right.agent.name);
  });
}

function preferredRoleForAgent(agent: AgentOfficeState) {
  const exactKeys = [agent.agent.id, agent.agent.name]
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  for (const key of exactKeys) {
    const mapped = AGENT_ROLE_PREFERENCE[key];
    if (mapped) {
      return mapped;
    }
  }

  const haystack = [agent.agent.id, agent.agent.name, agent.agent.role].join(" ");
  for (const entry of ROLE_HINTS) {
    if (entry.patterns.some((pattern) => pattern.test(haystack))) {
      return entry.role;
    }
  }

  return null;
}

function assignAgentsToStations(agents: AgentOfficeState[]) {
  const taken = new Set<SceneRole>();
  const assignments: AgentAssignment[] = [];

  rankAgentsForAttention(agents).forEach((agent) => {
    const role = preferredRoleForAgent(agent);
    if (!role || taken.has(role)) return;
    taken.add(role);
    assignments.push({ agent, station: STATIONS[role] });
  });

  const unassignedAgents = rankAgentsForAttention(agents.filter((agent) => !assignments.some((entry) => entry.agent.agent.id === agent.agent.id)));
  const openRoles = ROLE_ORDER.filter((role) => !taken.has(role));

  unassignedAgents.forEach((agent, index) => {
    const role = openRoles[index];
    if (!role) return;
    assignments.push({ agent, station: STATIONS[role] });
  });

  return assignments.sort((left, right) => left.station.top - right.station.top);
}

function roleLabel(role: SceneRole, agent: AgentOfficeState, t: (key: string) => string) {
  const localizedKey = `office.role.${role}`;
  const localized = t(localizedKey);
  return localized === localizedKey ? agent.agent.role : localized;
}

function stationLabel(role: SceneRole, t: (key: string) => string) {
  return t(`office.station.${role}.title`);
}

function derivedReason(agent: AgentOfficeState, t: (key: string) => string) {
  if (agent.officeStatus === "recovery") return t("office.reason.recovery");
  if (agent.derivedSignals.activeIncident) return t("office.reason.activeIncident");
  if (agent.derivedSignals.failedTask) return t("office.reason.failedTask");
  if (agent.derivedSignals.waitingTask) return t("office.reason.waitingTask");
  if (agent.derivedSignals.degradedAgent) return t("office.reason.degradedAgent");
  if (agent.derivedSignals.pausedAgent) return t("office.reason.pausedAgent");
  if (agent.derivedSignals.offlineAgent) return t("office.reason.offlineAgent");
  if (agent.derivedSignals.activeTask) return t("office.reason.activeTask");
  if (agent.derivedSignals.recentActivity) return t("office.reason.recentActivity");
  return t("office.reason.idle");
}

function formatAbsolute(value: string | null | undefined, locale: "en" | "zh-Hant") {
  if (!value) {
    return null;
  }
  return new Date(value).toLocaleString(locale === "zh-Hant" ? "zh-Hant" : "en-US");
}

function priorityHref(agent: AgentOfficeState, kind: "logs" | "incidents" | "actions" | "tasks" | "agent") {
  if (kind === "logs") {
    return `/logs?agent=${encodeURIComponent(agent.agent.name)}`;
  }
  if (kind === "incidents") {
    return `/incidents?scope=active&agent=${encodeURIComponent(agent.agent.id)}`;
  }
  if (kind === "actions") {
    return `/actions?target=${encodeURIComponent(agent.recentIncident?.id ?? agent.recentTask?.id ?? agent.agent.id)}`;
  }
  if (kind === "tasks") {
    return agent.recentTask ? `/tasks?focus=${encodeURIComponent(agent.recentTask.id)}` : "/tasks";
  }
  return `/agents?focus=${encodeURIComponent(agent.agent.id)}`;
}

function confidenceLabel(meta: TruthMeta, t: (key: string) => string) {
  if (meta.confidence === "high") return t("truth.high");
  if (meta.confidence === "medium") return t("truth.medium");
  if (meta.confidence === "derived") return t("truth.derived");
  return t("truth.overlay");
}

function statusTone(status: OfficePresenceStatus) {
  if (status === "working") return "success";
  if (status === "waiting") return "info";
  if (status === "warning") return "danger";
  if (status === "recovery") return "warning";
  return "default";
}

function statusAccent(status: OfficePresenceStatus) {
  if (status === "working") return "bg-emerald-400 shadow-[0_0_16px_rgba(90,255,198,0.65)]";
  if (status === "waiting") return "bg-sky-300 shadow-[0_0_14px_rgba(133,207,255,0.6)]";
  if (status === "warning") return "bg-rose-400 shadow-[0_0_16px_rgba(255,130,151,0.72)]";
  if (status === "recovery") return "bg-amber-300 shadow-[0_0_16px_rgba(255,205,116,0.72)]";
  if (status === "offline") return "bg-slate-600 shadow-[0_0_10px_rgba(70,82,101,0.5)]";
  return "bg-stone-300 shadow-[0_0_10px_rgba(240,228,213,0.5)]";
}

function sceneBubble(agent: AgentOfficeState, t: (key: string) => string): SceneBubble {
  if (agent.recentIncident && agent.recentIncident.status !== "resolved") {
    return {
      icon: "!",
      title: agent.recentIncident.title,
      subtitle: `${t("office.relatedIncidents")} · ${labelIncidentStatus(t, agent.recentIncident.status)}`,
      tone: "danger",
    };
  }
  if (agent.recentTask) {
    return {
      icon: "▣",
      title: agent.recentTask.title,
      subtitle: `${t("office.currentTask")} · ${labelTaskStatus(t, agent.recentTask.status)}`,
      tone: agent.recentTask.status === "blocked" || agent.recentTask.status === "failed" ? "warning" : "info",
    };
  }
  if (agent.recentAction) {
    return {
      icon: "↺",
      title: labelActionName(t, agent.recentAction.action),
      subtitle: `${t("office.relatedActions")} · ${labelActionStatus(t, agent.recentAction.status)}`,
      tone: agent.recentAction.status === "failed" || agent.recentAction.status === "blocked" ? "warning" : "neutral",
    };
  }
  return {
    icon: "·",
    title: derivedReason(agent, t),
    subtitle: labelOfficePresenceStatus(t, agent.officeStatus),
    tone: "neutral",
  };
}

function bubbleToneClass(tone: SceneBubble["tone"]) {
  if (tone === "danger") {
    return "border-rose-300/75 bg-[linear-gradient(180deg,rgba(255,247,245,0.98),rgba(255,232,229,0.94))] text-rose-950 shadow-[0_16px_28px_rgba(93,23,31,0.18)]";
  }
  if (tone === "warning") {
    return "border-amber-300/75 bg-[linear-gradient(180deg,rgba(255,250,239,0.98),rgba(255,239,205,0.94))] text-amber-950 shadow-[0_16px_28px_rgba(113,78,29,0.16)]";
  }
  if (tone === "info") {
    return "border-sky-300/75 bg-[linear-gradient(180deg,rgba(249,253,255,0.98),rgba(232,243,255,0.94))] text-sky-950 shadow-[0_16px_28px_rgba(36,76,119,0.16)]";
  }
  return "border-stone-300/75 bg-[linear-gradient(180deg,rgba(255,252,245,0.98),rgba(244,236,225,0.94))] text-stone-900 shadow-[0_16px_28px_rgba(73,48,29,0.14)]";
}

function filterOptions(snapshot: OfficeSnapshot, t: (key: string) => string) {
  const activeCount = snapshot.summary.working + snapshot.summary.waiting + snapshot.summary.warning + snapshot.summary.recovery;
  return {
    all: { label: t("office.filter.all"), count: snapshot.summary.totalAgents },
    active: { label: t("office.filter.active"), count: activeCount },
    working: { label: t("office.filter.working"), count: snapshot.summary.working },
    warning: { label: t("office.filter.warning"), count: snapshot.summary.warning },
    recovery: { label: t("office.filter.recovery"), count: snapshot.summary.recovery },
    "idle-offline": { label: t("office.filter.idleOffline"), count: snapshot.summary.idle + snapshot.summary.offline },
  } satisfies Record<OfficeFilter, { label: string; count: number }>;
}

function statusSummary(snapshot: OfficeSnapshot) {
  return snapshot.summary.warning + snapshot.summary.recovery;
}

function SceneControlRail({
  snapshot,
  freshnessLabel,
  sourceLabel,
  stale,
  t,
}: {
  snapshot: OfficeSnapshot;
  freshnessLabel: string;
  sourceLabel: string;
  stale: boolean;
  t: (key: string) => string;
}) {
  return (
    <div className="flex items-start justify-between gap-3 px-4 py-3 text-white">
      <div className="min-w-0">
        <p className="text-[10px] uppercase tracking-[0.26em] text-amber-200/72">{t("page.office.eyebrow")}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="font-display text-[clamp(1.05rem,2vw,1.35rem)] tracking-[0.08em] text-[#fff2d1]">{t("page.office.title")}</h1>
          <span className="rounded-full border border-amber-300/24 bg-amber-200/10 px-2 py-1 text-[9px] uppercase tracking-[0.18em] text-amber-100/80">
            {snapshot.summary.totalAgents} agents
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] uppercase tracking-[0.15em] text-amber-50/65">
          <span suppressHydrationWarning>{`${t("label.freshness")}: ${freshnessLabel}`}</span>
          <span>{sourceLabel}</span>
          {stale ? <span className="text-rose-200">{t("warning.officeStale")}</span> : null}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <DisplayModeToggle compact className="border-[#f0d6b0]/72 bg-[linear-gradient(180deg,rgba(255,252,246,0.92),rgba(242,229,212,0.84))] text-[#68472e] shadow-[0_14px_26px_rgba(87,52,30,0.18)]" />
        <ActionButton
          endpoint="/api/refresh"
          label={t("office.refreshOffice")}
          body={{ scope: "office" }}
          risk="low"
          className="border-[#f1d39f]/70 bg-[linear-gradient(180deg,rgba(255,251,241,0.95),rgba(245,230,205,0.88))] text-[#6d492d] shadow-[0_14px_26px_rgba(87,52,30,0.16)]"
        />
      </div>
    </div>
  );
}

function SceneRoutePills({ t }: { t: (key: string) => string }) {
  const links = [
    { href: "/incidents", label: t("office.openIncidents") },
    { href: "/actions", label: t("office.openActions") },
    { href: "/recovery", label: t("office.openRecovery") },
  ];

  return (
    <div className="flex flex-wrap gap-2 px-4 pb-3">
      {links.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className="office-press rounded-full border border-[#f1dbc0]/80 bg-[rgba(255,248,235,0.86)] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#6b4b33] shadow-[0_12px_22px_rgba(95,57,29,0.14)]"
        >
          {item.label}
        </Link>
      ))}
    </div>
  );
}

function SceneFilterRail({
  snapshot,
  filter,
  onFilterChange,
  t,
}: {
  snapshot: OfficeSnapshot;
  filter: OfficeFilter;
  onFilterChange: (value: OfficeFilter) => void;
  t: (key: string) => string;
}) {
  const filters = filterOptions(snapshot, t);

  return (
    <div className="min-w-0 flex-1">
      <p className="text-[8px] uppercase tracking-[0.24em] text-amber-100/58">{t("office.focusFilter")}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {FILTER_ORDER.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => onFilterChange(item)}
            className={clsx(
              "rounded-full border px-2.5 py-1.5 text-[9px] font-semibold uppercase tracking-[0.15em] transition",
              filter === item
                ? "border-amber-200/72 bg-[#f3c989] text-[#5a3a20] shadow-[0_8px_14px_rgba(243,180,109,0.24)]"
                : "border-white/12 bg-white/6 text-white/72 hover:border-white/20 hover:bg-white/10",
            )}
          >
            {filters[item].label} · {filters[item].count}
          </button>
        ))}
      </div>
    </div>
  );
}

function SceneSummaryPlaque({
  snapshot,
  stale,
  t,
}: {
  snapshot: OfficeSnapshot;
  stale: boolean;
  t: (key: string) => string;
}) {
  return (
    <div className="shrink-0 text-[9px] uppercase tracking-[0.16em] text-amber-50/68">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span>{t("office.unresolvedIncidents")} · {snapshot.summary.activeIncidents}</span>
        <span>{t("displayMode.keyStatus")} · {statusSummary(snapshot)}</span>
        {stale ? <span className="text-rose-200">{t("warning.officeStale")}</span> : null}
      </div>
    </div>
  );
}

function SelectionHint({
  featuredAgents,
  onSelectAgent,
  t,
}: {
  featuredAgents: AgentOfficeState[];
  onSelectAgent: (agentId: string) => void;
  t: (key: string) => string;
}) {
  return (
    <div className="rounded-[1.05rem] border border-[#f0d6b0]/50 bg-[linear-gradient(180deg,rgba(58,31,20,0.9),rgba(36,21,15,0.86))] px-3 py-2.5 text-white shadow-[0_14px_26px_rgba(30,18,12,0.22)]">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <p className="text-[9px] uppercase tracking-[0.18em] text-amber-100/56">{t("office.quickInspect")}</p>
          <p className="mt-0.5 text-[11px] font-medium text-amber-50/86">{t("office.inspectPromptCompact")}</p>
        </div>
      </div>
      {featuredAgents.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {featuredAgents.map((agent) => (
            <button
              key={agent.agent.id}
              type="button"
              onClick={() => onSelectAgent(agent.agent.id)}
              className="rounded-full border border-white/14 bg-white/8 px-2.5 py-1.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-white/84 transition hover:border-white/24 hover:bg-white/12"
            >
              {agent.agent.name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function SpriteHotspot({
  assignment,
  selected,
  onSelect,
  t,
}: {
  assignment: AgentAssignment;
  selected: boolean;
  onSelect: (agentId: string) => void;
  t: (key: string) => string;
}) {
  const { agent, station } = assignment;
  const bubble = sceneBubble(agent, t);
  const isPriority = agent.officeStatus === "warning" || agent.officeStatus === "recovery";
  const sideLabel = station.labelPlacement === "left" || station.labelPlacement === "right";

  return (
    <button
      type="button"
      onClick={() => onSelect(agent.agent.id)}
      className={clsx("group absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center focus:outline-none", station.layerClassName ?? "z-10")}
      style={{ left: `${station.left}%`, top: `${station.top}%` }}
      aria-pressed={selected}
      data-office-role={station.role}
    >
      <div
        className={clsx(
          "pointer-events-none absolute z-20 transition duration-200",
          station.bubbleWidthClassName ?? "w-[min(9.5rem,24vw)]",
          station.bubbleClassName,
          selected || isPriority ? "opacity-100" : "opacity-0 group-hover:opacity-100",
        )}
      >
        <div className={clsx("rounded-[0.95rem] border px-2 py-1.5 text-left", bubbleToneClass(bubble.tone))}>
          <div className="flex items-start gap-2">
            <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/72 text-[8px] font-semibold text-current">
              {bubble.icon}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[9px] font-semibold leading-4">{bubble.title}</p>
              <p className="mt-0.5 truncate text-[7px] uppercase tracking-[0.14em] text-current/56">{bubble.subtitle}</p>
            </div>
          </div>
        </div>
      </div>

      <div
        className={clsx(
          "relative transition duration-200",
          agent.officeStatus === "working" && "office-bob",
          selected ? "scale-[1.08]" : "group-hover:scale-[1.03]",
        )}
        style={{
          width: `clamp(8.75rem, ${station.spriteWidth}vw, 15rem)`,
          height: `clamp(7rem, ${station.spriteWidth * 0.68}vw, 11rem)`,
        } as CSSProperties}
      >
        {/* The background art already includes the in-scene characters. Rendering another sprite here causes duplicated, mismatched artwork. */}
        <div className="absolute inset-x-[24%] bottom-[9%] h-[12%] rounded-full bg-black/18 blur-md" />
        <div
          className={clsx(
            "absolute left-1/2 top-[18%] h-[50%] w-[52%] -translate-x-1/2 rounded-[48%] border border-white/14 bg-white/4 backdrop-blur-[1px]",
            selected && "scale-[1.2]",
          )}
          style={{
            boxShadow:
              agent.officeStatus === "warning"
                ? "0 0 0 1px rgba(255,126,153,0.24), 0 0 40px rgba(255,126,153,0.34)"
                : agent.officeStatus === "recovery"
                  ? "0 0 0 1px rgba(255,196,107,0.22), 0 0 36px rgba(255,196,107,0.32)"
                  : "0 0 0 1px rgba(255,255,255,0.12), 0 0 26px rgba(255,244,226,0.18)",
          }}
        />
        <div className="absolute left-1/2 top-[13%] h-[40%] w-[62%] -translate-x-1/2 rounded-[46%] border border-white/8" />
        <div className="absolute right-[14%] top-[14%] flex items-center gap-1 rounded-full border border-white/34 bg-black/28 px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.16em] text-white/82 shadow-[0_10px_18px_rgba(0,0,0,0.2)] backdrop-blur">
          <span className={clsx("h-2.5 w-2.5 rounded-full", statusAccent(agent.officeStatus))} />
          {labelOfficePresenceStatus(t, agent.officeStatus)}
        </div>
      </div>

      <div
        className={clsx(
          sideLabel ? "absolute z-20" : "mt-[-0.4rem]",
          "rounded-full border px-2.5 py-1.5 shadow-[0_10px_18px_rgba(34,18,11,0.16)]",
          selected ? "border-[#efcf9e] bg-[#fff3dc]" : "border-[#ead8bc] bg-[#fff8ee]",
          !sideLabel && station.labelShift,
          station.labelPositionClassName,
          station.labelClassName,
        )}
        data-office-label={station.role}
      >
        <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[#5d4030]">{agent.agent.name}</p>
        <p className="mt-0.5 text-[8px] uppercase tracking-[0.12em] text-[#8d6a50]">{roleLabel(station.role, agent, t)}</p>
      </div>
    </button>
  );
}

function InspectDock({
  assignment,
  meta,
  locale,
  freshnessLabel,
  sourceLabel,
  isLite,
  onClearSelection,
  t,
  mobile,
}: {
  assignment: AgentAssignment;
  meta: TruthMeta;
  locale: "en" | "zh-Hant";
  freshnessLabel: string;
  sourceLabel: string;
  isLite: boolean;
  onClearSelection: () => void;
  t: (key: string) => string;
  mobile?: boolean;
}) {
  const { agent, station } = assignment;
  const lastActive = formatAbsolute(agent.agent.last_active, locale) ?? t("truth.updatedUnknown");
  const pingEndpoint = agent.agent.id === "agent-main" ? "/api/control/ping-main-agent" : `/api/agents/${agent.agent.id}/actions`;
  const pingBody = agent.agent.id === "agent-main" ? undefined : { action: "ping" };
  const reason = derivedReason(agent, t);
  const slimDesktopDock = isLite && !mobile;

  const detailRows = [
    {
      label: t("office.currentTask"),
      value: agent.recentTask ? agent.recentTask.title : t("office.noRecentTask"),
      extra: agent.recentTask ? (
        <>
          <Badge tone="info">{labelTaskStatus(t, agent.recentTask.status)}</Badge>
          <Badge tone={agent.recentTask.riskLevel === "high" || agent.recentTask.riskLevel === "critical" ? "danger" : "warning"}>
            {labelRisk(t, agent.recentTask.riskLevel)}
          </Badge>
        </>
      ) : null,
    },
    {
      label: t("office.relatedIncidents"),
      value: agent.recentIncident ? agent.recentIncident.title : t("office.noRecentIncident"),
      extra: agent.recentIncident ? (
        <>
          <Badge tone={agent.recentIncident.status === "resolved" ? "success" : "warning"}>
            {labelIncidentStatus(t, agent.recentIncident.status)}
          </Badge>
          <Badge tone={agent.recentIncident.severity === "high" || agent.recentIncident.severity === "critical" ? "danger" : "warning"}>
            {labelRisk(t, agent.recentIncident.severity)}
          </Badge>
        </>
      ) : null,
    },
    {
      label: t("office.relatedActions"),
      value: agent.recentAction ? labelActionName(t, agent.recentAction.action) : t("office.noRecentAction"),
      extra: agent.recentAction ? (
        <>
          <Badge
            tone={
              agent.recentAction.status === "completed" || agent.recentAction.status === "approved"
                ? "success"
                : agent.recentAction.status === "failed" || agent.recentAction.status === "blocked"
                  ? "danger"
                  : "warning"
            }
          >
            {labelActionStatus(t, agent.recentAction.status)}
          </Badge>
          <ControlModeBadge mode={agent.recentAction.controlMode} />
        </>
      ) : null,
    },
  ];

  if (slimDesktopDock) {
    return (
      <div
        data-office-dock="selected-agent"
        className="rounded-[1.2rem] border border-[#f0d2ab]/24 bg-[linear-gradient(180deg,rgba(43,24,17,0.94),rgba(22,14,11,0.96))] px-3 py-2 text-white shadow-[0_16px_24px_rgba(0,0,0,0.22)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2.5">
            <div className="relative hidden h-12 w-14 shrink-0 overflow-hidden rounded-[0.85rem] border border-white/10 bg-black/20 sm:block">
              <Image src={station.sprite} alt={agent.agent.name} width={1408} height={768} className="h-full w-full object-contain [image-rendering:pixelated]" />
            </div>
            <div className="min-w-0">
              <p className="text-[8px] uppercase tracking-[0.18em] text-amber-100/54">{t("office.quickInspect")}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <h2 className="font-display text-[clamp(0.95rem,1.3vw,1.12rem)] tracking-[0.05em] text-[#fff2d1]">{agent.agent.name}</h2>
                <Badge tone={statusTone(agent.officeStatus)}>{labelOfficePresenceStatus(t, agent.officeStatus)}</Badge>
                <Badge tone="info">{roleLabel(station.role, agent, t)}</Badge>
              </div>
              <p className="mt-0.5 text-[10px] uppercase tracking-[0.12em] text-white/62">{stationLabel(station.role, t)}</p>
              <p className="mt-1 max-w-[30rem] truncate text-[12px] text-white/76">{reason}</p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
            <button
              type="button"
              onClick={onClearSelection}
              className="office-press rounded-full border border-white/12 bg-white/6 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/72 hover:border-white/20 hover:bg-white/10"
            >
              {t("common.close")}
            </button>
            <ActionButton endpoint={pingEndpoint} label={t("actions.ping")} body={pingBody} risk="low" className="border-cyan-300/24 bg-cyan-300/12 text-white" />
            <Link href={priorityHref(agent, "agent")} className="rounded-full border border-white/10 bg-black/18 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/80 transition hover:border-white/18 hover:bg-white/8">
              {t("office.openAgentPage")}
            </Link>
            {(agent.officeStatus === "warning" || agent.officeStatus === "recovery") ? (
              <Link
                href="/recovery"
                className="office-press rounded-full border border-amber-300/24 bg-amber-300/12 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-50"
              >
                {t("office.openRecovery")}
              </Link>
            ) : null}
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] text-white/70">
          <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1" suppressHydrationWarning>{`${t("office.lastSeen")}: ${lastActive}`}</span>
          <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1" suppressHydrationWarning>{`${t("label.freshness")}: ${freshnessLabel}`}</span>
          <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1">{confidenceLabel(meta, t)}</span>
          <span className="max-w-[26rem] truncate rounded-full border border-white/10 bg-white/5 px-2.5 py-1">
            {agent.recentTask ? `${t("office.currentTask")}: ${agent.recentTask.title}` : t("office.noRecentTask")}
          </span>
          {agent.recentIncident ? (
            <span className="max-w-[20rem] truncate rounded-full border border-amber-200/16 bg-amber-200/8 px-2.5 py-1">
              {`${t("office.relatedIncidents")}: ${agent.recentIncident.title}`}
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div
      data-office-dock="selected-agent"
      className="rounded-[1.35rem] border border-[#f0d2ab]/28 bg-[linear-gradient(180deg,rgba(44,25,17,0.95),rgba(23,14,11,0.97))] px-2.5 py-2 text-white shadow-[0_18px_28px_rgba(0,0,0,0.24)]"
    >
      <div className={clsx("grid gap-2.5", isLite ? "xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]" : "xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1.15fr)_minmax(13.5rem,0.82fr)]")}>
        <div className="min-w-0">
          <div className="flex items-start gap-2.5">
            <div className="relative hidden h-14 w-16 shrink-0 overflow-hidden rounded-[0.9rem] border border-white/10 bg-black/20 sm:block">
            <Image src={station.sprite} alt={agent.agent.name} width={1408} height={768} className="h-full w-full object-contain [image-rendering:pixelated]" />
          </div>
            <div className="min-w-0">
            <p className="text-[9px] uppercase tracking-[0.2em] text-amber-100/56">{t("office.quickInspect")}</p>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <h2 className="font-display text-[clamp(0.96rem,1.45vw,1.2rem)] tracking-[0.05em] text-[#fff2d1]">{agent.agent.name}</h2>
              <Badge tone={statusTone(agent.officeStatus)}>{labelOfficePresenceStatus(t, agent.officeStatus)}</Badge>
            </div>
              <p className="mt-0.5 text-[10px] uppercase tracking-[0.14em] text-white/66">
              {stationLabel(station.role, t)}
            </p>
              <p className="mt-1 text-[13px] leading-5 text-white/74">{reason}</p>
              <div className="mt-1 flex flex-wrap gap-x-2.5 gap-y-1 text-[10px] text-white/62">
                <span suppressHydrationWarning>{`${t("office.lastSeen")}: ${lastActive}`}</span>
                <span suppressHydrationWarning>{`${t("label.freshness")}: ${freshnessLabel}`}</span>
                {!isLite ? <span>{confidenceLabel(meta, t)}</span> : null}
                {!isLite ? <span>{sourceLabel}</span> : null}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
              <Badge tone="default">{labelAgentStatus(t, agent.agent.status)}</Badge>
              <Badge tone="info">{roleLabel(station.role, agent, t)}</Badge>
              {agent.recentAction ? <ControlModeBadge mode={agent.recentAction.controlMode} /> : <ControlModeBadge mode={agent.pingControlMode} />}
            </div>
          </div>
        </div>
      </div>

        <div className={clsx("grid gap-1.5", isLite ? "sm:grid-cols-2" : "sm:grid-cols-3")}>
          {detailRows.map((row) => (
            <div key={row.label} className="min-w-0 rounded-[0.9rem] border border-white/8 bg-white/5 px-2.5 py-2">
              <p className="text-[9px] uppercase tracking-[0.15em] text-amber-100/56">{row.label}</p>
              <p className="mt-0.5 truncate text-[12px] font-medium text-white">{row.value}</p>
              {row.extra ? <div className="mt-1 flex flex-wrap gap-1.5">{row.extra}</div> : null}
            </div>
          ))}
        </div>

        {!isLite ? (
          <div className="flex flex-col gap-2 xl:items-end">
            <div className="flex flex-wrap gap-2 xl:justify-end">
              <button
                type="button"
                onClick={onClearSelection}
                className="office-press rounded-full border border-white/12 bg-white/6 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/72 hover:border-white/20 hover:bg-white/10"
              >
                {t("common.close")}
              </button>
              <ActionButton endpoint={pingEndpoint} label={t("actions.ping")} body={pingBody} risk="low" className="border-cyan-300/24 bg-cyan-300/12 text-white" />
              {agent.recentIncident ? <CopyHandoffButton incidentId={agent.recentIncident.id} /> : null}
              {(agent.officeStatus === "warning" || agent.officeStatus === "recovery") ? (
                <Link
                  href="/recovery"
                  className="office-press rounded-full border border-amber-300/24 bg-amber-300/12 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-50"
                >
                  {t("office.openRecovery")}
                </Link>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2 xl:justify-end">
              <Link href={priorityHref(agent, "agent")} className="rounded-full border border-white/10 bg-black/18 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/80 transition hover:border-white/18 hover:bg-white/8">
                {t("office.openAgentPage")}
              </Link>
              <Link href={priorityHref(agent, "logs")} className="rounded-full border border-white/10 bg-black/18 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/80 transition hover:border-white/18 hover:bg-white/8">
                {t("office.relatedLogs")}
              </Link>
              <Link href={priorityHref(agent, "incidents")} className="rounded-full border border-white/10 bg-black/18 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/80 transition hover:border-white/18 hover:bg-white/8">
                {t("office.openRelatedIncidents")}
              </Link>
              <Link href={priorityHref(agent, "actions")} className="rounded-full border border-white/10 bg-black/18 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/80 transition hover:border-white/18 hover:bg-white/8">
                {t("office.openRelatedActions")}
              </Link>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onClearSelection}
              className="office-press rounded-full border border-white/12 bg-white/6 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/72 hover:border-white/20 hover:bg-white/10"
            >
              {t("common.close")}
            </button>
            <ActionButton endpoint={pingEndpoint} label={t("actions.ping")} body={pingBody} risk="low" className="border-cyan-300/24 bg-cyan-300/12 text-white" />
            {agent.recentIncident ? <CopyHandoffButton incidentId={agent.recentIncident.id} /> : null}
            <Link href={priorityHref(agent, "agent")} className="rounded-full border border-white/10 bg-black/18 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/80 transition hover:border-white/18 hover:bg-white/8">
              {t("office.openAgentPage")}
            </Link>
            <Link href={priorityHref(agent, "logs")} className="rounded-full border border-white/10 bg-black/18 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/80 transition hover:border-white/18 hover:bg-white/8">
              {t("office.relatedLogs")}
            </Link>
            <Link href={priorityHref(agent, "actions")} className="rounded-full border border-white/10 bg-black/18 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/80 transition hover:border-white/18 hover:bg-white/8">
              {t("office.openRelatedActions")}
            </Link>
            {(agent.officeStatus === "warning" || agent.officeStatus === "recovery") ? (
              <Link
                href="/recovery"
                className="office-press rounded-full border border-amber-300/24 bg-amber-300/12 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-50"
              >
                {t("office.openRecovery")}
              </Link>
            ) : null}
            {!isLite ? null : (
              <Link href={priorityHref(agent, "incidents")} className="rounded-full border border-white/10 bg-black/18 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/80 transition hover:border-white/18 hover:bg-white/8">
                {t("office.openRelatedIncidents")}
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function OfficeStage({
  snapshot,
  visibleAgents,
  selectedAgentId,
  selectedAssignment,
  onSelectAgent,
  onClearSelection,
  filter,
  onFilterChange,
  meta,
  locale,
  freshnessLabel,
  sourceLabel,
  diagnostics,
  isLite,
  t,
}: {
  snapshot: OfficeSnapshot;
  visibleAgents: AgentOfficeState[];
  selectedAgentId: string | null;
  selectedAssignment: AgentAssignment | null;
  onSelectAgent: (agentId: string) => void;
  onClearSelection: () => void;
  filter: OfficeFilter;
  onFilterChange: (value: OfficeFilter) => void;
  meta: TruthMeta;
  locale: "en" | "zh-Hant";
  freshnessLabel: string;
  sourceLabel: string;
  diagnostics?: SnapshotDiagnostics;
  isLite: boolean;
  t: (key: string) => string;
}) {
  const assignments = assignAgentsToStations(visibleAgents);
  const featuredAgents = rankAgentsForAttention(visibleAgents).slice(0, 4);
  const stale = diagnostics?.warning.stale ?? false;

  return (
    <div className="isolate overflow-hidden rounded-[2.6rem] border border-[#f0deca]/60 shadow-[0_40px_70px_rgba(73,43,22,0.2)]">
      {/* ── Top chrome: title, meta, route links ── */}
      <div className="bg-[linear-gradient(180deg,rgba(53,29,19,0.97),rgba(35,20,14,0.94))]">
        <SceneControlRail snapshot={snapshot} freshnessLabel={freshnessLabel} sourceLabel={sourceLabel} stale={stale} t={t} />
        <SceneRoutePills t={t} />
      </div>

      {/* ── Scene canvas: only sprites, no chrome overlays ── */}
      <div className="relative aspect-[11/6] min-h-[24rem] bg-[#1d100d]">
        <Image
          src="/office-scene/office-complete.png"
          alt={t("page.office.title")}
          fill
          priority
          sizes="(max-width: 1024px) 100vw, 1200px"
          className="object-cover [image-rendering:pixelated]"
        />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(255,226,174,0.2),transparent_24%),radial-gradient(circle_at_16%_44%,rgba(19,8,5,0.12),transparent_20%),radial-gradient(circle_at_84%_42%,rgba(19,8,5,0.12),transparent_20%),linear-gradient(180deg,rgba(16,10,8,0.05),rgba(16,10,8,0.24))]" />
        {assignments.map((assignment) => (
          <SpriteHotspot
            key={assignment.agent.agent.id}
            assignment={assignment}
            selected={selectedAgentId === assignment.agent.agent.id}
            onSelect={onSelectAgent}
            t={t}
          />
        ))}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[22%] bg-[linear-gradient(180deg,rgba(24,13,10,0),rgba(24,13,10,0.08)_52%,rgba(24,13,10,0.16))]" />
      </div>

      {/* ── Bottom chrome: filter rail + summary plaque ── */}
      <div className="flex flex-wrap items-start gap-3 bg-[linear-gradient(180deg,rgba(44,25,17,0.97),rgba(30,17,12,0.95))] px-3 py-2.5">
        <SceneFilterRail snapshot={snapshot} filter={filter} onFilterChange={onFilterChange} t={t} />
        <SceneSummaryPlaque snapshot={snapshot} stale={stale} t={t} />
      </div>

      {/* ── Inspect dock / selection hint (desktop) ── */}
      <div className="hidden border-t border-[#f0d2ab]/14 bg-[linear-gradient(180deg,rgba(38,21,15,0.98),rgba(22,13,10,0.99))] p-2.5 lg:block">
        {selectedAssignment ? (
          <InspectDock
            assignment={selectedAssignment}
            meta={meta}
            locale={locale}
            freshnessLabel={freshnessLabel}
            sourceLabel={sourceLabel}
            isLite={isLite}
            onClearSelection={onClearSelection}
            t={t}
          />
        ) : (
          <SelectionHint featuredAgents={featuredAgents} onSelectAgent={onSelectAgent} t={t} />
        )}
      </div>
    </div>
  );
}

export function OfficeConsole({
  snapshot,
  meta,
  diagnostics,
}: {
  snapshot: OfficeSnapshot;
  meta: TruthMeta;
  diagnostics?: SnapshotDiagnostics;
}) {
  const { locale, t } = useI18n();
  const { isLite } = useDashboardDisplayMode();
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [filter, setFilter] = useState<OfficeFilter>("all");
  const deferredFilter = useDeferredValue(filter);
  const visibleAgents = snapshot.agents.filter((agent) => filterAgent(agent, deferredFilter));
  const visibleAgentIds = new Set(visibleAgents.map((agent) => agent.agent.id));
  const selectedAgent = snapshot.agents.find((agent) => agent.agent.id === selectedAgentId) ?? null;
  const selectedAssignment =
    selectedAgent && visibleAgentIds.has(selectedAgent.agent.id)
      ? assignAgentsToStations(visibleAgents).find((assignment) => assignment.agent.agent.id === selectedAgent.agent.id) ?? null
      : null;
  const featuredAgents = rankAgentsForAttention(visibleAgents).slice(0, 4);
  const freshnessLabel = formatFreshness(meta.updatedAt, locale) ?? t("truth.updatedUnknown");
  const sourceLabel = t(`truth.source.${meta.sourceType}`);

  if (snapshot.agents.length === 0) {
    return <EmptyState title={t("empty.noOfficeAgents.title")} description={t("empty.noOfficeAgents.description")} />;
  }

  return (
    <section className="office-theme relative isolate overflow-hidden rounded-[2.6rem] border border-[#f0dfcc]/60 shadow-[0_30px_56px_rgba(87,54,29,0.18)]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(255,243,222,0.42),transparent_24%),radial-gradient(circle_at_bottom_right,rgba(255,210,162,0.16),transparent_22%)]" />
      <div className="relative z-10 space-y-4 p-4 sm:p-5">
        <OfficeStage
          snapshot={snapshot}
          visibleAgents={visibleAgents}
          selectedAgentId={selectedAgentId}
          selectedAssignment={selectedAssignment}
          onSelectAgent={(agentId) =>
            startTransition(() => {
              setSelectedAgentId(agentId);
            })
          }
          onClearSelection={() =>
            startTransition(() => {
              setSelectedAgentId(null);
            })
          }
          filter={filter}
          onFilterChange={setFilter}
          meta={meta}
          locale={locale}
          freshnessLabel={freshnessLabel}
          sourceLabel={sourceLabel}
          diagnostics={diagnostics}
          isLite={isLite}
          t={t}
        />

        {selectedAgent && !visibleAgentIds.has(selectedAgent.agent.id) ? (
          <div className="rounded-[1.4rem] border border-amber-300/18 bg-amber-300/10 px-4 py-3 text-sm text-warn">
            {t("office.filteredSelectionNotice")}
          </div>
        ) : null}

        <div className="lg:hidden">
          {selectedAssignment ? (
            <InspectDock
              assignment={selectedAssignment}
              meta={meta}
              locale={locale}
              freshnessLabel={freshnessLabel}
              sourceLabel={sourceLabel}
              isLite={isLite}
              onClearSelection={() =>
                startTransition(() => {
                  setSelectedAgentId(null);
                })
              }
              t={t}
              mobile
            />
          ) : (
            <div className="rounded-[1.4rem] border border-[#f0d6b0]/54 bg-[linear-gradient(180deg,rgba(58,31,20,0.9),rgba(36,21,15,0.86))] px-4 py-3 text-sm text-white shadow-[0_18px_32px_rgba(30,18,12,0.24)]">
              <p className="text-[10px] uppercase tracking-[0.2em] text-amber-100/58">{t("office.quickInspect")}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {featuredAgents.map((agent) => (
                  <button
                    key={agent.agent.id}
                    type="button"
                    onClick={() =>
                      startTransition(() => {
                        setSelectedAgentId(agent.agent.id);
                      })
                    }
                    className="rounded-full border border-white/14 bg-white/8 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/84 transition hover:border-white/24 hover:bg-white/12"
                  >
                    {agent.agent.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
