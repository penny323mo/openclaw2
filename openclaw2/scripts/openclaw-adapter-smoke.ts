/**
 * OpenClaw Adapter Smoke Test — Phase 7A
 *
 * Validates the full adapter flow:
 * 1. Task creation → adapter publishes work item
 * 2. Simulated OpenClaw worker claims via file transport
 * 3. Worker sends start/heartbeat/result events
 * 4. Task moves into review flow
 * 5. Adapter audit trail contains expected events
 * 6. Worker source/origin labels are preserved
 * 7. i18n key parity
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { OperationsSnapshot, OpenClawAdapterSnapshot } from '../shared/types';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const reportsDir = path.join(rootDir, 'output', 'reports');
const smokePort = Number(process.env.OPENCLAW_ADAPTER_SMOKE_PORT ?? 4370);
const baseUrl = `http://127.0.0.1:${smokePort}`;

async function main() {
  const report: Record<string, unknown> = {
    runAt: new Date().toISOString(),
    baseUrl,
    steps: [],
  };
  let tempDir: string | null = null;
  let queueDir: string | null = null;
  let serverProcess: ReturnType<typeof startServer> | null = null;

  try {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'openclaw-adapter-smoke-'));
    queueDir = path.join(tempDir, 'openclaw-queue');
    serverProcess = startServer(tempDir, queueDir);
    await waitForServer();

    // Step 1: Verify adapter is enabled
    const adapterState = await getAdapterState();
    assert.equal(adapterState.enabled, true, 'Adapter must be enabled');
    assert.equal(adapterState.mode, 'file', 'Adapter mode must be file');
    pushStep(report, 'adapter-enabled', 'ok', 'Adapter is enabled with file transport.');

    // Step 2: Verify worker mappings are populated
    assert.ok(adapterState.workerMappings.length >= 5, 'At least 5 worker mappings');
    pushStep(report, 'worker-mappings', 'ok', `${adapterState.workerMappings.length} worker mappings configured.`);

    // Step 3: Create a task that will be published as work item
    // Use requestedRole 'reviewer' — no seed agent has selfClaimEnabled for this role,
    // so the dispatcher won't auto-claim before the adapter can process the file event.
    const task = await post('/api/tasks', {
      title: 'OpenClaw adapter smoke task',
      description: 'Task for OpenClaw adapter worker to claim.',
      mode: 'self_claimable',
      requestedRole: 'reviewer',
      source: 'human',
    });
    assert.ok(task.id, 'Task must have an id');
    assert.equal(task.status, 'queued');
    pushStep(report, 'task-created', 'ok', `Task ${task.id} created and queued.`);

    // Step 4: Wait for adapter to publish work item
    await waitFor(async () => {
      const state = await getAdapterState();
      return state.publishedWorkItems.find((wi) => wi.taskId === task.id) ?? null;
    }, 'work item publication', 10000, 500);
    pushStep(report, 'work-item-published', 'ok', 'Work item published by adapter.');

    // Step 5: Get the work item details
    const adapterState2 = await getAdapterState();
    const workItem = adapterState2.publishedWorkItems.find((wi) => wi.taskId === task.id)!;
    assert.ok(workItem.workItemId, 'Work item must have an id');
    assert.equal(workItem.title, 'OpenClaw adapter smoke task');
    assert.equal(workItem.status, 'queued');
    assert.equal(workItem.requiredRole, 'reviewer');
    pushStep(report, 'work-item-verified', 'ok', `Work item ${workItem.workItemId} verified.`);

    // Step 6: Simulate OpenClaw worker claim via file transport
    // Write a claim event to the queue events directory
    // Use openclaw-reviewer-01 which maps to the reviewer role
    const workerId = 'openclaw-reviewer-01';
    await writeWorkerEvent(queueDir, {
      type: 'claim',
      workerId,
      workItemId: workItem.workItemId,
      timestamp: new Date().toISOString(),
    });
    pushStep(report, 'claim-event-written', 'ok', 'Claim event written to queue.');

    // Step 7: Wait for adapter to process claim
    await waitFor(async () => {
      const snap = await getSnapshot();
      const t = snap.tasks.find((t) => t.id === task.id);
      return t?.status === 'claimed' ? t : null;
    }, 'task claim via adapter', 15000, 500);
    pushStep(report, 'task-claimed', 'ok', 'Task claimed via OpenClaw adapter.');

    // Verify task state
    let snap = await getSnapshot();
    const claimedTask = snap.tasks.find((t) => t.id === task.id)!;
    assert.equal(claimedTask.status, 'claimed');
    assert.equal(claimedTask.executionOrigin, 'execution_plane');
    assert.ok(claimedTask.executionWorkerId, 'Task must have execution worker id');
    pushStep(report, 'task-state-claimed', 'ok', 'Task is claimed with execution_plane origin.');

    // Step 8: Worker registers appears in execution bridge
    const bridgeState = await get('/api/execution/state');
    const adapterWorker = bridgeState.workers.find((w: { notes?: string }) => w.notes?.includes('OpenClaw adapter'));
    assert.ok(adapterWorker, 'Worker registered via adapter must appear in execution bridge');
    assert.equal(adapterWorker.workerType, 'openclaw-agent');
    pushStep(report, 'worker-in-bridge', 'ok', `Adapter worker ${adapterWorker.id} visible in execution bridge.`);

    // Step 9: Worker sends start event
    await writeWorkerEvent(queueDir, {
      type: 'start',
      workerId,
      workItemId: workItem.workItemId,
      timestamp: new Date().toISOString(),
    });

    await waitFor(async () => {
      const s = await getSnapshot();
      const t = s.tasks.find((t) => t.id === task.id);
      return t?.status === 'in_progress' ? t : null;
    }, 'task in_progress via adapter', 10000, 500);
    pushStep(report, 'task-started', 'ok', 'Task moved to in_progress after start event.');

    // Step 10: Worker sends heartbeat
    await writeWorkerEvent(queueDir, {
      type: 'heartbeat',
      workerId,
      currentWorkItemId: workItem.workItemId,
      timestamp: new Date().toISOString(),
    });

    // Wait for heartbeat to be processed
    await waitFor(async () => {
      const state = await getAdapterState();
      return state.auditTrail.some((e) => e.eventType === 'openclaw_worker_heartbeat') ? true : null;
    }, 'heartbeat processing', 10000, 500);
    pushStep(report, 'heartbeat-processed', 'ok', 'Heartbeat processed by adapter.');

    // Step 11: Worker submits result
    await writeWorkerEvent(queueDir, {
      type: 'result',
      workerId,
      workItemId: workItem.workItemId,
      summary: 'OpenClaw worker completed the task successfully.',
      artifacts: ['output.log'],
      timestamp: new Date().toISOString(),
    });

    await waitFor(async () => {
      const s = await getSnapshot();
      const t = s.tasks.find((t) => t.id === task.id);
      return t?.status === 'submitted_for_peer_review' ? t : null;
    }, 'task submitted for peer review', 10000, 500);
    pushStep(report, 'result-submitted', 'ok', 'Task moved to submitted_for_peer_review after result.');

    // Step 12: Verify result record exists
    snap = await getSnapshot();
    const resultTask = snap.tasks.find((t) => t.id === task.id)!;
    assert.ok(resultTask.resultId, 'Task must have a result id');
    const result = snap.results.find((r) => r.id === resultTask.resultId);
    assert.ok(result, 'Result record must exist');
    assert.equal(result.summary, 'OpenClaw worker completed the task successfully.');
    pushStep(report, 'result-verified', 'ok', `Result ${result.id} verified.`);

    // Step 13: Verify adapter audit trail
    const finalAdapter = await getAdapterState();
    const auditTypes = finalAdapter.auditTrail.map((e) => e.eventType);
    for (const expected of [
      'openclaw_work_item_published',
      'openclaw_worker_claim_received',
      'openclaw_worker_started',
      'openclaw_worker_heartbeat',
      'openclaw_worker_result_received',
    ]) {
      assert.ok(auditTypes.includes(expected), `Adapter audit trail must include ${expected}`);
    }
    pushStep(report, 'audit-trail-complete', 'ok', `Adapter audit trail has ${finalAdapter.auditTrail.length} entries.`);

    // Step 14: Verify worker source label (notes contain "OpenClaw adapter")
    const finalBridge = await get('/api/execution/state');
    const adapterWorkers = finalBridge.workers.filter(
      (w: { notes?: string | null }) => w.notes?.includes('OpenClaw adapter')
    );
    assert.ok(adapterWorkers.length >= 1, 'At least one adapter-sourced worker in bridge');
    pushStep(report, 'worker-source-label', 'ok', 'Worker source correctly labeled as OpenClaw adapter.');

    // Step 15: i18n key parity check
    const enKeys = await fetchJson('/api/snapshot').then(() =>
      import('../src/i18n/en.json', { with: { type: 'json' } }).then((m) => m.default)
    ).catch(() => null);
    const zhKeys = await import('../src/i18n/zh-TW.json', { with: { type: 'json' } }).then((m) => m.default).catch(() => null);
    if (enKeys && zhKeys) {
      const flatKeys = (obj: Record<string, unknown>, prefix = ''): string[] => {
        const keys: string[] = [];
        for (const [k, v] of Object.entries(obj)) {
          const path = prefix ? `${prefix}.${k}` : k;
          if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
            keys.push(...flatKeys(v as Record<string, unknown>, path));
          } else {
            keys.push(path);
          }
        }
        return keys;
      };
      const enFlat = new Set(flatKeys(enKeys));
      const zhFlat = new Set(flatKeys(zhKeys));
      const missingInZh = [...enFlat].filter((k) => !zhFlat.has(k));
      const missingInEn = [...zhFlat].filter((k) => !enFlat.has(k));
      assert.equal(missingInZh.length, 0, `Keys missing in zh-TW: ${missingInZh.join(', ')}`);
      assert.equal(missingInEn.length, 0, `Keys missing in en: ${missingInEn.join(', ')}`);
      pushStep(report, 'i18n-parity', 'ok', 'i18n key parity verified between en and zh-TW.');
    } else {
      pushStep(report, 'i18n-parity', 'skip', 'Could not load i18n files for parity check.');
    }

    console.log('\n=== OpenClaw Adapter Smoke Test: ALL PASSED ===\n');
    report.result = 'pass';
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`\n=== OpenClaw Adapter Smoke Test: FAILED ===\n${message}\n`);
    pushStep(report, 'failure', 'fail', message);
    report.result = 'fail';
    process.exitCode = 1;
  } finally {
    if (serverProcess) {
      await stopServer(serverProcess);
    }
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }

    await mkdir(reportsDir, { recursive: true });
    const { writeFile } = await import('node:fs/promises');
    await writeFile(
      path.join(reportsDir, 'openclaw-adapter-smoke.json'),
      JSON.stringify(report, null, 2),
    );
    console.log('Report written to output/reports/openclaw-adapter-smoke.json');
  }
}

function startServer(tempDir: string, queueDir: string) {
  const statePath = path.join(tempDir, 'state.json');
  const command = path.join(rootDir, 'node_modules', '.bin', 'tsx');
  const child = spawn(command, ['server/main.ts'], {
    cwd: rootDir,
    env: {
      ...process.env,
      PORT: String(smokePort),
      NODE_ENV: 'development',
      OPENCLAW_MODE: 'mock',
      OPENCLAW_FALLBACK_MODE: 'mock',
      OPENCLAW_STATE_PATH: statePath,
      OPENCLAW_SYNC_INTERVAL_MS: '1000',
      AGENT_LOOP_ENABLED: 'false',
      EXECUTION_BRIDGE_ENABLED: 'true',
      EXECUTION_BRIDGE_HEARTBEAT_STALE_MS: '5000',
      EXECUTION_BRIDGE_HEARTBEAT_DEAD_MS: '15000',
      EXECUTION_BRIDGE_TICK_INTERVAL_MS: '2000',
      OPENCLAW_ADAPTER_ENABLED: 'true',
      OPENCLAW_ADAPTER_MODE: 'file',
      OPENCLAW_ADAPTER_QUEUE_DIR: queueDir,
      OPENCLAW_ADAPTER_POLL_INTERVAL_MS: '1000',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.stdout.on('data', (chunk) => process.stdout.write(String(chunk)));
  child.stderr.on('data', (chunk) => process.stderr.write(String(chunk)));
  return child;
}

async function writeWorkerEvent(queueDir: string, event: Record<string, unknown>): Promise<void> {
  const eventsDir = path.join(queueDir, 'events');
  await mkdir(eventsDir, { recursive: true });
  const { writeFile } = await import('node:fs/promises');
  const filename = `${Date.now()}-${event.type}-${event.workerId}.json`;
  await writeFile(path.join(eventsDir, filename), JSON.stringify(event, null, 2));
}

async function waitForServer(timeoutMs = 15000) {
  await waitFor(async () => {
    try {
      await getSnapshot();
      return true;
    } catch {
      return null;
    }
  }, 'adapter smoke server start', timeoutMs, 250);
}

async function getSnapshot() {
  const response = await fetch(`${baseUrl}/api/snapshot`);
  if (!response.ok) throw new Error(`GET /api/snapshot failed with ${response.status}`);
  return (await response.json()) as OperationsSnapshot;
}

async function getAdapterState() {
  const response = await fetch(`${baseUrl}/api/openclaw-adapter/state`);
  if (!response.ok) throw new Error(`GET /api/openclaw-adapter/state failed with ${response.status}`);
  return (await response.json()) as OpenClawAdapterSnapshot;
}

async function get(pathname: string) {
  const response = await fetch(`${baseUrl}${pathname}`);
  if (!response.ok) throw new Error(`GET ${pathname} failed with ${response.status}: ${await response.text()}`);
  return response.json();
}

async function post(pathname: string, body?: unknown) {
  const response = await fetch(`${baseUrl}${pathname}`, {
    method: 'POST',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error(`POST ${pathname} failed with ${response.status}: ${await response.text()}`);
  return response.json();
}

async function fetchJson(pathname: string) {
  const response = await fetch(`${baseUrl}${pathname}`);
  if (!response.ok) throw new Error(`GET ${pathname} failed with ${response.status}`);
  return response.json();
}

async function waitFor<T>(producer: () => Promise<T | null>, label: string, timeoutMs = 20000, intervalMs = 500) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const value = await producer();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error(`Timed out while waiting for ${label}`);
}

async function stopServer(child: ReturnType<typeof startServer>) {
  if (child.exitCode !== null) return;
  child.kill('SIGTERM');
  const started = Date.now();
  while (child.exitCode === null && Date.now() - started < 3000) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (child.exitCode === null) child.kill('SIGKILL');
}

function pushStep(report: Record<string, unknown>, step: string, result: string, detail: string) {
  const steps = report.steps as Array<Record<string, string>>;
  steps.push({ step, result, detail });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
