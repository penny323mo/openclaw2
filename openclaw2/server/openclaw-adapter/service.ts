/**
 * OpenClaw Adapter Service — Phase 7A
 *
 * Translates control-plane tasks into adapter work items and maps
 * OpenClaw-side worker events back into execution bridge protocol calls.
 * All engine mutations go through existing public methods.
 */

import { randomUUID } from 'node:crypto';

import type { TaskRecord } from '../../shared/types';
import type { OperationsEngine } from '../runtime/engine';
import type {
  AdapterAuditEntry,
  OpenClawAdapterAuditType,
  OpenClawAdapterState,
  OpenClawWorkItem,
  OpenClawWorkerMapping,
  WorkerEvent,
} from './types';
import { DEFAULT_WORKER_MAPPINGS } from './types';

const MAX_AUDIT_ENTRIES = 200;

export class OpenClawAdapterService {
  private publishedWorkItems: Map<string, OpenClawWorkItem> = new Map();
  private registeredWorkerIds: Map<string, string> = new Map(); // openclawWorkerId → execution bridge workerId
  private workItemToTaskId: Map<string, string> = new Map(); // workItemId → taskId
  private auditTrail: AdapterAuditEntry[] = [];
  private lastPollAt: string | null = null;
  private maxAuditEntries: number;
  private workerMappings: OpenClawWorkerMapping[];

  constructor(
    private readonly engine: OperationsEngine,
    maxAuditEntries = MAX_AUDIT_ENTRIES,
    workerMappings?: OpenClawWorkerMapping[],
  ) {
    this.maxAuditEntries = maxAuditEntries;
    this.workerMappings = workerMappings ?? [...DEFAULT_WORKER_MAPPINGS];
  }

  /** Scan control-plane tasks and return newly publishable work items */
  scanForPublishableWork(): OpenClawWorkItem[] {
    const snapshot = this.engine.getSnapshot();
    const newItems: OpenClawWorkItem[] = [];

    for (const task of snapshot.tasks) {
      if (task.status !== 'queued') continue;
      if (this.publishedWorkItems.has(task.id)) continue;
      // Only publish tasks that haven't been claimed by the execution bridge yet
      if (task.executionOrigin === 'execution_plane') continue;

      const workItem = this.taskToWorkItem(task);
      this.publishedWorkItems.set(task.id, workItem);
      this.workItemToTaskId.set(workItem.workItemId, task.id);
      newItems.push(workItem);
    }

    return newItems;
  }

  /** Process a worker event by forwarding to execution bridge engine methods */
  async processWorkerEvent(event: WorkerEvent): Promise<boolean> {
    try {
      switch (event.type) {
        case 'claim':
          return await this.handleClaim(event.workerId, event.workItemId);
        case 'start':
          return await this.handleStart(event.workerId, event.workItemId);
        case 'heartbeat':
          return await this.handleHeartbeat(event.workerId);
        case 'result':
          return await this.handleResult(event.workerId, event.workItemId, event.summary, event.artifacts);
        case 'validation':
          return await this.handleValidation(event.workerId, event.workItemId, event.summary, event.issuesFound, event.confidenceScore);
        default:
          return false;
      }
    } catch (error) {
      this.recordAudit('openclaw_adapter_ingest_error', event.workerId, null, null,
        `Error processing ${event.type} event: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }

  private async handleClaim(openclawWorkerId: string, workItemId: string): Promise<boolean> {
    const taskId = this.workItemToTaskId.get(workItemId);
    if (!taskId) {
      this.recordAudit('openclaw_adapter_ingest_error', openclawWorkerId, null, workItemId,
        `Unknown work item ${workItemId}`);
      return false;
    }

    // Ensure the worker is registered in the execution bridge
    const bridgeWorkerId = await this.ensureWorkerRegistered(openclawWorkerId);
    if (!bridgeWorkerId) return false;

    const result = await this.engine.workerClaimTask({ workerId: bridgeWorkerId, taskId });
    if (result.success) {
      const item = this.publishedWorkItems.get(taskId);
      if (item) {
        item.status = 'claimed';
        item.claimedByWorkerId = openclawWorkerId;
        item.claimedAt = new Date().toISOString();
      }
      this.recordAudit('openclaw_worker_claim_received', openclawWorkerId, taskId, workItemId,
        `Worker "${openclawWorkerId}" claimed work item ${workItemId} (task ${taskId}).`);
      return true;
    }

    this.recordAudit('openclaw_adapter_ingest_error', openclawWorkerId, taskId, workItemId,
      `Claim failed: ${result.reason}`);
    return false;
  }

  private async handleStart(openclawWorkerId: string, workItemId: string): Promise<boolean> {
    const taskId = this.workItemToTaskId.get(workItemId);
    if (!taskId) return false;

    const bridgeWorkerId = this.registeredWorkerIds.get(openclawWorkerId);
    if (!bridgeWorkerId) return false;

    const ok = await this.engine.workerAckExecution({ workerId: bridgeWorkerId, taskId });
    if (ok) {
      const item = this.publishedWorkItems.get(taskId);
      if (item) {
        item.status = 'started';
        item.startedAt = new Date().toISOString();
      }
      this.recordAudit('openclaw_worker_started', openclawWorkerId, taskId, workItemId,
        `Worker "${openclawWorkerId}" started execution on ${workItemId}.`);
    }
    return ok;
  }

  private async handleHeartbeat(openclawWorkerId: string): Promise<boolean> {
    const bridgeWorkerId = this.registeredWorkerIds.get(openclawWorkerId);
    if (!bridgeWorkerId) return false;

    const ok = await this.engine.workerHeartbeat({ workerId: bridgeWorkerId });
    if (ok) {
      this.recordAudit('openclaw_worker_heartbeat', openclawWorkerId, null, null,
        `Heartbeat from "${openclawWorkerId}".`);
    }
    return ok;
  }

  private async handleResult(
    openclawWorkerId: string,
    workItemId: string,
    summary: string,
    artifacts: string[],
  ): Promise<boolean> {
    const taskId = this.workItemToTaskId.get(workItemId);
    if (!taskId) return false;

    const bridgeWorkerId = this.registeredWorkerIds.get(openclawWorkerId);
    if (!bridgeWorkerId) return false;

    const result = await this.engine.submitExecutionResult({
      workerId: bridgeWorkerId,
      taskId,
      summary,
      artifacts,
    });
    if (result) {
      const item = this.publishedWorkItems.get(taskId);
      if (item) {
        item.status = 'completed';
        item.completedAt = new Date().toISOString();
      }
      this.recordAudit('openclaw_worker_result_received', openclawWorkerId, taskId, workItemId,
        `Worker "${openclawWorkerId}" submitted result for ${workItemId}.`);
      return true;
    }
    return false;
  }

  private async handleValidation(
    openclawWorkerId: string,
    workItemId: string,
    summary: string,
    issuesFound: string[],
    confidenceScore: number,
  ): Promise<boolean> {
    const taskId = this.workItemToTaskId.get(workItemId);
    if (!taskId) return false;

    const bridgeWorkerId = this.registeredWorkerIds.get(openclawWorkerId);
    if (!bridgeWorkerId) return false;

    const ok = await this.engine.submitExecutionValidation({
      workerId: bridgeWorkerId,
      taskId,
      summary,
      issuesFound,
      confidenceScore,
    });
    if (ok) {
      this.recordAudit('openclaw_worker_validation_received', openclawWorkerId, taskId, workItemId,
        `Validation by "${openclawWorkerId}" with confidence ${confidenceScore}.`);
    }
    return ok;
  }

  /** Ensure an OpenClaw worker is registered in the execution bridge */
  private async ensureWorkerRegistered(openclawWorkerId: string): Promise<string | null> {
    const existing = this.registeredWorkerIds.get(openclawWorkerId);
    if (existing) return existing;

    const mapping = this.workerMappings.find((m) => m.openclawWorkerId === openclawWorkerId);
    if (!mapping) {
      this.recordAudit('openclaw_adapter_ingest_error', openclawWorkerId, null, null,
        `No worker mapping found for "${openclawWorkerId}".`);
      return null;
    }

    const worker = await this.engine.registerWorker({
      displayName: mapping.displayName,
      workerType: mapping.workerType,
      capabilities: mapping.capabilities,
      mappedAgentId: mapping.mappedAgentId,
      notes: `OpenClaw adapter worker: ${openclawWorkerId}`,
    });

    this.registeredWorkerIds.set(openclawWorkerId, worker.id);
    return worker.id;
  }

  /** Convert a control-plane TaskRecord to an adapter WorkItem */
  private taskToWorkItem(task: TaskRecord): OpenClawWorkItem {
    return {
      workItemId: `wi-${randomUUID().slice(0, 8)}`,
      taskId: task.id,
      title: task.title,
      summary: task.description,
      priority: task.priority,
      requiredRole: task.requestedRole,
      requiredCapabilities: task.tags,
      source: task.taskSource,
      createdAt: task.createdAt,
      status: 'queued',
      claimedByWorkerId: null,
      claimedAt: null,
      startedAt: null,
      completedAt: null,
    };
  }

  /** Record adapter audit entry with bounded trail */
  recordAudit(
    eventType: OpenClawAdapterAuditType,
    workerId: string | null,
    taskId: string | null,
    workItemId: string | null,
    detail: string,
  ): void {
    this.auditTrail.push({
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      eventType,
      workerId,
      taskId,
      workItemId,
      detail,
    });
    // Bounded trail — trim to 75%
    if (this.auditTrail.length > this.maxAuditEntries) {
      const keepCount = Math.floor(this.maxAuditEntries * 0.75);
      this.auditTrail = this.auditTrail.slice(-keepCount);
    }
  }

  updateLastPollAt(): void {
    this.lastPollAt = new Date().toISOString();
  }

  /** Get adapter state for UI/API consumption */
  getState(mode: string, queueDir: string | null): OpenClawAdapterState {
    return {
      enabled: true,
      mode,
      queueDir,
      lastPollAt: this.lastPollAt,
      publishedWorkItems: Array.from(this.publishedWorkItems.values()),
      workerMappings: this.workerMappings,
      auditTrail: this.auditTrail,
    };
  }

  /** Get the bridge worker ID for an openclaw worker ID */
  getBridgeWorkerId(openclawWorkerId: string): string | undefined {
    return this.registeredWorkerIds.get(openclawWorkerId);
  }
}
