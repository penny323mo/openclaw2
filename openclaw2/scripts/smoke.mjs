import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const reportsDir = path.join(rootDir, 'output', 'reports');
const useExistingServer = process.env.SMOKE_USE_EXISTING_SERVER === '1' || Boolean(process.env.BASE_URL);
const smokePort = Number(process.env.SMOKE_PORT ?? 4342);
const baseUrl = process.env.BASE_URL ?? `http://127.0.0.1:${smokePort}`;

async function main() {
  const report = {
    runAt: new Date().toISOString(),
    baseUrl,
    useExistingServer,
    steps: [],
  };
  let serverProcess = null;
  let tempDir = null;

  try {
    if (!useExistingServer) {
      tempDir = await mkdtemp(path.join(os.tmpdir(), 'openclaw-smoke-'));
      serverProcess = startIsolatedServer(tempDir);
      await waitForServer();
      report.steps.push({
        step: 'server',
        result: 'started',
        detail: `Isolated mock server started on ${baseUrl}`,
      });
    }

  const initial = await getSnapshot();
    report.steps.push({
      step: 'initial-snapshot',
      result: 'ok',
      detail: `Queued ${initial.summary.queuedTasks}, review ${initial.summary.pendingReview}, mode ${initial.openClaw.activeMode}`,
    });
  console.log(`Initial queue: ${initial.summary.queuedTasks} queued, ${initial.summary.pendingReview} pending review`);

  const selfClaimTask = await post('/api/tasks', {
    title: 'Smoke: validate self-claim lifecycle',
    description: 'Ensure a human P1 task can queue, claim, execute, submit, and enter review.',
    source: 'human',
    priority: 'P1',
    mode: 'self_claimable',
    requestedRole: 'builder',
    tags: ['smoke'],
  });

  const selfClaimReviewed = await waitForTask(
    selfClaimTask.id,
    (task) => task.status === 'ready_for_human_review',
    'self-claim task entering final human review',
  );
  const firstResult = mustResultForTask(selfClaimReviewed.id, await getSnapshot());
  await post(`/api/results/${firstResult.id}/review`, {
    decision: 'approve',
    comment: 'Smoke approval',
  });

  const approvedSnapshot = await waitForTask(selfClaimTask.id, (task) => task.status === 'done', 'approved result');
    report.steps.push({
      step: 'self-claim',
      result: 'ok',
      detail: `Approved ${approvedSnapshot.title}`,
    });
  console.log(`Approved task: ${approvedSnapshot.title}`);

  const forceAssignedTask = await post('/api/tasks', {
    title: 'Smoke: validate revision follow-up',
    description: 'Ensure review revision requests create follow-up tasks.',
    source: 'human',
    priority: 'P1',
    mode: 'force_assigned',
    requestedRole: 'builder',
    assignedAgentId: 'agent-build-01',
    tags: ['smoke'],
  });

  const dispatchedForceAssigned = await waitForTask(
    forceAssignedTask.id,
    (task) => task.bridgeDispatch.status === 'delivered',
    'force-assigned task bridge delivery',
  );
    report.steps.push({
      step: 'force-assign-dispatch',
      result: 'ok',
      detail: `Bridge ${dispatchedForceAssigned.bridgeDispatch.status} via ${dispatchedForceAssigned.bridgeDispatch.transport}`,
    });

  const revisionReviewTask = await waitForTask(
    forceAssignedTask.id,
    (task) => task.status === 'ready_for_human_review',
    'force-assigned task entering final human review',
  );
  const revisionResult = mustResultForTask(revisionReviewTask.id, await getSnapshot());
  await post(`/api/results/${revisionResult.id}/review`, {
    decision: 'request_revision',
    comment: 'Smoke revision',
  });

  const followUpSnapshot = await waitFor(
    async () => {
      const snapshot = await getSnapshot();
      const followUp = snapshot.tasks.find(
        (task) => task.parentTaskId === forceAssignedTask.id && task.source === 'follow_up' && task.status === 'queued',
      );
      return followUp ? { snapshot, followUp } : null;
    },
    'follow-up task creation',
  );

    report.steps.push({
      step: 'revision-follow-up',
      result: 'ok',
      detail: `Follow-up queued as ${followUpSnapshot.followUp.id}`,
    });
  console.log(`Follow-up task queued: ${followUpSnapshot.followUp.title}`);

  const beforeIdeaCount = (await getSnapshot()).tasks.filter((task) => task.source === 'agent_idea').length;
    const ideaJob = await post('/api/scheduler/job-idea-agent/run');
    const afterIdeaSnapshot = await getSnapshot();
    const afterIdeaCount = afterIdeaSnapshot.tasks.filter((task) => task.source === 'agent_idea').length;
    const ideaStep =
      ideaJob.lastCreatedTaskId || afterIdeaCount > beforeIdeaCount
        ? {
            result: 'created',
            detail: `Idea task created (${ideaJob.lastCreatedTaskId ?? 'count increased'})`,
          }
        : /saturated/i.test(ideaJob.lastOutcome ?? '')
          ? {
              result: 'saturated',
              detail: ideaJob.lastOutcome,
            }
          : null;

    if (!ideaStep) {
      throw new Error(`Unexpected idea-agent outcome: ${ideaJob.lastOutcome ?? 'missing outcome'}`);
    }

    report.steps.push({
      step: 'idea-agent',
      ...ideaStep,
    });

    const backlogJob = await post('/api/scheduler/job-backlog-sweep/run');
  const backlogSnapshot = await waitFor(
    async () => {
      const snapshot = await getSnapshot();
      const task = snapshot.tasks.find(
        (entry) => entry.id === backlogJob.lastCreatedTaskId,
      );
      return task ? { snapshot, task } : null;
    },
    'backlog sweep scheduler run',
  );

    report.steps.push({
      step: 'backlog-sweep',
      result: 'ok',
      detail: `Scheduled ${backlogSnapshot.task.title}`,
    });
    report.finalSnapshot = summarizeSnapshot(backlogSnapshot.snapshot);

  console.log(`Idea tasks after scheduler: ${afterIdeaSnapshot.tasks.filter((task) => task.source === 'agent_idea').length}`);
  console.log(`Backlog sweep task: ${backlogSnapshot.task.title}`);
  console.log('Smoke test passed');
    await writeReport('smoke-summary.json', report);
  } catch (error) {
    report.steps.push({
      step: 'failure',
      result: 'error',
      detail: error instanceof Error ? error.message : String(error),
    });
    await writeReport('smoke-summary.json', report);
    throw error;
  } finally {
    if (serverProcess) {
      await stopServer(serverProcess);
    }

    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
    }
  }
}

async function getSnapshot() {
  return get('/api/snapshot');
}

async function waitForTask(taskId, predicate, label) {
  const result = await waitFor(async () => {
    const snapshot = await getSnapshot();
    const task = snapshot.tasks.find((entry) => entry.id === taskId);
    return task && predicate(task) ? task : null;
  }, label);

  return result;
}

async function waitFor(producer, label, timeoutMs = 35000, intervalMs = 1500) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const value = await producer();
    if (value) {
      return value;
    }

    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  throw new Error(`Timed out while waiting for ${label}`);
}

function mustResultForTask(taskId, snapshot) {
  const task = snapshot.tasks.find((entry) => entry.id === taskId);
  if (!task?.resultId) {
    throw new Error(`Task ${taskId} has no result`);
  }

  const result = snapshot.results.find((entry) => entry.id === task.resultId);
  if (!result) {
    throw new Error(`Result ${task.resultId} not found`);
  }

  return result;
}

async function get(path) {
  const response = await fetch(`${baseUrl}${path}`);
  if (!response.ok) {
    throw new Error(`GET ${path} failed with ${response.status}`);
  }
  return response.json();
}

async function post(path, body) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`POST ${path} failed with ${response.status}: ${detail}`);
  }
  return response.json();
}

function startIsolatedServer(tempDir) {
  const statePath = path.join(tempDir, 'state.json');
  const command = path.join(rootDir, 'node_modules', '.bin', 'tsx');
  const child = spawn(command, ['server/main.ts'], {
    cwd: rootDir,
    env: {
      ...process.env,
      PORT: String(smokePort),
      NODE_ENV: 'development',
      OPENCLAW_MODE: process.env.OPENCLAW_MODE ?? 'mock',
      OPENCLAW_FALLBACK_MODE: process.env.OPENCLAW_FALLBACK_MODE ?? 'mock',
      OPENCLAW_STATE_PATH: statePath,
      OPENCLAW_SYNC_INTERVAL_MS: '1000',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.stdout.on('data', (chunk) => {
    process.stdout.write(String(chunk));
  });
  child.stderr.on('data', (chunk) => {
    process.stderr.write(String(chunk));
  });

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
  }, 'isolated server start', timeoutMs, 250);
}

async function stopServer(child) {
  if (child.exitCode !== null) {
    return;
  }

  child.kill('SIGTERM');
  const started = Date.now();
  while (child.exitCode === null && Date.now() - started < 3000) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  if (child.exitCode === null) {
    child.kill('SIGKILL');
  }
}

function summarizeSnapshot(snapshot) {
  return {
    openClaw: {
      requestedMode: snapshot.openClaw.requestedMode,
      activeMode: snapshot.openClaw.activeMode,
      connection: snapshot.openClaw.gateway.connection,
      syncState: snapshot.openClaw.syncState,
      isFallback: snapshot.openClaw.isFallback,
      writeCapability: snapshot.openClaw.writeCapabilities.dispatchTaskAssignment,
      lastDispatch: snapshot.openClaw.lastDispatch,
    },
    summary: snapshot.summary,
  };
}

async function writeReport(fileName, report) {
  await mkdir(reportsDir, { recursive: true });
  await writeFile(path.join(reportsDir, fileName), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
