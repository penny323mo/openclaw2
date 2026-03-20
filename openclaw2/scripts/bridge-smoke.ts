import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const reportsDir = path.join(rootDir, 'output', 'reports');
const smokePort = Number(process.env.BRIDGE_SMOKE_PORT ?? 4344);
const baseUrl = `http://127.0.0.1:${smokePort}`;

type BridgeRequestEnvelope = {
  kind?: string;
  request?: {
    taskId?: string;
  } & Record<string, unknown>;
};

async function main() {
  const report: Record<string, unknown> = {
    runAt: new Date().toISOString(),
    baseUrl,
    bridgeUrl: null,
    requestCount: 0,
    dispatch: null,
    events: [],
  };
  const bridgeRequests: BridgeRequestEnvelope[] = [];
  let tempDir: string | null = null;
  let bridgeServer: Awaited<ReturnType<typeof startBridgeServer>> | null = null;
  let appServer: ReturnType<typeof startAppServer> | null = null;

  try {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'openclaw-bridge-smoke-'));
    bridgeServer = await startBridgeServer(bridgeRequests);
    report.bridgeUrl = bridgeServer.url;
    appServer = startAppServer(tempDir, bridgeServer.url);
    await waitForServer();

    const initial = await getSnapshot();
    assert.equal(initial.openClaw.writeCapabilities.dispatchTaskAssignment, 'available');

    const task = await post('/api/tasks', {
      title: 'Bridge smoke: live dispatch assignment',
      description: 'Verify that force assignment crosses the live bridge boundary and records the round-trip.',
      source: 'human',
      priority: 'P1',
      mode: 'self_claimable',
      requestedRole: 'builder',
      tags: ['bridge-smoke'],
    });

    await post(`/api/tasks/${task.id}/assign`, {
      agentId: 'agent-build-01',
      mode: 'force_assigned',
    });

    const dispatchSnapshot = await waitFor(async () => {
      const snapshot = await getSnapshot();
      const target = snapshot.tasks.find((entry: any) => entry.id === task.id);
      if (!target) {
        return null;
      }

      if (target.bridgeDispatch.status === 'delivered' && snapshot.openClaw.lastDispatch?.taskId === task.id) {
        return { snapshot, task: target };
      }

      return null;
    }, 'live dispatch delivery');

    const dispatchEvents = dispatchSnapshot.snapshot.events
      .filter((event: any) => event.entityId === task.id && event.area === 'openclaw')
      .map((event: any) => event.message);

    assert.ok(dispatchEvents.some((message: string) => message.includes('Assignment dispatch requested')));
    assert.ok(dispatchEvents.some((message: string) => message.includes('Assignment dispatch acknowledged')));
    assert.equal(bridgeRequests.length, 1);
    assert.equal(bridgeRequests[0]?.kind, 'dispatchTaskAssignment');
    assert.equal(bridgeRequests[0]?.request?.taskId, task.id);

    report.requestCount = bridgeRequests.length;
    report.dispatch = {
      taskId: dispatchSnapshot.task.id,
      taskStatus: dispatchSnapshot.task.status,
      bridgeStatus: dispatchSnapshot.task.bridgeDispatch.status,
      transport: dispatchSnapshot.task.bridgeDispatch.transport,
      lastAttemptAt: dispatchSnapshot.task.bridgeDispatch.lastAttemptAt,
      lastCompletedAt: dispatchSnapshot.task.bridgeDispatch.lastCompletedAt,
      lastDispatch: dispatchSnapshot.snapshot.openClaw.lastDispatch,
    };
    report.events = dispatchEvents;
    report.bridgeRequest = bridgeRequests[0];

    await mkdir(reportsDir, { recursive: true });
    await writeFile(path.join(reportsDir, 'bridge-summary.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');

    console.log('Bridge smoke passed');
  } finally {
    if (appServer) {
      await stopChild(appServer);
    }

    if (bridgeServer) {
      const activeBridgeServer = bridgeServer.server;
      await new Promise<void>((resolve, reject) => {
        activeBridgeServer.close((error) => {
          if (error) {
            reject(error);
            return;
          }

          resolve();
        });
      });
    }

    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
    }
  }
}

async function startBridgeServer(requests: BridgeRequestEnvelope[]) {
  const server = createServer(async (request, response) => {
    if (request.method !== 'POST' || request.url !== '/dispatch') {
      response.writeHead(404).end();
      return;
    }

    const body = await readRequestBody(request);
    const parsed = JSON.parse(body) as BridgeRequestEnvelope;
    requests.push(parsed);

    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(
      JSON.stringify({
        outcome: 'delivered',
        acceptedAt: new Date().toISOString(),
        retryEligible: false,
        metadata: {
          bridge: 'bridge-smoke-http',
        },
      }),
    );
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const address = server.address();
  assert.ok(address && typeof address === 'object');

  return {
    server,
    url: `http://127.0.0.1:${address.port}/dispatch`,
  };
}

function startAppServer(tempDir: string, bridgeUrl: string) {
  const statePath = path.join(tempDir, 'state.json');
  const command = path.join(rootDir, 'node_modules', '.bin', 'tsx');
  const child = spawn(command, ['server/main.ts'], {
    cwd: rootDir,
    env: {
      ...process.env,
      PORT: String(smokePort),
      NODE_ENV: 'development',
      OPENCLAW_MODE: 'live',
      OPENCLAW_LIVE_STRICT: 'true',
      OPENCLAW_LIVE_DISPATCH_URL: bridgeUrl,
      OPENCLAW_STATE_PATH: statePath,
      OPENCLAW_SYNC_INTERVAL_MS: '1000',
      OPENCLAW_CLI_BIN: 'definitely-missing-openclaw',
      OPENCLAW_CLI_TIMEOUT_MS: '250',
      OPENCLAW_HEALTH_URL: 'http://127.0.0.1:9/',
      OPENCLAW_AGENT_ROOT: path.join(tempDir, 'missing-agent-root'),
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
  }, 'bridge smoke server start', timeoutMs, 250);
}

async function getSnapshot() {
  const response = await fetch(`${baseUrl}/api/snapshot`);
  if (!response.ok) {
    throw new Error(`GET /api/snapshot failed with ${response.status}`);
  }

  return response.json();
}

async function post(endpoint: string, body?: unknown) {
  const response = await fetch(`${baseUrl}${endpoint}`, {
    method: 'POST',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    throw new Error(`POST ${endpoint} failed with ${response.status}: ${await response.text()}`);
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

async function stopChild(child: ReturnType<typeof startAppServer>) {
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

async function readRequestBody(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  return Buffer.concat(chunks).toString('utf8');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
