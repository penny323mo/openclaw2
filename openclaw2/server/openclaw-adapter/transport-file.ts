/**
 * File-based queue/mailbox transport for OpenClaw Worker Adapter.
 *
 * Directory layout:
 *   <queueDir>/
 *     work-items/         — adapter publishes available work items here (JSON)
 *     events/             — workers write claim/start/heartbeat/result/validation events here (JSON)
 *     events-processed/   — adapter moves processed events here
 */

import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { OpenClawWorkItem, WorkerEvent } from './types';

export class FileTransport {
  private readonly workItemsDir: string;
  private readonly eventsDir: string;
  private readonly processedDir: string;

  constructor(private readonly queueDir: string) {
    this.workItemsDir = path.join(queueDir, 'work-items');
    this.eventsDir = path.join(queueDir, 'events');
    this.processedDir = path.join(queueDir, 'events-processed');
  }

  /** Ensure queue directories exist */
  async init(): Promise<void> {
    await mkdir(this.workItemsDir, { recursive: true });
    await mkdir(this.eventsDir, { recursive: true });
    await mkdir(this.processedDir, { recursive: true });
  }

  /** Publish a work item for OpenClaw-side workers to see */
  async publishWorkItem(item: OpenClawWorkItem): Promise<void> {
    const filename = `${item.workItemId}.json`;
    await writeFile(
      path.join(this.workItemsDir, filename),
      JSON.stringify(item, null, 2),
    );
  }

  /** Remove a published work item (e.g. after claim or completion) */
  async removeWorkItem(workItemId: string): Promise<void> {
    const filename = `${workItemId}.json`;
    const filePath = path.join(this.workItemsDir, filename);
    try {
      await rename(filePath, path.join(this.processedDir, `workitem-${filename}`));
    } catch {
      // File may not exist — tolerate
    }
  }

  /** Read all currently published work items */
  async listWorkItems(): Promise<OpenClawWorkItem[]> {
    try {
      const files = await readdir(this.workItemsDir);
      const items: OpenClawWorkItem[] = [];
      for (const file of files) {
        if (!file.endsWith('.json')) continue;
        try {
          const content = await readFile(path.join(this.workItemsDir, file), 'utf-8');
          items.push(JSON.parse(content) as OpenClawWorkItem);
        } catch {
          // Skip malformed files
        }
      }
      return items;
    } catch {
      return [];
    }
  }

  /** Ingest all pending worker events from the events directory */
  async ingestEvents(): Promise<WorkerEvent[]> {
    try {
      const files = await readdir(this.eventsDir);
      const events: WorkerEvent[] = [];
      for (const file of files.sort()) {
        if (!file.endsWith('.json')) continue;
        const filePath = path.join(this.eventsDir, file);
        try {
          const content = await readFile(filePath, 'utf-8');
          const event = JSON.parse(content) as WorkerEvent;
          events.push(event);
          // Move to processed
          await rename(filePath, path.join(this.processedDir, file));
        } catch {
          // Move malformed files to processed to prevent reprocessing
          try {
            await rename(filePath, path.join(this.processedDir, `error-${file}`));
          } catch {
            // tolerate
          }
        }
      }
      return events;
    } catch {
      return [];
    }
  }

  /** Write a worker event to the events directory (used by simulator) */
  async writeWorkerEvent(event: WorkerEvent): Promise<void> {
    const filename = `${Date.now()}-${event.type}-${event.workerId}.json`;
    await writeFile(
      path.join(this.eventsDir, filename),
      JSON.stringify(event, null, 2),
    );
  }

  getQueueDir(): string {
    return this.queueDir;
  }
}
