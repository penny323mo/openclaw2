import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { DispatchTaskAssignmentRequest, OperationsState } from '../shared/types';
import { loadAppConfig } from '../server/config';
import { OpenClawService } from '../server/openclaw/service';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const reportsDir = path.join(rootDir, 'output', 'reports');

async function main() {
  const report = {
    runAt: new Date().toISOString(),
    checks: [] as Array<{ name: string; result: string; detail: string }>,
  };

  const overriddenStatePath = path.join(os.tmpdir(), 'openclaw-phase2-config-test.json');
  const config = withEnv(
    {
      OPENCLAW_MODE: 'live',
      OPENCLAW_FALLBACK_MODE: 'mock',
      OPENCLAW_STATE_PATH: overriddenStatePath,
    },
    () => loadAppConfig(rootDir),
  );

  assert.equal(config.openClaw.mode, 'live');
  assert.equal(config.openClaw.fallbackMode, 'mock');
  assert.equal(config.statePath, overriddenStatePath);
  report.checks.push({
    name: 'config-overrides',
    result: 'ok',
    detail: 'Config accepted live mode, mock fallback, and OPENCLAW_STATE_PATH override.',
  });

  const fixture = createFixtureState(config.statePath);
  const fallbackService = new OpenClawService({
    ...config.openClaw,
    cliBin: 'definitely-missing-openclaw',
    cliTimeoutMs: 250,
    healthUrl: 'http://127.0.0.1:9/',
    agentRoot: path.join(os.tmpdir(), 'openclaw-missing-agent-root'),
    liveStrict: false,
  });
  const fallbackStatus = await fallbackService.refresh(fixture, true);

  assert.equal(fallbackStatus.requestedMode, 'live');
  assert.equal(fallbackStatus.activeMode, 'mock');
  assert.equal(fallbackStatus.isFallback, true);
  assert.equal(fallbackStatus.fallbackMode, 'mock');
  report.checks.push({
    name: 'live-fallback',
    result: 'ok',
    detail: `Live mode fell back to ${fallbackStatus.activeMode} with connection ${fallbackStatus.gateway.connection}.`,
  });

  const probeService = new OpenClawService({
    ...config.openClaw,
    mode: 'probe',
    cliBin: 'definitely-missing-openclaw',
    cliTimeoutMs: 250,
    healthUrl: 'http://127.0.0.1:9/',
    agentRoot: path.join(os.tmpdir(), 'openclaw-missing-agent-root'),
  });
  const probeDispatch = await probeService.dispatchTaskAssignment(fixture, createDispatchRequest());
  assert.equal(probeDispatch.outcome, 'unsupported');
  assert.equal(probeDispatch.activeMode, 'probe');
  report.checks.push({
    name: 'probe-write-denied',
    result: 'ok',
    detail: `Probe mode denied writes gracefully with outcome ${probeDispatch.outcome}.`,
  });

  const fallbackDispatch = await fallbackService.dispatchTaskAssignment(fixture, createDispatchRequest());
  assert.equal(fallbackDispatch.requestedMode, 'live');
  assert.equal(fallbackDispatch.activeMode, 'mock');
  assert.equal(fallbackDispatch.isFallback, true);
  assert.equal(fallbackDispatch.outcome, 'delivered');
  report.checks.push({
    name: 'live-dispatch-fallback',
    result: 'ok',
    detail: `Live write dispatch fell back to ${fallbackDispatch.activeMode} and returned ${fallbackDispatch.outcome}.`,
  });

  const strictService = new OpenClawService({
    ...config.openClaw,
    cliBin: 'definitely-missing-openclaw',
    cliTimeoutMs: 250,
    healthUrl: 'http://127.0.0.1:9/',
    agentRoot: path.join(os.tmpdir(), 'openclaw-missing-agent-root'),
    liveStrict: true,
  });
  const strictStatus = await strictService.refresh(fixture, true);

  assert.equal(strictStatus.requestedMode, 'live');
  assert.equal(strictStatus.activeMode, 'live');
  assert.equal(strictStatus.isFallback, false);
  assert.ok(strictStatus.syncState === 'error' || strictStatus.gateway.connection === 'disconnected');
  const strictDispatch = await strictService.dispatchTaskAssignment(fixture, createDispatchRequest());
  assert.equal(strictDispatch.activeMode, 'live');
  assert.equal(strictDispatch.isFallback, false);
  assert.equal(strictDispatch.outcome, 'unavailable');
  report.checks.push({
    name: 'live-strict',
    result: 'ok',
    detail: `Strict live mode stayed in ${strictStatus.activeMode} with ${strictStatus.gateway.connection} connection state.`,
  });
  report.checks.push({
    name: 'live-dispatch-strict',
    result: 'ok',
    detail: `Strict live dispatch failed closed with outcome ${strictDispatch.outcome}.`,
  });

  await mkdir(reportsDir, { recursive: true });
  await writeFile(
    path.join(reportsDir, 'integration-summary.json'),
    `${JSON.stringify(
      {
        ...report,
        status: {
          fallback: summarizeStatus(fallbackStatus),
          strict: summarizeStatus(strictStatus),
        },
        dispatch: {
          probe: summarizeDispatch(probeDispatch),
          fallback: summarizeDispatch(fallbackDispatch),
          strict: summarizeDispatch(strictDispatch),
        },
      },
      null,
      2,
    )}\n`,
    'utf8',
  );

  console.log('Integration smoke passed');
}

function withEnv<T>(overrides: Record<string, string>, work: () => T): T {
  const previous = new Map<string, string | undefined>();

  for (const [key, value] of Object.entries(overrides)) {
    previous.set(key, process.env[key]);
    process.env[key] = value;
  }

  try {
    return work();
  } finally {
    for (const [key, value] of previous.entries()) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}

function summarizeStatus(status: Awaited<ReturnType<OpenClawService['refresh']>>) {
  return {
    requestedMode: status.requestedMode,
    activeMode: status.activeMode,
    fallbackMode: status.fallbackMode,
    isFallback: status.isFallback,
    syncState: status.syncState,
    connection: status.gateway.connection,
    lastError: status.lastError,
  };
}

function summarizeDispatch(dispatch: Awaited<ReturnType<OpenClawService['dispatchTaskAssignment']>>) {
  return {
    requestedMode: dispatch.requestedMode,
    activeMode: dispatch.activeMode,
    fallbackMode: dispatch.fallbackMode,
    isFallback: dispatch.isFallback,
    outcome: dispatch.outcome,
    transport: dispatch.transport,
    reason: dispatch.reason,
  };
}

function createDispatchRequest(): DispatchTaskAssignmentRequest {
  return {
    taskId: 'task-dispatch-01',
    taskTitle: 'Integration smoke dispatch',
    taskPriority: 'P1',
    requestedRole: 'builder',
    assignedAgentId: 'agent-build-01',
    assignedAgentName: 'Forge Worker 01',
    providerAgentKey: 'coder',
    requestedAt: new Date().toISOString(),
    attempt: 1,
    metadata: {
      suite: 'integration-smoke',
    },
  };
}

function createFixtureState(persistencePath: string): OperationsState {
  const now = new Date().toISOString();

  return {
    workspace: {
      id: 'workspace-smoke',
      name: 'OpenClaw Smoke Workspace',
      mission: 'Verify provider selection and fallback behavior.',
      operatingStatus: 'Testing',
      health: 'healthy',
      activeObjective: 'Validation',
      warnings: [],
      incidents: [],
    },
    tasks: [],
    results: [],
    agents: [
      {
        id: 'agent-build-01',
        name: 'Forge Worker 01',
        role: 'builder',
        status: 'idle',
        providerAgentKey: 'coder',
        currentTaskId: null,
        lastHeartbeatAt: now,
        uptimeStartedAt: now,
        selfClaimEnabled: true,
        capacity: 1,
        availabilityNote: 'Validation fixture agent.',
        runtimeAvailability: 'available',
        availabilityReason: null,
        routingEligible: true,
        presenceState: 'idle',
        lastPresenceAt: now,
        adapterSessionId: 'session-agent-build-01',
        recentTaskIds: [],
        stats: {
          completed: 0,
          approved: 0,
          rejected: 0,
          revisionsRequested: 0,
          failed: 0,
        },
      },
    ],
    forum: {
      threads: [],
      comments: [],
      proposals: [],
      consultations: [],
    },
    routingHints: [],
    events: [],
    schedulerJobs: [],
    agentLoop: {
      enabled: false,
      lastTickAt: null,
      profiles: [],
      actions: [],
      validationReports: [],
    },
    executionBridge: {
      enabled: false,
      lastTickAt: null,
      workers: [],
      auditTrail: [],
    },
    openClaw: {
      requestedMode: 'mock',
      adapterMode: 'mock',
      activeMode: 'mock',
      fallbackMode: null,
      isFallback: false,
      syncState: 'idle',
      lastSyncAt: now,
      lastSuccessfulSyncAt: now,
      lastSyncDurationMs: 0,
      lastError: null,
      gateway: {
        status: 'healthy',
        connection: 'connected',
        latencyMs: 0,
        lastCheckedAt: now,
        lastSuccessfulCheckAt: now,
        adapterVersion: 'fixture',
        probeUrl: null,
        detail: 'Fixture state',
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
        dispatchTaskAssignment: 'available',
        writable: true,
        transport: 'mock-loopback',
        detail: 'Fixture write capability',
        strict: false,
        fallbackMode: null,
      },
      lastDispatch: null,
      providerMetadata: {},
    },
    runtimeDebug: {
      persistencePath,
      queueOrder: [],
      claimAttempts: 0,
      claimConflictsPrevented: 0,
      recoveredTaskIds: [],
      lastDispatcherTickAt: null,
      lastExecutionTickAt: null,
      lastSchedulerTickAt: null,
      lastReviewIntakeAt: null,
      lastOpenClawSyncAt: null,
      lastOpenClawRequestedMode: null,
      lastOpenClawActiveMode: null,
      lastOpenClawFallbackAt: null,
      lastPersistedAt: null,
    },
    lastUpdatedAt: now,
  };
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
