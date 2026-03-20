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
const smokePort = Number(process.env.GOVERNANCE_SMOKE_PORT ?? 4348);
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
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'openclaw-governance-smoke-'));
    serverProcess = startServer(tempDir);
    await waitForServer();

    const thread = await post('/api/threads', {
      title: 'Governance smoke: route proposal through approval and workshop',
      body: 'Validate proposal approval, conversion, consultation, and peer validation without breaking forum linkage.',
      createdBy: 'operator',
      createdByType: 'human',
      threadType: 'proposal',
      tags: ['governance', 'phase4b'],
    });

    const proposal = await post(`/api/threads/${thread.id}/proposals`, {
      description: 'Create a governed builder task that proves workshop and consultation flow.',
      createdBy: 'operator',
      createdByType: 'human',
      suggestedRole: 'builder',
      assignedAgentId: 'agent-build-01',
      submitForApproval: false,
    });
    assert.equal(proposal.approvalStatus, 'proposed');
    pushStep(report, 'proposal-created', 'ok', `Proposal ${proposal.id} created in draft state.`);

    const waitingProposal = await post(`/api/proposals/${proposal.id}/submit`, {
      submittedBy: 'operator',
    });
    assert.equal(waitingProposal.approvalStatus, 'waiting_approval');
    pushStep(report, 'proposal-submitted', 'ok', `Proposal ${proposal.id} entered approval queue.`);

    const approvedProposal = await post(`/api/proposals/${proposal.id}/decision/approve`, {
      decidedBy: 'operator',
    });
    assert.equal(approvedProposal.approvalStatus, 'approved');
    pushStep(report, 'proposal-approved', 'ok', `Proposal ${proposal.id} approved.`);

    const task = await post(`/api/proposals/${proposal.id}/convert`, {
      priority: 'P2',
      mode: 'force_assigned',
      assignedAgentId: 'agent-build-01',
      taskOwnerAgentId: 'agent-build-01',
      validatorAgentId: 'agent-review-01',
    });

    const workshopSnapshot = await waitFor(async () => {
      const snapshot = await getSnapshot();
      const convertedTask = snapshot.tasks.find((entry) => entry.id === task.id);
      const convertedProposal = snapshot.forum.proposals.find((entry) => entry.id === proposal.id);
      const workshopThread =
        convertedTask?.workshopThreadId
          ? snapshot.forum.threads.find((entry) => entry.id === convertedTask.workshopThreadId)
          : null;

      return convertedTask?.taskSource === 'approved_proposal' &&
        convertedProposal?.createdTaskId === task.id &&
        workshopThread?.originThreadId === thread.id
        ? { snapshot, convertedTask, workshopThread }
        : null;
    }, 'workshop thread creation');

    pushStep(report, 'proposal-converted', 'ok', `Proposal ${proposal.id} converted to task ${task.id}.`);

    const consultation = await post(`/api/tasks/${task.id}/consultations`, {
      initiatorAgentId: 'agent-build-01',
      question: 'Should the implementation optimize for bridge traceability or workshop readability first?',
    });

    await post(`/api/threads/${consultation.threadId}/comments`, {
      authorType: 'agent',
      authorId: 'agent-review-01',
      body: 'Start with traceability so the validator comment trail stays obvious.',
      metadata: {
        intent: 'consultation',
        consultationId: consultation.id,
      },
    });

    const decidedConsultation = await post(`/api/consultations/${consultation.id}/resolve`, {
      decision: 'Prioritize traceability first, then refine readability in the workshop thread.',
    });
    assert.equal(decidedConsultation.decision.includes('traceability'), true);

    const consultationSnapshot = await waitFor(async () => {
      const snapshot = await getSnapshot();
      const targetTask = snapshot.tasks.find((entry) => entry.id === task.id);
      const targetConsultation = snapshot.forum.consultations.find((entry) => entry.id === consultation.id);
      return targetTask?.consultationIds.includes(consultation.id) && targetConsultation?.suggestions.length
        ? { snapshot, targetTask, targetConsultation }
        : null;
    }, 'consultation linkage');

    pushStep(report, 'consultation-thread', 'ok', `Consultation ${consultation.id} linked to task ${task.id}.`);

    const peerValidated = await waitFor(async () => {
      const snapshot = await getSnapshot();
      const targetTask = snapshot.tasks.find((entry) => entry.id === task.id);
      const result = snapshot.results.find((entry) => entry.taskId === task.id);
      const peerComment = snapshot.forum.comments.find(
        (comment) =>
          comment.metadata?.derivedTaskId === task.id &&
          comment.metadata?.summaryLabel === 'peer-approved' &&
          comment.threadId === thread.id,
      );

      return targetTask?.status === 'ready_for_human_review' &&
        result?.peerReviewStatus === 'peer_approved' &&
        peerComment
        ? { snapshot, targetTask, result, peerComment }
        : null;
    }, 'peer validation flow', 30000, 750);

    pushStep(report, 'peer-validation', 'ok', `Task ${task.id} reached human review after peer validation.`);

    const en = createTranslator('en');
    const zhTW = createTranslator('zh-TW');
    assert.equal(en('views.governance'), 'Governance');
    assert.equal(zhTW('views.governance'), '治理');
    assert.notEqual(en('topbar.createTask'), zhTW('topbar.createTask'));

    const enKeys = flattenKeys(JSON.parse(await readFile(path.join(rootDir, 'src', 'i18n', 'en.json'), 'utf8')));
    const zhKeys = flattenKeys(JSON.parse(await readFile(path.join(rootDir, 'src', 'i18n', 'zh-TW.json'), 'utf8')));
    assert.deepEqual(zhKeys, enKeys);
    pushStep(report, 'language-switching', 'ok', 'English and zh-TW dictionaries share the same keyset and return different view labels.');

    await mkdir(reportsDir, { recursive: true });
    await writeFile(
      path.join(reportsDir, 'governance-summary.json'),
      `${JSON.stringify(
        {
          ...report,
          finalSnapshot: {
            threadId: thread.id,
            proposalId: proposal.id,
            taskId: task.id,
            workshopThreadId: workshopSnapshot.workshopThread?.id ?? null,
            consultationId: consultation.id,
            peerReviewStatus: peerValidated.result.peerReviewStatus,
            humanReviewTaskStatus: peerValidated.targetTask.status,
          },
          consultation: consultationSnapshot.targetConsultation,
        },
        null,
        2,
      )}\n`,
      'utf8',
    );

    console.log('Governance smoke passed');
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
  }, 'governance smoke server start', timeoutMs, 250);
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
