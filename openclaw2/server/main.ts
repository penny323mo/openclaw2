import path from 'node:path';
import { fileURLToPath } from 'node:url';

import express from 'express';

import type {
  AddThreadCommentInput,
  ApproveThreadProposalInput,
  AssignTaskInput,
  ConvertProposalToTaskInput,
  CreateConsultationInput,
  CreateProposalInput,
  CreateTaskInput,
  CreateThreadInput,
  CreateThreadTaskInput,
  ExecutionAckInput,
  ExecutionProgressInput,
  ExecutionResultInput,
  ExecutionValidationInput,
  ProposalDecisionInput,
  RegisterWorkerInput,
  ResolveConsultationInput,
  ReviewInput,
  SeedThreadProposalInput,
  SubmitProposalForApprovalInput,
  TaskActionInput,
  TaskPriority,
  UpdateTaskCollaborationInput,
  WorkerClaimInput,
  WorkerHeartbeatInput,
} from '../shared/types';
import { loadAppConfig } from './config';
import { OpenClawService } from './openclaw/service';
import { OpenClawAdapter } from './openclaw-adapter/index';
import { AgentLoop } from './runtime/agent-loop';
import { OperationsEngine } from './runtime/engine';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const config = loadAppConfig(rootDir);
const port = config.port;

const engine = new OperationsEngine(config.statePath, new OpenClawService(config.openClaw), config.executionBridge);
await engine.init();
engine.start();

const agentLoop = new AgentLoop(engine, config.agentLoop);
agentLoop.start();

const openClawAdapter = new OpenClawAdapter(engine, config.openClawAdapter);
await openClawAdapter.start();

const app = express();
app.use(express.json());

app.get('/api/snapshot', (_request, response) => {
  response.json(engine.getSnapshot());
});

app.post('/api/tasks', async (request, response) => {
  try {
    const task = await engine.createTask(request.body as CreateTaskInput);
    response.status(201).json(task);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

app.post('/api/threads', async (request, response) => {
  try {
    const thread = await engine.createThread(request.body as CreateThreadInput);
    response.status(201).json(thread);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

app.post('/api/threads/:threadId/comments', async (request, response) => {
  try {
    const comment = await engine.addThreadComment(request.params.threadId, request.body as AddThreadCommentInput);
    response.status(201).json(comment);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

app.post('/api/threads/:threadId/proposals', async (request, response) => {
  try {
    const proposal = await engine.createProposal(request.params.threadId, request.body as CreateProposalInput);
    response.status(201).json(proposal);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

app.post('/api/threads/:threadId/tasks', async (request, response) => {
  try {
    const task = await engine.createTaskFromThread(request.params.threadId, request.body as CreateThreadTaskInput);
    response.status(201).json(task);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

app.post('/api/threads/:threadId/proposals/seed', async (request, response) => {
  try {
    const proposal = await engine.seedThreadProposal(request.params.threadId, request.body as SeedThreadProposalInput);
    response.status(201).json(proposal);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

app.post('/api/proposals/:proposalId/approve', async (request, response) => {
  try {
    const task = await engine.approveThreadProposal(
      request.params.proposalId,
      request.body as ApproveThreadProposalInput,
    );
    response.status(201).json(task);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

app.post('/api/proposals/:proposalId/submit', async (request, response) => {
  try {
    const proposal = await engine.submitProposalForApproval(
      request.params.proposalId,
      request.body as SubmitProposalForApprovalInput,
    );
    response.json(proposal);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

app.post('/api/proposals/:proposalId/decision/approve', async (request, response) => {
  try {
    const proposal = await engine.approveProposal(request.params.proposalId, request.body as ProposalDecisionInput);
    response.json(proposal);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

app.post('/api/proposals/:proposalId/decision/reject', async (request, response) => {
  try {
    const proposal = await engine.rejectProposal(request.params.proposalId, request.body as ProposalDecisionInput);
    response.json(proposal);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

app.post('/api/proposals/:proposalId/convert', async (request, response) => {
  try {
    const task = await engine.convertProposalToTask(request.params.proposalId, request.body as ConvertProposalToTaskInput);
    response.status(201).json(task);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

app.post('/api/tasks/:taskId/assign', async (request, response) => {
  try {
    const task = await engine.assignTask(request.params.taskId, request.body as AssignTaskInput);
    response.json(task);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

app.post('/api/tasks/:taskId/collaboration', async (request, response) => {
  try {
    const task = await engine.updateTaskCollaboration(
      request.params.taskId,
      request.body as UpdateTaskCollaborationInput,
    );
    response.json(task);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

app.post('/api/tasks/:taskId/consultations', async (request, response) => {
  try {
    const consultation = await engine.createConsultation(
      request.params.taskId,
      request.body as CreateConsultationInput,
    );
    response.status(201).json(consultation);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

app.post('/api/consultations/:consultationId/resolve', async (request, response) => {
  try {
    const consultation = await engine.resolveConsultation(
      request.params.consultationId,
      request.body as ResolveConsultationInput,
    );
    response.json(consultation);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

app.post('/api/tasks/:taskId/priority', async (request, response) => {
  try {
    const task = await engine.setPriority(request.params.taskId, request.body.priority as TaskPriority);
    response.json(task);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

app.post('/api/tasks/:taskId/actions', async (request, response) => {
  try {
    const task = await engine.applyTaskAction(request.params.taskId, request.body as TaskActionInput);
    response.json(task);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

app.post('/api/results/:resultId/review', async (request, response) => {
  try {
    const result = await engine.reviewResult(request.params.resultId, request.body as ReviewInput);
    response.json(result);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

app.post('/api/scheduler/:jobId/run', async (request, response) => {
  try {
    const job = await engine.runSchedulerJob(request.params.jobId);
    response.json(job);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

app.post('/api/openclaw/reprobe', async (_request, response) => {
  try {
    const status = await engine.reprobeOpenClaw();
    response.json(status);
  } catch (error) {
    response.status(500).json({ error: error instanceof Error ? error.message : 'Reprobe failed' });
  }
});

// ── Execution Bridge Routes ──────────────────────────────────────────

app.get('/api/execution/state', (_request, response) => {
  response.json(engine.getExecutionBridgeState());
});

app.post('/api/execution/workers/register', async (request, response) => {
  try {
    const worker = await engine.registerWorker(request.body as RegisterWorkerInput);
    response.status(201).json(worker);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Registration failed' });
  }
});

app.post('/api/execution/workers/:workerId/unregister', async (request, response) => {
  try {
    const ok = await engine.unregisterWorker(request.params.workerId);
    if (!ok) { response.status(404).json({ error: 'Worker not found' }); return; }
    response.json({ success: true });
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Unregister failed' });
  }
});

app.post('/api/execution/workers/:workerId/heartbeat', async (request, response) => {
  try {
    const ok = await engine.workerHeartbeat({ workerId: request.params.workerId, ...request.body } as WorkerHeartbeatInput);
    if (!ok) { response.status(404).json({ error: 'Worker not found' }); return; }
    response.json({ success: true });
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Heartbeat failed' });
  }
});

app.post('/api/execution/claim', async (request, response) => {
  try {
    const result = await engine.workerClaimTask(request.body as WorkerClaimInput);
    response.json(result);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Claim failed' });
  }
});

app.post('/api/execution/ack', async (request, response) => {
  try {
    const ok = await engine.workerAckExecution(request.body as ExecutionAckInput);
    if (!ok) { response.status(400).json({ error: 'Acknowledgement failed — check workerId, taskId, and task status' }); return; }
    response.json({ success: true });
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Ack failed' });
  }
});

app.post('/api/execution/progress', async (request, response) => {
  try {
    const ok = await engine.reportExecutionProgress(request.body as ExecutionProgressInput);
    if (!ok) { response.status(400).json({ error: 'Progress report failed — check workerId, taskId, and task status' }); return; }
    response.json({ success: true });
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Progress failed' });
  }
});

app.post('/api/execution/result', async (request, response) => {
  try {
    const result = await engine.submitExecutionResult(request.body as ExecutionResultInput);
    if (!result) { response.status(400).json({ error: 'Result submission failed — check workerId, taskId, and task status' }); return; }
    response.status(201).json(result);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Result failed' });
  }
});

app.post('/api/execution/validation', async (request, response) => {
  try {
    const ok = await engine.submitExecutionValidation(request.body as ExecutionValidationInput);
    if (!ok) { response.status(400).json({ error: 'Validation submission failed — check workerId, taskId, and result' }); return; }
    response.json({ success: true });
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : 'Validation failed' });
  }
});

// ── OpenClaw Adapter Routes ──────────────────────────────────────────

app.get('/api/openclaw-adapter/state', (_request, response) => {
  response.json(openClawAdapter.getState());
});

app.get('/api/stream', (request, response) => {
  response.setHeader('Content-Type', 'text/event-stream');
  response.setHeader('Cache-Control', 'no-cache');
  response.setHeader('Connection', 'keep-alive');
  response.flushHeaders?.();

  const send = () => {
    response.write(`event: snapshot\n`);
    response.write(`data: ${JSON.stringify(engine.getSnapshot())}\n\n`);
  };

  send();
  const unsubscribe = engine.subscribe((snapshot) => {
    response.write(`event: snapshot\n`);
    response.write(`data: ${JSON.stringify(snapshot)}\n\n`);
  });

  request.on('close', () => {
    unsubscribe();
    response.end();
  });
});

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(distDir));

  app.get('*', (_request, response) => {
    response.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(port, () => {
  console.log(`OpenClaw Operations Panel API listening on http://localhost:${port}`);
});
