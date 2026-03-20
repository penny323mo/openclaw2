import type { DispatchTaskAssignmentResponse } from '../../../shared/types';
import type { OpenClawProvider, OpenClawProviderContext } from '../provider';
import { createBaseStatus, createDiagnostic, createDispatchResponse } from '../helpers';

export class MockOpenClawProvider implements OpenClawProvider {
  readonly mode = 'mock';

  async read(context: OpenClawProviderContext) {
    const status = createBaseStatus('mock', 'mock', context.now, 'mock-adapter-v2');
    const blockedCount = context.state.tasks.filter((task) => task.status === 'blocked').length;
    const failedCount = context.state.tasks.filter((task) => task.status === 'failed').length;
    const queueCount = context.state.tasks.filter((task) =>
      ['queued', 'claimed', 'executing', 'submitted', 'review'].includes(task.status),
    ).length;
    const recentErrors = context.state.events
      .filter((event) => event.level === 'error')
      .slice(-4)
      .map((event) => event.message);
    const latencyMs = 22 + queueCount * 4 + blockedCount * 12 + failedCount * 18;
    const gatewayStatus =
      latencyMs > 120 || failedCount > 0 ? 'critical' : latencyMs > 70 || blockedCount > 0 ? 'degraded' : 'healthy';

    status.syncState = gatewayStatus === 'healthy' ? 'ok' : 'degraded';
    status.lastSuccessfulSyncAt = context.now;
    status.lastSyncDurationMs = 0;
    status.gateway = {
      status: gatewayStatus,
      connection:
        gatewayStatus === 'healthy' ? 'connected' : gatewayStatus === 'degraded' ? 'degraded' : 'disconnected',
      latencyMs,
      lastCheckedAt: context.now,
      lastSuccessfulCheckAt: context.now,
      adapterVersion: 'mock-adapter-v2',
      probeUrl: null,
      detail: 'Synthetic gateway state derived from local runtime metrics.',
    };
    status.presence = context.state.agents.map((agent) => ({
      agentId: agent.providerAgentKey,
      agentName: agent.name,
      sessionId: agent.adapterSessionId,
      state: agent.status === 'idle' ? 'idle' : agent.status === 'offline' ? 'missing' : 'busy',
      lastSeenAt: agent.lastHeartbeatAt,
      source: 'runtime',
      mappedRuntimeAgentId: agent.id,
      detail: 'Mock provider mirrors local runtime heartbeat and assignment state.',
    }));
    status.recentErrors = recentErrors;
    status.recentEvents = context.state.events.slice(-5).map((event) => `${event.area}: ${event.message}`);
    status.incidents = context.state.tasks
      .filter((task) => task.status === 'blocked' && task.blockedReason)
      .slice(0, 4)
      .map((task) => `Blocked task ${task.title}: ${task.blockedReason}`);
    status.dispatcherLagMs = Math.max(40, queueCount * 35 + blockedCount * 120);
    status.adapterNotes = [
      'Mock provider is active.',
      'Runtime health is synthesized from queue pressure, failures, and blocked items.',
    ];
    status.writeCapabilities = {
      dispatchTaskAssignment: 'available',
      writable: true,
      transport: 'mock-loopback',
      detail: `Mock dispatch scenario "${context.config.mockDispatchScenario}" is active.`,
      strict: context.config.liveStrict,
      fallbackMode: context.config.fallbackMode,
    };
    status.diagnostics = [
      createDiagnostic(
        'mock-provider',
        'Mock provider',
        gatewayStatus === 'healthy' ? 'ok' : 'warn',
        'Using synthetic OpenClaw signals derived from the local runtime engine.',
        'Switch OPENCLAW_MODE to probe or live for runtime-backed diagnostics.',
        'mock-runtime',
      ),
    ];
    status.providerMetadata = {
      blockedCount,
      failedCount,
      queueCount,
      mockDispatchScenario: context.config.mockDispatchScenario,
    };

    return status;
  }

  async dispatchTaskAssignment(context: OpenClawProviderContext, request: Parameters<OpenClawProvider['dispatchTaskAssignment']>[1]) {
    const scenario = resolveScenario(context.config.mockDispatchScenario, request.attempt);
    const base: Omit<
      DispatchTaskAssignmentResponse,
      'completedAt' | 'outcome' | 'acceptedAt' | 'reason' | 'retryEligible'
    > = {
      requestId: `dispatch-${request.taskId}-${request.attempt}`,
      taskId: request.taskId,
      agentId: request.assignedAgentId,
      transport: 'mock-loopback',
      requestedMode: context.config.mode,
      activeMode: 'mock',
      fallbackMode: null,
      isFallback: false,
      metadata: {
        scenario,
        assignedAgentName: request.assignedAgentName,
        providerAgentKey: request.providerAgentKey,
      },
    };

    if (scenario === 'success') {
      return createDispatchResponse({
        ...base,
        outcome: 'delivered',
        acceptedAt: context.now,
        reason: null,
        retryEligible: false,
      });
    }

    if (scenario === 'reject') {
      return createDispatchResponse({
        ...base,
        outcome: 'rejected',
        acceptedAt: null,
        reason: 'Mock provider rejected the assignment dispatch.',
        retryEligible: false,
      });
    }

    if (scenario === 'timeout') {
      return createDispatchResponse({
        ...base,
        outcome: 'timeout',
        acceptedAt: null,
        reason: `Mock provider simulated a timeout after ${context.config.mockDispatchTimeoutMs} ms.`,
        retryEligible: true,
        metadata: {
          ...base.metadata,
          timeoutMs: context.config.mockDispatchTimeoutMs,
        },
      });
    }

    if (scenario === 'unavailable') {
      return createDispatchResponse({
        ...base,
        outcome: 'unavailable',
        acceptedAt: null,
        reason: 'Mock provider marked the dispatch transport as unavailable.',
        retryEligible: true,
      });
    }

    return createDispatchResponse({
      ...base,
      outcome: 'failed',
      acceptedAt: null,
      reason: 'Mock provider simulated a transport failure.',
      retryEligible: true,
    });
  }
}

function resolveScenario(
  scenario: OpenClawProviderContext['config']['mockDispatchScenario'],
  attempt: number,
) {
  if (scenario !== 'cycle') {
    return scenario;
  }

  return ['success', 'reject', 'timeout', 'failed'][Math.max(0, attempt - 1) % 4] as Exclude<
    OpenClawProviderContext['config']['mockDispatchScenario'],
    'cycle'
  >;
}
