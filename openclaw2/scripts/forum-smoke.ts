import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { OperationsSnapshot } from '../shared/types';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const reportsDir = path.join(rootDir, 'output', 'reports');
const smokePort = Number(process.env.FORUM_SMOKE_PORT ?? 4346);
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
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'openclaw-forum-smoke-'));
    serverProcess = startServer(tempDir);
    await waitForServer();

    const initial = await getSnapshot();
    assert.ok(Array.isArray(initial.forum.threads));
    report.steps = [
      ...(report.steps as unknown[]),
      {
        step: 'initial',
        result: 'ok',
        detail: `Seed threads ${initial.forum.threads.length}`,
      },
    ];

    const thread = await post('/api/threads', {
      title: 'Forum smoke: route discussion into linked tasks',
      body: 'Create a real discussion, add operator context, then turn it into tracked work with watcher hints.',
      createdBy: 'operator',
      tags: ['dispatch', 'review', 'backend'],
    });

    await post(`/api/threads/${thread.id}/comments`, {
      authorType: 'human',
      authorId: 'operator',
      body: 'Need the task engine and the forum layer to stay attached after execution.',
      metadata: {
        intent: 'discussion',
      },
    });

    const directTask = await post(`/api/threads/${thread.id}/tasks`, {
      requestedRole: 'builder',
      priority: 'P1',
      mode: 'self_claimable',
    });

    const linkedSnapshot = await waitFor(async () => {
      const snapshot = await getSnapshot();
      const targetThread = snapshot.forum.threads.find((entry) => entry.id === thread.id);
      const targetTask = snapshot.tasks.find((entry) => entry.id === directTask.id);
      if (!targetThread || !targetTask) {
        return null;
      }

      if (targetThread.linkedTaskIds.includes(directTask.id) && targetTask.discussionThreadId === thread.id) {
        return { snapshot, targetThread, targetTask };
      }

      return null;
    }, 'direct thread to task linkage');

    assert.ok(linkedSnapshot.targetThread.suggestions.length > 0);
    report.steps = [
      ...(report.steps as unknown[]),
      {
        step: 'thread-to-task',
        result: 'ok',
        detail: `Linked task ${directTask.id} with ${linkedSnapshot.targetThread.suggestions.length} watcher hint(s)`,
      },
    ];

    const proposal = await post(`/api/threads/${thread.id}/proposals/seed`, {
      type: 'task',
      submitForApproval: true,
    });
    assert.equal(proposal.seeded, true);
    assert.equal(proposal.approvalStatus, 'waiting_approval');

    const approvedProposalTask = await post(`/api/proposals/${proposal.id}/approve`, {
      mode: 'self_claimable',
      priority: 'P2',
    });

    const implementedProposal = await waitFor(async () => {
      const snapshot = await getSnapshot();
      const targetProposal = snapshot.forum.proposals.find((entry) => entry.id === proposal.id);
      const targetThread = snapshot.forum.threads.find((entry) => entry.id === thread.id);
      return targetProposal?.createdTaskId === approvedProposalTask.id && targetThread?.linkedTaskIds.includes(approvedProposalTask.id)
        ? { snapshot, targetProposal, targetThread }
        : null;
    }, 'proposal approval linkage');

    report.steps = [
      ...(report.steps as unknown[]),
      {
        step: 'proposal-approval',
        result: 'ok',
        detail: `Proposal ${proposal.id} implemented as ${approvedProposalTask.id}`,
      },
    ];

    const resultSnapshot = await waitFor(async () => {
      const snapshot = await getSnapshot();
      const targetTask = snapshot.tasks.find((entry) => entry.id === directTask.id);
      const resultComment = snapshot.forum.comments.find(
        (comment) => comment.threadId === thread.id && comment.metadata?.summaryLabel === 'task-result' && comment.metadata?.derivedTaskId === directTask.id,
      );
      return targetTask?.status === 'ready_for_human_review' && resultComment ? { snapshot, targetTask, resultComment } : null;
    }, 'task result forum reply', 25000, 750);

    assert.ok(resultSnapshot.resultComment.body.includes('submitted a result'));

    await post(`/api/results/${resultSnapshot.targetTask.resultId}/review`, {
      decision: 'approve',
      comment: 'Forum smoke approval',
    });

    const approvedSnapshot = await waitFor(async () => {
      const snapshot = await getSnapshot();
      const reviewComment = snapshot.forum.comments.find(
        (comment) => comment.threadId === thread.id && comment.metadata?.summaryLabel === 'review-approve',
      );
      const targetTask = snapshot.tasks.find((entry) => entry.id === directTask.id);
      return targetTask?.status === 'done' && reviewComment ? { snapshot, targetTask, reviewComment } : null;
    }, 'review reply on thread');

    report.steps = [
      ...(report.steps as unknown[]),
      {
        step: 'thread-replies',
        result: 'ok',
        detail: `Thread captured task-result and review-approve comments for ${directTask.id}`,
      },
    ];

    const persisted = JSON.parse(await readFile(path.join(tempDir, 'state.json'), 'utf8')) as OperationsSnapshot;
    const persistedThread = persisted.forum.threads.find((entry) => entry.id === thread.id);
    const persistedProposal = persisted.forum.proposals.find((entry) => entry.id === proposal.id);
    const persistedTask = persisted.tasks.find((entry) => entry.id === directTask.id);

    assert.ok(persistedThread);
    assert.ok(persistedThread?.linkedTaskIds.includes(directTask.id));
    assert.ok(persistedThread?.linkedTaskIds.includes(approvedProposalTask.id));
    assert.equal(persistedProposal?.createdTaskId, approvedProposalTask.id);
    assert.equal(persistedTask?.discussionThreadId, thread.id);

    const summary = {
      thread: {
        id: persistedThread?.id,
        status: persistedThread?.status,
        tags: persistedThread?.tags,
        linkedTaskIds: persistedThread?.linkedTaskIds,
        commentCount: persistedThread?.commentCount,
        suggestions: persistedThread?.suggestions,
      },
      tasks: persisted.tasks
        .filter((entry) => entry.discussionThreadId === thread.id)
        .map((entry) => ({
          id: entry.id,
          title: entry.title,
          status: entry.status,
          source: entry.source,
        })),
      proposals: persisted.forum.proposals.filter((entry) => entry.createdFromThreadId === thread.id),
      comments: persisted.forum.comments
        .filter((entry) => entry.threadId === thread.id)
        .map((entry) => ({
          id: entry.id,
          authorType: entry.authorType,
          summaryLabel: entry.metadata?.summaryLabel ?? null,
          derivedTaskId: entry.metadata?.derivedTaskId ?? null,
        })),
    };

    await mkdir(reportsDir, { recursive: true });
    await writeFile(
      path.join(reportsDir, 'forum-summary.json'),
      `${JSON.stringify(
        {
          ...report,
          finalSnapshot: {
            threadCount: approvedSnapshot.snapshot.forum.threads.length,
            linkedTaskCount: summary.tasks.length,
          },
          summary,
        },
        null,
        2,
      )}\n`,
      'utf8',
    );

    console.log('Forum smoke passed');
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
  }, 'forum smoke server start', timeoutMs, 250);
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

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
