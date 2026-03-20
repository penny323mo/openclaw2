"use client";

import type { CSSProperties, ReactNode } from "react";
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
import { Panel } from "@/components/shared/panel";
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
import type { AgentOfficeState, OfficeSnapshot, OfficeZoneId, SnapshotDiagnostics, TruthMeta } from "@/lib/types/openclaw";

type OfficeFilter = "all" | "active" | "working" | "warning" | "recovery" | "idle-offline";

type RoomLayout = {
  frameStyle: CSSProperties;
  labelStyle: CSSProperties;
  doorStyles: CSSProperties[];
  avatarSpots: Array<{ left: string; top: string }>;
};

type RoomVisual = {
  wallClass: string;
  floorClass: string;
  floorStyle: CSSProperties;
  labelClass: string;
  furnitureClass: string;
  monitorClass: string;
  chairClass: string;
  accentClass: string;
  roomLampClass: string;
};

type AvatarPalette = {
  helmet: string;
  face: string;
  jacket: string;
  trim: string;
  tool: string;
  accent: string;
  shadow: string;
};

type WorkstationProfile = {
  shortKey: string;
  titleKey: string;
  descriptionKey: string;
  homeZone: OfficeZoneId;
  pillClass: string;
};

const ZONE_ORDER: OfficeZoneId[] = [
  "control-desk",
  "review-desk",
  "sprint-desk",
  "build-desk",
  "idle-offline",
  "incident-recovery",
];

const ROOM_LAYOUTS: Record<OfficeZoneId, RoomLayout> = {
  "control-desk": {
    frameStyle: { left: "4.5%", top: "15%", width: "26.5%", height: "21.5%" },
    labelStyle: { left: "1rem", top: "0.9rem" },
    doorStyles: [{ right: "20%", bottom: "-0.45rem", width: "19%", height: "0.9rem" }],
    avatarSpots: [
      { left: "26%", top: "67%" },
      { left: "48%", top: "72%" },
      { left: "72%", top: "66%" },
    ],
  },
  "review-desk": {
    frameStyle: { left: "36.4%", top: "15%", width: "27.6%", height: "21.5%" },
    labelStyle: { left: "1rem", top: "0.9rem" },
    doorStyles: [{ left: "40%", bottom: "-0.45rem", width: "18%", height: "0.9rem" }],
    avatarSpots: [
      { left: "30%", top: "69%" },
      { left: "52%", top: "75%" },
      { left: "74%", top: "69%" },
    ],
  },
  "sprint-desk": {
    frameStyle: { left: "68.8%", top: "15%", width: "26.7%", height: "21.5%" },
    labelStyle: { left: "1rem", top: "0.9rem" },
    doorStyles: [{ left: "15%", bottom: "-0.45rem", width: "19%", height: "0.9rem" }],
    avatarSpots: [
      { left: "28%", top: "66%" },
      { left: "51%", top: "73%" },
      { left: "73%", top: "66%" },
    ],
  },
  "build-desk": {
    frameStyle: { left: "4.5%", top: "43.5%", width: "46.8%", height: "34.5%" },
    labelStyle: { left: "1rem", top: "0.9rem" },
    doorStyles: [{ right: "-0.45rem", top: "44%", width: "0.9rem", height: "18%" }],
    avatarSpots: [
      { left: "18%", top: "31%" },
      { left: "39%", top: "31%" },
      { left: "61%", top: "31%" },
      { left: "82%", top: "31%" },
      { left: "28%", top: "68%" },
      { left: "54%", top: "68%" },
      { left: "79%", top: "59%" },
    ],
  },
  "idle-offline": {
    frameStyle: { left: "55.2%", top: "61.5%", width: "15.5%", height: "16.5%" },
    labelStyle: { left: "0.9rem", top: "0.85rem" },
    doorStyles: [{ left: "37%", top: "-0.45rem", width: "24%", height: "0.9rem" }],
    avatarSpots: [
      { left: "32%", top: "70%" },
      { left: "58%", top: "70%" },
      { left: "76%", top: "48%" },
    ],
  },
  "incident-recovery": {
    frameStyle: { left: "74.5%", top: "43.5%", width: "21%", height: "34.5%" },
    labelStyle: { left: "0.9rem", top: "0.85rem" },
    doorStyles: [{ left: "-0.45rem", top: "44%", width: "0.9rem", height: "18%" }],
    avatarSpots: [
      { left: "27%", top: "32%" },
      { left: "60%", top: "69%" },
      { left: "76%", top: "42%" },
      { left: "28%", top: "67%" },
    ],
  },
};

const AVATAR_PALETTES: Record<string, AvatarPalette> = {
  main: {
    helmet: "#f4f7ff",
    face: "#83d3ff",
    jacket: "#284d7f",
    trim: "#6d9fd0",
    tool: "#d8f1ff",
    accent: "#3c8ce2",
    shadow: "rgba(76,139,221,0.34)",
  },
  coder: {
    helmet: "#effff8",
    face: "#74e0bf",
    jacket: "#21564d",
    trim: "#5eae9d",
    tool: "#d7fff0",
    accent: "#2bc89e",
    shadow: "rgba(58,183,143,0.32)",
  },
  designer: {
    helmet: "#fff4e6",
    face: "#f7bc6f",
    jacket: "#7c532f",
    trim: "#cf8d4d",
    tool: "#ffe1b3",
    accent: "#ee8f43",
    shadow: "rgba(211,131,57,0.32)",
  },
  reviewer: {
    helmet: "#f5ffe6",
    face: "#addf90",
    jacket: "#436238",
    trim: "#7eb36a",
    tool: "#e4f9cf",
    accent: "#89c658",
    shadow: "rgba(119,170,84,0.3)",
  },
  sprinter: {
    helmet: "#fff0ef",
    face: "#ef8792",
    jacket: "#78384a",
    trim: "#c86774",
    tool: "#ffd5d8",
    accent: "#ef5e6c",
    shadow: "rgba(211,92,111,0.34)",
  },
};

const WORKSTATION_PROFILES: Record<string, WorkstationProfile> = {
  main: {
    shortKey: "office.station.main.short",
    titleKey: "office.station.main.title",
    descriptionKey: "office.station.main.description",
    homeZone: "control-desk",
    pillClass: "border-sky-200/35 bg-sky-200/16 text-sky-50",
  },
  coder: {
    shortKey: "office.station.coder.short",
    titleKey: "office.station.coder.title",
    descriptionKey: "office.station.coder.description",
    homeZone: "build-desk",
    pillClass: "border-emerald-200/35 bg-emerald-200/16 text-emerald-50",
  },
  designer: {
    shortKey: "office.station.designer.short",
    titleKey: "office.station.designer.title",
    descriptionKey: "office.station.designer.description",
    homeZone: "build-desk",
    pillClass: "border-amber-200/35 bg-amber-200/16 text-amber-50",
  },
  reviewer: {
    shortKey: "office.station.reviewer.short",
    titleKey: "office.station.reviewer.title",
    descriptionKey: "office.station.reviewer.description",
    homeZone: "review-desk",
    pillClass: "border-lime-200/35 bg-lime-200/16 text-lime-50",
  },
  sprinter: {
    shortKey: "office.station.sprinter.short",
    titleKey: "office.station.sprinter.title",
    descriptionKey: "office.station.sprinter.description",
    homeZone: "sprint-desk",
    pillClass: "border-rose-200/35 bg-rose-200/16 text-rose-50",
  },
};

const ROOM_HOME_STATIONS: Partial<Record<OfficeZoneId, string[]>> = {
  "control-desk": ["main"],
  "build-desk": ["coder", "designer"],
  "review-desk": ["reviewer"],
  "sprint-desk": ["sprinter"],
};

function workstationProfile(agentId: string) {
  return WORKSTATION_PROFILES[agentId] ?? null;
}

function workstationShortLabel(agent: AgentOfficeState, t: (key: string) => string) {
  const profile = workstationProfile(agent.agent.id);
  return profile ? t(profile.shortKey) : agent.agent.role;
}

function workstationTitle(agent: AgentOfficeState, t: (key: string) => string) {
  const profile = workstationProfile(agent.agent.id);
  return profile ? t(profile.titleKey) : roleLabel(agent, t);
}

function workstationDescription(agent: AgentOfficeState, t: (key: string) => string) {
  const profile = workstationProfile(agent.agent.id);
  return profile ? t(profile.descriptionKey) : derivedReason(agent, t);
}

function telemetryEvidenceInputs(agent: AgentOfficeState, t: (key: string) => string) {
  const inputs = [
    agent.recentTask ? t("office.telemetry.inputs.task") : null,
    agent.recentIncident ? t("office.telemetry.inputs.incident") : null,
    agent.recentAction ? t("office.telemetry.inputs.action") : null,
  ].filter(Boolean);

  if (inputs.length === 0) {
    return t("office.telemetry.inputs.none");
  }

  return inputs.join(" • ");
}

function toneForOfficeStatus(status: AgentOfficeState["officeStatus"]) {
  if (status === "working") return "success";
  if (status === "waiting") return "info";
  if (status === "recovery") return "warning";
  if (status === "warning") return "danger";
  return "default";
}

function statusDot(status: AgentOfficeState["officeStatus"]) {
  if (status === "working") return "bg-emerald-400";
  if (status === "recovery") return "bg-amber-300";
  if (status === "waiting") return "bg-sky-300";
  if (status === "warning") return "bg-rose-400";
  if (status === "idle") return "bg-slate-300";
  return "bg-slate-600";
}

function statusExpression(status: AgentOfficeState["officeStatus"]) {
  if (status === "working") return "...";
  if (status === "waiting") return "o";
  if (status === "recovery") return "fix";
  if (status === "warning") return "!";
  if (status === "idle") return "z";
  return "--";
}

function statusAuraClass(status: AgentOfficeState["officeStatus"]) {
  if (status === "working") return "shadow-[0_0_24px_rgba(92,232,187,0.36)]";
  if (status === "waiting") return "shadow-[0_0_22px_rgba(122,190,255,0.34)]";
  if (status === "recovery") return "shadow-[0_0_22px_rgba(255,198,110,0.34)]";
  if (status === "warning") return "shadow-[0_0_22px_rgba(255,128,147,0.34)]";
  if (status === "idle") return "shadow-[0_0_16px_rgba(214,222,232,0.18)]";
  return "shadow-[0_0_14px_rgba(110,126,143,0.16)]";
}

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
    return ["idle", "offline"].includes(agent.officeStatus);
  }
  return true;
}

function attentionScore(agent: AgentOfficeState) {
  const statusScore: Record<AgentOfficeState["officeStatus"], number> = {
    recovery: 140,
    warning: 120,
    working: 80,
    waiting: 70,
    idle: 35,
    offline: 20,
  };
  const taskScore =
    agent.recentTask?.status === "failed"
      ? 18
      : agent.recentTask?.status === "blocked" || agent.recentTask?.status === "waiting_approval"
        ? 10
        : agent.recentTask?.status === "in_progress"
          ? 6
          : 0;
  const actionScore =
    agent.recentAction?.status === "failed" || agent.recentAction?.status === "blocked"
      ? 6
      : agent.recentAction
        ? 2
        : 0;
  const incidentScore = agent.activeIncidentCount * 18 + (agent.recentIncident && agent.recentIncident.status !== "resolved" ? 10 : 0);

  return statusScore[agent.officeStatus] + taskScore + actionScore + incidentScore;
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

function zoneLabel(zoneId: OfficeZoneId, t: (key: string) => string) {
  return t(`office.zone.${zoneId}.title`);
}

function roleLabel(agent: AgentOfficeState, t: (key: string) => string) {
  const localizedKey = `office.role.${agent.agent.id}`;
  const localized = t(localizedKey);
  return localized === localizedKey ? agent.agent.role : localized;
}

function confidenceLabel(meta: TruthMeta, t: (key: string) => string) {
  if (meta.confidence === "high") return t("truth.high");
  if (meta.confidence === "medium") return t("truth.medium");
  if (meta.confidence === "derived") return t("truth.derived");
  return t("truth.overlay");
}

function formatAbsolute(value: string | null | undefined, locale: "en" | "zh-Hant") {
  if (!value) {
    return null;
  }
  return new Date(value).toLocaleString(locale === "zh-Hant" ? "zh-Hant" : "en-US");
}

function isAffectedStatus(status: AgentOfficeState["officeStatus"]) {
  return status === "warning" || status === "recovery";
}

function actionTargetForAgent(agent: AgentOfficeState) {
  return agent.recentIncident?.id ?? agent.recentTask?.id ?? agent.agent.id;
}

function priorityHref(agent: AgentOfficeState, kind: "logs" | "incidents" | "actions" | "tasks" | "agent") {
  if (kind === "logs") {
    return `/logs?agent=${encodeURIComponent(agent.agent.name)}`;
  }
  if (kind === "incidents") {
    return `/incidents?scope=active&agent=${encodeURIComponent(agent.agent.id)}`;
  }
  if (kind === "actions") {
    return `/actions?target=${encodeURIComponent(actionTargetForAgent(agent))}`;
  }
  if (kind === "tasks") {
    return agent.recentTask ? `/tasks?focus=${encodeURIComponent(agent.recentTask.id)}` : "/tasks";
  }
  return `/agents?focus=${encodeURIComponent(agent.agent.id)}`;
}

function activityCue(agent: AgentOfficeState, t: (key: string) => string) {
  if (agent.recentIncident) {
    return `${t("office.relatedIncidents")}: ${labelIncidentStatus(t, agent.recentIncident.status)}`;
  }
  if (agent.recentTask) {
    return `${t("label.taskTitle")}: ${labelTaskStatus(t, agent.recentTask.status)}`;
  }
  if (agent.recentAction) {
    return `${t("office.relatedActions")}: ${labelActionName(t, agent.recentAction.action)}`;
  }
  return derivedReason(agent, t);
}

function buildAvatarPalette(agentId: string) {
  return (
    AVATAR_PALETTES[agentId] ?? {
      helmet: "#f0f4f8",
      face: "#9eb8c6",
      jacket: "#3a4858",
      trim: "#7c91a2",
      tool: "#dfe8ef",
      accent: "#92a7b6",
      shadow: "rgba(112,134,151,0.3)",
    }
  );
}

function roomVisual(zoneId: OfficeZoneId): RoomVisual {
  if (zoneId === "control-desk") {
    return {
      wallClass: "bg-[#365375]",
      floorClass: "bg-[#19263a]",
      floorStyle: {
        backgroundImage:
          "linear-gradient(rgba(191,226,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(191,226,255,0.08) 1px, transparent 1px), radial-gradient(circle at 50% 0%, rgba(137,194,255,0.18), transparent 42%)",
        backgroundSize: "20px 20px, 20px 20px, 100% 100%",
      },
      labelClass: "border-sky-100/25 bg-sky-200/18 text-sky-50",
      furnitureClass: "bg-[#466c97]",
      monitorClass: "bg-[#d6f4ff]",
      chairClass: "bg-[#7593b6]",
      accentClass: "bg-sky-300/55",
      roomLampClass: "bg-sky-200",
    };
  }
  if (zoneId === "build-desk") {
    return {
      wallClass: "bg-[#3a6456]",
      floorClass: "bg-[#1b2a27]",
      floorStyle: {
        backgroundImage:
          "linear-gradient(rgba(154,230,200,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(154,230,200,0.08) 1px, transparent 1px), radial-gradient(circle at 18% 0%, rgba(103,212,180,0.18), transparent 44%)",
        backgroundSize: "20px 20px, 20px 20px, 100% 100%",
      },
      labelClass: "border-emerald-100/25 bg-emerald-200/18 text-emerald-50",
      furnitureClass: "bg-[#4a7b68]",
      monitorClass: "bg-[#ddffef]",
      chairClass: "bg-[#8ab0a0]",
      accentClass: "bg-emerald-300/48",
      roomLampClass: "bg-emerald-200",
    };
  }
  if (zoneId === "review-desk") {
    return {
      wallClass: "bg-[#61704a]",
      floorClass: "bg-[#2c3322]",
      floorStyle: {
        backgroundImage:
          "linear-gradient(rgba(217,243,160,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(217,243,160,0.08) 1px, transparent 1px), radial-gradient(circle at 50% 0%, rgba(212,247,145,0.16), transparent 44%)",
        backgroundSize: "20px 20px, 20px 20px, 100% 100%",
      },
      labelClass: "border-lime-100/25 bg-lime-200/18 text-lime-50",
      furnitureClass: "bg-[#7d9260]",
      monitorClass: "bg-[#f7ffe0]",
      chairClass: "bg-[#9faf86]",
      accentClass: "bg-lime-200/42",
      roomLampClass: "bg-lime-100",
    };
  }
  if (zoneId === "sprint-desk") {
    return {
      wallClass: "bg-[#83562e]",
      floorClass: "bg-[#342417]",
      floorStyle: {
        backgroundImage:
          "linear-gradient(rgba(255,218,152,0.09) 1px, transparent 1px), linear-gradient(90deg, rgba(255,218,152,0.09) 1px, transparent 1px), radial-gradient(circle at 82% 0%, rgba(255,188,117,0.18), transparent 42%)",
        backgroundSize: "20px 20px, 20px 20px, 100% 100%",
      },
      labelClass: "border-amber-100/25 bg-amber-200/18 text-amber-50",
      furnitureClass: "bg-[#ab7840]",
      monitorClass: "bg-[#ffe8bf]",
      chairClass: "bg-[#bf976a]",
      accentClass: "bg-amber-200/48",
      roomLampClass: "bg-amber-100",
    };
  }
  if (zoneId === "incident-recovery") {
    return {
      wallClass: "bg-[#7d3f4d]",
      floorClass: "bg-[#331d24]",
      floorStyle: {
        backgroundImage:
          "repeating-linear-gradient(135deg, rgba(255,152,166,0.14) 0 12px, transparent 12px 24px), linear-gradient(rgba(255,152,166,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(255,152,166,0.07) 1px, transparent 1px)",
        backgroundSize: "100% 100%, 20px 20px, 20px 20px",
      },
      labelClass: "border-rose-100/25 bg-rose-200/18 text-rose-50",
      furnitureClass: "bg-[#a45765]",
      monitorClass: "bg-[#ffe0e5]",
      chairClass: "bg-[#c4959e]",
      accentClass: "bg-rose-300/48",
      roomLampClass: "bg-rose-200",
    };
  }
  return {
    wallClass: "bg-[#586372]",
    floorClass: "bg-[#2a313b]",
    floorStyle: {
      backgroundImage:
        "linear-gradient(rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.04) 1px, transparent 1px)",
      backgroundSize: "20px 20px, 20px 20px",
    },
    labelClass: "border-white/15 bg-white/12 text-white",
    furnitureClass: "bg-[#7d8897]",
    monitorClass: "bg-[#f1f6fb]",
    chairClass: "bg-[#9aa8b6]",
    accentClass: "bg-white/24",
    roomLampClass: "bg-slate-200",
  };
}

function avatarSpotFor(zoneId: OfficeZoneId, index: number) {
  const layout = ROOM_LAYOUTS[zoneId];
  if (layout.avatarSpots[index]) {
    return layout.avatarSpots[index];
  }
  const column = index % 3;
  const row = Math.floor(index / 3);
  return {
    left: `${23 + column * 24}%`,
    top: `${30 + row * 23}%`,
  };
}

function corridorPatchStyle(style: CSSProperties) {
  return {
    ...style,
    background:
      "linear-gradient(180deg, rgba(229,212,185,1), rgba(199,177,148,1))",
    borderRadius: "999px",
    boxShadow: "inset 0 0 0 2px rgba(72,56,44,0.35), 0 6px 10px rgba(0,0,0,0.14)",
  } satisfies CSSProperties;
}

function roomSignalState(agents: AgentOfficeState[]) {
  if (agents.some((agent) => agent.officeStatus === "warning")) return "warning";
  if (agents.some((agent) => agent.officeStatus === "recovery")) return "recovery";
  if (agents.some((agent) => agent.officeStatus === "working")) return "working";
  if (agents.some((agent) => agent.officeStatus === "waiting")) return "waiting";
  if (agents.some((agent) => agent.officeStatus === "idle")) return "idle";
  return "offline";
}

function MapBackdrop() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute inset-0 bg-[#735d4e]" />
      <div
        className="absolute inset-[1.8%] rounded-[2rem] border border-[#5d4636] bg-[#d4bf9e] shadow-[inset_0_2px_0_rgba(255,248,227,0.5)]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(121,88,58,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(121,88,58,0.08) 1px, transparent 1px), radial-gradient(circle at 18% 14%, rgba(255,255,255,0.3), transparent 14%), radial-gradient(circle at 84% 78%, rgba(255,243,219,0.32), transparent 16%)",
          backgroundSize: "32px 32px, 32px 32px, 100% 100%, 100% 100%",
        }}
      />
      <div className="absolute inset-[1.8%] rounded-[2rem] bg-[radial-gradient(circle_at_top_left,rgba(255,255,255,0.18),transparent_24%),radial-gradient(circle_at_bottom_right,rgba(117,76,49,0.16),transparent_24%)]" />

      <div className="absolute left-[32.3%] top-[15%] h-[63%] w-[3.8%] rounded-full bg-[#e7d4b7] shadow-[inset_0_0_0_2px_rgba(119,90,64,0.28),0_8px_14px_rgba(0,0,0,0.12)]" />
      <div className="absolute left-[64.4%] top-[15%] h-[63%] w-[3.8%] rounded-full bg-[#e7d4b7] shadow-[inset_0_0_0_2px_rgba(119,90,64,0.28),0_8px_14px_rgba(0,0,0,0.12)]" />
      <div className="absolute left-[4.5%] top-[36.8%] h-[5.2%] w-[91%] rounded-full bg-[#ecd8b9] shadow-[inset_0_0_0_2px_rgba(119,90,64,0.28),0_8px_14px_rgba(0,0,0,0.12)]" />
      <div className="absolute left-[52.2%] top-[54.8%] h-[7.8%] w-[20.6%] rounded-full bg-[#f1dfc1] shadow-[inset_0_0_0_2px_rgba(119,90,64,0.22),0_8px_14px_rgba(0,0,0,0.12)]" />
      <div className="absolute left-[56.2%] top-[56.4%] h-[2rem] w-[12%] rounded-full border border-[#856448]/40 bg-[linear-gradient(180deg,rgba(255,247,232,0.92),rgba(232,206,165,0.9))] shadow-[0_8px_10px_rgba(0,0,0,0.08)]" />
      <div className="absolute left-[57.4%] top-[62.6%] h-[1.15rem] w-[3.35rem] rounded-full bg-[#a98363]" />
      <div className="absolute left-[63.4%] top-[62.6%] h-[1.15rem] w-[3.35rem] rounded-full bg-[#a98363]" />

      <div className="absolute left-[7%] top-[84.3%] h-[2.9%] w-[16%] rounded-full bg-[#7da06a]" />
      <div className="absolute left-[25%] top-[84.3%] h-[2.9%] w-[16%] rounded-full bg-[#7da06a]" />
      <div className="absolute right-[7%] top-[84.3%] h-[2.9%] w-[13%] rounded-full bg-[#b17d59]" />
      <div className="absolute left-[57.6%] top-[84%] h-[3.1%] w-[7%] rounded-full bg-[#719173]" />

      <div className="absolute left-[55.2%] top-[44.2%] h-[4.8%] w-[1.2%] rounded-full bg-[#907057]" />
      <div className="absolute left-[68.4%] top-[44.2%] h-[4.8%] w-[1.2%] rounded-full bg-[#907057]" />
      <div className="absolute left-[55.4%] top-[70.4%] h-[7%] w-[12.6%] rounded-[1rem] border border-[#8a6748]/40 bg-[#c2ae8f]" />

      <div className="absolute left-[44%] top-[4.8%] h-[1.15rem] w-[12%] rounded-full bg-[#f4eee2]" />
      <div className="absolute left-[47.4%] top-[8.5%] h-[0.75rem] w-[5.2%] rounded-full bg-[#d4e8f5]" />
      <div className="absolute left-[81%] top-[12.4%] h-[1.6rem] w-[1.1rem] rounded-full bg-[#5e7b6b]" />
      <div className="absolute left-[81.8%] top-[11.8%] h-[0.9rem] w-[0.45rem] rounded-full bg-[#b9f0b4]" />
      <div className="absolute left-[13.2%] top-[12.4%] h-[1.4rem] w-[1rem] rounded-full bg-[#5e7b6b]" />
      <div className="absolute left-[13.8%] top-[11.9%] h-[0.9rem] w-[0.45rem] rounded-full bg-[#caf6b9]" />

      <div className="absolute left-[8.8%] top-[7.3%] h-[7.2%] w-[8.6%] rounded-[1rem] border border-[#856448]/35 bg-[linear-gradient(180deg,rgba(255,248,229,0.8),rgba(238,208,167,0.78))] shadow-[0_8px_12px_rgba(0,0,0,0.08)]" />
      <div className="absolute right-[8.6%] top-[7.5%] h-[7%] w-[8.6%] rounded-[1rem] border border-[#856448]/35 bg-[linear-gradient(180deg,rgba(255,248,229,0.8),rgba(238,208,167,0.78))] shadow-[0_8px_12px_rgba(0,0,0,0.08)]" />
      <div className="absolute left-[12.4%] top-[9.6%] h-[2.1%] w-[2.2%] rounded-full bg-[#c5f2be]" />
      <div className="absolute right-[12.2%] top-[9.6%] h-[2.1%] w-[2.2%] rounded-full bg-[#ffd1d1]" />
    </div>
  );
}

function RoomFurniture({ zoneId, visual }: { zoneId: OfficeZoneId; visual: RoomVisual }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className={clsx("absolute inset-0", visual.floorClass)} />
      <div className="absolute inset-0" style={visual.floorStyle} />
      <div className={clsx("absolute inset-x-0 top-0 h-[0.58rem]", visual.wallClass)} />
      <div className={clsx("absolute inset-x-0 bottom-0 h-[0.58rem]", visual.wallClass)} />
      <div className={clsx("absolute inset-y-0 left-0 w-[0.58rem]", visual.wallClass)} />
      <div className={clsx("absolute inset-y-0 right-0 w-[0.58rem]", visual.wallClass)} />
      <div className={clsx("absolute left-4 right-4 top-4 h-[0.4rem] rounded-full", visual.accentClass)} />
      <div className="absolute inset-[0.8rem] rounded-[1.25rem] border border-white/6" />

      {zoneId === "control-desk" ? (
        <>
          <div className={clsx("absolute left-[12%] top-[15%] h-[14%] w-[16%] rounded-[0.9rem] border-2 border-black/18 shadow-[0_6px_10px_rgba(0,0,0,0.12)]", visual.monitorClass)} />
          <div className={clsx("absolute left-[32%] top-[12%] h-[17%] w-[36%] rounded-[1rem] border-2 border-black/18 shadow-[0_6px_10px_rgba(0,0,0,0.12)]", visual.monitorClass)} />
          <div className={clsx("absolute right-[12%] top-[15%] h-[14%] w-[16%] rounded-[0.9rem] border-2 border-black/18 shadow-[0_6px_10px_rgba(0,0,0,0.12)]", visual.monitorClass)} />
          <div className={clsx("absolute left-[17%] bottom-[18%] h-[18%] w-[66%] rounded-[1.2rem] border-2 border-black/18 shadow-[0_8px_12px_rgba(0,0,0,0.14)]", visual.furnitureClass)} />
          <div className={clsx("absolute left-[26%] bottom-[39%] h-[8%] w-[14%] rounded-full shadow-[0_4px_8px_rgba(0,0,0,0.12)]", visual.chairClass)} />
          <div className={clsx("absolute right-[26%] bottom-[39%] h-[8%] w-[14%] rounded-full shadow-[0_4px_8px_rgba(0,0,0,0.12)]", visual.chairClass)} />
          <div className="absolute left-[46%] bottom-[39%] h-[8%] w-[8%] rounded-full bg-[#eef7ff]" />
          <div className="absolute left-[17%] top-[34%] h-[4%] w-[11%] rounded-full bg-white/35" />
          <div className="absolute right-[17%] top-[34%] h-[4%] w-[11%] rounded-full bg-white/35" />
        </>
      ) : null}

      {zoneId === "build-desk" ? (
        <>
          <div className={clsx("absolute left-[8%] top-[16%] h-[14%] w-[18%] rounded-[1rem] border-2 border-black/18", visual.furnitureClass)} />
          <div className={clsx("absolute left-[30%] top-[16%] h-[14%] w-[18%] rounded-[1rem] border-2 border-black/18", visual.furnitureClass)} />
          <div className={clsx("absolute left-[52%] top-[16%] h-[14%] w-[18%] rounded-[1rem] border-2 border-black/18", visual.furnitureClass)} />
          <div className={clsx("absolute right-[8%] top-[16%] h-[14%] w-[14%] rounded-[1rem] border-2 border-black/18", visual.furnitureClass)} />
          <div className={clsx("absolute left-[16%] bottom-[17%] h-[16%] w-[24%] rounded-[1rem] border-2 border-black/18", visual.furnitureClass)} />
          <div className={clsx("absolute right-[17%] bottom-[17%] h-[16%] w-[24%] rounded-[1rem] border-2 border-black/18", visual.furnitureClass)} />
          <div className={clsx("absolute left-[10%] top-[8%] h-[5.4%] w-[8%] rounded-full border border-black/20", visual.monitorClass)} />
          <div className={clsx("absolute left-[33%] top-[8%] h-[5.4%] w-[8%] rounded-full border border-black/20", visual.monitorClass)} />
          <div className={clsx("absolute left-[56%] top-[8%] h-[5.4%] w-[8%] rounded-full border border-black/20", visual.monitorClass)} />
          <div className={clsx("absolute right-[10%] top-[8%] h-[5.4%] w-[8%] rounded-full border border-black/20", visual.monitorClass)} />
          <div className={clsx("absolute left-[14%] top-[33%] h-[8%] w-[6%] rounded-full", visual.chairClass)} />
          <div className={clsx("absolute left-[37%] top-[33%] h-[8%] w-[6%] rounded-full", visual.chairClass)} />
          <div className={clsx("absolute left-[60%] top-[33%] h-[8%] w-[6%] rounded-full", visual.chairClass)} />
          <div className={clsx("absolute right-[12%] top-[33%] h-[8%] w-[6%] rounded-full", visual.chairClass)} />
          <div className="absolute right-[7%] bottom-[12%] h-[22%] w-[5%] rounded-full bg-[#5a7a68]" />
          <div className="absolute right-[6.4%] bottom-[27%] h-[8%] w-[6.2%] rounded-full bg-[#baf0b3]" />
          <div className="absolute left-[12%] bottom-[14%] h-[5%] w-[10%] rounded-full bg-[#ffe6b6]" />
        </>
      ) : null}

      {zoneId === "review-desk" ? (
        <>
          <div className={clsx("absolute left-[23%] top-[26%] h-[23%] w-[54%] rounded-[1.2rem] border-2 border-black/18", visual.furnitureClass)} />
          <div className={clsx("absolute left-[36%] top-[11%] h-[10%] w-[28%] rounded-[0.9rem] border-2 border-black/18", visual.monitorClass)} />
          <div className={clsx("absolute left-[14%] top-[30%] h-[10%] w-[6%] rounded-full", visual.chairClass)} />
          <div className={clsx("absolute right-[14%] top-[30%] h-[10%] w-[6%] rounded-full", visual.chairClass)} />
          <div className={clsx("absolute left-[28%] bottom-[18%] h-[11%] w-[8%] rounded-full", visual.chairClass)} />
          <div className={clsx("absolute left-[46%] bottom-[18%] h-[11%] w-[8%] rounded-full", visual.chairClass)} />
          <div className={clsx("absolute right-[28%] bottom-[18%] h-[11%] w-[8%] rounded-full", visual.chairClass)} />
          <div className="absolute left-[13%] top-[14%] h-[8%] w-[10%] rounded-[0.75rem] bg-[#fff2b9]" />
          <div className="absolute right-[13%] top-[14%] h-[8%] w-[10%] rounded-[0.75rem] bg-[#dff2cb]" />
          <div className="absolute left-[43%] top-[34%] h-[4%] w-[14%] rounded-full bg-white/40" />
        </>
      ) : null}

      {zoneId === "sprint-desk" ? (
        <>
          <div className={clsx("absolute left-[13%] top-[14%] h-[17%] w-[19%] rounded-[0.95rem] border-2 border-black/18", visual.monitorClass)} />
          <div className={clsx("absolute left-[42%] bottom-[18%] h-[18%] w-[34%] rounded-[1.2rem] border-2 border-black/18", visual.furnitureClass)} />
          <div className="absolute right-[14%] top-[16%] flex items-end gap-[0.28rem]">
            <div className="h-[2.2rem] w-[0.48rem] rounded-full bg-amber-100" />
            <div className="h-[1.5rem] w-[0.48rem] rounded-full bg-amber-200/85" />
            <div className="h-[2.8rem] w-[0.48rem] rounded-full bg-rose-200/90" />
          </div>
          <div className="absolute left-[13%] bottom-[15%] h-[16%] w-[16%] rounded-[1rem] border border-black/20 bg-[#f0d695]" />
          <div className="absolute left-[17%] bottom-[19%] h-[8%] w-[8%] rounded-full bg-[#5a4150]" />
          <div className="absolute left-[57%] top-[11%] h-[13%] w-[10%] rounded-[0.85rem] border border-black/20 bg-[#ffedc9]" />
          <div className="absolute left-[49%] top-[14%] h-[3%] w-[6%] rounded-full bg-[#fff7d8]" />
        </>
      ) : null}

      {zoneId === "incident-recovery" ? (
        <>
          <div className={clsx("absolute left-[16%] top-[15%] h-[14%] w-[32%] rounded-[0.95rem] border-2 border-black/18", visual.monitorClass)} />
          <div className={clsx("absolute right-[14%] top-[15%] h-[14%] w-[16%] rounded-[0.95rem] border-2 border-black/18", visual.monitorClass)} />
          <div className={clsx("absolute left-[18%] bottom-[16%] h-[18%] w-[60%] rounded-[1.2rem] border-2 border-black/18", visual.furnitureClass)} />
          <div className="absolute right-[12%] top-[38%] flex flex-col gap-[0.35rem]">
            <div className="office-blink h-[0.72rem] w-[0.72rem] rounded-full border border-rose-100/70 bg-rose-300" />
            <div className="office-blink h-[0.72rem] w-[0.72rem] rounded-full border border-amber-100/70 bg-amber-300 [animation-delay:220ms]" />
            <div className="h-[0.72rem] w-[0.72rem] rounded-full border border-white/60 bg-white/55" />
          </div>
          <div className="absolute left-[18%] top-[39%] h-[11%] w-[13%] rounded-[0.8rem] border border-black/20 bg-[#ddd7df]" />
          <div className="absolute left-[45%] top-[39%] h-[11%] w-[11%] rounded-[0.8rem] border border-black/20 bg-[#6c5d67]" />
          <div className="absolute left-[56%] top-[13%] h-[5%] w-[12%] rounded-full bg-[#ffd8df]" />
        </>
      ) : null}

      {zoneId === "idle-offline" ? (
        <>
          <div className="absolute left-[12%] top-[20%] h-[18%] w-[26%] rounded-[1rem] border border-black/20 bg-[#bcab9d]" />
          <div className="absolute left-[45%] top-[18%] h-[20%] w-[19%] rounded-[1rem] border border-black/20 bg-[#93a2ab]" />
          <div className="absolute right-[12%] top-[18%] h-[22%] w-[14%] rounded-[1rem] border border-black/20 bg-[#7b8b6c]" />
          <div className="absolute left-[18%] bottom-[16%] h-[10%] w-[54%] rounded-[1rem] border border-black/20 bg-[#cabca9]" />
          <div className="absolute left-[25%] bottom-[24%] h-[5%] w-[8%] rounded-full bg-[#6f8594]" />
          <div className="absolute right-[18%] top-[15%] h-[7%] w-[7%] rounded-full bg-[#b8ebb3]" />
        </>
      ) : null}
    </div>
  );
}

function AvatarSprite({ agent, selected, compact = false }: { agent: AgentOfficeState; selected: boolean; compact?: boolean }) {
  const palette = buildAvatarPalette(agent.agent.id);
  const frameClass = compact ? "h-[4.1rem] w-[3.9rem]" : "h-[4.9rem] w-[4.55rem]";

  return (
    <div className={clsx("office-float relative", frameClass)}>
      <div
        className={clsx(
          "absolute left-1/2 -translate-x-1/2 rounded-full blur-[3px]",
          compact ? "top-[3rem] h-[0.8rem] w-[2.75rem]" : "top-[3.75rem] h-[1rem] w-[3.25rem]",
        )}
        style={{ backgroundColor: palette.shadow }}
      />

      <div
        className={clsx(
          "absolute left-1/2 -translate-x-1/2 rounded-[0.9rem] border-2 border-black/20 shadow-[0_6px_10px_rgba(0,0,0,0.14)]",
          compact ? "top-[0.55rem] h-[1.18rem] w-[1.3rem]" : "top-[0.55rem] h-[1.38rem] w-[1.48rem]",
        )}
        style={{ backgroundColor: palette.helmet }}
      />
      <div
        className={clsx(
          "absolute left-1/2 -translate-x-1/2 rounded-[0.8rem] border-2 border-black/20 shadow-[0_4px_8px_rgba(0,0,0,0.12)]",
          compact ? "top-[1.38rem] h-[0.78rem] w-[1.42rem]" : "top-[1.62rem] h-[0.84rem] w-[1.68rem]",
        )}
        style={{ backgroundColor: palette.face }}
      />
      <div className={clsx("absolute flex items-center justify-center gap-[0.15rem]", compact ? "left-[1.38rem] top-[1.62rem]" : "left-[1.68rem] top-[1.92rem]")}>
        <span className={clsx("rounded-full bg-slate-900", compact ? "h-[0.12rem] w-[0.12rem]" : "h-[0.14rem] w-[0.14rem]")} />
        <span className={clsx("rounded-full bg-slate-900", compact ? "h-[0.12rem] w-[0.12rem]" : "h-[0.14rem] w-[0.14rem]")} />
      </div>
      <div
        className={clsx(
          "absolute left-1/2 -translate-x-1/2 rounded-[1.1rem] border-2 border-black/20 shadow-[0_8px_12px_rgba(0,0,0,0.14)]",
          compact ? "top-[1.92rem] h-[1.5rem] w-[2.28rem]" : "top-[2.2rem] h-[1.74rem] w-[2.68rem]",
        )}
        style={{ backgroundColor: palette.jacket }}
      />
      <div
        className={clsx(
          "absolute left-[0.42rem] rounded-full border border-black/20",
          compact ? "top-[2.08rem] h-[1rem] w-[0.62rem]" : "top-[2.45rem] h-[1.18rem] w-[0.7rem]",
        )}
        style={{ backgroundColor: palette.trim }}
      />
      <div
        className={clsx(
          "absolute right-[0.42rem] rounded-full border border-black/20",
          compact ? "top-[2.08rem] h-[1rem] w-[0.62rem]" : "top-[2.45rem] h-[1.18rem] w-[0.7rem]",
        )}
        style={{ backgroundColor: palette.trim }}
      />
      <div
        className={clsx(
          "absolute left-[1.18rem] rounded-full border border-black/20",
          compact ? "top-[3.05rem] h-[0.8rem] w-[0.5rem]" : "top-[3.6rem] h-[0.88rem] w-[0.58rem]",
        )}
        style={{ backgroundColor: palette.trim }}
      />
      <div
        className={clsx(
          "absolute right-[1.18rem] rounded-full border border-black/20",
          compact ? "top-[3.05rem] h-[0.8rem] w-[0.5rem]" : "top-[3.6rem] h-[0.88rem] w-[0.58rem]",
        )}
        style={{ backgroundColor: palette.trim }}
      />
      <div
        className={clsx(
          "absolute left-1/2 -translate-x-1/2 rounded-full border border-black/20",
          compact ? "top-[2.14rem] h-[0.55rem] w-[1rem]" : "top-[2.5rem] h-[0.62rem] w-[1.1rem]",
        )}
        style={{ backgroundColor: palette.accent }}
      />

      {agent.agent.id === "main" ? (
        <>
          <div className={clsx("absolute left-1/2 -translate-x-1/2 rounded-full bg-sky-100", compact ? "top-[0.12rem] h-[0.6rem] w-[0.16rem]" : "top-[0rem] h-[0.74rem] w-[0.18rem]")} />
          <div className={clsx("absolute right-[0.08rem] rounded-[0.4rem] border border-black/20", compact ? "top-[2.08rem] h-[0.92rem] w-[0.76rem]" : "top-[2.42rem] h-[1.04rem] w-[0.92rem]")} style={{ backgroundColor: palette.tool }} />
        </>
      ) : null}
      {agent.agent.id === "coder" ? (
        <div className={clsx("absolute -right-[0.04rem] rounded-[0.45rem] border border-black/20", compact ? "top-[2.08rem] h-[0.76rem] w-[1rem]" : "top-[2.42rem] h-[0.86rem] w-[1.16rem]")} style={{ backgroundColor: palette.tool }} />
      ) : null}
      {agent.agent.id === "designer" ? (
        <>
          <div className={clsx("absolute -left-[0.02rem] rounded-full border border-black/20 bg-[#f3c36f]", compact ? "top-[1.16rem] h-[0.44rem] w-[0.44rem]" : "top-[1.36rem] h-[0.5rem] w-[0.5rem]")} />
          <div className={clsx("absolute right-[0.15rem] rounded-full border border-black/20 bg-[#ff7f91]", compact ? "top-[2.14rem] h-[0.46rem] w-[0.46rem]" : "top-[2.48rem] h-[0.52rem] w-[0.52rem]")} />
          <div className={clsx("absolute right-[0.5rem] rounded-full border border-black/20 bg-[#8be4ff]", compact ? "top-[2.58rem] h-[0.46rem] w-[0.46rem]" : "top-[3rem] h-[0.52rem] w-[0.52rem]")} />
        </>
      ) : null}
      {agent.agent.id === "reviewer" ? (
        <div className={clsx("absolute -left-[0.1rem] rounded-[0.45rem] border border-black/20", compact ? "top-[2.12rem] h-[0.96rem] w-[0.78rem]" : "top-[2.46rem] h-[1.06rem] w-[0.88rem]")} style={{ backgroundColor: palette.tool }} />
      ) : null}
      {agent.agent.id === "sprinter" ? (
        <>
          <div className={clsx("absolute -left-[0.4rem] h-[0.18rem] rotate-[-14deg] rounded-full bg-rose-100/85", compact ? "top-[2.3rem] w-[0.92rem]" : "top-[2.66rem] w-[1.08rem]")} />
          <div className={clsx("absolute -left-[0.32rem] h-[0.18rem] rotate-[-14deg] rounded-full bg-amber-100/80", compact ? "top-[2.72rem] w-[0.78rem]" : "top-[3.12rem] w-[0.98rem]")} />
        </>
      ) : null}

      {selected ? <div className="absolute inset-[0.1rem] rounded-[1.2rem] border border-white/25" /> : null}
    </div>
  );
}

function SceneAvatarButton({
  agent,
  selected,
  onSelect,
  t,
  position,
}: {
  agent: AgentOfficeState;
  selected: boolean;
  onSelect: (agentId: string | null) => void;
  t: (key: string) => string;
  position: { left: string; top: string };
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(selected ? null : agent.agent.id)}
      className="group absolute z-20 -translate-x-1/2 -translate-y-1/2 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
      style={{ left: position.left, top: position.top }}
      aria-label={`${agent.agent.name} ${labelOfficePresenceStatus(t, agent.officeStatus)}`}
    >
      {agent.activeIncidentCount > 0 ? (
        <span className="absolute -right-2 top-0 z-10 rounded-full border border-rose-100/70 bg-rose-300 px-1.5 py-0.5 text-[8px] font-bold leading-none text-rose-950 shadow-[0_6px_12px_rgba(0,0,0,0.16)]">
          {agent.activeIncidentCount}
        </span>
      ) : null}

      <div className={clsx("relative px-1 pb-1 pt-0.5 transition group-hover:-translate-y-1", selected ? "scale-[1.04]" : "")}>
        <span
          className={clsx(
            "office-breathe absolute left-1/2 top-[1.15rem] z-0 h-7 w-7 -translate-x-1/2 rounded-full opacity-80",
            statusAuraClass(agent.officeStatus),
            statusDot(agent.officeStatus),
          )}
        />
        <span className="absolute left-[50%] top-[0.2rem] z-20 flex -translate-x-1/2 items-center justify-center rounded-full border border-white/12 bg-[#fff5df] px-1.5 py-0.5 text-[7px] font-bold uppercase tracking-[0.12em] text-slate-700 shadow-[0_8px_14px_rgba(0,0,0,0.14)]">
          {statusExpression(agent.officeStatus)}
        </span>
        <span
          className={clsx(
            "absolute right-[0.42rem] top-[0.8rem] z-10 h-3.5 w-3.5 rounded-full border border-black/40",
            statusDot(agent.officeStatus),
            agent.officeStatus === "working" && "animate-pulse",
          )}
        />
        <AvatarSprite agent={agent} selected={selected} />
      </div>

      <span className="inline-flex max-w-[6.3rem] flex-col items-center justify-center gap-1 rounded-[1rem] border border-[#845c43]/40 bg-[linear-gradient(180deg,rgba(255,248,230,0.97),rgba(242,217,171,0.95))] px-2 py-1.5 text-[#473527] shadow-[0_8px_14px_rgba(0,0,0,0.18)]">
        <span className="text-[8px] font-semibold uppercase tracking-[0.14em]">{agent.agent.name}</span>
        <span className="rounded-full border border-[#93674a]/25 bg-white/45 px-1.5 py-0.5 text-[7px] font-bold uppercase tracking-[0.14em]">
          {workstationShortLabel(agent, t)}
        </span>
      </span>
    </button>
  );
}

function RoomBadgeLights({ agents, visual }: { agents: AgentOfficeState[]; visual: RoomVisual }) {
  const signal = roomSignalState(agents);
  return (
    <div className="absolute right-3 top-3 flex items-center gap-1.5">
      <span className={clsx("office-breathe h-3 w-3 rounded-full border border-black/20", visual.roomLampClass)} />
      {agents.length > 0 ? (
        <span className={clsx("office-breathe h-3 w-3 rounded-full border border-black/20", statusDot(signal))} />
      ) : (
        <span className="h-3 w-3 rounded-full border border-black/20 bg-slate-700/70" />
      )}
    </div>
  );
}

function RoomStationStrip({
  zoneId,
  selectedAgentId,
  t,
}: {
  zoneId: OfficeZoneId;
  selectedAgentId: string | null;
  t: (key: string) => string;
}) {
  const stationIds = ROOM_HOME_STATIONS[zoneId] ?? [];
  if (stationIds.length === 0) {
    return null;
  }

  return (
    <div className="absolute bottom-3 left-3 right-3 z-10 flex flex-wrap gap-1.5">
      {stationIds.map((agentId) => {
        const profile = workstationProfile(agentId);
        if (!profile) {
          return null;
        }

        return (
          <span
            key={agentId}
            className={clsx(
              "inline-flex items-center rounded-full border px-2 py-1 text-[7px] font-bold uppercase tracking-[0.18em] shadow-[0_6px_10px_rgba(0,0,0,0.16)]",
              profile.pillClass,
              selectedAgentId === agentId && "border-white/60 bg-white/24 text-white",
            )}
          >
            {t(profile.shortKey)}
          </span>
        );
      })}
    </div>
  );
}

function SceneRoom({
  zoneId,
  agents,
  selectedAgentId,
  onSelectAgent,
  t,
}: {
  zoneId: OfficeZoneId;
  agents: AgentOfficeState[];
  selectedAgentId: string | null;
  onSelectAgent: (agentId: string | null) => void;
  t: (key: string) => string;
}) {
  const visual = roomVisual(zoneId);
  const layout = ROOM_LAYOUTS[zoneId];
  const isSelectedRoom = agents.some((agent) => agent.agent.id === selectedAgentId);

  return (
    <section
      className={clsx(
        "absolute overflow-hidden rounded-[1.7rem] border-[5px] border-[#6b5038] bg-[#161e29] shadow-[0_18px_28px_rgba(0,0,0,0.22),inset_0_2px_0_rgba(255,255,255,0.08)]",
        isSelectedRoom && "shadow-[0_0_0_2px_rgba(255,246,221,0.26),0_22px_34px_rgba(0,0,0,0.32)]",
      )}
      style={layout.frameStyle}
    >
      <RoomFurniture zoneId={zoneId} visual={visual} />
      {layout.doorStyles.map((style, index) => (
        <div key={index} className="absolute" style={corridorPatchStyle(style)} />
      ))}

      <div
        className={clsx(
          "absolute z-10 rounded-full border px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.16em] shadow-[0_10px_16px_rgba(0,0,0,0.18)]",
          visual.labelClass,
        )}
        style={layout.labelStyle}
      >
        {zoneLabel(zoneId, t)}
      </div>

      <RoomBadgeLights agents={agents} visual={visual} />
      <RoomStationStrip zoneId={zoneId} selectedAgentId={selectedAgentId} t={t} />

      {agents.map((agent, index) => (
        <SceneAvatarButton
          key={agent.agent.id}
          agent={agent}
          selected={selectedAgentId === agent.agent.id}
          onSelect={onSelectAgent}
          t={t}
          position={avatarSpotFor(zoneId, index)}
        />
      ))}
    </section>
  );
}

function CountLine({ label, value, toneClass }: { label: string; value: number; toneClass: string }) {
  return (
    <div className="office-sticker flex items-center justify-between gap-3 px-3.5 py-3">
      <div className="flex min-w-0 items-center gap-2">
        <span className={clsx("office-breathe h-3 w-3 shrink-0 rounded-full", toneClass)} />
        <span className="truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-soft">{label}</span>
      </div>
      <span className="rounded-full border border-white/10 bg-white/[0.07] px-3 py-1 font-display text-xl tracking-[0.05em] text-white">{value}</span>
    </div>
  );
}

function OfficeControlBar({
  isLite,
  t,
}: {
  isLite: boolean;
  t: (key: string) => string;
}) {
  const officeActionClass =
    "office-press rounded-full border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.12),rgba(255,255,255,0.04))] px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-soft shadow-[0_10px_16px_rgba(0,0,0,0.16)] transition hover:border-white/18 hover:bg-white/[0.12] hover:text-white";

  return (
    <div className="office-card pointer-events-auto px-3 py-3 sm:px-4">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[10px] uppercase tracking-[0.22em] text-muted">{t("page.office.eyebrow")}</p>
            <span className="rounded-full border border-white/10 bg-amber-300/12 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-amber-100">
              {t("displayMode.officeHome")}
            </span>
            <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-soft">
              {t("office.floorPlanTitle")}
            </span>
            {!isLite ? (
              <span className="rounded-full border border-white/10 bg-sky-300/12 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-sky-100">
                {t("displayMode.advancedDetail")}
              </span>
            ) : null}
          </div>
          <div className="flex flex-col gap-1 xl:flex-row xl:items-end xl:gap-4">
            <h1 className="font-display text-xl tracking-[0.06em] text-white sm:text-[1.55rem]">{t("page.office.title")}</h1>
            <p className="max-w-3xl text-[11px] leading-5 text-soft">
              {isLite ? t("displayMode.minimalView") : t("office.derivedFromRecentActivity")}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 xl:justify-end">
          <DisplayModeToggle className="min-w-[14rem]" />
          <a href="/incidents" className={officeActionClass}>
            {t("office.openIncidents")}
          </a>
          <a href="/recovery" className={officeActionClass}>
            {t("office.openRecovery")}
          </a>
          {!isLite ? (
            <a href="/actions" className={officeActionClass}>
              {t("office.openActions")}
            </a>
          ) : null}
          <ActionButton
            endpoint="/api/refresh"
            label={t("office.refreshOffice")}
            pendingLabel={t("ops.refreshing")}
            body={{ scope: "office" }}
            risk="low"
            allowInReadOnly
            allowInSafeMode
            className="office-press rounded-full border-white/12 bg-[linear-gradient(180deg,rgba(255,210,134,0.26),rgba(255,210,134,0.1))] text-white shadow-[0_10px_18px_rgba(0,0,0,0.16)]"
          />
          {!isLite ? (
            <ActionButton
              endpoint="/api/control/ping-main-agent"
              label={t("actions.pingMainAgent")}
              risk="low"
              className="office-press rounded-full border-white/12 bg-[linear-gradient(180deg,rgba(109,237,196,0.22),rgba(109,237,196,0.08))] text-white shadow-[0_10px_18px_rgba(0,0,0,0.16)]"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function FilterChip({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        "office-press inline-flex items-center gap-2 rounded-full border px-3 py-2 text-[9px] font-semibold uppercase tracking-[0.15em] transition",
        active
          ? "border-white/20 bg-[linear-gradient(180deg,rgba(255,219,163,0.24),rgba(255,219,163,0.08))] text-white shadow-[0_8px_14px_rgba(0,0,0,0.16)]"
          : "border-white/10 bg-white/[0.04] text-soft hover:border-white/18 hover:bg-white/[0.09] hover:text-white",
      )}
    >
      <span>{label}</span>
      <span className="rounded-full bg-white/[0.08] px-1.5 py-0.5 text-[10px]">{count}</span>
    </button>
  );
}

function OpsSummaryPill({
  label,
  value,
  toneClass,
}: {
  label: string;
  value: number;
  toneClass: string;
}) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/15 px-3 py-2 shadow-[0_6px_12px_rgba(0,0,0,0.12)]">
      <span className={clsx("office-breathe h-2.5 w-2.5 rounded-full", toneClass)} />
      <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-soft">{label}</span>
      <span className="rounded-full border border-white/8 bg-white/[0.06] px-2 py-0.5 text-[11px] font-bold text-white">{value}</span>
    </div>
  );
}

function LiteOpsShelf({
  snapshot,
  filter,
  onFilterChange,
  selectedAgentId,
  onSelectAgent,
  t,
}: {
  snapshot: OfficeSnapshot;
  filter: OfficeFilter;
  onFilterChange: (next: OfficeFilter) => void;
  selectedAgentId: string | null;
  onSelectAgent: (agentId: string | null) => void;
  t: (key: string) => string;
}) {
  const activeCount = snapshot.summary.working + snapshot.summary.waiting + snapshot.summary.warning + snapshot.summary.recovery;
  const attentionQueue = rankAgentsForAttention(snapshot.agents)
    .filter((agent) => attentionScore(agent) >= 70)
    .slice(0, 3);

  const filterOptions: Array<{ key: OfficeFilter; label: string; count: number }> = [
    { key: "all", label: t("office.filter.all"), count: snapshot.summary.totalAgents },
    { key: "active", label: t("office.filter.active"), count: activeCount },
    { key: "warning", label: t("office.filter.warning"), count: snapshot.summary.warning },
    { key: "recovery", label: t("office.filter.recovery"), count: snapshot.summary.recovery },
  ];

  return (
    <div className="office-card pointer-events-auto px-4 py-3">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <OpsSummaryPill label={t("displayMode.keyStatus")} value={snapshot.summary.warning + snapshot.summary.recovery} toneClass="bg-rose-300" />
          <OpsSummaryPill label={t("label.connectedAgents")} value={snapshot.summary.totalAgents} toneClass="bg-sky-300" />
          <OpsSummaryPill label={t("office.activeAgents")} value={activeCount} toneClass="bg-emerald-300" />
          <OpsSummaryPill label={t("office.unresolvedIncidents")} value={snapshot.summary.activeIncidents} toneClass="bg-amber-300" />
        </div>

        <div className="flex flex-col gap-2 xl:flex-row xl:items-start xl:justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-[9px] uppercase tracking-[0.18em] text-muted">{t("office.opsPulse")}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {attentionQueue.length === 0 ? (
                <span className="rounded-full border border-white/8 bg-black/20 px-3 py-2 text-xs text-soft">{t("office.noPriorityAgents")}</span>
              ) : (
                attentionQueue.map((agent) => {
                  const selected = selectedAgentId === agent.agent.id;
                  return (
                    <button
                      key={agent.agent.id}
                      type="button"
                      onClick={() => onSelectAgent(selected ? null : agent.agent.id)}
                      className={clsx(
                        "office-press inline-flex items-center gap-2 rounded-full border px-3 py-2 text-left shadow-[0_6px_12px_rgba(0,0,0,0.12)]",
                        selected
                          ? "border-white/20 bg-[linear-gradient(180deg,rgba(255,219,163,0.22),rgba(255,219,163,0.08))]"
                          : "border-white/8 bg-black/20 hover:border-white/16 hover:bg-white/[0.08]",
                      )}
                    >
                      <span className={clsx("h-2.5 w-2.5 rounded-full", statusDot(agent.officeStatus))} />
                      <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white">{agent.agent.name}</span>
                      <span className="text-[10px] text-soft">{workstationShortLabel(agent, t)}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="xl:max-w-[21rem]">
            <p className="text-[9px] uppercase tracking-[0.18em] text-muted">{t("office.focusFilter")}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {filterOptions.map((item) => (
                <FilterChip
                  key={item.key}
                  active={filter === item.key}
                  label={item.label}
                  count={item.count}
                  onClick={() => startTransition(() => onFilterChange(item.key))}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function SummaryRail({
  snapshot,
  filter,
  onFilterChange,
  selectedAgentId,
  onSelectAgent,
  isLite,
  t,
}: {
  snapshot: OfficeSnapshot;
  filter: OfficeFilter;
  onFilterChange: (next: OfficeFilter) => void;
  selectedAgentId: string | null;
  onSelectAgent: (agentId: string | null) => void;
  isLite: boolean;
  t: (key: string) => string;
}) {
  const activeCount = snapshot.summary.working + snapshot.summary.waiting + snapshot.summary.warning + snapshot.summary.recovery;
  const filterOptions: Array<{ key: OfficeFilter; label: string; count: number }> = isLite
    ? [
        { key: "all", label: t("office.filter.all"), count: snapshot.summary.totalAgents },
        { key: "active", label: t("office.filter.active"), count: activeCount },
        { key: "warning", label: t("office.filter.warning"), count: snapshot.summary.warning },
        { key: "recovery", label: t("office.filter.recovery"), count: snapshot.summary.recovery },
      ]
    : [
        { key: "all", label: t("office.filter.all"), count: snapshot.summary.totalAgents },
        { key: "active", label: t("office.filter.active"), count: activeCount },
        { key: "working", label: t("office.filter.working"), count: snapshot.summary.working },
        { key: "warning", label: t("office.filter.warning"), count: snapshot.summary.warning },
        { key: "recovery", label: t("office.filter.recovery"), count: snapshot.summary.recovery },
        { key: "idle-offline", label: t("office.filter.idleOffline"), count: snapshot.summary.idle + snapshot.summary.offline },
      ];
  const attentionQueue = rankAgentsForAttention(snapshot.agents)
    .filter((agent) => attentionScore(agent) >= 70)
    .slice(0, 3);
  const keyStatusCount = snapshot.summary.warning + snapshot.summary.recovery;
  const attentionToneClass = keyStatusCount > 0 || snapshot.summary.activeIncidents > 0 ? "bg-rose-300" : "bg-emerald-300";

  return (
    <div className="pointer-events-auto h-full min-h-0">
      <div className="office-card scrollbar-thin flex h-full min-h-0 flex-col overflow-y-auto p-3">
        <div className="space-y-2">
          <CountLine label={t("displayMode.keyStatus")} value={keyStatusCount} toneClass={attentionToneClass} />
          <CountLine label={t("label.connectedAgents")} value={snapshot.summary.totalAgents} toneClass="bg-sky-300" />
          <CountLine label={t("office.activeAgents")} value={activeCount} toneClass="bg-emerald-300" />
          <CountLine label={t("office.unresolvedIncidents")} value={snapshot.summary.activeIncidents} toneClass="bg-rose-300" />
        </div>

        {isLite ? (
          <div className="mt-3 border-t border-white/10 pt-3">
            <p className="text-[9px] uppercase tracking-[0.18em] text-muted">{t("office.clickFirst")}</p>
            <div className="mt-2 space-y-2">
              {attentionQueue.length === 0 ? (
                <p className="office-sticker px-3 py-3 text-xs leading-5 text-soft">
                  {t("office.noPriorityAgents")}
                </p>
              ) : (
                attentionQueue.map((agent) => {
                  const selected = selectedAgentId === agent.agent.id;
                  return (
                    <button
                      key={agent.agent.id}
                      type="button"
                      onClick={() => onSelectAgent(selected ? null : agent.agent.id)}
                      className={clsx(
                        "office-press flex w-full items-center justify-between gap-3 rounded-[1.25rem] border px-3 py-3 text-left transition",
                        selected
                          ? "border-white/18 bg-[linear-gradient(180deg,rgba(255,219,163,0.2),rgba(255,219,163,0.06))]"
                          : "border-white/8 bg-black/20 hover:border-white/16 hover:bg-white/[0.08]",
                      )}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold uppercase tracking-[0.16em] text-white">{agent.agent.name}</p>
                        <p className="mt-1 text-[11px] leading-4 text-soft">{derivedReason(agent, t)}</p>
                      </div>
                      <Badge tone={toneForOfficeStatus(agent.officeStatus)}>{labelOfficePresenceStatus(t, agent.officeStatus)}</Badge>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        ) : null}

        <div className="mt-3 border-t border-white/10 pt-3">
          <p className="text-[9px] uppercase tracking-[0.18em] text-muted">{t("office.focusFilter")}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {filterOptions.map((item) => (
              <FilterChip
                key={item.key}
                active={filter === item.key}
                label={item.label}
                count={item.count}
                onClick={() => startTransition(() => onFilterChange(item.key))}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function InspectSection({ label, children, badge }: { label: string; children: ReactNode; badge?: ReactNode }) {
  return (
    <section className="office-sticker p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-[10px] uppercase tracking-[0.18em] text-muted">{label}</p>
        {badge}
      </div>
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

function TelemetryCard({
  label,
  value,
  badge,
}: {
  label: string;
  value: string;
  badge?: ReactNode;
}) {
  return (
    <div className="rounded-[1.1rem] border border-white/8 bg-black/15 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[9px] uppercase tracking-[0.16em] text-muted">{label}</p>
        {badge}
      </div>
      <p className="mt-2 text-sm leading-5 text-white">{value}</p>
    </div>
  );
}

function TelemetrySummarySection({
  agent,
  meta,
  freshnessLabel,
  sourceLabel,
  isLite,
  t,
}: {
  agent: AgentOfficeState;
  meta: TruthMeta;
  freshnessLabel: string;
  sourceLabel: string;
  isLite: boolean;
  t: (key: string) => string;
}) {
  const lifecycleValue = `${labelAgentStatus(t, agent.agent.status)} · ${labelOfficePresenceStatus(t, agent.officeStatus)}`;
  const workPulseValue = agent.recentTask
    ? `${labelTaskStatus(t, agent.recentTask.status)} · ${agent.recentTask.title}`
    : agent.recentIncident
      ? `${labelIncidentStatus(t, agent.recentIncident.status)} · ${agent.recentIncident.title}`
      : t("office.telemetry.noWorkPulse");
  const controlTraceValue = agent.recentAction
    ? `${labelActionName(t, agent.recentAction.action)} · ${labelActionStatus(t, agent.recentAction.status)}`
    : t("office.telemetry.noControlTrace");
  const truthSpineValue = `${sourceLabel} · ${confidenceLabel(meta, t)} · ${freshnessLabel}`;

  return (
    <InspectSection
      label={t("office.telemetrySummary")}
      badge={!isLite ? <Badge tone="info">{t("office.evidenceTrail")}</Badge> : undefined}
    >
      <div className="grid gap-2 sm:grid-cols-2">
        <TelemetryCard label={t("office.lifecycle")} value={lifecycleValue} />
        <TelemetryCard label={t("office.workPulse")} value={workPulseValue} />
        <TelemetryCard
          label={t("office.controlTrace")}
          value={controlTraceValue}
          badge={agent.recentAction ? <ControlModeBadge mode={agent.recentAction.controlMode} /> : undefined}
        />
        <TelemetryCard label={t("office.truthSpine")} value={truthSpineValue} />
      </div>

      <div className="mt-3 flex flex-col gap-2 text-[11px] leading-5 text-soft">
        <p>
          {t("office.telemetry.inputs")}: <span className="text-white">{telemetryEvidenceInputs(agent, t)}</span>
        </p>
        {!isLite ? <p>{t("office.telemetryPhase1")}</p> : null}
      </div>
    </InspectSection>
  );
}

function InspectQuiet({
  freshnessLabel,
  sourceLabel,
  isLite,
  t,
}: {
  freshnessLabel: string;
  sourceLabel: string;
  isLite: boolean;
  t: (key: string) => string;
}) {
  return (
    <div className="pointer-events-auto h-full min-h-0">
      <div className="hidden h-full xl:block">
        <div className="office-card flex h-full min-h-0 w-full flex-col justify-between px-2 py-3 text-center">
          <div className="space-y-3">
            <p className="text-[9px] uppercase tracking-[0.18em] text-muted">{t("office.quickInspect")}</p>
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[1rem] border border-white/10 bg-[linear-gradient(180deg,rgba(255,214,143,0.18),rgba(255,214,143,0.06))] text-[11px] font-semibold uppercase tracking-[0.18em] text-soft">
              I
            </div>
            <p className="text-[10px] leading-5 text-soft">
              {isLite ? t("displayMode.showMore") : t("office.inspectPromptCompact")}
            </p>
          </div>

          {isLite ? (
            <div className="office-sticker px-2 py-2">
              <p className="text-[8px] uppercase tracking-[0.18em] text-muted">{t("label.freshness")}</p>
              <p className="mt-1 text-[9px] leading-4 text-soft" suppressHydrationWarning>
                {freshnessLabel}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="office-sticker px-2 py-2">
                <p className="text-[8px] uppercase tracking-[0.18em] text-muted">{t("label.freshness")}</p>
                <p className="mt-1 text-[9px] leading-4 text-soft" suppressHydrationWarning>
                  {freshnessLabel}
                </p>
              </div>
              <div className="office-sticker px-2 py-2">
                <p className="text-[8px] uppercase tracking-[0.18em] text-muted">{t("label.source")}</p>
                <p className="mt-1 text-[9px] leading-4 text-soft">{sourceLabel}</p>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="xl:hidden">
        <Panel className="office-card border-white/10 p-4">
          <p className="text-[10px] uppercase tracking-[0.18em] text-muted">{t("office.quickInspect")}</p>
          <p className="mt-2 text-sm leading-6 text-soft">{t("office.inspectPromptDescription")}</p>
        </Panel>
      </div>
    </div>
  );
}

function InspectOpen({
  agent,
  meta,
  locale,
  freshnessLabel,
  sourceLabel,
  onClearSelection,
  isLite,
  t,
}: {
  agent: AgentOfficeState;
  meta: TruthMeta;
  locale: "en" | "zh-Hant";
  freshnessLabel: string;
  sourceLabel: string;
  onClearSelection: () => void;
  isLite: boolean;
  t: (key: string) => string;
}) {
  const selectedAgentLastActive = formatAbsolute(agent.agent.last_active, locale) ?? t("truth.updatedUnknown");
  const pingEndpoint = agent.agent.id === "main" ? "/api/control/ping-main-agent" : `/api/agents/${agent.agent.id}/actions`;
  const pingBody = agent.agent.id === "main" ? undefined : { action: "ping" };
  const selectedAgentNeedsRecovery = isAffectedStatus(agent.officeStatus);
  const selectedAgentIsWorking = agent.officeStatus === "working";

  return (
    <div className="pointer-events-auto h-full min-h-0 xl:w-full">
      <Panel className="office-card flex h-full min-h-0 flex-col p-0">
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
          <div className="space-y-3.5 p-4">
            <div className="space-y-3 border-b border-white/10 pb-4">
              <div className="flex items-start justify-between gap-3">
                <p className="text-[10px] uppercase tracking-[0.18em] text-muted">{t("office.quickInspect")}</p>
                <button
                  type="button"
                  onClick={onClearSelection}
                  className="office-press shrink-0 rounded-full border border-white/10 bg-white/[0.05] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-soft transition hover:border-white/18 hover:bg-white/[0.1] hover:text-white"
                >
                  {t("common.close")}
                </button>
              </div>

              <div className="flex min-w-0 items-start gap-3.5">
                <div className="office-sticker shrink-0 px-2 py-1.5">
                  <AvatarSprite agent={agent} selected compact />
                </div>
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div className="space-y-1.5">
                    <h2 className="break-words font-display text-[1.45rem] leading-tight tracking-[0.04em] text-white">
                      {agent.agent.name}
                    </h2>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-100">{workstationTitle(agent, t)}</p>
                    <p className="break-words text-sm leading-5 text-soft">{roleLabel(agent, t)}</p>
                    <p className="break-words text-[12px] leading-5 text-soft">{workstationDescription(agent, t)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Badge tone={toneForOfficeStatus(agent.officeStatus)} className="max-w-full">
                      {labelOfficePresenceStatus(t, agent.officeStatus)}
                    </Badge>
                    <Badge tone="default" className="max-w-full">
                      {labelAgentStatus(t, agent.agent.status)}
                    </Badge>
                    <Badge tone="info" className="max-w-full">
                      {zoneLabel(agent.zoneId, t)}
                    </Badge>
                  </div>
                </div>
              </div>
            </div>

            <InspectSection label={t("office.agentStatus")} badge={isLite ? undefined : <ControlModeBadge mode={agent.pingControlMode} />}>
              <div className="space-y-2 text-sm text-soft">
                <p className="text-white">{labelOfficePresenceStatus(t, agent.officeStatus)}</p>
                <p>{derivedReason(agent, t)}</p>
                <p>
                  {t("office.lastSeen")}: <span suppressHydrationWarning>{selectedAgentLastActive}</span>
                </p>
                <p>{activityCue(agent, t)}</p>
              </div>
            </InspectSection>

            <InspectSection label={t("office.quickActions")}>
              <div className="flex flex-wrap gap-2">
                <ActionButton
                  endpoint={pingEndpoint}
                  label={t("actions.ping")}
                  body={pingBody}
                  risk="low"
                  className="office-press border-white/12 bg-[linear-gradient(180deg,rgba(109,184,255,0.2),rgba(109,184,255,0.08))] text-white"
                />
                {selectedAgentNeedsRecovery ? (
                  <Link href="/recovery" className="office-press rounded-full border border-amber-400/24 bg-amber-400/12 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-warn">
                    {t("office.openRecovery")}
                  </Link>
                ) : null}
                {agent.recentIncident ? <CopyHandoffButton incidentId={agent.recentIncident.id} /> : null}
              </div>
            </InspectSection>

            <TelemetrySummarySection
              agent={agent}
              meta={meta}
              freshnessLabel={freshnessLabel}
              sourceLabel={sourceLabel}
              isLite={isLite}
              t={t}
            />

            {isLite ? (
              <InspectSection label={t("displayMode.keyStatus")}>
                <div className="space-y-3 text-sm text-soft">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.16em] text-muted">{t("office.recentTaskSummary")}</p>
                    <p className="mt-1 text-white">{agent.recentTask ? agent.recentTask.title : t("office.noRecentTask")}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.16em] text-muted">{t("office.recentIncidentSummary")}</p>
                    <p className="mt-1 text-white">{agent.recentIncident ? agent.recentIncident.title : t("office.noRecentIncident")}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.16em] text-muted">{t("office.recentActionSummary")}</p>
                    <p className="mt-1 text-white">
                      {agent.recentAction ? labelActionName(t, agent.recentAction.action) : t("office.noRecentAction")}
                    </p>
                  </div>
                </div>
              </InspectSection>
            ) : (
              <InspectSection label={t("office.quickLinks")}>
                <div className="flex flex-wrap gap-2">
                  <Link href={priorityHref(agent, "agent")} className="office-press rounded-full border border-white/10 bg-white/[0.05] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-soft transition hover:border-white/18 hover:bg-white/[0.1] hover:text-white">
                    {t("office.openAgentPage")}
                  </Link>
                  <Link href={priorityHref(agent, "logs")} className="office-press rounded-full border border-white/10 bg-white/[0.05] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-soft transition hover:border-white/18 hover:bg-white/[0.1] hover:text-white">
                    {t("office.relatedLogs")}
                  </Link>
                  <Link href={priorityHref(agent, "incidents")} className="office-press rounded-full border border-white/10 bg-white/[0.05] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-soft transition hover:border-white/18 hover:bg-white/[0.1] hover:text-white">
                    {t("office.openRelatedIncidents")}
                  </Link>
                  <Link href={priorityHref(agent, "actions")} className="office-press rounded-full border border-white/10 bg-white/[0.05] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-soft transition hover:border-white/18 hover:bg-white/[0.1] hover:text-white">
                    {t("office.openRelatedActions")}
                  </Link>
                </div>
              </InspectSection>
            )}

            {!isLite ? (
              <InspectSection
                label={t("office.recentTaskSummary")}
                badge={agent.recentTask ? <Badge tone="info">{labelTaskStatus(t, agent.recentTask.status)}</Badge> : undefined}
              >
                {agent.recentTask ? (
                  <div className="space-y-2 text-sm text-soft">
                    <p className="font-medium text-white">{agent.recentTask.title}</p>
                    <div className="flex flex-wrap gap-2">
                      <Badge tone={agent.recentTask.riskLevel === "high" || agent.recentTask.riskLevel === "critical" ? "danger" : "warning"}>
                        {labelRisk(t, agent.recentTask.riskLevel)}
                      </Badge>
                      <Link href={priorityHref(agent, "tasks")} className="text-info underline-offset-4 hover:underline">
                        {t("office.currentTask")}
                      </Link>
                    </div>
                    <p suppressHydrationWarning>{formatAbsolute(agent.recentTask.updatedAt, locale) ?? t("truth.updatedUnknown")}</p>
                  </div>
                ) : (
                  <p className="text-sm text-soft">{t("office.noRecentTask")}</p>
                )}
              </InspectSection>
            ) : null}

            {!isLite ? (
              <InspectSection
                label={t("office.recentIncidentSummary")}
                badge={
                  agent.recentIncident ? (
                    <Badge tone={agent.recentIncident.status === "resolved" ? "success" : "warning"}>
                      {labelIncidentStatus(t, agent.recentIncident.status)}
                    </Badge>
                  ) : undefined
                }
              >
                {agent.recentIncident ? (
                  <div className="space-y-2 text-sm text-soft">
                    <p className="font-medium text-white">{agent.recentIncident.title}</p>
                    <div className="flex flex-wrap gap-2">
                      <Badge tone={agent.recentIncident.severity === "high" || agent.recentIncident.severity === "critical" ? "danger" : "warning"}>
                        {labelRisk(t, agent.recentIncident.severity)}
                      </Badge>
                      <span>{agent.recentIncident.owner ?? t("common.unassigned")}</span>
                    </div>
                    <p suppressHydrationWarning>{formatAbsolute(agent.recentIncident.updatedAt, locale) ?? t("truth.updatedUnknown")}</p>
                  </div>
                ) : (
                  <p className="text-sm text-soft">{t("office.noRecentIncident")}</p>
                )}
              </InspectSection>
            ) : null}

            {!isLite ? (
              <InspectSection
                label={t("office.recentActionSummary")}
                badge={
                  agent.recentAction ? (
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
                  ) : undefined
                }
              >
                {agent.recentAction ? (
                  <div className="space-y-2 text-sm text-soft">
                    <p className="font-medium text-white">{labelActionName(t, agent.recentAction.action)}</p>
                    <div className="flex flex-wrap gap-2">
                      <ControlModeBadge mode={agent.recentAction.controlMode} />
                      <span>{agent.recentAction.targetLabel ?? agent.recentAction.targetId}</span>
                    </div>
                    <p suppressHydrationWarning>{formatAbsolute(agent.recentAction.timestamp, locale) ?? t("truth.updatedUnknown")}</p>
                  </div>
                ) : (
                  <p className="text-sm text-soft">{t("office.noRecentAction")}</p>
                )}
              </InspectSection>
            ) : null}

          <InspectSection label={t("office.officeState")}>
            <div className="space-y-2 text-sm text-soft">
              <p>
                {t("label.freshness")}: <span suppressHydrationWarning>{freshnessLabel}</span>
              </p>
              {!isLite ? <p>{sourceLabel}</p> : null}
              {!isLite ? <p>{confidenceLabel(meta, t)}</p> : null}
              <p>{t("office.stateDisclaimer")}</p>
            </div>
          </InspectSection>

          {!isLite && (selectedAgentNeedsRecovery || selectedAgentIsWorking) ? (
            <InspectSection label={t("office.coordination")}>
              <p className="text-sm leading-6 text-soft">
                {selectedAgentNeedsRecovery
                  ? t("office.inspectPriority.affected")
                  : selectedAgentIsWorking
                    ? t("office.inspectPriority.working")
                    : t("office.inspectPriority.default")}
              </p>
            </InspectSection>
          ) : null}
        </div>
        </div>
      </Panel>
    </div>
  );
}

function SceneCanvas({
  visibleAgents,
  selectedAgentId,
  onSelectAgent,
  className,
  canvasClassName,
  fitHeight = false,
  t,
}: {
  visibleAgents: AgentOfficeState[];
  selectedAgentId: string | null;
  onSelectAgent: (agentId: string | null) => void;
  className?: string;
  canvasClassName?: string;
  fitHeight?: boolean;
  t: (key: string) => string;
}) {
  return (
    <div
      className={clsx(
        "office-card scrollbar-thin min-h-0 flex-1 rounded-[1.5rem] p-3 [scrollbar-gutter:stable]",
        fitHeight ? "overflow-x-auto overflow-y-hidden" : "overflow-auto",
        className,
      )}
      role="region"
      aria-label="Office scene"
    >
      <div className={clsx(fitHeight && "flex h-full min-w-fit items-start justify-center")}>
        <div
          className={clsx(
            "relative mx-auto aspect-[20/13] min-h-[28rem] w-full min-w-[42rem] max-w-[72rem] overflow-hidden rounded-[1.75rem] border border-[#7b5d41]/35 bg-[#201a18] shadow-[0_26px_40px_rgba(0,0,0,0.24),inset_0_2px_0_rgba(255,255,255,0.08)]",
            fitHeight && "h-full min-h-0 w-auto max-w-none",
            canvasClassName,
          )}
        >
          <div className="absolute inset-0 overflow-hidden">
            <MapBackdrop />

            {ZONE_ORDER.map((zoneId) => (
              <SceneRoom
                key={zoneId}
                zoneId={zoneId}
                agents={visibleAgents.filter((agent) => agent.zoneId === zoneId)}
                selectedAgentId={selectedAgentId}
                onSelectAgent={onSelectAgent}
                t={t}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function SceneFooter({
  meta,
  diagnostics,
  generatedAt,
  freshnessLabel,
  sourceLabel,
  locale,
  isLite,
  t,
}: {
  meta: TruthMeta;
  diagnostics?: SnapshotDiagnostics;
  generatedAt: string;
  freshnessLabel: string;
  sourceLabel: string;
  locale: "en" | "zh-Hant";
  isLite: boolean;
  t: (key: string) => string;
}) {
  const absoluteUpdated = formatAbsolute(generatedAt, locale) ?? t("truth.updatedUnknown");

  return (
    <div className="office-card pointer-events-auto flex flex-col gap-2 px-3 py-2.5 text-[10px] uppercase tracking-[0.16em] text-muted sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <p>{t("office.stateDisclaimer")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <span suppressHydrationWarning>{`${t("label.freshness")}: ${freshnessLabel}`}</span>
        {!isLite ? <span>{sourceLabel}</span> : null}
        {!isLite ? <span>{confidenceLabel(meta, t)}</span> : null}
        {!isLite ? <span suppressHydrationWarning>{`${t("label.lastUpdated")}: ${absoluteUpdated}`}</span> : null}
        {diagnostics?.warning.stale ? <span className="text-warn">{t("office.snapshotStale")}</span> : null}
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
  const inspectOpen = Boolean(selectedAgent);
  const freshnessLabel = formatFreshness(meta.updatedAt, locale) ?? t("truth.updatedUnknown");
  const sourceLabel = t(`truth.source.${meta.sourceType}`);
  const devDesktopGridClass = inspectOpen
    ? "xl:grid-cols-[minmax(11.5rem,12.5rem)_minmax(0,1fr)_minmax(22rem,26rem)]"
    : "xl:grid-cols-[minmax(11.5rem,12.5rem)_minmax(0,1fr)_4.75rem]";

  if (snapshot.agents.length === 0) {
    return <EmptyState title={t("empty.noOfficeAgents.title")} description={t("empty.noOfficeAgents.description")} />;
  }

  return (
    <section
      className={clsx(
        "office-theme relative isolate flex min-h-[calc(100vh-2rem)] flex-col rounded-[1.9rem] border border-white/10 shadow-[0_24px_38px_rgba(0,0,0,0.28)] lg:h-full lg:min-h-0",
        isLite ? "scrollbar-thin overflow-y-auto overflow-x-hidden" : "overflow-hidden",
      )}
    >
      <div className={clsx("relative z-20 flex flex-col gap-3 p-3 sm:p-4", isLite ? "min-h-full" : "min-h-0 flex-1")}>
        <OfficeControlBar isLite={isLite} t={t} />

        {isLite ? (
          <div className="hidden gap-3 lg:grid lg:grid-rows-[minmax(31rem,auto)_auto] xl:grid-rows-[minmax(36rem,auto)_auto]">
            <SceneCanvas
              visibleAgents={visibleAgents}
              selectedAgentId={selectedAgentId}
              onSelectAgent={(agentId) =>
                startTransition(() => {
                  setSelectedAgentId(agentId);
                })
              }
              className="min-h-[31rem] xl:min-h-[36rem]"
              canvasClassName="min-h-[31rem] max-w-[82rem] xl:min-h-[36rem]"
              fitHeight
              t={t}
            />

            <LiteOpsShelf
              snapshot={snapshot}
              filter={filter}
              onFilterChange={setFilter}
              selectedAgentId={selectedAgentId}
              onSelectAgent={setSelectedAgentId}
              t={t}
            />

            {selectedAgent ? (
              <InspectOpen
                agent={selectedAgent}
                meta={meta}
                locale={locale}
                freshnessLabel={freshnessLabel}
                sourceLabel={sourceLabel}
                onClearSelection={() => startTransition(() => setSelectedAgentId(null))}
                isLite={isLite}
                t={t}
              />
            ) : null}
          </div>
        ) : (
          <div className={clsx("hidden min-h-0 flex-1 gap-3 xl:grid xl:[grid-template-rows:minmax(0,1fr)]", devDesktopGridClass)}>
            <SummaryRail
              snapshot={snapshot}
              filter={filter}
              onFilterChange={setFilter}
              selectedAgentId={selectedAgentId}
              onSelectAgent={setSelectedAgentId}
              isLite={isLite}
              t={t}
            />

            <SceneCanvas
              visibleAgents={visibleAgents}
              selectedAgentId={selectedAgentId}
              onSelectAgent={(agentId) =>
                startTransition(() => {
                  setSelectedAgentId(agentId);
                })
              }
              t={t}
            />

            {selectedAgent ? (
              <InspectOpen
                agent={selectedAgent}
                meta={meta}
                locale={locale}
                freshnessLabel={freshnessLabel}
                sourceLabel={sourceLabel}
                onClearSelection={() => startTransition(() => setSelectedAgentId(null))}
                isLite={isLite}
                t={t}
              />
            ) : (
              <InspectQuiet freshnessLabel={freshnessLabel} sourceLabel={sourceLabel} isLite={isLite} t={t} />
            )}
          </div>
        )}

        <div className={clsx("flex flex-col gap-3", isLite ? "lg:hidden" : "xl:hidden min-h-0 flex-1")}>
          <SceneCanvas
            visibleAgents={visibleAgents}
            selectedAgentId={selectedAgentId}
            onSelectAgent={(agentId) =>
              startTransition(() => {
                setSelectedAgentId(agentId);
              })
            }
            className={clsx(isLite && "min-h-[26rem] sm:min-h-[30rem]")}
            canvasClassName={clsx(isLite && "min-h-[26rem] sm:min-h-[30rem]")}
            t={t}
          />
          {isLite ? (
            <>
              <LiteOpsShelf
                snapshot={snapshot}
                filter={filter}
                onFilterChange={setFilter}
                selectedAgentId={selectedAgentId}
                onSelectAgent={setSelectedAgentId}
                t={t}
              />
              {selectedAgent ? (
                <InspectOpen
                  agent={selectedAgent}
                  meta={meta}
                  locale={locale}
                  freshnessLabel={freshnessLabel}
                  sourceLabel={sourceLabel}
                  onClearSelection={() => startTransition(() => setSelectedAgentId(null))}
                  isLite={isLite}
                  t={t}
                />
              ) : null}
            </>
          ) : (
            <>
              <SummaryRail
                snapshot={snapshot}
                filter={filter}
                onFilterChange={setFilter}
                selectedAgentId={selectedAgentId}
                onSelectAgent={setSelectedAgentId}
                isLite={isLite}
                t={t}
              />
              {selectedAgent ? (
                <InspectOpen
                  agent={selectedAgent}
                  meta={meta}
                  locale={locale}
                  freshnessLabel={freshnessLabel}
                  sourceLabel={sourceLabel}
                  onClearSelection={() => startTransition(() => setSelectedAgentId(null))}
                  isLite={isLite}
                  t={t}
                />
              ) : (
                <InspectQuiet freshnessLabel={freshnessLabel} sourceLabel={sourceLabel} isLite={isLite} t={t} />
              )}
            </>
          )}
        </div>

        {selectedAgent ? (
          !visibleAgentIds.has(selectedAgent.agent.id) ? (
            <div className="office-card pointer-events-auto px-4 py-3 text-sm text-warn">
              {t("office.filteredSelectionNotice")}
            </div>
          ) : null
        ) : null}

        <SceneFooter
          meta={meta}
          diagnostics={diagnostics}
          generatedAt={snapshot.generatedAt}
          freshnessLabel={freshnessLabel}
          sourceLabel={sourceLabel}
          locale={locale}
          isLite={isLite}
          t={t}
        />
      </div>
    </section>
  );
}
