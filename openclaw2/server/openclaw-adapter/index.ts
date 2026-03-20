/**
 * OpenClaw Adapter — Phase 7A
 *
 * Periodic polling loop that:
 * 1. Publishes eligible control-plane tasks as work items via file transport
 * 2. Ingests OpenClaw-side worker events and forwards them to the engine
 *
 * Disabled by default (OPENCLAW_ADAPTER_ENABLED=false).
 */

import type { OpenClawAdapterConfig } from '../config';
import type { OperationsEngine } from '../runtime/engine';
import type { OpenClawAdapterState } from './types';
import { OpenClawAdapterService } from './service';
import { FileTransport } from './transport-file';

export class OpenClawAdapter {
  private service: OpenClawAdapterService;
  private transport: FileTransport;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly engine: OperationsEngine,
    private readonly config: OpenClawAdapterConfig,
  ) {
    this.service = new OpenClawAdapterService(engine, config.maxAuditTrailEntries);
    this.transport = new FileTransport(config.queueDir);
  }

  async start(): Promise<void> {
    if (!this.config.enabled) {
      console.log('[openclaw-adapter] Disabled (OPENCLAW_ADAPTER_ENABLED=false).');
      return;
    }

    console.log(`[openclaw-adapter] Starting with mode=${this.config.mode}, queueDir=${this.config.queueDir}, pollInterval=${this.config.pollIntervalMs}ms`);
    await this.transport.init();

    // Run initial tick
    await this.tick();

    this.timer = setInterval(() => void this.safeTick(), this.config.pollIntervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Expose adapter state for API/UI */
  getState(): OpenClawAdapterState {
    if (!this.config.enabled) {
      return {
        enabled: false,
        mode: this.config.mode,
        queueDir: null,
        lastPollAt: null,
        publishedWorkItems: [],
        workerMappings: [],
        auditTrail: [],
      };
    }
    return this.service.getState(this.config.mode, this.config.queueDir);
  }

  /** Get the service for direct programmatic access (used in smoke tests) */
  getService(): OpenClawAdapterService {
    return this.service;
  }

  /** Run a single adapter tick — publish work items and ingest events */
  async tick(): Promise<void> {
    // 1. Publish new claimable work items
    const newItems = this.service.scanForPublishableWork();
    for (const item of newItems) {
      await this.transport.publishWorkItem(item);
      this.service.recordAudit('openclaw_work_item_published', null, item.taskId, item.workItemId,
        `Published work item "${item.title}" (${item.workItemId}).`);
    }

    // 2. Ingest worker events
    const events = await this.transport.ingestEvents();
    for (const event of events) {
      await this.service.processWorkerEvent(event);
    }

    this.service.updateLastPollAt();
  }

  private async safeTick(): Promise<void> {
    try {
      await this.tick();
    } catch (error) {
      console.error('[openclaw-adapter] Tick error:', error instanceof Error ? error.message : error);
    }
  }

  /** Get the file transport (for smoke test simulators) */
  getTransport(): FileTransport {
    return this.transport;
  }
}

export { OpenClawAdapterService } from './service';
export type { OpenClawAdapterState } from './types';
