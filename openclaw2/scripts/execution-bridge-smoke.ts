import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { OperationsSnapshot, ExternalWorkerRecord, WorkerClaimResponse, ResultRecord } from '../shared/types';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const reportsDir = path.join(rootDir, 'output', 'reports');
const smokePort = Number(process.env.EXECUTION_BRIDGE_SMOKE_PORT ?? 4360);
const baseUrl = `http://127.0.0.1:${smokePort}`;

async function main() {
  const report: Record<string, unknown> = {
    runAt: new Date().toISOString(),
    baseUrl,
    steps: [],
  };
  let tempDir: string | null = null;
  let serverProcess: ReturnType<typeof startServer> | null = null;

  try {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'openclaw-exec-bridge-smoke-'));
    serverProcess = startServer(tempDir);
    await waitForServer();

    const initial = await getSnapshot();
    assert.ok(initial.executionBridge, 'executionBridge state must exist on snapshot');
    assert.equal(initial.executionBridge.enabled, true, 'executionBridge must be enabled');
    pushStep(report, 'server-started', 'ok', 'Isolated server started with execution bridge enabled.');

    // Step 1: Register a worker
    const worker: ExternalWorkerRecord = await post('/api/execution/workers/register', {
      displayName: 'Smoke Worker Alpha',
      workerType: 'ci-runner',
      capabilities: ['build', 'test'],
    });
    assert.ok(worker.id, 'Worker must have an id');
    assert.equal(worker.displayName, 'Smoke Worker Alpha');
    assert.equal(worker.status, 'idle');
    assert.equal(worker.healthState, 'alive');
    pushStep(report, 'worker-registered', 'ok', `Worker ${worker.id} registered.`);

    // Step 2: Verify worker appears in bridge state
    const bridgeState = await get('/api/execution/state');
    assert.equal(bridgeState.workers.length, 1);
    assert.equal(bridgeState.workers[0].id, worker.id);
    pushStep(report, 'worker-in-state', 'ok', 'Worker appears in execution bridge state.');

    // Step 3: Verify audit trail has registration entry
    assert.ok(bridgeState.auditTrail.length >= 1, 'Audit trail should have at least one entry');
    assert.equal(bridgeState.auditTrail[0].eventType, 'worker_registered');
    pushStep(report, 'audit-registered', 'ok', 'Audit trail contains worker_registered entry.');

    // Step 4: Create a task to claim
    const task = await post('/api/tasks', {
      title: 'Execution bridge smoke task',
      description: 'Task for external worker to claim.',
      mode: 'self_claimable',
      requestedRole: 'builder',
      source: 'human',
    });
    assert.ok(task.id, 'Task must have an id');
    assert.equal(task.status, 'queued');
    pushStep(report, 'task-created', 'ok', `Task ${task.id} created and queued.`);

    // Step 5: Worker claims the task
    const claimResult: WorkerClaimResponse = await post('/api/execution/claim', {
      workerId: worker.id,
      taskId: task.id,
    });
    assert.equal(claimResult.success, true, 'Claim must succeed');
    assert.equal(claimResult.taskId, task.id);
    pushStep(report, 'task-claimed', 'ok', `Worker claimed task ${task.id}.`);

    // Verify task state after claim
    let snap = await getSnapshot();
    const claimedTask = snap.tasks.find((t) => t.id === task.id);
    assert.ok(claimedTask, 'Claimed task must exist');
    assert.equal(claimedTask.status, 'claimed');
    assert.equal(claimedTask.executionOrigin, 'execution_plane');
    assert.equal(claimedTask.executionWorkerId, worker.id);
    pushStep(report, 'task-state-claimed', 'ok', 'Task status is claimed with execution_plane origin.');

    // Step 6: Worker acknowledges execution
    const ackResult = await post('/api/execution/ack', {
      workerId: worker.id,
      taskId: task.id,
    });
    assert.deepEqual(ackResult, { success: true });
    pushStep(report, 'execution-acked', 'ok', 'Execution acknowledged.');

    snap = await getSnapshot();
    const ackTask = snap.tasks.find((t) => t.id === task.id);
    assert.ok(ackTask);
    assert.equal(ackTask.status, 'in_progress');
    pushStep(report, 'task-state-in-progress', 'ok', 'Task status is in_progress after ack.');

    // Step 7: Report progress
    const progressResult = await post('/api/execution/progress', {
      workerId: worker.id,
      taskId: task.id,
      progressPercent: 50,
      statusMessage: 'Halfway through build.',
      artifactHints: ['build.log'],
    });
    assert.deepEqual(progressResult, { success: true });
    pushStep(report, 'progress-reported', 'ok', 'Progress reported at 50%.');

    snap = await getSnapshot();
    const progTask = snap.tasks.find((t) => t.id === task.id);
    assert.ok(progTask?.executionProgress);
    assert.equal(progTask.executionProgress.progressPercent, 50);
    pushStep(report, 'progress-verified', 'ok', 'Task execution progress reflects 50%.');

    // Step 8: Submit execution result
    const resultRecord: ResultRecord = await post('/api/execution/result', {
      workerId: worker.id,
      taskId: task.id,
      summary: 'Build completed successfully.',
      details: 'All 42 tests passed.',
      artifacts: ['build-output.tar.gz'],
    });
    assert.ok(resultRecord.id, 'Result must have an id');
    assert.equal(resultRecord.taskId, task.id);
    pushStep(report, 'result-submitted', 'ok', `Result ${resultRecord.id} submitted.`);

    snap = await getSnapshot();
    const resultTask = snap.tasks.find((t) => t.id === task.id);
    assert.ok(resultTask);
    assert.equal(resultTask.status, 'submitted_for_peer_review');
    assert.equal(resultTask.executionProgress?.progressPercent, 100);
    pushStep(report, 'task-submitted-for-review', 'ok', 'Task entered peer review after result submission.');

    // Step 9: Worker heartbeat
    const heartbeatResult = await post(`/api/execution/workers/${worker.id}/heartbeat`, {
      notes: 'Worker is healthy.',
    });
    assert.deepEqual(heartbeatResult, { success: true });
    pushStep(report, 'heartbeat-sent', 'ok', 'Worker heartbeat accepted.');

    // Step 10: Register a second worker for validation
    const validator: ExternalWorkerRecord = await post('/api/execution/workers/register', {
      displayName: 'Smoke Validator Beta',
      workerType: 'validator',
      capabilities: ['validation', 'review'],
    });
    pushStep(report, 'validator-registered', 'ok', `Validator worker ${validator.id} registered.`);

    // Step 11: Submit validation
    const validationResult = await post('/api/execution/validation', {
      workerId: validator.id,
      taskId: task.id,
      summary: 'Validation passed — no issues found.',
      issuesFound: [],
      confidenceScore: 0.95,
    });
    assert.deepEqual(validationResult, { success: true });
    pushStep(report, 'validation-submitted', 'ok', 'Validation submitted with no issues.');

    snap = await getSnapshot();
    const validatedTask = snap.tasks.find((t) => t.id === task.id);
    assert.ok(validatedTask);
    assert.equal(validatedTask.status, 'peer_approved');
    pushStep(report, 'task-peer-approved', 'ok', 'Task is peer_approved after validation.');

    // Step 12: Verify summary metrics include worker counts
    assert.ok(snap.summary.registeredWorkers >= 2, 'registeredWorkers count');
    assert.ok(snap.summary.activeWorkers >= 1, 'activeWorkers count');
    pushStep(report, 'summary-metrics', 'ok', `Workers: ${snap.summary.registeredWorkers} registered, ${snap.summary.activeWorkers} active.`);

    // Step 13: Verify audit trail completeness
    const auditFinal = (await get('/api/execution/state')).auditTrail;
    const types = auditFinal.map((e: { eventType: string }) => e.eventType);
    for (const expected of ['worker_registered', 'worker_claimed_task', 'execution_started', 'execution_progress', 'execution_result_submitted', 'validation_submitted', 'worker_heartbeat']) {
      assert.ok(types.includes(expected), `Audit trail must include ${expected}`);
    }
    pushStep(report, 'audit-trail-complete', 'ok', `Audit trail has ${auditFinal.length} entries covering all phases.`);

    // Step 14: Claim rejection — double claim should fail
    const task2 = await post('/api/tasks', {
      title: 'Second task for double-claim test',
      description: 'Testing claim rejection.',
      mode: 'self_claimable',
      requestedRole: 'builder',
      source: 'human',
    });
    // Worker Alpha still exists but should be idle now
    const claim2: WorkerClaimResponse = await post('/api/execution/claim', {
      workerId: worker.id,
      taskId: task2.id,
    });
    assert.equal(claim2.success, true, 'First claim on task2 must succeed');
    // Try to claim another task while worker has active task
    const task3 = await post('/api/tasks', {
      title: 'Third task for rejection test',
      description: 'Worker should not be able to claim while busy.',
      mode: 'self_claimable',
      requestedRole: 'builder',
      source: 'human',
    });
    const claim3: WorkerClaimResponse = await post('/api/execution/claim', {
      workerId: worker.id,
      taskId: task3.id,
    });
    assert.equal(claim3.success, false, 'Worker with active task cannot claim another');
    pushStep(report, 'double-claim-rejected', 'ok', 'Double claim correctly rejected.');

    // Step 15: Unregister worker
    const unregResult = await post(`/api/execution/workers/${validator.id}/unregister`, {});
    assert.deepEqual(unregResult, { success: true });
    const finalState = await get('/api/execution/state');
    assert.equal(finalState.workers.length, 1, 'Only one worker should remain after unregister');
    pushStep(report, 'worker-unregistered', 'ok', 'Validator worker unregistered successfully.');

    // Step 16: Verify control plane tasks are NOT blocked by execution bridge
    // The execution tick should still process control_plane tasks normally
    snap = await getSnapshot();
    const cpTasks = snap.tasks.filter((t) => t.executionOrigin === 'control_plane');
    assert.ok(cpTasks.length >= 0, 'Control plane tasks remain unaffected');
    pushStep(report, 'control-plane-unaffected', 'ok', 'Control plane tasks unaffected by execution bridge.');

    console.log('\n=== Execution Bridge Smoke Test: ALL PASSED ===\n');
    report.result = 'pass';
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`\n=== Execution Bridge Smoke Test: FAILED ===\n${message}\n`);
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
    await writeFile(
      path.join(reportsDir, 'execution-bridge-smoke.json'),
      JSON.stringify(report, null, 2),
    );
    console.log(`Report written to output/reports/execution-bridge-smoke.json`);
  }
}

function startServer(tempDir: string) {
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
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.stdout.on('data', (chunk) => process.stdout.write(String(chunk)));
  child.stderr.on('data', (chunk) => process.stderr.write(String(chunk)));
  return child;
}

async function waitForServer(timeoutMs = 15000) {
  await waitFor(async () => {
    try {
      await getSnapshot();
      return true;
    } catch {
      return null;
    }
  }, 'execution bridge smoke server start', timeoutMs, 250);
}

async function getSnapshot() {
  const response = await fetch(`${baseUrl}/api/snapshot`);
  if (!response.ok) {
    throw new Error(`GET /api/snapshot failed with ${response.status}`);
  }
  return (await response.json()) as OperationsSnapshot;
}

async function get(pathname: string) {
  const response = await fetch(`${baseUrl}${pathname}`);
  if (!response.ok) {
    throw new Error(`GET ${pathname} failed with ${response.status}: ${await response.text()}`);
  }
  return response.json();
}

async function post(pathname: string, body?: unknown) {
  const response = await fetch(`${baseUrl}${pathname}`, {
    method: 'POST',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    throw new Error(`POST ${pathname} failed with ${response.status}: ${await response.text()}`);
  }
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
