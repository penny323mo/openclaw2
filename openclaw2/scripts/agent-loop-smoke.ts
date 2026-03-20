import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createTranslator } from '../src/i18n';
import type { OperationsSnapshot } from '../shared/types';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const reportsDir = path.join(rootDir, 'output', 'reports');
const smokePort = Number(process.env.AGENT_LOOP_SMOKE_PORT ?? 4352);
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
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'openclaw-agent-loop-smoke-'));
    serverProcess = startServer(tempDir);
    await waitForServer();

    const initial = await getSnapshot();
    assert.ok(initial.agentLoop, 'agentLoop state must exist on snapshot');
    pushStep(report, 'server-started', 'ok', 'Isolated server started with agent loop enabled.');

    // Step 1: Create a consultation thread and wait for an agent to reply
    const consultThread = await post('/api/threads', {
      title: 'Agent loop smoke: consultation test',
      body: 'Testing whether agents respond to consultation threads.',
      createdBy: 'operator',
      createdByType: 'human',
      threadType: 'consultation',
      tags: ['validation', 'review'],
    });
    pushStep(report, 'consultation-thread-created', 'ok', `Thread ${consultThread.id} created.`);

    const agentReply = await waitFor(async () => {
      const snapshot = await getSnapshot();
      const comment = snapshot.forum.comments.find(
        (c) => c.threadId === consultThread.id && c.authorType === 'agent',
      );
      return comment ?? null;
    }, 'agent consultation reply', 45000, 2000);
    assert.ok(agentReply, 'Agent should have replied to consultation thread');
    pushStep(report, 'agent-consultation-reply', 'ok', `Agent ${agentReply.authorId} replied to consultation.`);

    // Step 2: Create a work thread with enough comments to trigger proposal generation
    const workThread = await post('/api/threads', {
      title: 'Agent loop smoke: proposal generation test',
      body: 'Discussion that should trigger an agent proposal.',
      createdBy: 'operator',
      createdByType: 'human',
      threadType: 'work',
      tags: ['build', 'feature', 'implementation'],
    });

    for (let i = 0; i < 3; i++) {
      await post(`/api/threads/${workThread.id}/comments`, {
        authorType: 'human',
        authorId: 'operator',
        body: `Human comment ${i + 1}: This discussion needs a concrete task proposal to move forward.`,
        metadata: { intent: 'discussion' },
      });
    }
    pushStep(report, 'work-thread-matured', 'ok', `Thread ${workThread.id} has 3+ human comments.`);

    // Wait for agent to create a proposal
    const agentProposal = await waitFor(async () => {
      const snapshot = await getSnapshot();
      const proposal = snapshot.forum.proposals.find(
        (p) => p.createdFromThreadId === workThread.id && p.createdByType === 'agent',
      );
      return proposal ?? null;
    }, 'agent proposal creation', 60000, 2000);
    assert.ok(agentProposal, 'Agent should have created a proposal');
    assert.equal(agentProposal.approvalStatus, 'waiting_approval');
    pushStep(report, 'agent-proposal-created', 'ok', `Agent proposed "${agentProposal.title}" (${agentProposal.id}).`);

    // Step 3: Approve the agent-created proposal and convert to task
    await post(`/api/proposals/${agentProposal.id}/decision/approve`, {
      decidedBy: 'operator',
    });

    const task = await post(`/api/proposals/${agentProposal.id}/convert`, {
      priority: 'P2',
      mode: 'self_claimable',
      taskOwnerAgentId: null,
      validatorAgentId: 'agent-review-01',
    });
    pushStep(report, 'proposal-approved-converted', 'ok', `Proposal converted to task ${task.id}.`);

    // Step 4: Wait for agent to claim the task
    const claimedTask = await waitFor(async () => {
      const snapshot = await getSnapshot();
      const t = snapshot.tasks.find((entry) => entry.id === task.id);
      return t && t.status !== 'queued' ? t : null;
    }, 'agent task claim', 45000, 2000);
    assert.ok(claimedTask, 'Agent should have claimed the task');
    pushStep(report, 'agent-task-claimed', 'ok', `Task ${task.id} claimed by ${claimedTask.claimedByAgentId}.`);

    // Step 5: Wait for execution and peer validation
    const validatedTask = await waitFor(async () => {
      const snapshot = await getSnapshot();
      const t = snapshot.tasks.find((entry) => entry.id === task.id);
      return t && ['peer_approved', 'ready_for_human_review', 'done'].includes(t.status) ? { task: t, snapshot } : null;
    }, 'peer validation and human review transition', 60000, 2000);
    assert.ok(validatedTask, 'Task should have reached peer_approved or ready_for_human_review');
    pushStep(report, 'task-validated', 'ok', `Task ${task.id} reached status ${validatedTask.task.status}.`);

    // Step 6: Verify agent actions exist
    const finalSnapshot = await getSnapshot();
    const actions = finalSnapshot.agentLoop?.actions ?? [];
    const actionTypes = new Set(actions.map((a) => a.actionType));

    // At minimum we should see consultation_response or forum_reply and proposal_created
    assert.ok(
      actionTypes.has('consultation_response') || actionTypes.has('forum_reply'),
      'Agent loop should have recorded forum_reply or consultation_response actions',
    );
    assert.ok(actionTypes.has('proposal_created'), 'Agent loop should have recorded proposal_created action');

    pushStep(report, 'agent-actions-verified', 'ok', `${actions.length} agent actions recorded. Types: ${[...actionTypes].join(', ')}`);

    // Step 7: Verify i18n key parity
    const enKeys = flattenKeys(JSON.parse(await readFile(path.join(rootDir, 'src', 'i18n', 'en.json'), 'utf8')));
    const zhKeys = flattenKeys(JSON.parse(await readFile(path.join(rootDir, 'src', 'i18n', 'zh-TW.json'), 'utf8')));
    assert.deepEqual(zhKeys, enKeys);
    pushStep(report, 'i18n-parity', 'ok', 'English and zh-TW dictionaries share the same keyset.');

    // Step 8: Verify new governance i18n keys
    const en = createTranslator('en');
    const zhTW = createTranslator('zh-TW');
    assert.equal(en('governance.agentActivityEyebrow'), 'Agent activity');
    assert.equal(zhTW('governance.agentActivityEyebrow'), '代理活動');
    pushStep(report, 'i18n-agent-labels', 'ok', 'Agent activity labels render correctly in both languages.');

    await mkdir(reportsDir, { recursive: true });
    await writeFile(
      path.join(reportsDir, 'agent-loop-summary.json'),
      `${JSON.stringify(
        {
          ...report,
          finalSnapshot: {
            agentLoopEnabled: finalSnapshot.agentLoop?.enabled ?? false,
            lastTickAt: finalSnapshot.agentLoop?.lastTickAt ?? null,
            totalActions: actions.length,
            actionTypes: [...actionTypes],
            validationReports: (finalSnapshot.agentLoop?.validationReports ?? []).length,
            taskId: task.id,
            taskStatus: validatedTask.task.status,
          },
        },
        null,
        2,
      )}\n`,
      'utf8',
    );

    console.log('Agent loop smoke passed');
  } finally {
    if (serverProcess) {
      await stopServer(serverProcess);
    }

    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
    }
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
      AGENT_LOOP_ENABLED: 'true',
      AGENT_LOOP_INTERVAL_MS: '3000',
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
  }, 'agent loop smoke server start', timeoutMs, 250);
}

async function getSnapshot() {
  const response = await fetch(`${baseUrl}/api/snapshot`);
  if (!response.ok) {
    throw new Error(`GET /api/snapshot failed with ${response.status}`);
  }

  return (await response.json()) as OperationsSnapshot;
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
    if (value) {
      return value;
    }

    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  throw new Error(`Timed out while waiting for ${label}`);
}

async function stopServer(child: ReturnType<typeof startServer>) {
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

function pushStep(report: Record<string, unknown>, step: string, result: string, detail: string) {
  const steps = report.steps as Array<Record<string, string>>;
  steps.push({ step, result, detail });
}

function flattenKeys(value: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(value).flatMap(([key, entry]) => {
    const next = prefix ? `${prefix}.${key}` : key;
    return entry && typeof entry === 'object' && !Array.isArray(entry) ? flattenKeys(entry as Record<string, unknown>, next) : [next];
  }).sort();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
