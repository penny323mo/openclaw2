/**
 * OpenClaw Worker Simulator — Phase 7A
 *
 * Simulates an OpenClaw-side worker that reads work items from the
 * file-based queue and writes claim/start/heartbeat/result events back.
 *
 * This is a test-side harness, clearly labeled as simulated.
 * It is NOT a real OpenClaw autonomous runtime.
 */

import type { FileTransport } from './transport-file';
import type { OpenClawWorkItem, WorkerClaimEvent, WorkerHeartbeatEvent, WorkerResultEvent, WorkerStartEvent } from './types';

export class OpenClawWorkerSimulator {
  constructor(
    private readonly transport: FileTransport,
    private readonly workerId: string,
  ) {}

  /** Find a claimable work item from published items */
  async findClaimableWork(): Promise<OpenClawWorkItem | null> {
    const items = await this.transport.listWorkItems();
    return items.find((item) => item.status === 'queued') ?? null;
  }

  /** Write a claim event */
  async claimWorkItem(workItemId: string): Promise<void> {
    const event: WorkerClaimEvent = {
      type: 'claim',
      workerId: this.workerId,
      workItemId,
      timestamp: new Date().toISOString(),
    };
    await this.transport.writeWorkerEvent(event);
  }

  /** Write a start event */
  async startExecution(workItemId: string): Promise<void> {
    const event: WorkerStartEvent = {
      type: 'start',
      workerId: this.workerId,
      workItemId,
      timestamp: new Date().toISOString(),
    };
    await this.transport.writeWorkerEvent(event);
  }

  /** Write a heartbeat event */
  async sendHeartbeat(currentWorkItemId: string | null = null): Promise<void> {
    const event: WorkerHeartbeatEvent = {
      type: 'heartbeat',
      workerId: this.workerId,
      currentWorkItemId,
      timestamp: new Date().toISOString(),
    };
    await this.transport.writeWorkerEvent(event);
  }

  /** Write a result event */
  async submitResult(workItemId: string, summary: string, artifacts: string[] = []): Promise<void> {
    const event: WorkerResultEvent = {
      type: 'result',
      workerId: this.workerId,
      workItemId,
      summary,
      artifacts,
      timestamp: new Date().toISOString(),
    };
    await this.transport.writeWorkerEvent(event);
  }
}
