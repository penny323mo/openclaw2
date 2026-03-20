import type { OpenClawProvider, OpenClawProviderContext } from '../provider';
import {
  createBaseStatus,
  createCommandCheck,
  createDiagnostic,
  createDispatchResponse,
  probeHealthUrl,
  runCommand,
  scanSessionPresence,
} from '../helpers';

export class ProbeOpenClawProvider implements OpenClawProvider {
  readonly mode = 'probe';

  async read(context: OpenClawProviderContext) {
    const status = createBaseStatus('probe', 'probe', context.now, 'probe-adapter-v1');
    const [healthProbe, cliVersion, sessionScan] = await Promise.all([
      probeHealthUrl(context.config.healthUrl, Math.min(context.config.cliTimeoutMs, 3000)),
      runCommand(context.config.cliBin, ['--version'], context.config.cliTimeoutMs),
      scanSessionPresence(context.config, Date.now()),
    ]);

    status.lastSyncDurationMs = Math.max(healthProbe.durationMs, cliVersion.durationMs);
    status.diagnostics.push(
      createDiagnostic(
        'health-url',
        'Health URL',
        healthProbe.ok ? 'ok' : 'error',
        healthProbe.ok ? 'Gateway health endpoint responded successfully.' : 'Gateway health endpoint is unreachable or unhealthy.',
        healthProbe.detail,
        context.config.healthUrl,
      ),
      createDiagnostic(
        'cli-availability',
        'CLI availability',
        cliVersion.ok ? 'ok' : 'warn',
        cliVersion.ok ? 'OpenClaw CLI is available for runtime probing.' : 'OpenClaw CLI is unavailable.',
        cliVersion.error,
        context.config.cliBin,
      ),
      createDiagnostic(
        'config-file',
        'Runtime config file',
        Number(sessionScan.metadata.agentCount ?? 0) > 0 ? 'ok' : 'warn',
        `OpenClaw agent inventory scan found ${Number(sessionScan.metadata.agentCount ?? 0)} agent directories.`,
        context.config.configPath,
        context.config.configPath,
      ),
      ...sessionScan.diagnostics,
    );
    status.commandChecks.push(
      createCommandCheck(
        'cli-version',
        `${context.config.cliBin} --version`,
        cliVersion.ok,
        cliVersion.ok ? 'CLI responded to version check.' : 'CLI version probe failed.',
        cliVersion.durationMs,
        cliVersion.error,
      ),
    );

    status.presence = sessionScan.presence;
    status.gateway = {
      status: healthProbe.ok ? 'healthy' : cliVersion.ok ? 'degraded' : 'critical',
      connection: healthProbe.ok ? 'connected' : cliVersion.ok ? 'degraded' : 'disconnected',
      latencyMs: healthProbe.durationMs,
      lastCheckedAt: context.now,
      lastSuccessfulCheckAt: healthProbe.ok ? context.now : null,
      adapterVersion: 'probe-adapter-v1',
      probeUrl: context.config.healthUrl,
      detail: healthProbe.ok
        ? `Probe endpoint replied with ${healthProbe.summary}.`
        : `Probe endpoint failed with ${healthProbe.summary}.`,
    };
    status.syncState = healthProbe.ok ? 'ok' : cliVersion.ok ? 'degraded' : 'error';
    status.lastSuccessfulSyncAt = healthProbe.ok || cliVersion.ok ? context.now : null;
    status.lastError = healthProbe.ok ? null : healthProbe.detail ?? cliVersion.error;
    status.recentErrors = [healthProbe.ok ? null : healthProbe.detail, cliVersion.ok ? null : cliVersion.error]
      .filter((entry): entry is string => Boolean(entry))
      .slice(0, 4);
    status.recentEvents = [
      `Health probe ${healthProbe.ok ? 'OK' : 'failed'} (${healthProbe.summary})`,
      `Session scan found ${sessionScan.presence.length} agent ledgers`,
    ];
    status.incidents = [
      ...(healthProbe.ok ? [] : [`Gateway health probe failed: ${healthProbe.summary}`]),
      ...sessionScan.incidents,
    ].slice(0, 5);
    status.adapterNotes = [
      'Probe mode uses a real health URL check, CLI availability, and session ledger scanning.',
      healthProbe.ok ? 'Probe path is healthy.' : 'Probe path is degraded; runtime will keep operating with reduced confidence.',
    ];
    status.writeCapabilities = {
      dispatchTaskAssignment: 'read_only',
      writable: false,
      transport: 'probe-read-only',
      detail: 'Probe mode never writes into the runtime bridge; it only reports health and presence.',
      strict: context.config.liveStrict,
      fallbackMode: context.config.fallbackMode,
    };
    status.providerMetadata = {
      healthUrl: context.config.healthUrl,
      agentRoot: context.config.agentRoot,
      agentCount: sessionScan.metadata.agentCount ?? 0,
      cliAvailable: cliVersion.ok,
    };

    return status;
  }

  async dispatchTaskAssignment(context: OpenClawProviderContext, request: Parameters<OpenClawProvider['dispatchTaskAssignment']>[1]) {
    return createDispatchResponse({
      requestId: `dispatch-${request.taskId}-${request.attempt}`,
      taskId: request.taskId,
      agentId: request.assignedAgentId,
      outcome: 'unsupported',
      transport: 'probe-read-only',
      requestedMode: context.config.mode,
      activeMode: this.mode,
      fallbackMode: null,
      isFallback: false,
      acceptedAt: null,
      reason: 'Probe mode is read-only; assignment dispatch is intentionally disabled.',
      retryEligible: false,
      metadata: {
        healthUrl: context.config.healthUrl,
      },
    });
  }
}
