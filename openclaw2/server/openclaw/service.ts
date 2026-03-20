import type {
  DispatchTaskAssignmentRequest,
  DispatchTaskAssignmentResponse,
  OpenClawStatus,
  OperationsState,
} from '../../shared/types';
import type { OpenClawConfig } from '../config';
import type { OpenClawProvider } from './provider';
import { MockOpenClawProvider } from './providers/mock';
import { ProbeOpenClawProvider } from './providers/probe';
import { LiveOpenClawProvider } from './providers/live';

export class OpenClawService {
  private readonly mockProvider: OpenClawProvider;
  private readonly probeProvider: ProbeOpenClawProvider;
  private readonly liveProvider: OpenClawProvider;
  private lastStatus: OpenClawStatus | null = null;
  private lastSyncedAt = 0;

  constructor(private readonly config: OpenClawConfig) {
    this.mockProvider = new MockOpenClawProvider();
    this.probeProvider = new ProbeOpenClawProvider();
    this.liveProvider = new LiveOpenClawProvider(this.probeProvider);
  }

  getConfig() {
    return this.config;
  }

  async refresh(state: OperationsState, force = false) {
    const now = new Date().toISOString();

    if (
      !force &&
      this.lastStatus &&
      this.config.mode !== 'mock' &&
      Date.now() - this.lastSyncedAt < this.config.syncIntervalMs
    ) {
      return structuredClone(this.lastStatus);
    }

    let status = await this.providerFor(this.config.mode).read({
      config: this.config,
      state,
      now,
    });

    if (
      this.config.mode === 'live' &&
      !this.config.liveStrict &&
      (status.syncState === 'error' || status.gateway.connection === 'disconnected')
    ) {
      const fallback = await this.providerFor(this.config.fallbackMode).read({
        config: this.config,
        state,
        now,
      });
      fallback.requestedMode = 'live';
      fallback.isFallback = true;
      fallback.fallbackMode = fallback.activeMode;
      fallback.lastError = status.lastError ?? fallback.lastError;
      fallback.adapterNotes = [
        ...fallback.adapterNotes,
        `Live mode fell back to ${fallback.activeMode} because the live bridge was not fully usable.`,
      ];
      status = fallback;
    } else {
      status.requestedMode = this.config.mode;
    }

    this.lastStatus = structuredClone(status);
    this.lastSyncedAt = Date.now();
    return status;
  }

  async reprobe(state: OperationsState) {
    return this.refresh(state, true);
  }

  async dispatchTaskAssignment(state: OperationsState, request: DispatchTaskAssignmentRequest) {
    const now = new Date().toISOString();
    let response = await this.providerFor(this.config.mode).dispatchTaskAssignment(
      {
        config: this.config,
        state,
        now,
      },
      request,
    );

    if (this.shouldFallbackDispatch(response)) {
      const fallbackResponse = await this.providerFor(this.config.fallbackMode).dispatchTaskAssignment(
        {
          config: this.config,
          state,
          now,
        },
        request,
      );

      response = {
        ...fallbackResponse,
        requestedMode: 'live',
        activeMode: fallbackResponse.activeMode,
        fallbackMode: fallbackResponse.activeMode,
        isFallback: true,
        metadata: {
          ...fallbackResponse.metadata,
          liveReason: response.reason,
        },
      };
    }

    return response;
  }

  private providerFor(mode: OpenClawConfig['mode']) {
    if (mode === 'mock') {
      return this.mockProvider;
    }

    if (mode === 'live') {
      return this.liveProvider;
    }

    return this.probeProvider;
  }

  private shouldFallbackDispatch(response: DispatchTaskAssignmentResponse) {
    if (this.config.mode !== 'live' || this.config.liveStrict) {
      return false;
    }

    return ['failed', 'timeout', 'unavailable', 'unsupported'].includes(response.outcome);
  }
}
