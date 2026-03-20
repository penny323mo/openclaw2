import { execFile } from 'node:child_process';
import { access, readdir, readFile } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

import type {
  AdapterMode,
  DispatchTaskAssignmentResponse,
  DiagnosticStatus,
  OpenClawCommandCheck,
  OpenClawDiagnostic,
  OpenClawStatus,
  PresenceSignal,
  PresenceState,
} from '../../shared/types';

import type { OpenClawConfig } from '../config';

const execFileAsync = promisify(execFile);

export interface CommandResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  durationMs: number;
  error: string | null;
}

export interface HttpJsonResult<T> {
  ok: boolean;
  status: number;
  durationMs: number;
  data: T | null;
  text: string;
  error: string | null;
}

export async function runCommand(bin: string, args: string[], timeoutMs: number): Promise<CommandResult> {
  const started = Date.now();

  try {
    const { stdout, stderr } = await execFileAsync(bin, args, {
      timeout: timeoutMs,
      maxBuffer: 8 * 1024 * 1024,
    });

    return {
      ok: true,
      stdout: stdout.toString(),
      stderr: stderr.toString(),
      durationMs: Date.now() - started,
      error: null,
    };
  } catch (error) {
    const typed = error as Error & { stdout?: string | Buffer; stderr?: string | Buffer; signal?: string | null; code?: number | string };
    return {
      ok: false,
      stdout: typed.stdout?.toString?.() ?? '',
      stderr: typed.stderr?.toString?.() ?? '',
      durationMs: Date.now() - started,
      error: typed.message,
    };
  }
}

export async function runJsonCommand<T>(
  bin: string,
  args: string[],
  timeoutMs: number,
): Promise<{ result: CommandResult; data: T | null; parseError: string | null }> {
  const result = await runCommand(bin, args, timeoutMs);
  if (!result.ok) {
    return { result, data: null, parseError: result.error };
  }

  try {
    return {
      result,
      data: extractJsonPayload<T>(`${result.stdout}\n${result.stderr}`),
      parseError: null,
    };
  } catch (error) {
    return {
      result,
      data: null,
      parseError: error instanceof Error ? error.message : 'Unable to parse JSON output.',
    };
  }
}

export function extractJsonPayload<T>(raw: string): T {
  const trimmed = raw.trim();
  for (let index = 0; index < trimmed.length; index += 1) {
    const candidate = trimmed[index];
    if (candidate !== '{' && candidate !== '[') {
      continue;
    }

    try {
      return JSON.parse(trimmed.slice(index)) as T;
    } catch {
      continue;
    }
  }

  throw new Error('No JSON payload detected in command output.');
}

export async function exists(filePath: string) {
  try {
    await access(filePath, fsConstants.R_OK);
    return true;
  } catch {
    return false;
  }
}

export async function probeHealthUrl(
  url: string,
  timeoutMs: number,
): Promise<{ ok: boolean; summary: string; durationMs: number; detail: string | null }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();

  try {
    const response = await fetch(url, { signal: controller.signal });
    const text = await response.text();
    const normalizedText = text.trim();
    return {
      ok: response.ok && normalizedText.startsWith('OK'),
      summary: `${response.status} ${response.statusText}`.trim(),
      durationMs: Date.now() - started,
      detail: normalizedText || null,
    };
  } catch (error) {
    return {
      ok: false,
      summary: error instanceof Error ? error.name : 'Health probe failed',
      durationMs: Date.now() - started,
      detail: error instanceof Error ? error.message : 'Unknown probe failure',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function postJson<T>(
  url: string,
  body: unknown,
  timeoutMs: number,
): Promise<HttpJsonResult<T>> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await response.text();

    try {
      return {
        ok: response.ok,
        status: response.status,
        durationMs: Date.now() - started,
        data: text.trim() ? (JSON.parse(text) as T) : null,
        text,
        error: response.ok ? null : `HTTP ${response.status}`,
      };
    } catch (error) {
      return {
        ok: response.ok,
        status: response.status,
        durationMs: Date.now() - started,
        data: null,
        text,
        error: error instanceof Error ? error.message : 'Unable to parse HTTP response JSON.',
      };
    }
  } catch (error) {
    return {
      ok: false,
      status: 0,
      durationMs: Date.now() - started,
      data: null,
      text: '',
      error: error instanceof Error ? error.message : 'HTTP request failed',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function scanSessionPresence(config: OpenClawConfig, now = Date.now()) {
  const presence: PresenceSignal[] = [];
  const diagnostics: OpenClawDiagnostic[] = [];
  const incidents: string[] = [];
  const metadata: Record<string, string | number | boolean | null> = {
    agentRoot: config.agentRoot,
  };

  if (!(await exists(config.agentRoot))) {
    diagnostics.push(
      createDiagnostic('session-root', 'Agent session root', 'error', 'OpenClaw agent root was not found.', config.agentRoot, config.agentRoot),
    );
    incidents.push(`OpenClaw agent root missing: ${config.agentRoot}`);
    metadata.agentCount = 0;
    return { presence, diagnostics, incidents, metadata };
  }

  const entries = await readdir(config.agentRoot, { withFileTypes: true });
  const agentDirs = entries.filter((entry) => entry.isDirectory());
  metadata.agentCount = agentDirs.length;
  diagnostics.push(
    createDiagnostic(
      'session-root',
      'Agent session root',
      'ok',
      `Scanned ${agentDirs.length} OpenClaw agent director${agentDirs.length === 1 ? 'y' : 'ies'}.`,
      config.agentRoot,
      config.agentRoot,
    ),
  );

  for (const entry of agentDirs) {
    const sessionsFile = path.join(config.agentRoot, entry.name, 'sessions', 'sessions.json');
    if (!(await exists(sessionsFile))) {
      presence.push({
        agentId: entry.name,
        agentName: entry.name,
        sessionId: `session-${entry.name}-missing`,
        state: 'missing',
        lastSeenAt: new Date(0).toISOString(),
        source: 'session',
        mappedRuntimeAgentId: null,
        detail: `No session ledger found at ${sessionsFile}`,
      });
      continue;
    }

    let lastSeenAt = new Date(0).toISOString();
    let state: PresenceState = 'missing';
    let detail = 'Session ledger loaded but no recent updates found.';

    try {
      const raw = await readFile(sessionsFile, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, { updatedAt?: number; sessionId?: string }>;
      const timestamps = Object.values(parsed)
        .map((value) => value.updatedAt ?? 0)
        .filter((value) => Number.isFinite(value) && value > 0);
      const lastTimestamp = timestamps.length > 0 ? Math.max(...timestamps) : 0;
      if (lastTimestamp > 0) {
        lastSeenAt = new Date(lastTimestamp).toISOString();
        const ageMs = now - lastTimestamp;
        state = presenceStateFromAge(ageMs, config.presenceFreshMs, config.presenceIdleMs);
        detail = `Latest session update ${Math.round(ageMs / 60000)} minute(s) ago.`;
      }
    } catch (error) {
      detail = error instanceof Error ? error.message : 'Failed to parse sessions.json';
      incidents.push(`Session ledger parse failed for ${entry.name}.`);
    }

    presence.push({
      agentId: entry.name,
      agentName: entry.name,
      sessionId: `session-${entry.name}`,
      state,
      lastSeenAt,
      source: 'session',
      mappedRuntimeAgentId: null,
      detail,
    });
  }

  return { presence, diagnostics, incidents, metadata };
}

export function createBaseStatus(
  requestedMode: AdapterMode,
  activeMode: AdapterMode,
  now: string,
  adapterVersion: string,
): OpenClawStatus {
  return {
    requestedMode,
    adapterMode: activeMode,
    activeMode,
    fallbackMode: null,
    isFallback: false,
    syncState: 'idle',
    lastSyncAt: now,
    lastSuccessfulSyncAt: null,
    lastSyncDurationMs: null,
    lastError: null,
    gateway: {
      status: 'degraded',
      connection: 'degraded',
      latencyMs: 0,
      lastCheckedAt: now,
      lastSuccessfulCheckAt: null,
      adapterVersion,
      probeUrl: null,
      detail: 'Waiting for provider sync.',
    },
    presence: [],
    recentErrors: [],
    recentEvents: [],
    incidents: [],
    dispatcherLagMs: 0,
    adapterNotes: [],
    diagnostics: [],
    commandChecks: [],
    writeCapabilities: {
      dispatchTaskAssignment: 'unavailable',
      writable: false,
      transport: 'none',
      detail: 'Provider has not reported any write capability yet.',
      strict: false,
      fallbackMode: null,
    },
    lastDispatch: null,
    providerMetadata: {},
  };
}

export function createDiagnostic(
  id: string,
  label: string,
  status: DiagnosticStatus,
  summary: string,
  detail: string | null,
  source: string,
): OpenClawDiagnostic {
  return {
    id,
    label,
    status,
    summary,
    detail,
    source,
    updatedAt: new Date().toISOString(),
  };
}

export function createCommandCheck(
  id: string,
  command: string,
  ok: boolean,
  summary: string,
  durationMs: number | null,
  error: string | null,
): OpenClawCommandCheck {
  return {
    id,
    command,
    ok,
    summary,
    durationMs,
    updatedAt: new Date().toISOString(),
    error,
  };
}

export function createDispatchResponse(
  response: Omit<DispatchTaskAssignmentResponse, 'completedAt'> & { completedAt?: string },
): DispatchTaskAssignmentResponse {
  return {
    ...response,
    completedAt: response.completedAt ?? new Date().toISOString(),
  };
}

export function presenceStateFromAge(ageMs: number, freshMs: number, idleMs: number): PresenceState {
  if (ageMs <= freshMs / 3) {
    return 'busy';
  }

  if (ageMs <= freshMs) {
    return 'present';
  }

  if (ageMs <= idleMs) {
    return 'idle';
  }

  return 'missing';
}
