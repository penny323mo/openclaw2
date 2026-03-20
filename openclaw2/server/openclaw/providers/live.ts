import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { PresenceSignal } from '../../../shared/types';
import type { OpenClawProvider, OpenClawProviderContext } from '../provider';
import {
  createBaseStatus,
  createCommandCheck,
  createDiagnostic,
  createDispatchResponse,
  postJson,
  runJsonCommand,
} from '../helpers';
import { ProbeOpenClawProvider } from './probe';

type GatewayStatusPayload = {
  service?: {
    loaded?: boolean;
    runtime?: {
      state?: string;
      pid?: number;
    };
    command?: {
      sourcePath?: string;
    };
  };
  gateway?: {
    port?: number;
    probeUrl?: string;
  };
  rpc?: {
    ok?: boolean;
    url?: string;
  };
  port?: {
    status?: string;
    hints?: string[];
  };
};

type GatewayProbePayload = {
  ok?: boolean;
  durationMs?: number;
  primaryTargetId?: string;
  warnings?: string[];
  targets?: Array<{
    id?: string;
    url?: string;
    connect?: {
      ok?: boolean;
      latencyMs?: number;
      error?: string | null;
    };
    presence?: Array<{
      host?: string;
      mode?: string;
      reason?: string;
      text?: string;
      ts?: number;
    }>;
  }>;
};

type HeartbeatPayload = {
  ok?: boolean;
  lastHeartbeatAt?: string;
};

export class LiveOpenClawProvider implements OpenClawProvider {
  readonly mode = 'live';

  constructor(private readonly probeProvider: ProbeOpenClawProvider) {}

  async read(context: OpenClawProviderContext) {
    const status = createBaseStatus('live', 'live', context.now, 'live-adapter-v1');
    const baseline = await this.probeProvider.read(context);

    const [gatewayStatus, gatewayProbe, gatewayHealth, systemPresence, heartbeatLast] = await Promise.all([
      runJsonCommand<GatewayStatusPayload>(context.config.cliBin, ['gateway', 'status', '--json'], context.config.cliTimeoutMs),
      runJsonCommand<GatewayProbePayload>(context.config.cliBin, ['gateway', 'probe', '--json'], context.config.cliTimeoutMs),
      runJsonCommand<Record<string, unknown>>(context.config.cliBin, ['gateway', 'health', '--json'], context.config.cliTimeoutMs),
      runJsonCommand<Array<Record<string, unknown>>>(context.config.cliBin, ['system', 'presence', '--json'], context.config.cliTimeoutMs),
      runJsonCommand<HeartbeatPayload>(context.config.cliBin, ['system', 'heartbeat', 'last', '--json'], context.config.cliTimeoutMs),
    ]);

    const commandResults = [
      {
        id: 'gateway-status',
        command: `${context.config.cliBin} gateway status --json`,
        result: gatewayStatus,
      },
      {
        id: 'gateway-probe',
        command: `${context.config.cliBin} gateway probe --json`,
        result: gatewayProbe,
      },
      {
        id: 'gateway-health',
        command: `${context.config.cliBin} gateway health --json`,
        result: gatewayHealth,
      },
      {
        id: 'system-presence',
        command: `${context.config.cliBin} system presence --json`,
        result: systemPresence,
      },
      {
        id: 'heartbeat-last',
        command: `${context.config.cliBin} system heartbeat last --json`,
        result: heartbeatLast,
      },
    ];

    status.commandChecks = commandResults.map((entry) =>
      createCommandCheck(
        entry.id,
        entry.command,
        entry.result.result.ok && !entry.result.parseError,
        entry.result.result.ok && !entry.result.parseError ? 'Command returned usable JSON.' : 'Command failed or returned unusable output.',
        entry.result.result.durationMs,
        entry.result.parseError ?? entry.result.result.error,
      ),
    );

    status.diagnostics = [
      createDiagnostic(
        'live-status',
        'Gateway status',
        gatewayStatus.data ? 'ok' : 'error',
        gatewayStatus.data ? 'Gateway status JSON loaded.' : 'Gateway status command failed.',
        gatewayStatus.parseError ?? gatewayStatus.result.error,
        `${context.config.cliBin} gateway status --json`,
      ),
      createDiagnostic(
        'live-probe',
        'Gateway probe',
        gatewayProbe.data?.ok ? 'ok' : gatewayProbe.data ? 'warn' : 'error',
        gatewayProbe.data?.ok ? 'Gateway probe connected successfully.' : 'Gateway probe reported warnings or failed.',
        gatewayProbe.parseError ?? gatewayProbe.result.error,
        `${context.config.cliBin} gateway probe --json`,
      ),
      createDiagnostic(
        'live-presence',
        'Presence command',
        systemPresence.data ? 'ok' : 'warn',
        systemPresence.data ? 'System presence command returned JSON.' : 'System presence command failed; using probe/session fallback.',
        systemPresence.parseError ?? systemPresence.result.error,
        `${context.config.cliBin} system presence --json`,
      ),
      ...baseline.diagnostics,
    ];

    const connectOk =
      Boolean(gatewayProbe.data?.ok) ||
      Boolean(gatewayProbe.data?.targets?.some((target) => target.connect?.ok)) ||
      Boolean(gatewayStatus.data?.rpc?.ok);
    const partialFailures = commandResults.some((entry) => !entry.result.result.ok || entry.result.parseError);
    status.gateway = {
      status: connectOk ? (partialFailures ? 'degraded' : 'healthy') : baseline.gateway.status,
      connection: connectOk ? (partialFailures ? 'degraded' : 'connected') : baseline.gateway.connection,
      latencyMs:
        gatewayProbe.data?.targets?.find((target) => target.connect?.latencyMs)?.connect?.latencyMs ??
        gatewayProbe.result.durationMs,
      lastCheckedAt: context.now,
      lastSuccessfulCheckAt: connectOk ? context.now : baseline.gateway.lastSuccessfulCheckAt,
      adapterVersion: 'live-adapter-v1',
      probeUrl:
        gatewayStatus.data?.rpc?.url ??
        gatewayStatus.data?.gateway?.probeUrl ??
        baseline.gateway.probeUrl,
      detail: gatewayStatus.data
        ? `RPC ${gatewayStatus.data.rpc?.ok ? 'connected' : 'unavailable'}, runtime ${gatewayStatus.data.service?.runtime?.state ?? 'unknown'}.`
        : baseline.gateway.detail,
    };

    status.syncState = connectOk ? (partialFailures ? 'degraded' : 'ok') : baseline.syncState;
    status.lastSuccessfulSyncAt = connectOk ? context.now : baseline.lastSuccessfulSyncAt;
    status.lastSyncDurationMs = Math.max(
      ...commandResults.map((entry) => entry.result.result.durationMs),
      baseline.lastSyncDurationMs ?? 0,
    );
    status.lastError = partialFailures
      ? commandResults.find((entry) => !entry.result.result.ok || entry.result.parseError)?.result.parseError ??
        commandResults.find((entry) => !entry.result.result.ok)?.result.result.error ??
        null
      : null;
    status.recentErrors = commandResults
      .map((entry) => entry.result.parseError ?? entry.result.result.error)
      .filter((entry): entry is string => Boolean(entry))
      .slice(0, 6);
    status.recentEvents = [
      gatewayStatus.data
        ? `Gateway runtime ${gatewayStatus.data.service?.runtime?.state ?? 'unknown'}`
        : 'Gateway status unavailable',
      gatewayProbe.data
        ? `Primary target ${gatewayProbe.data.primaryTargetId ?? 'unknown'}`
        : 'Gateway probe unavailable',
      ...baseline.recentEvents,
    ].slice(0, 6);
    status.incidents = [
      ...new Set([
        ...baseline.incidents,
        ...(gatewayProbe.data?.warnings ?? []),
        ...(connectOk ? [] : ['Live gateway commands could not establish a usable runtime connection.']),
      ]),
    ].slice(0, 6);
    status.adapterNotes = [
      'Live mode uses read-only OpenClaw CLI commands plus probe/session fallback.',
      partialFailures
        ? 'Some live commands failed; normalized diagnostics and fallback data remain available.'
        : 'Live gateway and probe commands responded without normalized errors.',
    ];
    status.writeCapabilities = liveWriteCapabilities(context);
    status.presence = mapPresence(systemPresence.data, gatewayProbe.data, baseline.presence);
    status.providerMetadata = {
      cliBin: context.config.cliBin,
      probeWarnings: gatewayProbe.data?.warnings?.length ?? 0,
      runtimePid: gatewayStatus.data?.service?.runtime?.pid ?? null,
      runtimeState: gatewayStatus.data?.service?.runtime?.state ?? null,
      port: gatewayStatus.data?.gateway?.port ?? null,
      healthFallbackUsed: !gatewayHealth.data,
      liveDispatchUrl: context.config.liveDispatchUrl,
      liveDispatchQueueDir: context.config.liveDispatchQueueDir,
    };

    return status;
  }

  async dispatchTaskAssignment(context: OpenClawProviderContext, request: Parameters<OpenClawProvider['dispatchTaskAssignment']>[1]) {
    const requestId = `dispatch-${request.taskId}-${request.attempt}`;

    if (context.config.liveDispatchUrl) {
      const response = await postJson<Partial<LiveDispatchResponse>>(
        context.config.liveDispatchUrl,
        {
          kind: 'dispatchTaskAssignment',
          request,
        },
        context.config.liveDispatchTimeoutMs,
      );

      if (!response.ok) {
        return createDispatchResponse({
          requestId,
          taskId: request.taskId,
          agentId: request.assignedAgentId,
          outcome: response.error?.includes('AbortError') ? 'timeout' : 'failed',
          transport: 'http',
          requestedMode: context.config.mode,
          activeMode: this.mode,
          fallbackMode: null,
          isFallback: false,
          acceptedAt: null,
          reason: response.error ?? `HTTP ${response.status}`,
          retryEligible: true,
          metadata: {
            dispatchUrl: context.config.liveDispatchUrl,
            status: response.status,
          },
        });
      }

      const outcome = normalizeOutcome(response.data?.outcome);
      return createDispatchResponse({
        requestId,
        taskId: request.taskId,
        agentId: request.assignedAgentId,
        outcome,
        transport: 'http',
        requestedMode: context.config.mode,
        activeMode: this.mode,
        fallbackMode: null,
        isFallback: false,
        acceptedAt: response.data?.acceptedAt ?? (outcome === 'accepted' || outcome === 'delivered' ? context.now : null),
        reason: response.data?.reason ?? null,
        retryEligible: response.data?.retryEligible ?? ['failed', 'timeout', 'unavailable'].includes(outcome),
        metadata: {
          dispatchUrl: context.config.liveDispatchUrl,
          status: response.status,
          ...(response.data?.metadata ?? {}),
        },
      });
    }

    if (context.config.liveDispatchQueueDir) {
      const dispatchDir = context.config.liveDispatchQueueDir;
      const dispatchFile = path.join(dispatchDir, `${requestId}.json`);
      await mkdir(dispatchDir, { recursive: true });
      await writeFile(
        dispatchFile,
        `${JSON.stringify(
          {
            kind: 'dispatchTaskAssignment',
            requestedAt: context.now,
            request,
          },
          null,
          2,
        )}\n`,
        'utf8',
      );

      return createDispatchResponse({
        requestId,
        taskId: request.taskId,
        agentId: request.assignedAgentId,
        outcome: 'accepted',
        transport: 'file-drop',
        requestedMode: context.config.mode,
        activeMode: this.mode,
        fallbackMode: null,
        isFallback: false,
        acceptedAt: context.now,
        reason: null,
        retryEligible: false,
        metadata: {
          dispatchFile,
          queueDir: dispatchDir,
        },
      });
    }

    return createDispatchResponse({
      requestId,
      taskId: request.taskId,
      agentId: request.assignedAgentId,
      outcome: 'unavailable',
      transport: 'none',
      requestedMode: context.config.mode,
      activeMode: this.mode,
      fallbackMode: null,
      isFallback: false,
      acceptedAt: null,
      reason: 'Live mode has no write transport configured. Set OPENCLAW_LIVE_DISPATCH_URL or OPENCLAW_LIVE_DISPATCH_QUEUE_DIR.',
      retryEligible: !context.config.liveStrict,
      metadata: {
        liveDispatchUrl: context.config.liveDispatchUrl,
        liveDispatchQueueDir: context.config.liveDispatchQueueDir,
      },
    });
  }
}

type LiveDispatchResponse = {
  outcome?: string;
  acceptedAt?: string | null;
  reason?: string | null;
  retryEligible?: boolean;
  metadata?: Record<string, string | number | boolean | null>;
};

function mapPresence(
  presencePayload: Array<Record<string, unknown>> | null,
  probePayload: GatewayProbePayload | null,
  fallback: PresenceSignal[],
) {
  const mappedPresence = [...fallback];

  if (Array.isArray(presencePayload) && presencePayload.length > 0) {
    return [
      ...mappedPresence,
      ...presencePayload.map((entry, index) => ({
        agentId: null,
        agentName: String(entry.host ?? entry.instanceId ?? `presence-${index + 1}`),
        sessionId: String(entry.instanceId ?? entry.host ?? `presence-${index + 1}`),
        state: 'present' as const,
        lastSeenAt: typeof entry.ts === 'number' ? new Date(entry.ts).toISOString() : new Date().toISOString(),
        source: 'gateway' as const,
        mappedRuntimeAgentId: null,
        detail: String(entry.text ?? entry.mode ?? 'Gateway presence event'),
      })),
    ];
  }

  const probePresence = probePayload?.targets?.flatMap((target) =>
    (target.presence ?? []).map((entry, index) => ({
      agentId: null,
      agentName: entry.host ?? `gateway-${index + 1}`,
      sessionId: `${target.id ?? 'target'}-${entry.host ?? index}`,
      state: 'present' as const,
      lastSeenAt: entry.ts ? new Date(entry.ts).toISOString() : new Date().toISOString(),
      source: 'gateway' as const,
      mappedRuntimeAgentId: null,
      detail: entry.text ?? `${entry.mode ?? 'gateway'} presence`,
    })),
  );

  if (probePresence && probePresence.length > 0) {
    return [...mappedPresence, ...probePresence];
  }

  return mappedPresence;
}

function liveWriteCapabilities(context: OpenClawProviderContext) {
  if (context.config.liveDispatchUrl) {
    return {
      dispatchTaskAssignment: 'available' as const,
      writable: true,
      transport: 'http',
      detail: `Live dispatch will POST assignment envelopes to ${context.config.liveDispatchUrl}.`,
      strict: context.config.liveStrict,
      fallbackMode: context.config.fallbackMode,
    };
  }

  if (context.config.liveDispatchQueueDir) {
    return {
      dispatchTaskAssignment: 'degraded' as const,
      writable: true,
      transport: 'file-drop',
      detail: `Live dispatch writes assignment envelopes into ${context.config.liveDispatchQueueDir}.`,
      strict: context.config.liveStrict,
      fallbackMode: context.config.fallbackMode,
    };
  }

  return {
    dispatchTaskAssignment: 'unavailable' as const,
    writable: false,
    transport: 'none',
    detail: 'No live write transport configured. Supply OPENCLAW_LIVE_DISPATCH_URL or OPENCLAW_LIVE_DISPATCH_QUEUE_DIR.',
    strict: context.config.liveStrict,
    fallbackMode: context.config.fallbackMode,
  };
}

function normalizeOutcome(value: string | undefined) {
  if (
    value === 'accepted' ||
    value === 'delivered' ||
    value === 'rejected' ||
    value === 'failed' ||
    value === 'timeout' ||
    value === 'unsupported' ||
    value === 'unavailable'
  ) {
    return value;
  }

  return 'delivered';
}
