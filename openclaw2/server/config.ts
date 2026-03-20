import os from 'node:os';
import path from 'node:path';

import { config as loadDotEnv } from 'dotenv';

import type { AdapterMode } from '../shared/types';

export const MOCK_DISPATCH_SCENARIOS = ['success', 'reject', 'failed', 'timeout', 'unavailable', 'cycle'] as const;
export type MockDispatchScenario = (typeof MOCK_DISPATCH_SCENARIOS)[number];

loadDotEnv();

export interface OpenClawConfig {
  mode: AdapterMode;
  fallbackMode: Exclude<AdapterMode, 'live'>;
  cliBin: string;
  cliTimeoutMs: number;
  syncIntervalMs: number;
  healthUrl: string;
  configPath: string;
  agentRoot: string;
  presenceFreshMs: number;
  presenceIdleMs: number;
  liveStrict: boolean;
  mockDispatchScenario: MockDispatchScenario;
  mockDispatchTimeoutMs: number;
  liveDispatchUrl: string | null;
  liveDispatchQueueDir: string | null;
  liveDispatchTimeoutMs: number;
}

export interface AgentLoopConfig {
  enabled: boolean;
  intervalMs: number;
}

export interface ExecutionBridgeConfig {
  enabled: boolean;
  heartbeatStaleMs: number;
  heartbeatDeadMs: number;
  tickIntervalMs: number;
  maxAuditTrailEntries: number;
}

export interface OpenClawAdapterConfig {
  enabled: boolean;
  mode: 'file' | 'http';
  queueDir: string;
  pollIntervalMs: number;
  maxAuditTrailEntries: number;
}

export interface AppConfig {
  port: number;
  statePath: string;
  openClaw: OpenClawConfig;
  agentLoop: AgentLoopConfig;
  executionBridge: ExecutionBridgeConfig;
  openClawAdapter: OpenClawAdapterConfig;
}

export function loadAppConfig(rootDir: string): AppConfig {
  const homeDir = os.homedir();
  const requestedMode = readAdapterMode(process.env.OPENCLAW_MODE, 'probe');
  const fallbackMode = readAdapterMode(process.env.OPENCLAW_FALLBACK_MODE, 'probe');
  const statePath = process.env.OPENCLAW_STATE_PATH
    ? path.resolve(process.env.OPENCLAW_STATE_PATH)
    : path.join(rootDir, 'data', 'state.json');

  return {
    port: readNumber(process.env.PORT, 4242),
    statePath,
    openClaw: {
      mode: requestedMode,
      fallbackMode: fallbackMode === 'live' ? 'probe' : fallbackMode,
      cliBin: process.env.OPENCLAW_CLI_BIN || 'openclaw',
      cliTimeoutMs: readNumber(process.env.OPENCLAW_CLI_TIMEOUT_MS, 12000),
      syncIntervalMs: readNumber(process.env.OPENCLAW_SYNC_INTERVAL_MS, 20000),
      healthUrl: process.env.OPENCLAW_HEALTH_URL || 'http://127.0.0.1:18792/',
      configPath: process.env.OPENCLAW_CONFIG_PATH || path.join(homeDir, '.openclaw', 'openclaw.json'),
      agentRoot: process.env.OPENCLAW_AGENT_ROOT || path.join(homeDir, '.openclaw', 'agents'),
      presenceFreshMs: readNumber(process.env.OPENCLAW_PRESENCE_FRESH_MS, 15 * 60 * 1000),
      presenceIdleMs: readNumber(process.env.OPENCLAW_PRESENCE_IDLE_MS, 90 * 60 * 1000),
      liveStrict: readBoolean(process.env.OPENCLAW_LIVE_STRICT, false),
      mockDispatchScenario: readMockDispatchScenario(process.env.OPENCLAW_MOCK_DISPATCH_SCENARIO, 'success'),
      mockDispatchTimeoutMs: readNumber(process.env.OPENCLAW_MOCK_DISPATCH_TIMEOUT_MS, 1800),
      liveDispatchUrl: process.env.OPENCLAW_LIVE_DISPATCH_URL || null,
      liveDispatchQueueDir: process.env.OPENCLAW_LIVE_DISPATCH_QUEUE_DIR
        ? path.resolve(process.env.OPENCLAW_LIVE_DISPATCH_QUEUE_DIR)
        : null,
      liveDispatchTimeoutMs: readNumber(process.env.OPENCLAW_LIVE_DISPATCH_TIMEOUT_MS, 4000),
    },
    agentLoop: {
      enabled: readBoolean(process.env.AGENT_LOOP_ENABLED, false),
      intervalMs: readNumber(process.env.AGENT_LOOP_INTERVAL_MS, 15000),
    },
    executionBridge: {
      enabled: readBoolean(process.env.EXECUTION_BRIDGE_ENABLED, false),
      heartbeatStaleMs: readNumber(process.env.EXECUTION_BRIDGE_HEARTBEAT_STALE_MS, 30000),
      heartbeatDeadMs: readNumber(process.env.EXECUTION_BRIDGE_HEARTBEAT_DEAD_MS, 90000),
      tickIntervalMs: readNumber(process.env.EXECUTION_BRIDGE_TICK_INTERVAL_MS, 5000),
      maxAuditTrailEntries: readNumber(process.env.EXECUTION_BRIDGE_MAX_AUDIT_ENTRIES, 200),
    },
    openClawAdapter: {
      enabled: readBoolean(process.env.OPENCLAW_ADAPTER_ENABLED, false),
      mode: readAdapterTransportMode(process.env.OPENCLAW_ADAPTER_MODE, 'file'),
      queueDir: process.env.OPENCLAW_ADAPTER_QUEUE_DIR
        ? path.resolve(process.env.OPENCLAW_ADAPTER_QUEUE_DIR)
        : path.join(rootDir, 'data', 'openclaw-queue'),
      pollIntervalMs: readNumber(process.env.OPENCLAW_ADAPTER_POLL_INTERVAL_MS, 3000),
      maxAuditTrailEntries: readNumber(process.env.OPENCLAW_ADAPTER_MAX_AUDIT_ENTRIES, 200),
    },
  };
}

function readAdapterMode(value: string | undefined, fallback: AdapterMode): AdapterMode {
  if (value === 'mock' || value === 'probe' || value === 'live') {
    return value;
  }

  return fallback;
}

function readNumber(value: string | undefined, fallback: number) {
  if (!value) {
    return fallback;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function readBoolean(value: string | undefined, fallback: boolean) {
  if (!value) {
    return fallback;
  }

  if (['1', 'true', 'yes', 'on'].includes(value.toLowerCase())) {
    return true;
  }

  if (['0', 'false', 'no', 'off'].includes(value.toLowerCase())) {
    return false;
  }

  return fallback;
}

function readAdapterTransportMode(value: string | undefined, fallback: 'file' | 'http'): 'file' | 'http' {
  if (value === 'file' || value === 'http') {
    return value;
  }

  return fallback;
}

function readMockDispatchScenario(value: string | undefined, fallback: MockDispatchScenario): MockDispatchScenario {
  if (value && MOCK_DISPATCH_SCENARIOS.includes(value as MockDispatchScenario)) {
    return value as MockDispatchScenario;
  }

  return fallback;
}
