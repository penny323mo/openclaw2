import { randomUUID } from 'node:crypto';

import type {
  AddThreadCommentInput,
  AgentRecord,
  AgentRole,
  AdapterMode,
  ApproveThreadProposalInput,
  AssignTaskInput,
  BridgeDispatchOutcome,
  ConsultationRecord,
  ConvertProposalToTaskInput,
  CreateConsultationInput,
  CreateProposalInput,
  CreateThreadInput,
  CreateThreadTaskInput,
  CreateTaskInput,
  DispatchTaskAssignmentRequest,
  EventArea,
  EventLevel,
  EventRecord,
  OpenClawStatus,
  OperationsSnapshot,
  OperationsState,
  PeerReviewStatus,
  ProposalApprovalStatus,
  ProposalDecisionInput,
  ProposalRecord,
  ProposalType,
  ResultRecord,
  ResolveConsultationInput,
  ReviewDecision,
  ReviewInput,
  SchedulerJobRecord,
  SeedThreadProposalInput,
  SubmitProposalForApprovalInput,
  SummaryMetrics,
  TaskEntrySource,
  ThreadCommentAuthorType,
  ThreadCommentMetadata,
  ThreadCommentRecord,
  ThreadRecord,
  ThreadRoutingSuggestion,
  ThreadType,
  TaskBridgeDispatchState,
  TaskActionInput,
  TaskMode,
  TaskPriority,
  TaskRecord,
  TaskRoutingHint,
  TaskSource,
  TaskStatus,
  UpdateTaskCollaborationInput,
} from '../../shared/types';
import { ROLE_LABELS } from '../../shared/types';
import type { AgentLoopActionType, AgentActionRecord, ValidationReport, AgentLoopState } from '../../shared/types';
import type {
  ExecutionBridgeState,
  ExternalWorkerRecord,
  RegisterWorkerInput,
  WorkerClaimInput,
  WorkerClaimResponse,
  ExecutionAckInput,
  ExecutionProgressInput,
  ExecutionResultInput,
  ExecutionValidationInput,
  WorkerHeartbeatInput,
  ExecutionAuditEntry,
  ExecutionAuditType,
  ExecutionOrigin,
  WorkerHealthState,
} from '../../shared/types';
import type { ExecutionBridgeConfig } from '../config';
import { OpenClawService } from '../openclaw/service';
import { createDefaultAgentLoopState } from './agent-loop';
import { FileStore } from './store';

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  P1: 400,
  P2: 300,
  P3: 200,
  P4: 100,
};

const SOURCE_WEIGHT: Record<TaskSource, number> = {
  human: 60,
  follow_up: 35,
  scheduled: 15,
  agent_idea: 0,
};

const EXECUTION_DURATION_MS: Record<TaskPriority, number> = {
  P1: 5000,
  P2: 6500,
  P3: 8000,
  P4: 10000,
};

const PEER_REVIEW_DELAY_MS = 1800;
const HUMAN_REVIEW_DELAY_MS = 900;
const MAX_CONSECUTIVE_AGENT_REPLIES = 2;

const THREAD_LIMITS = {
  work: {
    maxThreadsPerHour: 3,
    maxRepliesPerThread: 12,
    maxRepliesPerHour: 12,
    inactivityHours: 24,
  },
  proposal: {
    maxThreadsPerHour: 3,
    maxRepliesPerThread: 10,
    maxRepliesPerHour: 10,
    inactivityHours: 24,
  },
  consultation: {
    maxThreadsPerHour: 4,
    maxRepliesPerThread: 10,
    maxRepliesPerHour: 14,
    inactivityHours: 18,
  },
  social: {
    maxThreadsPerHour: 1,
    maxRepliesPerThread: 4,
    maxRepliesPerHour: 6,
    inactivityHours: 6,
  },
} as const;

const IDEA_TEMPLATES = [
  {
    title: 'Explore alternative triage hints for blocked work',
    description:
      'Generate a lightweight experiment for clustering blocked tasks by likely dependency so operators can spot rescue patterns faster.',
    requestedRole: 'researcher' as const,
    tags: ['exploration', 'triage'],
  },
  {
    title: 'Prototype a higher-signal review handoff format',
    description:
      'Try a different result packaging format that puts operator decisions, evidence, and follow-up hooks in one concise packet.',
    requestedRole: 'builder' as const,
    tags: ['ux', 'handoff'],
  },
  {
    title: 'Investigate a calmer backlog aging signal',
    description:
      'Design a small metric experiment that highlights quiet queue risk without flooding the operator view with noise.',
    requestedRole: 'researcher' as const,
    tags: ['metrics', 'operations'],
  },
];

const THREAD_ROLE_SIGNALS: Record<Exclude<AgentRole, 'any'>, string[]> = {
  builder: ['bug', 'build', 'implementation', 'backend', 'frontend', 'feature', 'refactor', 'fix', 'api'],
  researcher: ['investigate', 'analysis', 'triage', 'incident', 'latency', 'exploration', 'research'],
  reviewer: ['review', 'risk', 'validation', 'qa', 'regression', 'audit'],
  scheduler: ['split', 'follow-up', 'blocked', 'backlog', 'cadence', 'handoff'],
  idea_agent: ['ui', 'ux', 'copy', 'design', 'concept', 'experience'],
  operator: ['decision', 'approval', 'ops', 'handoff', 'operator', 'policy'],
  integration: ['bridge', 'dispatch', 'runtime', 'integration', 'gateway', 'probe', 'live'],
};

const QUEUED_STATUSES: TaskStatus[] = [
  'queued',
  'claimed',
  'executing',
  'in_progress',
  'submitted',
  'submitted_for_peer_review',
  'peer_approved',
  'ready_for_human_review',
];
const DISPATCH_READY_OUTCOMES: BridgeDispatchOutcome[] = ['accepted', 'delivered'];
const DISPATCH_FAILURE_OUTCOMES: BridgeDispatchOutcome[] = ['rejected', 'failed', 'timeout', 'unsupported', 'unavailable'];

type SnapshotListener = (snapshot: OperationsSnapshot) => void;

export class OperationsEngine {
  private readonly store: FileStore;
  private readonly openClawService: OpenClawService;
  private readonly executionBridgeConfig: ExecutionBridgeConfig;
  private readonly listeners = new Set<SnapshotListener>();
  private readonly timers: NodeJS.Timeout[] = [];
  private persistChain = Promise.resolve();
  private state: OperationsState;

  constructor(persistencePath: string, openClawService: OpenClawService, executionBridgeConfig?: ExecutionBridgeConfig) {
    this.store = new FileStore(persistencePath);
    this.openClawService = openClawService;
    this.executionBridgeConfig = executionBridgeConfig ?? {
      enabled: false,
      heartbeatStaleMs: 30000,
      heartbeatDeadMs: 90000,
      tickIntervalMs: 5000,
      maxAuditTrailEntries: 200,
    };
    this.state = createSeedState(this.store.getPath());
  }

  async init() {
    const loaded = await this.store.load();
    this.state = loaded ?? createSeedState(this.store.getPath());
    this.normalizeLoadedState();
    this.state.runtimeDebug.persistencePath = this.store.getPath();
    this.state.runtimeDebug.recoveredTaskIds = this.recoverInFlightWork();
    await this.syncOpenClaw(true);
    this.refreshDerivedState();
    await this.commit();
  }

  start() {
    if (this.timers.length > 0) {
      return;
    }

    this.timers.push(setInterval(() => void this.safeTick(() => this.heartbeatTick()), 5000));
    this.timers.push(setInterval(() => void this.safeTick(() => this.dispatcherTick()), 1500));
    this.timers.push(setInterval(() => void this.safeTick(() => this.executionTick()), 1500));
    this.timers.push(setInterval(() => void this.safeTick(() => this.schedulerTick()), 3000));
    this.timers.push(setInterval(() => void this.safeTick(() => this.healthTick()), 5000));
    if (this.executionBridgeConfig.enabled) {
      this.timers.push(setInterval(() => void this.safeTick(() => this.executionBridgeTick()), this.executionBridgeConfig.tickIntervalMs));
    }
  }

  stop() {
    for (const timer of this.timers) {
      clearInterval(timer);
    }

    this.timers.length = 0;
  }

  subscribe(listener: SnapshotListener) {
    this.listeners.add(listener);
    listener(this.getSnapshot());

    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): OperationsSnapshot {
    const snapshot = structuredClone(this.state);
    snapshot.runtimeDebug.queueOrder = this.rankQueuedTasks().map((task) => task.id);
    return {
      ...snapshot,
      summary: this.computeSummary(snapshot),
    };
  }

  async createTask(input: CreateTaskInput) {
    const source = input.source ?? 'human';
    const task = this.buildTaskRecord({
      ...input,
      source,
      taskSource: input.taskSource ?? deriveTaskEntrySource(source),
      originThreadId: input.originThreadId ?? input.discussionThreadId ?? null,
    });

    if (task.mode === 'force_assigned' && !task.assignedAgentId) {
      throw new Error('Force-assigned tasks require an assigned agent.');
    }

    this.applyRoutingGuard(task);
    this.state.tasks.push(task);
    this.ensureWorkshopThread(task);
    this.linkTaskThreads(task);
    this.recordEvent('info', 'task', `Task queued: ${task.title}`, 'task', task.id, {
      priority: task.priority,
      source: task.source,
      taskSource: task.taskSource,
      mode: task.mode,
    });

    if (task.taskSource === 'human') {
      this.state.workspace.activeObjective = task.title;
    }

    if (task.mode === 'force_assigned' && task.assignedAgentId && task.status === 'queued') {
      const agent = this.findAgent(task.assignedAgentId);
      if (agent) {
        await this.ensureAssignmentDispatch(task, agent, 'create');
        return task;
      }
    }

    await this.commit();
    return task;
  }

  async createThread(input: CreateThreadInput) {
    const title = input.title.trim();
    const body = input.body.trim();
    if (!title || !body) {
      throw new Error('Threads require both a title and body.');
    }

    const createdByType = input.createdByType ?? inferAuthorType(input.createdBy);
    const createdBy = input.createdBy.trim() || 'operator';
    const threadType = input.threadType ?? 'work';
    if (createdByType === 'agent') {
      this.enforceAgentThreadRateLimit(createdBy, threadType);
    }

    const now = new Date().toISOString();
    const thread: ThreadRecord = {
      id: this.createId('thread'),
      title,
      body,
      type: threadType,
      createdBy,
      createdByType,
      createdAt: now,
      status: 'open',
      tags: normalizeTags(input.tags),
      linkedTaskIds: [],
      linkedProposalIds: [],
      primaryTaskId: input.primaryTaskId ?? null,
      consultationId: input.consultationId ?? null,
      originThreadId: input.originThreadId ?? null,
      latestDecision: null,
      latestDecisionAt: null,
      commentCount: 0,
      lastActivityAt: now,
      closedAt: null,
      autoClosed: false,
      suggestions: [],
    };

    this.state.forum.threads.unshift(thread);
    this.recordEvent('info', 'forum', `Thread opened: ${thread.title}`, 'workspace', this.state.workspace.id, {
      threadId: thread.id,
      createdBy: thread.createdBy,
      threadType: thread.type,
    });
    await this.commit();
    return thread;
  }

  async addThreadComment(threadId: string, input: AddThreadCommentInput) {
    const thread = this.requireThread(threadId);
    if (thread.closedAt && input.authorType !== 'system') {
      throw new Error('Closed threads cannot receive new discussion comments.');
    }

    const body = input.body.trim();
    if (!body) {
      throw new Error('Comments require a body.');
    }

    if (input.authorType === 'agent') {
      this.enforceAgentCommentGuardrails(thread, input.authorId.trim() || 'unknown');
    }

    const comment = this.appendThreadComment(thread, {
      authorType: input.authorType,
      authorId: input.authorId.trim() || 'unknown',
      body,
      metadata: input.metadata,
    });
    this.captureConsultationSuggestion(thread, comment);
    this.applyThreadReplyClosure(thread);

    this.recordEvent('info', 'forum', `Comment added to ${thread.title}`, 'workspace', this.state.workspace.id, {
      threadId,
      commentId: comment.id,
      authorType: comment.authorType,
    });
    await this.commit();
    return comment;
  }

  async createTaskFromThread(threadId: string, input: CreateThreadTaskInput) {
    const thread = this.requireThread(threadId);
    const proposal = input.proposalId ? this.requireProposal(input.proposalId) : null;
    if (proposal && proposal.createdFromThreadId !== thread.id) {
      throw new Error('Proposal does not belong to this thread.');
    }
    if (proposal && proposal.approvalStatus !== 'approved') {
      throw new Error(`Proposal must be approved before conversion. Current status: ${proposal.approvalStatus}.`);
    }

    const task = await this.createTask({
      title: input.title?.trim() || thread.title,
      description: input.description?.trim() || thread.body,
      source: input.source ?? (proposal ? 'agent_idea' : 'human'),
      taskSource: input.taskSource ?? (proposal ? 'approved_proposal' : 'human'),
      priority: input.priority ?? (proposal ? 'P2' : 'P1'),
      mode: input.mode,
      requestedRole: proposal?.suggestedRole ?? input.requestedRole,
      assignedAgentId: input.assignedAgentId ?? null,
      taskOwnerAgentId: input.taskOwnerAgentId ?? input.assignedAgentId ?? null,
      collaboratorAgentIds: input.collaboratorAgentIds ?? [],
      validatorAgentId: input.validatorAgentId ?? this.pickValidatorAgent(input.assignedAgentId ?? null),
      discussionThreadId: thread.id,
      originThreadId: thread.id,
      createdFromProposalId: proposal?.id ?? null,
      tags: normalizeTags([...(thread.tags ?? []), ...(input.tags ?? [])]),
    });

    this.setThreadDecision(thread, proposal ? 'proposal-converted-to-task' : 'task-created', task.updatedAt);
    this.linkTaskThreads(task);
    this.appendThreadComment(thread, {
      authorType: 'system',
      authorId: 'forum-bridge',
      body: proposal
        ? `Proposal approved and explicitly converted into task "${task.title}".`
        : `Thread converted into task "${task.title}" by direct human action.`,
      metadata: {
        intent: 'status_update',
        derivedTaskId: task.id,
        proposalId: proposal?.id ?? null,
        taskStatus: task.status,
        taskSource: task.taskSource,
        summaryLabel: proposal ? 'proposal-approved' : 'thread-task-created',
      },
    });

    if (proposal) {
      proposal.approvalStatus = 'converted_to_task';
      proposal.createdTaskId = task.id;
      proposal.updatedAt = new Date().toISOString();
    }

    this.recordEvent('info', 'forum', `Thread linked to task: ${thread.title} -> ${task.title}`, 'task', task.id, {
      threadId: thread.id,
      proposalId: proposal?.id ?? null,
    });
    await this.commit();
    return task;
  }

  async createProposal(threadId: string, input: CreateProposalInput) {
    const thread = this.requireThread(threadId);
    const title =
      input.title?.trim() ||
      `${capitalizeFirst(thread.type)} proposal: ${thread.title}`;
    const description = input.description.trim();
    if (!description) {
      throw new Error('Proposals require a description.');
    }

    const proposal = this.appendProposal(thread, {
      type: 'task',
      originType: input.originType ?? 'thread',
      createdBy: input.createdBy.trim() || 'operator',
      createdByType: input.createdByType ?? inferAuthorType(input.createdBy),
      title,
      description,
      approvalStatus: input.submitForApproval ? 'waiting_approval' : 'proposed',
      approvedBy: null,
      createdTaskId: null,
      suggestedRole: input.suggestedRole,
      assignedAgentId: input.assignedAgentId ?? null,
      submittedForApprovalAt: input.submitForApproval ? new Date().toISOString() : null,
      approvedAt: null,
      rejectedAt: null,
      seeded: input.seeded ?? false,
      mock: input.mock ?? false,
    });

    const comment = this.appendThreadComment(thread, {
      authorType: proposal.createdByType,
      authorId: proposal.createdBy,
      body: proposal.description,
      metadata: {
        intent: 'proposal',
        proposalId: proposal.id,
        proposalStatus: proposal.approvalStatus,
        seeded: proposal.seeded,
        mock: proposal.mock,
        summaryLabel: proposal.approvalStatus === 'waiting_approval' ? 'proposal-awaiting-approval' : 'proposal-draft',
      },
    });
    proposal.commentId = comment.id;
    this.setThreadDecision(thread, 'proposal-created', proposal.updatedAt);
    this.recordEvent('info', 'governance', `Proposal created from thread ${thread.title}`, 'proposal', proposal.id, {
      threadId: thread.id,
      status: proposal.approvalStatus,
    });
    await this.commit();
    return proposal;
  }

  async submitProposalForApproval(proposalId: string, input: SubmitProposalForApprovalInput = {}) {
    const proposal = this.requireProposal(proposalId);
    if (proposal.approvalStatus !== 'proposed') {
      throw new Error(`Only proposed drafts can be sent for approval. Current status: ${proposal.approvalStatus}.`);
    }

    proposal.approvalStatus = 'waiting_approval';
    proposal.submittedForApprovalAt = new Date().toISOString();
    proposal.updatedAt = proposal.submittedForApprovalAt;
    const thread = this.findThread(proposal.createdFromThreadId);
    if (thread) {
      this.setThreadDecision(thread, 'proposal-awaiting-approval', proposal.updatedAt);
      this.appendThreadComment(thread, {
        authorType: 'system',
        authorId: input.submittedBy?.trim() || 'approval-queue',
        body: `Proposal "${proposal.title}" was submitted to the human approval queue.`,
        metadata: {
          intent: 'status_update',
          proposalId: proposal.id,
          proposalStatus: proposal.approvalStatus,
          summaryLabel: 'proposal-awaiting-approval',
        },
      });
    }
    this.recordEvent('info', 'governance', `Proposal submitted for approval: ${proposal.title}`, 'proposal', proposal.id, {
      submittedBy: input.submittedBy ?? 'approval-queue',
    });
    await this.commit();
    return proposal;
  }

  async approveProposal(proposalId: string, input: ProposalDecisionInput = {}) {
    const proposal = this.requireProposal(proposalId);
    if (!['proposed', 'waiting_approval'].includes(proposal.approvalStatus)) {
      throw new Error(`Proposal is already ${proposal.approvalStatus}.`);
    }

    if (proposal.approvalStatus === 'proposed') {
      proposal.submittedForApprovalAt ??= new Date().toISOString();
    }
    proposal.approvalStatus = 'approved';
    proposal.approvedBy = input.decidedBy?.trim() || 'operator';
    proposal.approvedAt = new Date().toISOString();
    proposal.updatedAt = proposal.approvedAt;
    const thread = this.findThread(proposal.createdFromThreadId);
    if (thread) {
      this.setThreadDecision(thread, 'proposal-approved', proposal.updatedAt);
      this.appendThreadComment(thread, {
        authorType: 'system',
        authorId: proposal.approvedBy,
        body: `Proposal "${proposal.title}" was approved and can now be converted into a task.`,
        metadata: {
          intent: 'status_update',
          proposalId: proposal.id,
          proposalStatus: proposal.approvalStatus,
          summaryLabel: 'proposal-approved',
        },
      });
    }
    this.recordEvent('info', 'governance', `Proposal approved: ${proposal.title}`, 'proposal', proposal.id, {
      approvedBy: proposal.approvedBy,
    });
    await this.commit();
    return proposal;
  }

  async rejectProposal(proposalId: string, input: ProposalDecisionInput = {}) {
    const proposal = this.requireProposal(proposalId);
    if (['rejected', 'converted_to_task'].includes(proposal.approvalStatus)) {
      throw new Error(`Proposal is already ${proposal.approvalStatus}.`);
    }

    proposal.approvalStatus = 'rejected';
    proposal.approvedBy = input.decidedBy?.trim() || 'operator';
    proposal.rejectedAt = new Date().toISOString();
    proposal.updatedAt = proposal.rejectedAt;
    const thread = this.findThread(proposal.createdFromThreadId);
    if (thread) {
      this.setThreadDecision(thread, 'proposal-rejected', proposal.updatedAt);
      this.appendThreadComment(thread, {
        authorType: 'system',
        authorId: proposal.approvedBy,
        body: `Proposal "${proposal.title}" was rejected.${input.comment ? ` Note: ${input.comment}` : ''}`,
        metadata: {
          intent: 'status_update',
          proposalId: proposal.id,
          proposalStatus: proposal.approvalStatus,
          summaryLabel: 'proposal-rejected',
        },
      });
    }
    this.recordEvent('warn', 'governance', `Proposal rejected: ${proposal.title}`, 'proposal', proposal.id, {
      decidedBy: proposal.approvedBy,
    });
    await this.commit();
    return proposal;
  }

  async convertProposalToTask(proposalId: string, input: ConvertProposalToTaskInput = {}) {
    const proposal = this.requireProposal(proposalId);
    if (proposal.approvalStatus !== 'approved') {
      throw new Error(`Only approved proposals may become tasks. Current status: ${proposal.approvalStatus}.`);
    }

    const thread = this.findThread(proposal.createdFromThreadId);
    const requestedRole = proposal.suggestedRole;
    if (thread) {
      return this.createTaskFromThread(thread.id, {
        proposalId: proposal.id,
        title: input.title,
        description: input.description ?? proposal.description,
        source: 'agent_idea',
        taskSource: 'approved_proposal',
        priority: input.priority ?? 'P2',
        mode: input.mode ?? (input.assignedAgentId ?? proposal.assignedAgentId ? 'force_assigned' : 'self_claimable'),
        requestedRole,
        assignedAgentId: input.assignedAgentId ?? proposal.assignedAgentId,
        taskOwnerAgentId: input.taskOwnerAgentId ?? input.assignedAgentId ?? proposal.assignedAgentId ?? null,
        collaboratorAgentIds: input.collaboratorAgentIds ?? [],
        validatorAgentId: input.validatorAgentId ?? this.pickValidatorAgent(input.assignedAgentId ?? proposal.assignedAgentId ?? null),
      });
    }

    const task = await this.createTask({
      title: input.title?.trim() || proposal.title.replace(/^Seeded /, ''),
      description: input.description?.trim() || proposal.description,
      source: 'agent_idea',
      taskSource: 'approved_proposal',
      priority: input.priority ?? 'P2',
      mode: input.mode ?? (input.assignedAgentId ?? proposal.assignedAgentId ? 'force_assigned' : 'self_claimable'),
      requestedRole,
      assignedAgentId: input.assignedAgentId ?? proposal.assignedAgentId,
      taskOwnerAgentId: input.taskOwnerAgentId ?? input.assignedAgentId ?? proposal.assignedAgentId ?? null,
      collaboratorAgentIds: input.collaboratorAgentIds ?? [],
      validatorAgentId: input.validatorAgentId ?? this.pickValidatorAgent(input.assignedAgentId ?? proposal.assignedAgentId ?? null),
      createdFromProposalId: proposal.id,
      originThreadId: null,
      discussionThreadId: null,
      tags: [],
    });

    proposal.approvalStatus = 'converted_to_task';
    proposal.createdTaskId = task.id;
    proposal.updatedAt = new Date().toISOString();
    await this.commit();
    return task;
  }

  async seedThreadProposal(threadId: string, input: SeedThreadProposalInput = {}) {
    const thread = this.requireThread(threadId);
    const topSuggestion = thread.suggestions[0] ?? this.suggestThreadRoles(thread)[0] ?? null;
    const suggestedRole = input.suggestedRole ?? topSuggestion?.role ?? 'builder';
    const suggestedAgent = this.state.agents.find((agent) => agent.role === suggestedRole) ?? null;
    const summary =
      input.summary?.trim() ||
      `Mock proposal: convert this discussion into a ${ROLE_LABELS[suggestedRole].toLowerCase()} task so the runtime can track delivery and review.`;
    const proposal = await this.createProposal(threadId, {
      title: `Seeded ${suggestedRole} proposal`,
      description: summary,
      createdBy: suggestedAgent?.id ?? `mock-${suggestedRole}`,
      createdByType: 'agent',
      originType: 'agent',
      suggestedRole,
      assignedAgentId: input.assignedAgentId ?? suggestedAgent?.id ?? null,
      submitForApproval: input.submitForApproval ?? false,
      seeded: true,
      mock: true,
    });
    const comment = proposal.commentId ? this.state.forum.comments.find((entry) => entry.id === proposal.commentId) : null;
    if (comment?.metadata) {
      comment.metadata.confidence = topSuggestion?.confidence ?? 0.72;
      comment.metadata.summaryLabel = 'seeded-mock-proposal';
    }

    this.recordEvent('info', 'forum', `Seeded mock proposal for ${thread.title}`, 'workspace', this.state.workspace.id, {
      threadId,
      proposalId: proposal.id,
      role: suggestedRole,
    });
    await this.commit();
    return proposal;
  }

  async approveThreadProposal(proposalId: string, input: ApproveThreadProposalInput = {}) {
    const proposal = this.requireProposal(proposalId);
    if (proposal.approvalStatus === 'proposed') {
      await this.submitProposalForApproval(proposal.id, {
        submittedBy: input.approvedBy,
      });
    }
    if (proposal.approvalStatus !== 'approved') {
      await this.approveProposal(proposal.id, {
        decidedBy: input.approvedBy,
      });
    }
    return this.convertProposalToTask(proposal.id, input);
  }

  async updateTaskCollaboration(taskId: string, input: UpdateTaskCollaborationInput) {
    const task = this.requireTask(taskId);
    if (input.taskOwnerAgentId !== undefined) {
      task.taskOwnerAgentId = input.taskOwnerAgentId ? this.requireAgent(input.taskOwnerAgentId).id : null;
    }

    if (input.validatorAgentId !== undefined) {
      const validatorId = input.validatorAgentId ? this.requireAgent(input.validatorAgentId).id : null;
      if (validatorId && validatorId === task.taskOwnerAgentId) {
        throw new Error('Validator must be different from the task owner.');
      }
      task.validatorAgentId = validatorId;
    }

    if (input.collaboratorAgentIds) {
      task.collaboratorAgentIds = uniqueIds(
        input.collaboratorAgentIds
          .map((agentId) => this.requireAgent(agentId).id)
          .filter((agentId) => agentId !== task.taskOwnerAgentId && agentId !== task.validatorAgentId),
      );
    }

    task.updatedAt = new Date().toISOString();
    this.recordEvent('info', 'governance', `Task collaboration updated for ${task.title}`, 'task', task.id, {
      owner: task.taskOwnerAgentId,
      validator: task.validatorAgentId,
      collaborators: task.collaboratorAgentIds.length,
    });
    await this.commit();
    return task;
  }

  async createConsultation(taskId: string, input: CreateConsultationInput) {
    const task = this.requireTask(taskId);
    const initiator = this.requireAgent(input.initiatorAgentId);
    const thread = await this.createThread({
      title: input.threadTitle?.trim() || `Consultation: ${task.title}`,
      body: input.question.trim(),
      createdBy: initiator.id,
      createdByType: 'agent',
      threadType: 'consultation',
      originThreadId: task.workshopThreadId ?? task.discussionThreadId ?? null,
      primaryTaskId: task.id,
    });

    const consultation: ConsultationRecord = {
      id: this.createId('consultation'),
      threadId: thread.id,
      taskId: task.id,
      initiatorAgentId: initiator.id,
      question: input.question.trim(),
      suggestions: [],
      decision: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.state.forum.consultations.push(consultation);
    thread.consultationId = consultation.id;
    task.consultationIds = uniqueIds([...task.consultationIds, consultation.id]);
    this.appendThreadComment(thread, {
      authorType: 'agent',
      authorId: initiator.id,
      body: input.question.trim(),
      metadata: {
        intent: 'consultation',
        consultationId: consultation.id,
        derivedTaskId: task.id,
        summaryLabel: 'consultation-opened',
      },
    });
    this.recordTaskThreadUpdate(
      task,
      `${initiator.name} opened a consultation thread for "${task.title}".`,
      {
        consultationId: consultation.id,
        derivedTaskId: task.id,
        summaryLabel: 'consultation-opened',
      },
      new Date().toISOString(),
    );
    this.recordEvent('info', 'governance', `Consultation opened for ${task.title}`, 'consultation', consultation.id, {
      threadId: thread.id,
      taskId: task.id,
      initiator: initiator.id,
    });
    await this.commit();
    return consultation;
  }

  async resolveConsultation(consultationId: string, input: ResolveConsultationInput) {
    const consultation = this.requireConsultation(consultationId);
    const thread = this.requireThread(consultation.threadId);
    consultation.decision = input.decision.trim();
    consultation.updatedAt = new Date().toISOString();
    this.setThreadDecision(thread, `consultation-decision: ${consultation.decision}`, consultation.updatedAt);
    this.appendThreadComment(thread, {
      authorType: 'system',
      authorId: 'consultation-gate',
      body: `Consultation decision recorded: ${consultation.decision}`,
      metadata: {
        intent: 'status_update',
        consultationId: consultation.id,
        consultationDecision: consultation.decision,
        derivedTaskId: consultation.taskId,
        summaryLabel: 'consultation-decision',
      },
    });
    const task = this.requireTask(consultation.taskId);
    this.recordTaskThreadUpdate(
      task,
      `Consultation decision for "${task.title}": ${consultation.decision}`,
      {
        intent: 'status_update',
        consultationId: consultation.id,
        consultationDecision: consultation.decision,
        derivedTaskId: task.id,
        summaryLabel: 'consultation-decision',
      },
      consultation.updatedAt,
    );
    this.recordEvent('info', 'governance', `Consultation resolved for ${task.title}`, 'consultation', consultation.id, {
      taskId: task.id,
    });
    await this.commit();
    return consultation;
  }

  async assignTask(taskId: string, input: AssignTaskInput) {
    const task = this.requireTask(taskId);
    const agent = this.requireAgent(input.agentId);
    task.assignedAgentId = agent.id;
    task.taskOwnerAgentId = agent.id;
    if (!task.validatorAgentId || task.validatorAgentId === agent.id) {
      task.validatorAgentId = this.pickValidatorAgent(agent.id);
    }
    task.mode = input.mode;
    resetBridgeDispatchState(
      task,
      input.mode === 'force_assigned' ? 'Assignment changed; awaiting bridge delivery.' : 'Task returned to self-claim mode.',
    );
    if (task.claimedByAgentId && task.claimedByAgentId !== agent.id) {
      const currentAgent = this.findAgent(task.claimedByAgentId);
      if (currentAgent?.currentTaskId === task.id) {
        this.releaseAgent(currentAgent);
      }
      task.claimedByAgentId = null;
    }
    task.updatedAt = new Date().toISOString();
    if (task.status === 'blocked') {
      task.status = 'queued';
      task.blockedReason = null;
    }
    this.applyRoutingGuard(task);
    this.recordEvent('info', 'task', `Task assigned: ${task.title} -> ${agent.name}`, 'task', task.id, {
      agentId: agent.id,
      mode: input.mode,
    });

    if (task.mode === 'force_assigned' && task.status === 'queued') {
      await this.ensureAssignmentDispatch(task, agent, 'assign');
      return task;
    }

    await this.commit();
    return task;
  }

  async setPriority(taskId: string, priority: TaskPriority) {
    const task = this.requireTask(taskId);
    task.priority = priority;
    task.updatedAt = new Date().toISOString();
    this.recordEvent('info', 'task', `Priority updated for ${task.title}`, 'task', task.id, {
      priority,
    });
    await this.commit();
    return task;
  }

  async applyTaskAction(taskId: string, input: TaskActionInput) {
    const task = this.requireTask(taskId);

    if (input.action === 'requeue') {
      task.status = 'queued';
      task.blockedReason = null;
      task.claimedByAgentId = null;
      task.claimStartedAt = null;
      task.executionStartedAt = null;
      task.executionDueAt = null;
      task.submittedAt = null;
      task.peerReviewDueAt = null;
      task.peerReviewedAt = null;
      task.humanReviewQueuedAt = null;
      task.reviewReadyAt = null;
      task.latestPeerReviewComment = null;
      const agent = this.findAgent(task.assignedAgentId);
      if (agent?.currentTaskId === task.id) {
        this.releaseAgent(agent);
      }
      resetBridgeDispatchState(
        task,
        task.mode === 'force_assigned' && task.assignedAgentId
          ? 'Task re-queued; a fresh bridge dispatch is required before execution resumes.'
          : null,
      );
      this.recordEvent('warn', 'task', `Task re-queued: ${task.title}`, 'task', task.id, {});
    }

    if (input.action === 'archive') {
      task.status = 'archived';
      this.recordEvent('info', 'task', `Task archived: ${task.title}`, 'task', task.id, {});
    }

    if (input.action === 'block') {
      task.status = 'blocked';
      task.blockedReason = input.comment ?? 'Operator blocked the task.';
      const agent = this.findAgent(task.claimedByAgentId);
      if (agent?.currentTaskId === task.id) {
        this.releaseAgent(agent);
      }
      this.recordEvent('warn', 'task', `Task blocked: ${task.title}`, 'task', task.id, {
        reason: task.blockedReason,
      });
    }

    if (input.action === 'allow_self_claim') {
      task.mode = 'self_claimable';
      task.assignedAgentId = null;
      resetBridgeDispatchState(task, 'Self-claim mode does not dispatch through the live bridge.');
      if (task.status === 'blocked') {
        task.status = 'queued';
        task.blockedReason = null;
      }
      this.recordEvent('info', 'task', `Self-claim restored for ${task.title}`, 'task', task.id, {});
    }

    task.updatedAt = new Date().toISOString();
    await this.commit();
    return task;
  }

  async reviewResult(resultId: string, input: ReviewInput) {
    const result = this.requireResult(resultId);
    const task = this.requireTask(result.taskId);
    const agent = this.requireAgent(result.agentId);
    if (!['ready_for_human_review', 'review'].includes(task.status)) {
      throw new Error(`Task is not ready for human review. Current status: ${task.status}.`);
    }

    const decisionAt = new Date().toISOString();
    result.updatedAt = decisionAt;
    result.reviewerComment = input.comment?.trim() || null;

    if (input.decision === 'approve') {
      result.reviewStatus = 'approved';
      task.status = 'done';
      agent.stats.approved += 1;
      this.recordEvent('info', 'review', `Approved result for ${task.title}`, 'result', result.id, {
        agentId: agent.id,
      });
    }

    if (input.decision === 'reject') {
      result.reviewStatus = 'rejected';
      task.status = 'rejected';
      agent.stats.rejected += 1;
      this.recordEvent('error', 'review', `Rejected result for ${task.title}`, 'result', result.id, {
        agentId: agent.id,
      });
    }

    if (input.decision === 'request_revision') {
      result.reviewStatus = 'revision_requested';
      task.status = 'revision_requested';
      agent.stats.revisionsRequested += 1;
      const followUpTask = this.createFollowUpTask(task, agent.id, input.comment);
      this.recordEvent(
        'warn',
        'review',
        `Revision requested for ${task.title}. Follow-up task queued.`,
        'result',
        result.id,
        {
          followUpTaskId: followUpTask.id,
          agentId: agent.id,
        },
      );
    }

    task.updatedAt = decisionAt;
    task.humanReviewQueuedAt ??= decisionAt;
    this.recordThreadTaskDecision(task, result, input.decision, decisionAt);
    await this.commit();
    return result;
  }

  async runSchedulerJob(jobId: string) {
    const job = this.requireJob(jobId);
    this.executeJob(job, 'manual');
    await this.commit();
    return job;
  }

  async reprobeOpenClaw() {
    await this.syncOpenClaw(true);
    await this.commit();
    return this.state.openClaw;
  }

  async agentClaimTask(agentId: string, taskId: string): Promise<TaskRecord | null> {
    const agent = this.findAgent(agentId);
    const task = this.state.tasks.find((t) => t.id === taskId);
    if (!agent || !task) {
      return null;
    }

    if (!this.canClaimTask(agent, task)) {
      return null;
    }

    this.claimTask(agent, task);
    await this.commit();
    return task;
  }

  async addValidationReport(
    input: Omit<ValidationReport, 'id' | 'createdAt'>,
  ): Promise<ValidationReport> {
    const now = new Date().toISOString();
    const report: ValidationReport = {
      ...input,
      id: this.createId('valreport'),
      createdAt: now,
    };

    this.state.agentLoop.validationReports.push(report);

    const result = this.state.results.find((r) => r.id === input.resultId);
    const task = this.state.tasks.find((t) => t.id === input.taskId);
    if (result && task) {
      const outcome: PeerReviewStatus =
        input.confidenceScore >= 0.7 ? 'peer_approved' : 'peer_revision_requested';
      const validator = this.findAgent(input.validatorAgentId);
      const validatorName = validator?.name ?? input.validatorAgentId;
      const comment =
        outcome === 'peer_revision_requested'
          ? `${validatorName} flagged issues during agent validation (confidence ${Math.round(input.confidenceScore * 100)}%). ${input.issuesFound.join(' ')}`
          : `${validatorName} validated the submission (confidence ${Math.round(input.confidenceScore * 100)}%). ${input.summary}`;

      result.peerReviewStatus = outcome;
      result.peerReviewerAgentId = input.validatorAgentId;
      result.peerReviewerComment = comment;
      result.peerReviewedAt = now;
      result.peerReviewMode = 'agent_loop';
      result.validationReportId = report.id;
      task.peerReviewDueAt = null;
      task.peerReviewedAt = now;
      task.latestPeerReviewComment = comment;
      task.updatedAt = now;

      this.recordTaskThreadUpdate(
        task,
        comment,
        {
          intent: 'peer_review',
          derivedTaskId: task.id,
          taskStatus: task.status,
          peerReviewStatus: outcome,
          validationMode: 'agent_loop' as 'deterministic',
          summaryLabel: outcome === 'peer_revision_requested' ? 'peer-revision-requested' : 'peer-approved',
        },
        now,
        input.validatorAgentId,
      );

      if (outcome === 'peer_revision_requested') {
        task.status = 'peer_revision_requested';
        const followUpTask = this.createFollowUpTask(
          task,
          task.taskOwnerAgentId ?? task.assignedAgentId ?? result.agentId,
          comment,
        );
        this.recordEvent('warn', 'agent_loop', `Agent validation requested revision for ${task.title}`, 'result', result.id, {
          validatorId: input.validatorAgentId,
          followUpTaskId: followUpTask.id,
          confidenceScore: input.confidenceScore,
        });
      } else {
        task.status = 'peer_approved';
        task.reviewReadyAt = new Date(Date.now() + 900).toISOString();
        this.recordEvent('info', 'agent_loop', `Agent validation approved ${task.title} for human review`, 'result', result.id, {
          validatorId: input.validatorAgentId,
          confidenceScore: input.confidenceScore,
        });
        for (const threadId of this.getTaskThreadIds(task)) {
          const thread = this.findThread(threadId);
          if (thread) {
            this.setThreadDecision(thread, 'peer-approved', now);
          }
        }
      }
    }

    await this.commit();
    return report;
  }

  recordAgentAction(input: Omit<AgentActionRecord, 'id'>) {
    const action: AgentActionRecord = {
      ...input,
      id: this.createId('agent-action'),
    };
    this.state.agentLoop.actions.push(action);
    // Keep action log bounded
    if (this.state.agentLoop.actions.length > 200) {
      this.state.agentLoop.actions = this.state.agentLoop.actions.slice(-100);
    }
  }

  updateAgentLoopTickTimestamp(timestamp: string) {
    this.state.agentLoop.lastTickAt = timestamp;
    void this.commit();
  }

  getAgentLoopState(): AgentLoopState {
    return structuredClone(this.state.agentLoop);
  }

  getExecutionBridgeState(): ExecutionBridgeState {
    return structuredClone(this.state.executionBridge);
  }

  async registerWorker(input: RegisterWorkerInput): Promise<ExternalWorkerRecord> {
    const now = new Date().toISOString();
    const worker: ExternalWorkerRecord = {
      id: this.createId('worker'),
      displayName: input.displayName,
      workerType: input.workerType ?? 'generic',
      status: 'idle',
      healthState: 'alive',
      capabilities: input.capabilities ?? [],
      mappedAgentId: input.mappedAgentId ?? null,
      currentTaskId: null,
      lastHeartbeatAt: now,
      registeredAt: now,
      notes: input.notes ?? null,
    };
    this.state.executionBridge.workers.push(worker);
    this.recordExecutionAudit('worker_registered', worker.id, null, `Worker "${worker.displayName}" registered.`, {});
    this.recordEvent('info', 'execution_bridge', `External worker registered: ${worker.displayName}`, 'workspace', this.state.workspace.id, { workerId: worker.id });
    await this.commit();
    return worker;
  }

  async unregisterWorker(workerId: string): Promise<boolean> {
    const index = this.state.executionBridge.workers.findIndex((w) => w.id === workerId);
    if (index === -1) return false;
    const worker = this.state.executionBridge.workers[index];
    this.state.executionBridge.workers.splice(index, 1);
    this.recordExecutionAudit('worker_unregistered', workerId, worker.currentTaskId, `Worker "${worker.displayName}" unregistered.`, {});
    this.recordEvent('info', 'execution_bridge', `External worker unregistered: ${worker.displayName}`, 'workspace', this.state.workspace.id, { workerId });
    await this.commit();
    return true;
  }

  async workerClaimTask(input: WorkerClaimInput): Promise<WorkerClaimResponse> {
    const worker = this.state.executionBridge.workers.find((w) => w.id === input.workerId);
    if (!worker) return { success: false, taskId: input.taskId, workerId: input.workerId, reason: 'Worker not found.' };
    const task = this.state.tasks.find((t) => t.id === input.taskId);
    if (!task) return { success: false, taskId: input.taskId, workerId: input.workerId, reason: 'Task not found.' };
    if (task.status !== 'queued') return { success: false, taskId: input.taskId, workerId: input.workerId, reason: `Task is not queued (status: ${task.status}).` };
    if (worker.currentTaskId) return { success: false, taskId: input.taskId, workerId: input.workerId, reason: 'Worker already has an active task.' };

    const now = new Date().toISOString();
    task.status = 'claimed';
    task.claimedByAgentId = worker.mappedAgentId ?? null;
    task.executionOrigin = 'execution_plane';
    task.executionWorkerId = worker.id;
    task.claimStartedAt = now;
    task.updatedAt = now;
    worker.status = 'claiming';
    worker.currentTaskId = task.id;
    worker.lastHeartbeatAt = now;

    this.recordExecutionAudit('worker_claimed_task', worker.id, task.id, `Worker "${worker.displayName}" claimed task "${task.title}".`, {});
    this.recordEvent('info', 'execution_bridge', `External worker ${worker.displayName} claimed: ${task.title}`, 'task', task.id, { workerId: worker.id });
    await this.commit();
    return { success: true, taskId: task.id, workerId: worker.id, reason: null };
  }

  async workerAckExecution(input: ExecutionAckInput): Promise<boolean> {
    const worker = this.state.executionBridge.workers.find((w) => w.id === input.workerId);
    const task = this.state.tasks.find((t) => t.id === input.taskId);
    if (!worker || !task) return false;
    if (task.executionWorkerId !== worker.id) return false;
    if (task.status !== 'claimed') return false;

    const now = new Date().toISOString();
    task.status = 'in_progress';
    task.executionStartedAt = now;
    task.updatedAt = now;
    worker.status = 'executing';
    worker.lastHeartbeatAt = now;

    this.recordExecutionAudit('execution_started', worker.id, task.id, `Worker "${worker.displayName}" acknowledged execution of "${task.title}".`, {});
    this.recordEvent('info', 'execution_bridge', `Execution acknowledged by ${worker.displayName}: ${task.title}`, 'task', task.id, { workerId: worker.id });
    await this.commit();
    return true;
  }

  async reportExecutionProgress(input: ExecutionProgressInput): Promise<boolean> {
    const worker = this.state.executionBridge.workers.find((w) => w.id === input.workerId);
    const task = this.state.tasks.find((t) => t.id === input.taskId);
    if (!worker || !task) return false;
    if (task.executionWorkerId !== worker.id) return false;
    if (!['in_progress', 'executing'].includes(task.status)) return false;

    const now = new Date().toISOString();
    task.executionProgress = {
      progressPercent: Math.max(0, Math.min(100, input.progressPercent)),
      statusMessage: input.statusMessage,
      artifactHints: input.artifactHints ?? [],
      updatedAt: now,
    };
    task.updatedAt = now;
    worker.lastHeartbeatAt = now;

    this.recordExecutionAudit('execution_progress', worker.id, task.id, `Progress ${input.progressPercent}%: ${input.statusMessage}`, { progressPercent: input.progressPercent });
    await this.commit();
    return true;
  }

  async submitExecutionResult(input: ExecutionResultInput): Promise<ResultRecord | null> {
    const worker = this.state.executionBridge.workers.find((w) => w.id === input.workerId);
    const task = this.state.tasks.find((t) => t.id === input.taskId);
    if (!worker || !task) return null;
    if (task.executionWorkerId !== worker.id) return null;
    if (!['in_progress', 'executing', 'claimed'].includes(task.status)) return null;

    const now = new Date().toISOString();
    const result: ResultRecord = {
      id: this.createId('result'),
      taskId: task.id,
      agentId: worker.mappedAgentId ?? worker.id,
      summary: input.summary,
      artifacts: input.artifacts ?? [],
      proof: [input.details ?? 'Submitted by external worker.'],
      validationNotes: [],
      createdAt: now,
      updatedAt: now,
      reviewStatus: 'pending_review',
      reviewerComment: null,
      peerReviewStatus: 'pending_peer_review',
      peerReviewerAgentId: null,
      peerReviewerComment: null,
      peerReviewedAt: null,
      peerReviewMode: null,
      validationReportId: null,
    };

    this.state.results.push(result);
    task.resultId = result.id;
    task.status = 'submitted_for_peer_review';
    task.submittedAt = now;
    task.peerReviewDueAt = new Date(Date.now() + 3000).toISOString();
    task.executionProgress = { progressPercent: 100, statusMessage: 'Complete', artifactHints: input.artifacts ?? [], updatedAt: now };
    task.updatedAt = now;
    worker.status = 'idle';
    worker.currentTaskId = null;
    worker.lastHeartbeatAt = now;

    this.recordExecutionAudit('execution_result_submitted', worker.id, task.id, `Worker "${worker.displayName}" submitted result for "${task.title}".`, {});
    this.recordEvent('info', 'execution_bridge', `Result submitted by ${worker.displayName}: ${task.title}`, 'task', task.id, { workerId: worker.id, resultId: result.id });
    await this.commit();
    return result;
  }

  async submitExecutionValidation(input: ExecutionValidationInput): Promise<boolean> {
    const worker = this.state.executionBridge.workers.find((w) => w.id === input.workerId);
    const task = this.state.tasks.find((t) => t.id === input.taskId);
    if (!worker || !task) return false;

    const result = this.state.results.find((r) => r.taskId === task.id);
    if (!result) return false;

    const now = new Date().toISOString();
    worker.status = 'validating';
    worker.lastHeartbeatAt = now;

    const report: ValidationReport = {
      id: this.createId('valreport'),
      resultId: result.id,
      taskId: task.id,
      validatorAgentId: worker.mappedAgentId ?? worker.id,
      confidenceScore: input.confidenceScore,
      issuesFound: input.issuesFound,
      summary: input.summary,
      createdAt: now,
    };
    this.state.agentLoop.validationReports.push(report);
    result.validationReportId = report.id;
    result.peerReviewStatus = input.issuesFound.length > 0 ? 'peer_revision_requested' : 'peer_approved';
    result.peerReviewerAgentId = worker.mappedAgentId ?? worker.id;
    result.peerReviewerComment = input.summary;
    result.peerReviewedAt = now;
    task.peerReviewedAt = now;
    task.latestPeerReviewComment = input.summary;

    if (input.issuesFound.length > 0) {
      task.status = 'peer_revision_requested';
    } else {
      task.status = 'peer_approved';
      task.reviewReadyAt = new Date(Date.now() + 900).toISOString();
    }
    task.updatedAt = now;
    worker.status = 'idle';

    this.recordExecutionAudit('validation_submitted', worker.id, task.id, `Validation by "${worker.displayName}": ${input.summary}`, { confidenceScore: input.confidenceScore });
    this.recordEvent('info', 'execution_bridge', `Validation submitted by ${worker.displayName} for ${task.title}`, 'task', task.id, { workerId: worker.id });
    await this.commit();
    return true;
  }

  async workerHeartbeat(input: WorkerHeartbeatInput): Promise<boolean> {
    const worker = this.state.executionBridge.workers.find((w) => w.id === input.workerId);
    if (!worker) return false;

    const now = new Date().toISOString();
    const wasStale = worker.healthState === 'stale' || worker.healthState === 'late';
    worker.lastHeartbeatAt = now;
    worker.healthState = 'alive';
    worker.notes = input.notes ?? worker.notes;

    if (input.currentTaskId !== undefined) {
      worker.currentTaskId = input.currentTaskId;
    }

    if (wasStale) {
      this.recordExecutionAudit('worker_recovered', worker.id, worker.currentTaskId, `Worker "${worker.displayName}" recovered from stale state.`, {});
    } else {
      this.recordExecutionAudit('worker_heartbeat', worker.id, worker.currentTaskId, `Heartbeat from "${worker.displayName}".`, {});
    }

    await this.commit();
    return true;
  }

  private async executionBridgeTick() {
    if (!this.executionBridgeConfig.enabled) return;
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    let changed = false;
    this.state.executionBridge.lastTickAt = nowIso;

    for (const worker of this.state.executionBridge.workers) {
      if (!worker.lastHeartbeatAt) continue;
      const elapsed = now - new Date(worker.lastHeartbeatAt).getTime();
      const prevHealth = worker.healthState;

      if (elapsed >= this.executionBridgeConfig.heartbeatDeadMs) {
        worker.healthState = 'dead';
        worker.status = 'offline';
        if (prevHealth !== 'dead') {
          this.recordExecutionAudit('worker_dead', worker.id, worker.currentTaskId, `Worker "${worker.displayName}" is dead (no heartbeat for ${Math.round(elapsed / 1000)}s).`, {});
          this.recordEvent('error', 'execution_bridge', `External worker dead: ${worker.displayName}`, 'workspace', this.state.workspace.id, { workerId: worker.id });
          changed = true;
        }
      } else if (elapsed >= this.executionBridgeConfig.heartbeatStaleMs) {
        worker.healthState = 'stale';
        worker.status = 'degraded';
        if (prevHealth !== 'stale') {
          this.recordExecutionAudit('worker_stale', worker.id, worker.currentTaskId, `Worker "${worker.displayName}" is stale (no heartbeat for ${Math.round(elapsed / 1000)}s).`, {});
          this.recordEvent('warn', 'execution_bridge', `External worker stale: ${worker.displayName}`, 'workspace', this.state.workspace.id, { workerId: worker.id });
          changed = true;
        }
      } else if (elapsed >= this.executionBridgeConfig.heartbeatStaleMs / 2) {
        if (prevHealth === 'alive') {
          worker.healthState = 'late';
          changed = true;
        }
      }
    }

    if (changed) {
      await this.commit();
    }
  }

  private recordExecutionAudit(
    eventType: ExecutionAuditType,
    workerId: string,
    taskId: string | null,
    detail: string,
    meta: Record<string, string | number | boolean | null>,
  ) {
    const entry: ExecutionAuditEntry = {
      id: this.createId('exaudit'),
      createdAt: new Date().toISOString(),
      eventType,
      workerId,
      taskId,
      source: 'execution_plane',
      detail,
      meta,
    };
    this.state.executionBridge.auditTrail.push(entry);
    if (this.state.executionBridge.auditTrail.length > this.executionBridgeConfig.maxAuditTrailEntries) {
      this.state.executionBridge.auditTrail = this.state.executionBridge.auditTrail.slice(
        -Math.floor(this.executionBridgeConfig.maxAuditTrailEntries * 0.75),
      );
    }
  }

  private async safeTick(work: () => Promise<void> | void) {
    try {
      await work();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown runtime error';
      this.recordEvent('error', 'runtime', message, 'workspace', this.state.workspace.id, {});
      await this.commit();
    }
  }

  private async heartbeatTick() {
    const now = new Date().toISOString();
    for (const agent of this.state.agents) {
      if (agent.status !== 'offline' && agent.runtimeAvailability !== 'unavailable') {
        agent.lastHeartbeatAt = now;
      }
    }
    this.refreshDerivedState();
    await this.commit();
  }

  private async dispatcherTick() {
    const now = new Date().toISOString();
    let changed = false;
    this.state.runtimeDebug.lastDispatcherTickAt = now;
    const rankedTasks = this.rankQueuedTasks();

    for (const task of rankedTasks) {
      if (task.status !== 'queued') {
        continue;
      }

      if (task.mode === 'force_assigned' && task.assignedAgentId) {
        const agent = this.findAgent(task.assignedAgentId);
        this.state.runtimeDebug.claimAttempts += 1;

        if (!agent) {
          this.applyUnavailableAssignment(task, 'Assigned agent could not be resolved.');
          changed = true;
          continue;
        }

        if (!agent.routingEligible) {
          this.applyUnavailableAssignment(task, agent.availabilityReason ?? `${agent.name} is unavailable for routing.`);
          changed = true;
          continue;
        }

        if (task.bridgeDispatch.status === 'not_requested') {
          await this.ensureAssignmentDispatch(task, agent, 'dispatcher');
          continue;
        }

        if (task.bridgeDispatch.status === 'pending') {
          continue;
        }

        if (!DISPATCH_READY_OUTCOMES.includes(task.bridgeDispatch.status)) {
          continue;
        }

        if (!this.canClaimTask(agent, task)) {
          continue;
        }

        this.claimTask(agent, task);
        changed = true;
        continue;
      }

      const candidates = this.state.agents
        .filter((agent) => this.canClaimTask(agent, task))
        .sort((left, right) => roleFitness(right.role, task.requestedRole) - roleFitness(left.role, task.requestedRole));

      this.state.runtimeDebug.claimAttempts += 1;
      if (candidates.length === 0) {
        continue;
      }

      this.claimTask(candidates[0], task);
      changed = true;
    }

    if (changed) {
      await this.commit();
    }
  }

  private async executionTick() {
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    let changed = false;
    this.state.runtimeDebug.lastExecutionTickAt = nowIso;

    for (const task of this.state.tasks) {
      // Skip tasks owned by the execution plane — external workers manage their lifecycle
      if (task.executionOrigin === 'execution_plane') {
        continue;
      }

      if (task.status === 'claimed' && task.claimStartedAt) {
        const claimStart = new Date(task.claimStartedAt).getTime();
        if (now - claimStart > 1500) {
          task.status = 'in_progress';
          task.executionStartedAt = nowIso;
          task.executionDueAt = new Date(now + EXECUTION_DURATION_MS[task.priority]).toISOString();
          task.updatedAt = nowIso;
          const agent = this.findAgent(task.claimedByAgentId);
          if (agent) {
            agent.status = 'executing';
          }
          this.recordEvent('info', 'runtime', `Execution started: ${task.title}`, 'task', task.id, {});
          changed = true;
        }
      }

      if (['executing', 'in_progress'].includes(task.status) && task.executionDueAt && now >= new Date(task.executionDueAt).getTime()) {
        const agent = this.findAgent(task.claimedByAgentId);
        if (!agent) {
          task.status = 'failed';
          task.updatedAt = nowIso;
          this.recordEvent('error', 'runtime', `Execution failed without active agent: ${task.title}`, 'task', task.id, {});
          changed = true;
          continue;
        }

        this.completeExecution(task, agent, nowIso);
        changed = true;
      }

      if (
        task.status === 'submitted_for_peer_review' &&
        task.peerReviewDueAt &&
        now >= new Date(task.peerReviewDueAt).getTime()
      ) {
        const result = this.findResultByTask(task.id);
        if (result) {
          this.runPeerValidation(task, result, nowIso);
          changed = true;
        }
      }

      if (
        ['peer_approved', 'submitted'].includes(task.status) &&
        task.reviewReadyAt &&
        now >= new Date(task.reviewReadyAt).getTime()
      ) {
        task.status = 'ready_for_human_review';
        task.humanReviewQueuedAt = nowIso;
        task.updatedAt = nowIso;
        this.state.runtimeDebug.lastReviewIntakeAt = nowIso;
        this.recordEvent('info', 'review', `Result entered human review queue: ${task.title}`, 'task', task.id, {});
        changed = true;
      }
    }

    if (changed) {
      await this.commit();
    }
  }

  private async schedulerTick() {
    const now = new Date();
    this.state.runtimeDebug.lastSchedulerTickAt = now.toISOString();
    let changed = false;

    for (const job of this.state.schedulerJobs) {
      if (job.status !== 'active') {
        continue;
      }

      if (now.getTime() >= new Date(job.nextRunAt).getTime()) {
        this.executeJob(job, 'automatic');
        changed = true;
      }
    }

    if (changed) {
      await this.commit();
    }
  }

  private async healthTick() {
    await this.syncOpenClaw();
    this.refreshDerivedState();
    await this.commit();
  }

  private executeJob(job: SchedulerJobRecord, trigger: 'automatic' | 'manual') {
    const now = new Date();
    job.lastRunAt = now.toISOString();
    job.nextRunAt = new Date(now.getTime() + job.cadenceSeconds * 1000).toISOString();
    job.lastCreatedTaskId = null;

    if (job.key === 'idea-agent' && this.state.openClaw.gateway.connection === 'disconnected') {
      job.lastOutcome = 'Paused: runtime bridge disconnected.';
      this.recordEvent('warn', 'scheduler', 'Idea agent skipped because the runtime bridge is disconnected.', 'job', job.id, {
        trigger,
      });
      return;
    }

    if (job.key === 'idea-agent') {
      const activeIdeaTasks = this.state.tasks.filter(
        (task) =>
          task.source === 'agent_idea' &&
          ['queued', 'claimed', 'executing', 'in_progress', 'submitted_for_peer_review', 'ready_for_human_review'].includes(task.status),
      );

      if (activeIdeaTasks.length >= 2) {
        job.lastOutcome = 'Skipped: idea queue already saturated.';
        this.recordEvent('info', 'scheduler', `Idea agent held output at ${activeIdeaTasks.length} active idea tasks`, 'job', job.id, {
          trigger,
        });
        return;
      }

      const template = IDEA_TEMPLATES[activeIdeaTasks.length % IDEA_TEMPLATES.length];
      const task = this.createSystemTask({
        title: template.title,
        description: template.description,
        source: 'agent_idea',
        priority: 'P3',
        mode: 'self_claimable',
        requestedRole: template.requestedRole,
        tags: template.tags,
      });
      job.lastCreatedTaskId = task.id;
      job.lastOutcome = `Created exploratory task ${task.title}`;
      this.recordEvent('info', 'scheduler', `Idea agent queued: ${task.title}`, 'job', job.id, {
        trigger,
        taskId: task.id,
      });
      return;
    }

    if (job.key === 'backlog-sweep') {
      const staleReviewCount = this.state.tasks.filter((task) => ['review', 'ready_for_human_review'].includes(task.status)).length;
      const blockedTask = this.state.tasks.find((task) => task.status === 'blocked');

      if (!blockedTask && staleReviewCount < 2) {
        job.lastOutcome = 'Skipped: no backlog pressure detected.';
        this.recordEvent('info', 'scheduler', 'Backlog sweep found no action to schedule', 'job', job.id, {
          trigger,
        });
        return;
      }

      const task = this.createSystemTask({
        title: blockedTask ? `Resolve blocker: ${blockedTask.title}` : 'Review backlog sweep',
        description: blockedTask
          ? `Inspect the blocker and prepare an unblock plan for ${blockedTask.title}.`
          : 'Summarize pending review items and propose batching or triage changes.',
        source: 'scheduled',
        priority: blockedTask ? 'P2' : 'P3',
        mode: 'force_assigned',
        requestedRole: blockedTask ? 'integration' : 'operator',
        assignedAgentId: blockedTask ? 'agent-integration-01' : 'agent-operator-01',
        tags: blockedTask ? ['recovery'] : ['review', 'maintenance'],
      });
      job.lastCreatedTaskId = task.id;
      job.lastOutcome = `Created scheduled task ${task.title}`;
      this.recordEvent('info', 'scheduler', `Backlog sweep queued: ${task.title}`, 'job', job.id, {
        trigger,
        taskId: task.id,
      });
    }
  }

  private createSystemTask(input: CreateTaskInput) {
    const source = input.source ?? 'scheduled';
    const task = this.buildTaskRecord({
      ...input,
      source,
      taskSource: input.taskSource ?? 'system',
      originThreadId: input.originThreadId ?? input.discussionThreadId ?? null,
    });
    this.applyRoutingGuard(task);
    this.state.tasks.push(task);
    this.ensureWorkshopThread(task);
    this.linkTaskThreads(task);
    return task;
  }

  private createFollowUpTask(task: TaskRecord, assignedAgentId: string, comment?: string) {
    const followUpTask = this.createSystemTask({
      title: `Revision: ${task.title}`,
      description: comment
        ? `Human requested revision. Focus on this note: ${comment}`
        : `Human requested revision work for ${task.title}.`,
      source: 'follow_up',
      taskSource: 'system',
      priority: task.priority,
      mode: 'force_assigned',
      requestedRole: task.requestedRole,
      assignedAgentId,
      discussionThreadId: task.discussionThreadId,
      originThreadId: task.originThreadId,
      taskOwnerAgentId: assignedAgentId,
      collaboratorAgentIds: task.collaboratorAgentIds,
      validatorAgentId: task.validatorAgentId === assignedAgentId ? this.pickValidatorAgent(assignedAgentId) : task.validatorAgentId,
      tags: [...task.tags, 'revision'],
    });
    followUpTask.parentTaskId = task.id;
    this.linkTaskThreads(followUpTask);
    return followUpTask;
  }

  private completeExecution(task: TaskRecord, agent: AgentRecord, nowIso: string) {
    const result: ResultRecord = {
      id: this.createId('result'),
      taskId: task.id,
      agentId: agent.id,
      summary: this.renderResultSummary(task, agent),
      artifacts: [
        `artifact://${task.id}/summary.md`,
        `artifact://${task.id}/trace.log`,
      ],
      proof: [
        'Queue routing respected source and priority ordering.',
        'Execution completed through the local runtime worker loop.',
      ],
      validationNotes: [
        `${agent.name} handled the task as ${agent.role}.`,
        `Task source ${task.source} stayed within its scheduling lane.`,
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
      reviewStatus: 'pending_review',
      reviewerComment: null,
      peerReviewStatus: 'pending_peer_review',
      peerReviewerAgentId: null,
      peerReviewerComment: null,
      peerReviewedAt: null,
      peerReviewMode: null,
      validationReportId: null,
    };

    this.state.results.push(result);
    task.resultId = result.id;
    task.validatorAgentId ??= this.pickValidatorAgent(agent.id);
    task.status = 'submitted_for_peer_review';
    task.submittedAt = nowIso;
    task.peerReviewDueAt = new Date(Date.now() + PEER_REVIEW_DELAY_MS).toISOString();
    task.peerReviewedAt = null;
    task.reviewReadyAt = null;
    task.humanReviewQueuedAt = null;
    task.latestPeerReviewComment = null;
    task.updatedAt = nowIso;
    agent.stats.completed += 1;
    agent.recentTaskIds = [task.id, ...agent.recentTaskIds].slice(0, 6);
    this.releaseAgent(agent);
    this.recordEvent('info', 'task', `Result submitted for peer validation: ${task.title}`, 'result', result.id, {
      agentId: agent.id,
    });
    this.recordThreadTaskResult(task, result, agent, nowIso);
  }

  private claimTask(agent: AgentRecord, task: TaskRecord) {
    if (task.status !== 'queued') {
      this.state.runtimeDebug.claimConflictsPrevented += 1;
      return;
    }

    const now = new Date().toISOString();
    task.status = 'claimed';
    task.assignedAgentId = task.assignedAgentId ?? agent.id;
    task.claimedByAgentId = agent.id;
    task.taskOwnerAgentId = agent.id;
    task.validatorAgentId ??= this.pickValidatorAgent(agent.id);
    task.claimStartedAt = now;
    task.updatedAt = now;
    agent.status = 'reserved';
    agent.currentTaskId = task.id;
    agent.lastHeartbeatAt = now;
    this.recordEvent('info', 'agent', `${agent.name} claimed ${task.title}`, 'task', task.id, {
      agentId: agent.id,
    });
  }

  private async ensureAssignmentDispatch(task: TaskRecord, agent: AgentRecord, trigger: 'create' | 'assign' | 'dispatcher') {
    if (task.mode !== 'force_assigned' || task.assignedAgentId !== agent.id || task.status !== 'queued') {
      return;
    }

    if (task.bridgeDispatch.status === 'pending' || isBridgeDispatchReady(task)) {
      return;
    }

    const now = new Date().toISOString();
    const attempt = task.bridgeDispatch.history.length + 1;
    task.bridgeDispatch.status = 'pending';
    task.bridgeDispatch.dispatchRequestedAt ??= now;
    task.bridgeDispatch.lastAttemptAt = now;
    task.bridgeDispatch.lastCompletedAt = null;
    task.bridgeDispatch.acceptedAt = null;
    task.bridgeDispatch.lastOutcomeReason = null;
    task.bridgeDispatch.requestedMode = this.openClawService.getConfig().mode;
    task.bridgeDispatch.activeMode = this.state.openClaw.activeMode;
    task.bridgeDispatch.fallbackMode = null;
    task.bridgeDispatch.isFallback = false;
    task.bridgeDispatch.retryEligible = false;
    task.updatedAt = now;

    this.recordEvent('info', 'openclaw', `Assignment dispatch requested for ${task.title}`, 'task', task.id, {
      agentId: agent.id,
      attempt,
      trigger,
    });
    await this.commit();

    const response = await this.openClawService.dispatchTaskAssignment(this.state, this.createDispatchRequest(task, agent, attempt, now));
    this.applyDispatchResponse(task, response);
    this.state.openClaw.lastDispatch = {
      taskId: response.taskId,
      agentId: response.agentId,
      outcome: response.outcome,
      completedAt: response.completedAt,
      transport: response.transport,
      requestedMode: response.requestedMode,
      activeMode: response.activeMode,
      fallbackMode: response.fallbackMode,
      isFallback: response.isFallback,
      reason: response.reason,
    };
    this.state.openClaw.providerMetadata = {
      ...this.state.openClaw.providerMetadata,
      lastDispatchOutcome: response.outcome,
      lastDispatchTransport: response.transport,
      lastDispatchTaskId: response.taskId,
      lastDispatchAgentId: response.agentId,
      lastDispatchFallback: response.isFallback,
    };
    this.recordDispatchEvent(task, agent, response, trigger);
    await this.commit();
  }

  private createDispatchRequest(
    task: TaskRecord,
    agent: AgentRecord,
    attempt: number,
    requestedAt: string,
  ): DispatchTaskAssignmentRequest {
    return {
      taskId: task.id,
      taskTitle: task.title,
      taskPriority: task.priority,
      requestedRole: task.requestedRole,
      assignedAgentId: agent.id,
      assignedAgentName: agent.name,
      providerAgentKey: agent.providerAgentKey,
      requestedAt,
      attempt,
      metadata: {
        taskMode: task.mode,
        taskSource: task.taskSource,
        workloadSource: task.source,
        runtimeAvailability: agent.runtimeAvailability,
      },
    };
  }

  private applyDispatchResponse(
    task: TaskRecord,
    response: Awaited<ReturnType<OpenClawService['dispatchTaskAssignment']>>,
  ) {
    const requestedAt = task.bridgeDispatch.lastAttemptAt ?? response.completedAt;
    task.bridgeDispatch.status = response.outcome;
    task.bridgeDispatch.lastCompletedAt = response.completedAt;
    task.bridgeDispatch.acceptedAt = response.acceptedAt;
    task.bridgeDispatch.lastRequestId = response.requestId;
    task.bridgeDispatch.lastOutcomeReason = response.reason;
    task.bridgeDispatch.transport = response.transport;
    task.bridgeDispatch.requestedMode = response.requestedMode;
    task.bridgeDispatch.activeMode = response.activeMode;
    task.bridgeDispatch.fallbackMode = response.fallbackMode;
    task.bridgeDispatch.isFallback = response.isFallback;
    task.bridgeDispatch.retryEligible = response.retryEligible;
    task.bridgeDispatch.history = [
      ...task.bridgeDispatch.history,
      {
        id: response.requestId,
        requestedAt,
        completedAt: response.completedAt,
        outcome: response.outcome,
        transport: response.transport,
        requestedMode: response.requestedMode,
        activeMode: response.activeMode,
        fallbackMode: response.fallbackMode,
        isFallback: response.isFallback,
        acceptedAt: response.acceptedAt,
        reason: response.reason,
        retryEligible: response.retryEligible,
        metadata: response.metadata,
      },
    ].slice(-6);
    task.updatedAt = response.completedAt;
  }

  private recordDispatchEvent(
    task: TaskRecord,
    agent: AgentRecord,
    response: Awaited<ReturnType<OpenClawService['dispatchTaskAssignment']>>,
    trigger: 'create' | 'assign' | 'dispatcher',
  ) {
    const level =
      response.outcome === 'rejected' || response.outcome === 'unsupported' || response.outcome === 'unavailable'
        ? 'warn'
        : response.outcome === 'failed' || response.outcome === 'timeout'
          ? 'error'
          : 'info';
    const qualifier =
      response.outcome === 'accepted' || response.outcome === 'delivered'
        ? 'acknowledged'
        : response.outcome;

    this.recordEvent(
      level,
      'openclaw',
      `Assignment dispatch ${qualifier}: ${task.title} -> ${agent.name}`,
      'task',
      task.id,
      {
        agentId: agent.id,
        outcome: response.outcome,
        transport: response.transport,
        trigger,
        fallback: response.isFallback,
        reason: response.reason,
      },
    );
  }

  private canClaimTask(agent: AgentRecord, task: TaskRecord) {
    if (!['idle', 'degraded'].includes(agent.status)) {
      return false;
    }

    if (!agent.routingEligible) {
      return false;
    }

    if (!agent.selfClaimEnabled && task.mode === 'self_claimable') {
      return false;
    }

    if (agent.currentTaskId) {
      return false;
    }

    if (task.mode === 'force_assigned') {
      return task.assignedAgentId === agent.id;
    }

    if (task.requestedRole === 'any') {
      return true;
    }

    return agent.role === task.requestedRole;
  }

  private releaseAgent(agent: AgentRecord) {
    agent.status =
      agent.runtimeAvailability === 'unavailable'
        ? 'offline'
        : agent.runtimeAvailability === 'limited'
          ? 'degraded'
          : 'idle';
    agent.currentTaskId = null;
    agent.lastHeartbeatAt = new Date().toISOString();
  }

  private refreshForumDerivedState() {
    for (const thread of this.state.forum.threads) {
      const linkedTasks = this.state.tasks.filter(
        (task) =>
          task.discussionThreadId === thread.id ||
          task.workshopThreadId === thread.id ||
          task.originThreadId === thread.id ||
          thread.linkedTaskIds.includes(task.id) ||
          task.consultationIds.some((consultationId) => thread.consultationId === consultationId),
      );
      for (const task of linkedTasks) {
        if (thread.type !== 'work' || thread.primaryTaskId !== task.id) {
          task.discussionThreadId ??= task.originThreadId === thread.id ? thread.id : task.discussionThreadId;
        }
      }
      thread.linkedTaskIds = uniqueIds(linkedTasks.map((task) => task.id));

      const comments = this.state.forum.comments.filter((comment) => comment.threadId === thread.id);
      const proposals = this.state.forum.proposals.filter((proposal) => proposal.createdFromThreadId === thread.id);
      const consultations = this.state.forum.consultations.filter((consultation) => consultation.threadId === thread.id);
      thread.commentCount = comments.length;
      thread.tags = normalizeTags(thread.tags);
      thread.linkedProposalIds = uniqueIds(proposals.map((proposal) => proposal.id));
      thread.consultationId ??= consultations[0]?.id ?? null;
      thread.suggestions = this.suggestThreadRoles(thread, linkedTasks);
      thread.lastActivityAt = latestIso([
        thread.createdAt,
        ...comments.map((comment) => comment.createdAt),
        ...proposals.map((proposal) => proposal.updatedAt),
        ...consultations.map((consultation) => consultation.updatedAt),
        ...linkedTasks.map((task) => task.updatedAt),
        thread.latestDecisionAt,
      ]);
      this.applyInactiveThreadClosure(thread, linkedTasks, proposals);
      thread.status = this.deriveThreadStatus(thread, linkedTasks, proposals);
    }

    this.state.forum.threads.sort((left, right) => right.lastActivityAt.localeCompare(left.lastActivityAt));
  }

  private deriveThreadStatus(thread: ThreadRecord, tasks: TaskRecord[], proposals: ProposalRecord[]): ThreadRecord['status'] {
    if (thread.closedAt) {
      return 'closed';
    }

    if (
      tasks.length > 0 &&
      tasks.every((task) =>
        ['done', 'approved', 'rejected', 'revision_requested', 'peer_revision_requested', 'failed', 'archived'].includes(task.status),
      ) &&
      proposals.every((proposal) => ['rejected', 'converted_to_task'].includes(proposal.approvalStatus))
    ) {
      return 'resolved';
    }

    if (tasks.length > 0) {
      return 'task_created';
    }

    if (proposals.length > 0) {
      return 'proposal_created';
    }

    return 'open';
  }

  private suggestThreadRoles(thread: ThreadRecord, linkedTasks: TaskRecord[] = []) {
    const haystack = `${thread.title} ${thread.body} ${thread.tags.join(' ')}`.toLowerCase();

    return (Object.entries(THREAD_ROLE_SIGNALS) as Array<[Exclude<AgentRole, 'any'>, string[]]>)
      .map(([role, signals]) => {
        const matchingTags = signals.filter((signal) => haystack.includes(signal));
        const linkedRoleBonus = linkedTasks.some((task) => task.requestedRole === role) ? 1 : 0;
        const matched = matchingTags.length + linkedRoleBonus;
        if (matched === 0) {
          return null;
        }

        const suggestedAgentIds = this.state.agents
          .filter((agent) => agent.role === role && agent.routingEligible)
          .map((agent) => agent.id);
        const reason =
          matchingTags.length > 0
            ? `Matched ${matchingTags.join(', ')} in thread context.`
            : `Existing linked work already routes to ${ROLE_LABELS[role]}.`;

        return {
          role,
          reason,
          confidence: Math.min(0.94, 0.38 + matched * 0.16 + (suggestedAgentIds.length > 0 ? 0.08 : 0)),
          suggestedAgentIds,
          watch: matched >= 1,
          matchingTags,
        } satisfies ThreadRoutingSuggestion;
      })
      .filter((entry): entry is ThreadRoutingSuggestion => Boolean(entry))
      .sort((left, right) => right.confidence - left.confidence)
      .slice(0, 3);
  }

  private appendThreadComment(
    thread: ThreadRecord,
    input: {
      authorType: ThreadCommentAuthorType;
      authorId: string;
      body: string;
      metadata?: ThreadCommentMetadata;
    },
  ) {
    const comment: ThreadCommentRecord = {
      id: this.createId('comment'),
      threadId: thread.id,
      authorType: input.authorType,
      authorId: input.authorId,
      body: input.body,
      createdAt: new Date().toISOString(),
      metadata: input.metadata,
    };
    this.state.forum.comments.push(comment);
    thread.lastActivityAt = comment.createdAt;
    return comment;
  }

  private appendProposal(
    thread: ThreadRecord,
    input: Omit<ProposalRecord, 'id' | 'commentId' | 'createdFromThreadId' | 'createdAt' | 'updatedAt'>,
  ) {
    const now = new Date().toISOString();
    const proposal: ProposalRecord = {
      id: this.createId('proposal'),
      createdFromThreadId: thread.id,
      commentId: null,
      createdAt: now,
      updatedAt: now,
      ...input,
    };
    this.state.forum.proposals.push(proposal);
    thread.lastActivityAt = now;
    thread.linkedProposalIds = uniqueIds([...thread.linkedProposalIds, proposal.id]);
    return proposal;
  }

  private linkTaskToThread(thread: ThreadRecord, taskId: string, relation: 'discussion' | 'workshop' = 'discussion') {
    thread.linkedTaskIds = uniqueIds([...thread.linkedTaskIds, taskId]);
    const task = this.state.tasks.find((entry) => entry.id === taskId);
    if (task) {
      if (relation === 'discussion') {
        task.discussionThreadId = task.discussionThreadId ?? thread.id;
      } else {
        task.workshopThreadId = thread.id;
      }
      task.originThreadId ??= relation === 'discussion' ? thread.id : task.originThreadId;
      thread.primaryTaskId ??= task.id;
      task.updatedAt = new Date().toISOString();
      thread.lastActivityAt = task.updatedAt;
    }
  }

  private ensureWorkshopThread(task: TaskRecord) {
    if (task.workshopThreadId) {
      const existing = this.findThread(task.workshopThreadId);
      if (existing) {
        this.linkTaskToThread(existing, task.id, 'workshop');
        return existing;
      }
    }

    const now = new Date().toISOString();
    const thread: ThreadRecord = {
      id: this.createId('thread'),
      title: `Workshop: ${task.title}`,
      body: `Task workshop for ${task.title}. Use this thread for implementation options, intermediate results, and collaboration decisions.`,
      type: 'work',
      createdBy: 'task-workshop',
      createdByType: 'system',
      createdAt: now,
      status: 'task_created',
      tags: normalizeTags([...task.tags, 'workshop']),
      linkedTaskIds: [task.id],
      linkedProposalIds: [],
      primaryTaskId: task.id,
      consultationId: null,
      originThreadId: task.originThreadId ?? task.discussionThreadId ?? null,
      latestDecision: 'task-created',
      latestDecisionAt: now,
      commentCount: 0,
      lastActivityAt: now,
      closedAt: null,
      autoClosed: false,
      suggestions: [],
    };
    this.state.forum.threads.unshift(thread);
    task.workshopThreadId = thread.id;
    return thread;
  }

  private linkTaskThreads(task: TaskRecord) {
    if (task.originThreadId) {
      const originThread = this.findThread(task.originThreadId);
      if (originThread) {
        this.linkTaskToThread(originThread, task.id, 'discussion');
      }
    }

    if (task.discussionThreadId) {
      const discussionThread = this.findThread(task.discussionThreadId);
      if (discussionThread) {
        this.linkTaskToThread(discussionThread, task.id, 'discussion');
      }
    }

    if (task.workshopThreadId) {
      const workshopThread = this.findThread(task.workshopThreadId);
      if (workshopThread) {
        this.linkTaskToThread(workshopThread, task.id, 'workshop');
      }
    }
  }

  private setThreadDecision(thread: ThreadRecord, decision: string, decidedAt: string) {
    thread.latestDecision = decision;
    thread.latestDecisionAt = decidedAt;
    thread.lastActivityAt = decidedAt;
    if (decision === 'closed-no-action') {
      thread.closedAt = decidedAt;
      thread.autoClosed = true;
    }
  }

  private recordTaskThreadUpdate(
    task: TaskRecord,
    body: string,
    metadata: ThreadCommentMetadata,
    createdAt: string,
    authorId = 'forum-bridge',
  ) {
    for (const threadId of this.getTaskThreadIds(task)) {
      const thread = this.findThread(threadId);
      if (!thread) {
        continue;
      }

      this.linkTaskToThread(thread, task.id, thread.id === task.workshopThreadId ? 'workshop' : 'discussion');
      this.state.forum.comments.push({
        id: this.createId('comment'),
        threadId: thread.id,
        authorType: 'system',
        authorId,
        body,
        createdAt,
        metadata,
      });
      thread.lastActivityAt = createdAt;
    }
  }

  private recordThreadTaskResult(task: TaskRecord, result: ResultRecord, agent: AgentRecord, createdAt: string) {
    this.recordTaskThreadUpdate(
      task,
      `${agent.name} submitted a result for "${task.title}": ${result.summary}`,
      {
        intent: 'task_result',
        derivedTaskId: task.id,
        taskStatus: task.status,
        taskSource: task.taskSource,
        summaryLabel: 'task-result',
      },
      createdAt,
      'runtime-result',
    );
  }

  private recordThreadTaskDecision(task: TaskRecord, result: ResultRecord, decision: ReviewDecision, createdAt: string) {
    const followUpTask =
      decision === 'request_revision'
        ? this.state.tasks.find((entry) => entry.parentTaskId === task.id) ?? null
        : null;
    const body =
      decision === 'approve'
        ? `Human review approved the linked task "${task.title}".`
        : decision === 'reject'
          ? `Human review rejected the linked task "${task.title}".`
          : `Human review requested a revision for "${task.title}" and queued follow-up task "${followUpTask?.title ?? 'pending'}".`;

    for (const threadId of this.getTaskThreadIds(task)) {
      const thread = this.findThread(threadId);
      if (thread) {
        this.setThreadDecision(
          thread,
          decision === 'approve' ? 'human-approved' : decision === 'reject' ? 'human-rejected' : 'human-revision-requested',
          createdAt,
        );
      }
    }

    this.recordTaskThreadUpdate(
      task,
      body,
      {
        intent: 'status_update',
        derivedTaskId: followUpTask?.id ?? task.id,
        taskStatus: task.status,
        reviewDecision: result.reviewStatus === 'pending_review' ? null : decision,
        summaryLabel: `review-${decision}`,
      },
      createdAt,
      'review-gate',
    );
  }

  private refreshDerivedState() {
    this.refreshForumDerivedState();
    const summary = this.computeSummary(this.state);
    const waitingOnBridgeCount = this.state.tasks.filter((task) => isWaitingOnBridgeDelivery(task)).length;
    this.state.routingHints = this.buildRoutingHints();
    this.state.openClaw.dispatcherLagMs = Math.max(40, this.state.tasks.filter((task) => task.status === 'queued').length * 35);
    this.state.workspace.health = this.state.openClaw.gateway.status;
    this.state.workspace.operatingStatus =
      summary.pendingReview > 0
        ? 'Human review required'
        : summary.openProposals > 0
          ? 'Proposal approval required'
          : summary.peerValidationQueue > 0
            ? 'Peer validation active'
            : summary.executingTasks > 0
              ? 'Agents active'
              : summary.todoPool > 0
                ? 'Todo pool primed'
                : 'Standing by';
    this.state.workspace.warnings = [
      ...(summary.blockedItems > 0 ? [`${summary.blockedItems} blocked item(s) need intervention`] : []),
      ...(summary.openProposals > 0 ? [`${summary.openProposals} proposal(s) waiting for governance action`] : []),
      ...(summary.peerValidationQueue > 0 ? [`${summary.peerValidationQueue} task(s) waiting for peer validation`] : []),
      ...(summary.pendingReview > 0 ? [`${summary.pendingReview} result(s) waiting for human review`] : []),
      ...(summary.unavailableAgents > 0 ? [`${summary.unavailableAgents} agent(s) unavailable for routing`] : []),
      ...(waitingOnBridgeCount > 0 ? [`${waitingOnBridgeCount} force-assigned task(s) are waiting on bridge delivery`] : []),
    ];
    this.state.workspace.incidents = [...this.state.openClaw.incidents];
    this.state.lastUpdatedAt = new Date().toISOString();
  }

  private computeSummary(state: OperationsState): SummaryMetrics {
    const today = new Date().toISOString().slice(0, 10);
    return {
      activeAgents: state.agents.filter((agent) => ['reserved', 'executing', 'reviewing'].includes(agent.status)).length,
      queuedTasks: state.tasks.filter((task) => task.status === 'queued').length,
      executingTasks: state.tasks.filter((task) => ['executing', 'in_progress'].includes(task.status)).length,
      claimedTasks: state.tasks.filter((task) => task.status === 'claimed').length,
      pendingReview: state.tasks.filter((task) => ['review', 'ready_for_human_review'].includes(task.status)).length,
      peerValidationQueue: state.tasks.filter((task) => ['submitted_for_peer_review', 'peer_approved'].includes(task.status)).length,
      todoPool: state.tasks.filter((task) => task.status === 'queued').length,
      openProposals: state.forum.proposals.filter((proposal) => ['proposed', 'waiting_approval'].includes(proposal.approvalStatus)).length,
      blockedItems: state.tasks.filter((task) => task.status === 'blocked').length,
      failedItems: state.tasks.filter((task) => task.status === 'failed').length,
      humanDirectives: state.tasks.filter((task) => task.taskSource === 'human' && QUEUED_STATUSES.includes(task.status)).length,
      agentIdeas: state.tasks.filter((task) => task.source === 'agent_idea' && QUEUED_STATUSES.includes(task.status)).length,
      scheduledWork: state.tasks.filter((task) => task.source === 'scheduled' && QUEUED_STATUSES.includes(task.status)).length,
      approvedToday: state.results.filter(
        (result) => result.reviewStatus === 'approved' && result.updatedAt.startsWith(today),
      ).length,
      unavailableAgents: state.agents.filter((agent) => agent.runtimeAvailability === 'unavailable').length,
      degradedAgents: state.agents.filter((agent) => agent.runtimeAvailability === 'limited').length,
      agentLoopActions: state.agentLoop?.actions?.length ?? 0,
      registeredWorkers: state.executionBridge?.workers?.length ?? 0,
      activeWorkers: state.executionBridge?.workers?.filter((w) => w.healthState === 'alive').length ?? 0,
      staleWorkers: state.executionBridge?.workers?.filter((w) => w.healthState === 'stale' || w.healthState === 'late').length ?? 0,
    };
  }

  private rankQueuedTasks() {
    return [...this.state.tasks]
      .filter((task) => task.status === 'queued')
      .sort((left, right) => this.scoreTask(right) - this.scoreTask(left));
  }

  private scoreTask(task: TaskRecord) {
    const ageMinutes = Math.floor((Date.now() - new Date(task.createdAt).getTime()) / 60000);
    return PRIORITY_WEIGHT[task.priority] + SOURCE_WEIGHT[task.source] + Math.min(ageMinutes, 40);
  }

  private recoverInFlightWork() {
    const recovered: string[] = [];

    for (const task of this.state.tasks) {
      const result = task.resultId ? this.findResultByTask(task.id) : null;
      if (['claimed', 'executing', 'in_progress'].includes(task.status)) {
        task.status = 'queued';
        task.claimStartedAt = null;
        task.executionStartedAt = null;
        task.executionDueAt = null;
        recovered.push(task.id);
      } else if (['submitted', 'submitted_for_peer_review', 'peer_approved'].includes(task.status) && result) {
        task.status = result.peerReviewStatus === 'peer_approved' ? 'ready_for_human_review' : 'submitted_for_peer_review';
        task.peerReviewDueAt = result.peerReviewStatus === 'peer_approved' ? null : new Date(Date.now() + 500).toISOString();
        task.reviewReadyAt =
          result.peerReviewStatus === 'peer_approved' ? new Date(Date.now() + 500).toISOString() : task.reviewReadyAt;
        recovered.push(task.id);
      }
    }

    for (const agent of this.state.agents) {
      if (['reserved', 'executing', 'reviewing'].includes(agent.status)) {
        agent.status = 'idle';
        agent.currentTaskId = null;
      }
    }

    if (recovered.length > 0) {
      this.recordEvent('warn', 'runtime', `Recovered ${recovered.length} in-flight task(s) after restart`, 'workspace', this.state.workspace.id, {
        recovered: recovered.length,
      });
    }

    return recovered;
  }

  private renderResultSummary(task: TaskRecord, agent: AgentRecord) {
    const sourcePhrase =
      task.source === 'human'
        ? 'a direct operator instruction'
        : task.source === 'agent_idea'
          ? 'an AI-generated exploration'
          : task.source === 'scheduled'
            ? 'a scheduled operational task'
            : 'a follow-up request';

    return `${agent.name} completed "${task.title}" as ${sourcePhrase}. The runtime advanced the task through claim and execution; peer validation now gates human approval.`;
  }

  private buildTaskRecord(input: CreateTaskInput): TaskRecord {
    const now = new Date().toISOString();
    const source = input.source ?? 'human';
    const taskOwnerAgentId = input.taskOwnerAgentId ?? input.assignedAgentId ?? null;
    const validatorAgentId =
      input.validatorAgentId ?? this.pickValidatorAgent(taskOwnerAgentId) ?? null;

    return {
      id: this.createId('task'),
      title: input.title.trim(),
      description: input.description.trim(),
      source,
      taskSource: input.taskSource ?? deriveTaskEntrySource(source),
      priority: input.priority ?? defaultPriorityForSource(source),
      status: 'queued',
      mode: input.mode,
      requestedRole: input.requestedRole,
      assignedAgentId: input.assignedAgentId ?? null,
      claimedByAgentId: null,
      parentTaskId: null,
      discussionThreadId: input.discussionThreadId ?? null,
      originThreadId: input.originThreadId ?? input.discussionThreadId ?? null,
      workshopThreadId: null,
      consultationIds: [],
      createdFromProposalId: input.createdFromProposalId ?? null,
      taskOwnerAgentId,
      collaboratorAgentIds: uniqueIds(
        (input.collaboratorAgentIds ?? []).filter(
          (agentId) => agentId !== taskOwnerAgentId && agentId !== validatorAgentId,
        ),
      ),
      validatorAgentId: validatorAgentId === taskOwnerAgentId ? this.pickValidatorAgent(taskOwnerAgentId) : validatorAgentId,
      resultId: null,
      tags: input.tags ?? [],
      blockedReason: null,
      createdAt: now,
      updatedAt: now,
      claimStartedAt: null,
      executionStartedAt: null,
      executionDueAt: null,
      submittedAt: null,
      peerReviewDueAt: null,
      peerReviewedAt: null,
      humanReviewQueuedAt: null,
      reviewReadyAt: null,
      latestPeerReviewComment: null,
      executionOrigin: 'control_plane',
      executionProgress: null,
      executionWorkerId: null,
      bridgeDispatch: createDefaultBridgeDispatchState(
        input.mode === 'force_assigned' && input.assignedAgentId ? 'Awaiting first bridge dispatch attempt.' : null,
      ),
    };
  }

  private pickValidatorAgent(excludedAgentId: string | null) {
    const reviewer = this.state.agents.find((agent) => agent.role === 'reviewer' && agent.id !== excludedAgentId);
    if (reviewer) {
      return reviewer.id;
    }

    return this.state.agents.find((agent) => agent.id !== excludedAgentId)?.id ?? null;
  }

  private findResultByTask(taskId: string) {
    return this.state.results.find((entry) => entry.taskId === taskId) ?? null;
  }

  private runPeerValidation(task: TaskRecord, result: ResultRecord, reviewedAt: string) {
    const validatorId = task.validatorAgentId ?? this.pickValidatorAgent(task.taskOwnerAgentId);
    const validator = validatorId ? this.findAgent(validatorId) : null;
    const outcome = this.determinePeerReviewOutcome(task);
    const validatorName = validator?.name ?? 'Deterministic validator';
    const comment =
      outcome === 'peer_revision_requested'
        ? `${validatorName} requested a peer revision before human review. Deterministic validation detected a tagged risk signal in this task.`
        : `${validatorName} approved the submission for human review. Deterministic validation found enough structure and proof to advance.`;

    result.peerReviewStatus = outcome;
    result.peerReviewerAgentId = validator?.id ?? null;
    result.peerReviewerComment = comment;
    result.peerReviewedAt = reviewedAt;
    result.peerReviewMode = 'deterministic';
    task.peerReviewDueAt = null;
    task.peerReviewedAt = reviewedAt;
    task.latestPeerReviewComment = comment;
    task.updatedAt = reviewedAt;

    this.recordTaskThreadUpdate(
      task,
      comment,
      {
        intent: 'peer_review',
        derivedTaskId: task.id,
        taskStatus: task.status,
        peerReviewStatus: outcome,
        validationMode: 'deterministic',
        summaryLabel: outcome === 'peer_revision_requested' ? 'peer-revision-requested' : 'peer-approved',
      },
      reviewedAt,
      validator?.id ?? 'validator-sim',
    );

    if (outcome === 'peer_revision_requested') {
      task.status = 'peer_revision_requested';
      const followUpTask = this.createFollowUpTask(task, task.taskOwnerAgentId ?? task.assignedAgentId ?? result.agentId, comment);
      this.recordEvent('warn', 'review', `Peer validation requested a revision for ${task.title}`, 'result', result.id, {
        validatorId: validator?.id ?? 'validator-sim',
        followUpTaskId: followUpTask.id,
      });
      this.recordTaskThreadUpdate(
        task,
        `Peer validation queued follow-up task "${followUpTask.title}" before human approval.`,
        {
          intent: 'status_update',
          derivedTaskId: followUpTask.id,
          peerReviewStatus: outcome,
          summaryLabel: 'peer-revision-follow-up',
        },
        reviewedAt,
        'validator-sim',
      );
      return;
    }

    task.status = 'peer_approved';
    task.reviewReadyAt = new Date(Date.now() + HUMAN_REVIEW_DELAY_MS).toISOString();
    this.recordEvent('info', 'review', `Peer validation approved ${task.title} for human review`, 'result', result.id, {
      validatorId: validator?.id ?? 'validator-sim',
    });
    for (const threadId of this.getTaskThreadIds(task)) {
      const thread = this.findThread(threadId);
      if (thread) {
        this.setThreadDecision(thread, 'peer-approved', reviewedAt);
      }
    }
  }

  private determinePeerReviewOutcome(task: TaskRecord): PeerReviewStatus {
    return task.tags.some((tag) => ['peer-revision', 'validation-risk', 'needs-second-pass'].includes(tag))
      ? 'peer_revision_requested'
      : 'peer_approved';
  }

  private getTaskThreadIds(task: TaskRecord) {
    return uniqueIds(
      [task.originThreadId, task.discussionThreadId, task.workshopThreadId]
        .filter((entry): entry is string => Boolean(entry)),
    );
  }

  private enforceAgentThreadRateLimit(agentId: string, threadType: ThreadType) {
    const since = Date.now() - 60 * 60 * 1000;
    const created = this.state.forum.threads.filter(
      (thread) =>
        thread.createdByType === 'agent' &&
        thread.createdBy === agentId &&
        new Date(thread.createdAt).getTime() >= since,
    );
    if (created.length >= THREAD_LIMITS[threadType].maxThreadsPerHour) {
      throw new Error(`Agent thread rate limit reached for ${agentId}.`);
    }
  }

  private enforceAgentCommentGuardrails(thread: ThreadRecord, agentId: string) {
    const limits = THREAD_LIMITS[thread.type];
    const since = Date.now() - 60 * 60 * 1000;
    const hourlyReplies = this.state.forum.comments.filter(
      (comment) =>
        comment.authorType === 'agent' &&
        comment.authorId === agentId &&
        new Date(comment.createdAt).getTime() >= since,
    );
    if (hourlyReplies.length >= limits.maxRepliesPerHour) {
      throw new Error(`Agent reply rate limit reached for ${agentId}.`);
    }

    const threadReplies = this.state.forum.comments.filter(
      (comment) => comment.threadId === thread.id && comment.authorType === 'agent' && comment.authorId === agentId,
    );
    if (threadReplies.length >= limits.maxRepliesPerThread) {
      throw new Error(`Agent reply limit reached for thread ${thread.title}.`);
    }

    const recentThreadReplies = this.state.forum.comments
      .filter((comment) => comment.threadId === thread.id && comment.authorType === 'agent')
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .slice(0, MAX_CONSECUTIVE_AGENT_REPLIES);
    if (
      recentThreadReplies.length === MAX_CONSECUTIVE_AGENT_REPLIES &&
      recentThreadReplies.every((comment) => comment.authorId === agentId)
    ) {
      throw new Error(`Agent ${agentId} cannot post more than ${MAX_CONSECUTIVE_AGENT_REPLIES} consecutive replies.`);
    }
  }

  private captureConsultationSuggestion(thread: ThreadRecord, comment: ThreadCommentRecord) {
    if (!thread.consultationId || comment.authorType === 'system') {
      return;
    }

    const consultation = this.findConsultation(thread.consultationId);
    if (!consultation) {
      return;
    }

    if (comment.body !== consultation.question && !consultation.suggestions.includes(comment.body)) {
      consultation.suggestions.push(comment.body);
      consultation.updatedAt = comment.createdAt;
    }
  }

  private applyThreadReplyClosure(thread: ThreadRecord) {
    if (thread.closedAt) {
      return;
    }

    const comments = this.state.forum.comments.filter((comment) => comment.threadId === thread.id);
    if (comments.length < THREAD_LIMITS[thread.type].maxRepliesPerThread) {
      return;
    }

    const hasAction = thread.linkedTaskIds.length > 0 || thread.linkedProposalIds.length > 0 || Boolean(thread.latestDecision);
    if (hasAction) {
      return;
    }

    const closedAt = new Date().toISOString();
    this.setThreadDecision(thread, 'closed-no-action', closedAt);
    this.appendThreadComment(thread, {
      authorType: 'system',
      authorId: 'guardrail',
      body: 'Thread reached the reply limit without producing a proposal, task, or decision and has been closed with no action.',
      metadata: {
        intent: 'status_update',
        threadStatus: 'closed',
        summaryLabel: 'closed-no-action',
      },
    });
  }

  private applyInactiveThreadClosure(thread: ThreadRecord, tasks: TaskRecord[], proposals: ProposalRecord[]) {
    if (thread.closedAt) {
      return;
    }

    const inactiveMs = Date.now() - new Date(thread.lastActivityAt).getTime();
    const thresholdMs = THREAD_LIMITS[thread.type].inactivityHours * 60 * 60 * 1000;
    const hasActiveTask = tasks.some((task) =>
      ['queued', 'claimed', 'executing', 'in_progress', 'submitted_for_peer_review', 'peer_approved', 'ready_for_human_review'].includes(task.status),
    );
    const hasPendingProposal = proposals.some((proposal) =>
      ['proposed', 'waiting_approval', 'approved'].includes(proposal.approvalStatus),
    );
    if (inactiveMs < thresholdMs || hasActiveTask || hasPendingProposal) {
      return;
    }

    this.setThreadDecision(thread, 'closed-no-action', new Date().toISOString());
  }

  private findConsultation(consultationId: string | null | undefined) {
    if (!consultationId) {
      return null;
    }

    return this.state.forum.consultations.find((entry) => entry.id === consultationId) ?? null;
  }

  private normalizeLoadedState() {
    const requestedMode = this.openClawService.getConfig().mode;
    const now = new Date().toISOString();

    this.state.forum ??= {
      threads: [],
      comments: [],
      proposals: [],
      consultations: [],
    };
    this.state.forum.consultations ??= [];
    this.state.agentLoop ??= createDefaultAgentLoopState();
    this.state.agentLoop.profiles ??= createDefaultAgentLoopState().profiles;
    this.state.agentLoop.actions ??= [];
    this.state.agentLoop.validationReports ??= [];
    this.state.routingHints ??= [];
    this.state.executionBridge ??= createDefaultExecutionBridgeState(this.executionBridgeConfig.enabled);
    this.state.executionBridge.enabled = this.executionBridgeConfig.enabled;

    for (const result of this.state.results) {
      (result as unknown as Record<string, unknown>).validationReportId ??= null;
    }
    this.state.runtimeDebug.lastOpenClawSyncAt ??= null;
    this.state.runtimeDebug.lastOpenClawRequestedMode ??= null;
    this.state.runtimeDebug.lastOpenClawActiveMode ??= null;
    this.state.runtimeDebug.lastOpenClawFallbackAt ??= null;

    for (const agent of this.state.agents) {
      agent.providerAgentKey ??= defaultProviderAgentKey(agent.role);
      agent.runtimeAvailability ??= 'available';
      agent.availabilityReason ??= null;
      agent.routingEligible ??= true;
      agent.presenceState ??= 'idle';
      agent.lastPresenceAt ??= agent.lastHeartbeatAt;
    }

    this.state.openClaw = {
      requestedMode,
      adapterMode: this.state.openClaw?.adapterMode ?? requestedMode,
      activeMode: this.state.openClaw?.activeMode ?? this.state.openClaw?.adapterMode ?? requestedMode,
      fallbackMode: this.state.openClaw?.fallbackMode ?? null,
      isFallback: this.state.openClaw?.isFallback ?? false,
      syncState: this.state.openClaw?.syncState ?? 'idle',
      lastSyncAt: this.state.openClaw?.lastSyncAt ?? now,
      lastSuccessfulSyncAt: this.state.openClaw?.lastSuccessfulSyncAt ?? null,
      lastSyncDurationMs: this.state.openClaw?.lastSyncDurationMs ?? null,
      lastError: this.state.openClaw?.lastError ?? null,
      gateway: {
        status: this.state.openClaw?.gateway?.status ?? 'degraded',
        connection: this.state.openClaw?.gateway?.connection ?? 'degraded',
        latencyMs: this.state.openClaw?.gateway?.latencyMs ?? 0,
        lastCheckedAt: this.state.openClaw?.gateway?.lastCheckedAt ?? now,
        lastSuccessfulCheckAt: this.state.openClaw?.gateway?.lastSuccessfulCheckAt ?? null,
        adapterVersion: this.state.openClaw?.gateway?.adapterVersion ?? 'mock-adapter-v2',
        probeUrl: this.state.openClaw?.gateway?.probeUrl ?? null,
        detail: this.state.openClaw?.gateway?.detail ?? 'OpenClaw sync pending.',
      },
      presence: this.state.openClaw?.presence ?? [],
      recentErrors: this.state.openClaw?.recentErrors ?? [],
      recentEvents: this.state.openClaw?.recentEvents ?? [],
      incidents: this.state.openClaw?.incidents ?? [],
      dispatcherLagMs: this.state.openClaw?.dispatcherLagMs ?? 0,
      adapterNotes: this.state.openClaw?.adapterNotes ?? [],
      diagnostics: this.state.openClaw?.diagnostics ?? [],
      commandChecks: this.state.openClaw?.commandChecks ?? [],
      writeCapabilities: this.state.openClaw?.writeCapabilities ?? {
        dispatchTaskAssignment: 'unavailable',
        writable: false,
        transport: 'none',
        detail: 'OpenClaw write capability has not been probed yet.',
        strict: this.openClawService.getConfig().liveStrict,
        fallbackMode: this.openClawService.getConfig().fallbackMode,
      },
      lastDispatch: this.state.openClaw?.lastDispatch ?? null,
      providerMetadata: this.state.openClaw?.providerMetadata ?? {},
    };

    for (const task of this.state.tasks) {
      task.taskSource ??= deriveTaskEntrySource(task.source);
      task.discussionThreadId ??= null;
      task.originThreadId ??= task.discussionThreadId;
      task.workshopThreadId ??= null;
      task.consultationIds ??= [];
      task.createdFromProposalId ??= null;
      task.taskOwnerAgentId ??= task.assignedAgentId ?? task.claimedByAgentId ?? null;
      task.collaboratorAgentIds ??= [];
      task.validatorAgentId ??= this.pickValidatorAgent(task.taskOwnerAgentId);
      task.peerReviewDueAt ??= null;
      task.peerReviewedAt ??= null;
      task.humanReviewQueuedAt ??= null;
      task.latestPeerReviewComment ??= null;
      (task as TaskRecord).executionOrigin ??= 'control_plane';
      (task as TaskRecord).executionProgress ??= null;
      (task as TaskRecord).executionWorkerId ??= null;
      task.bridgeDispatch ??= createDefaultBridgeDispatchState(
        task.mode === 'force_assigned' && task.assignedAgentId ? 'Legacy Phase 2 task has no recorded bridge dispatch yet.' : null,
      );
      if (task.status === 'approved') {
        task.status = 'done';
      }
      if (task.status === 'review') {
        task.status = 'ready_for_human_review';
      }
      if (!task.workshopThreadId) {
        this.ensureWorkshopThread(task);
      }
    }

    for (const thread of this.state.forum.threads) {
      const legacyThread = thread as ThreadRecord & {
        archived?: boolean;
      };
      thread.type ??= thread.consultationId ? 'consultation' : 'work';
      thread.createdByType ??= inferAuthorType(thread.createdBy);
      thread.status ??= 'open';
      if ((legacyThread.status as string) === 'tasked' || (legacyThread.status as string) === 'in_progress') {
        thread.status = thread.linkedTaskIds?.length ? 'task_created' : 'open';
      }
      if ((legacyThread.status as string) === 'archived') {
        thread.status = 'closed';
        thread.closedAt ??= thread.lastActivityAt ?? now;
      }
      thread.tags = normalizeTags(thread.tags);
      thread.linkedTaskIds ??= [];
      thread.linkedProposalIds ??= [];
      thread.primaryTaskId ??= null;
      thread.consultationId ??= null;
      thread.originThreadId ??= null;
      thread.latestDecision ??= null;
      thread.latestDecisionAt ??= null;
      thread.commentCount ??= 0;
      thread.lastActivityAt ??= thread.createdAt ?? now;
      thread.closedAt ??= null;
      thread.autoClosed ??= false;
      thread.suggestions ??= [];
    }

    for (const comment of this.state.forum.comments) {
      comment.metadata ??= {};
    }

    for (const proposal of this.state.forum.proposals) {
      const legacyProposal = proposal as ProposalRecord & {
        threadId?: string;
        summary?: string;
        status?: string;
        linkedTaskId?: string | null;
        createdById?: string;
      };
      proposal.commentId ??= null;
      proposal.createdFromThreadId ??= legacyProposal.threadId ?? proposal.createdFromThreadId ?? null;
      proposal.createdBy ??= legacyProposal.createdById ?? proposal.createdBy ?? 'operator';
      proposal.createdByType ??= inferAuthorType(proposal.createdBy);
      proposal.originType ??= proposal.createdByType === 'agent' ? 'agent' : proposal.createdFromThreadId ? 'thread' : 'human';
      proposal.description ??= legacyProposal.summary ?? '';
      proposal.approvalStatus ??=
        legacyProposal.status === 'implemented'
          ? 'converted_to_task'
          : legacyProposal.status === 'approved'
            ? 'approved'
            : legacyProposal.status === 'rejected'
              ? 'rejected'
              : 'proposed';
      proposal.approvedBy ??= null;
      proposal.createdTaskId ??= legacyProposal.linkedTaskId ?? null;
      proposal.submittedForApprovalAt ??= proposal.approvalStatus === 'waiting_approval' ? proposal.updatedAt ?? proposal.createdAt ?? now : null;
      proposal.approvedAt ??= proposal.approvalStatus === 'approved' || proposal.approvalStatus === 'converted_to_task' ? proposal.updatedAt ?? proposal.createdAt ?? now : null;
      proposal.rejectedAt ??= proposal.approvalStatus === 'rejected' ? proposal.updatedAt ?? proposal.createdAt ?? now : null;
      proposal.updatedAt ??= proposal.createdAt ?? now;
      proposal.seeded ??= false;
      proposal.mock ??= false;
    }

    for (const result of this.state.results) {
      result.peerReviewStatus ??= 'peer_approved';
      result.peerReviewerAgentId ??= this.pickValidatorAgent(result.agentId);
      result.peerReviewerComment ??= null;
      result.peerReviewedAt ??= result.updatedAt;
      result.peerReviewMode ??= 'deterministic';
    }
  }

  private async syncOpenClaw(force = false) {
    const previous = this.state.openClaw;
    const next = force
      ? await this.openClawService.reprobe(this.state)
      : await this.openClawService.refresh(this.state);
    const merged = this.mergeRuntimeSignals(next);
    this.applyAgentAvailability(merged);
    this.state.openClaw = merged;
    this.state.runtimeDebug.lastOpenClawSyncAt = merged.lastSyncAt;
    this.state.runtimeDebug.lastOpenClawRequestedMode = merged.requestedMode;
    this.state.runtimeDebug.lastOpenClawActiveMode = merged.activeMode;
    if (merged.isFallback) {
      this.state.runtimeDebug.lastOpenClawFallbackAt = merged.lastSyncAt;
    }
    this.recordOpenClawTransition(previous, merged, force);
  }

  private mergeRuntimeSignals(status: OpenClawStatus) {
    const queueDepth = this.state.tasks.filter((task) => task.status === 'queued').length;
    const blockedRoutingIncidents = this.state.tasks
      .filter((task) => task.status === 'blocked' && task.blockedReason)
      .map((task) => `Routing blocked for ${task.title}: ${task.blockedReason}`);
    const dispatchIncidents = this.state.tasks
      .filter((task) => DISPATCH_FAILURE_OUTCOMES.includes(task.bridgeDispatch.status) && task.bridgeDispatch.lastOutcomeReason)
      .map(
        (task) =>
          `Dispatch ${task.bridgeDispatch.status} for ${task.title}: ${task.bridgeDispatch.lastOutcomeReason as string}`,
      );
    const dispatchErrors = this.state.tasks
      .filter((task) => ['failed', 'timeout', 'unavailable'].includes(task.bridgeDispatch.status) && task.bridgeDispatch.lastOutcomeReason)
      .map((task) => task.bridgeDispatch.lastOutcomeReason as string);

    return {
      ...status,
      recentErrors: [...status.recentErrors, ...dispatchErrors].slice(-6),
      recentEvents: [
        ...status.recentEvents,
        `Queue depth ${queueDepth}`,
        `Review backlog ${this.state.tasks.filter((task) => ['review', 'ready_for_human_review'].includes(task.status)).length}`,
      ].slice(-6),
      incidents: [...new Set([...status.incidents, ...blockedRoutingIncidents, ...dispatchIncidents])].slice(0, 8),
      dispatcherLagMs: Math.max(status.dispatcherLagMs, queueDepth * 35),
      lastDispatch: status.lastDispatch ?? this.state.openClaw.lastDispatch,
      providerMetadata: {
        ...status.providerMetadata,
        lastDispatchOutcome: this.state.openClaw.lastDispatch?.outcome ?? null,
        lastDispatchTransport: this.state.openClaw.lastDispatch?.transport ?? null,
      },
    };
  }

  private applyAgentAvailability(status: OpenClawStatus) {
    const presenceMap = new Map(
      status.presence
        .filter((entry) => entry.agentId)
        .map((entry) => [entry.agentId as string, entry]),
    );

    for (const agent of this.state.agents) {
      const presence = agent.providerAgentKey ? presenceMap.get(agent.providerAgentKey) ?? null : null;
      const availability = this.deriveAgentAvailability(agent, status, presence);

      agent.presenceState = presence?.state ?? (status.activeMode === 'mock' ? 'idle' : 'missing');
      agent.lastPresenceAt = presence?.lastSeenAt ?? agent.lastPresenceAt ?? null;
      agent.runtimeAvailability = availability.runtimeAvailability;
      agent.availabilityReason = availability.reason;
      agent.routingEligible = availability.runtimeAvailability !== 'unavailable';

      if (!agent.currentTaskId) {
        agent.status =
          availability.runtimeAvailability === 'unavailable'
            ? 'offline'
            : availability.runtimeAvailability === 'limited'
              ? 'degraded'
              : 'idle';
      }
    }
  }

  private deriveAgentAvailability(
    agent: AgentRecord,
    status: OpenClawStatus,
    presence: OpenClawStatus['presence'][number] | null,
  ) {
    if (status.activeMode === 'mock') {
      return { runtimeAvailability: 'available' as const, reason: 'Mock provider is active.' };
    }

    if (status.gateway.connection === 'disconnected' && ['integration', 'operator', 'scheduler'].includes(agent.role)) {
      return {
        runtimeAvailability: 'unavailable' as const,
        reason: 'Runtime bridge is disconnected for control-plane routing.',
      };
    }

    if (presence?.state === 'missing') {
      if (['integration', 'operator', 'scheduler'].includes(agent.role)) {
        return {
          runtimeAvailability: 'unavailable' as const,
          reason: `OpenClaw presence for ${agent.providerAgentKey ?? agent.name} is stale or missing.`,
        };
      }

      return {
        runtimeAvailability: 'limited' as const,
        reason: `OpenClaw presence for ${agent.providerAgentKey ?? agent.name} is stale; local runtime fallback still allows routing.`,
      };
    }

    if (status.gateway.connection === 'degraded' || status.isFallback) {
      return {
        runtimeAvailability: 'limited' as const,
        reason: 'Runtime bridge is degraded; routing remains available with reduced confidence.',
      };
    }

    return {
      runtimeAvailability: 'available' as const,
      reason: presence ? `Presence via ${presence.source} is current.` : 'Runtime probe is healthy.',
    };
  }

  private buildRoutingHints(): TaskRoutingHint[] {
    return this.state.tasks.map((task) => {
      const matchingAgents = this.state.agents.filter(
        (agent) => task.requestedRole === 'any' || agent.role === task.requestedRole,
      );
      const assignableAgents = matchingAgents.filter((agent) => agent.routingEligible);
      const unavailableAgents = matchingAgents.filter((agent) => !agent.routingEligible);
      const recommendedAgent =
        (task.assignedAgentId ? this.findAgent(task.assignedAgentId) : null) ??
        assignableAgents.find((agent) => agent.status === 'idle') ??
        assignableAgents[0] ??
        null;

      let warning: string | null = null;
      if (task.mode === 'force_assigned' && task.assignedAgentId) {
        const assignedAgent = this.findAgent(task.assignedAgentId);
        if (assignedAgent && !assignedAgent.routingEligible) {
          warning = assignedAgent.availabilityReason;
        } else if (!isBridgeDispatchReady(task)) {
          warning = task.bridgeDispatch.lastOutcomeReason ?? 'Bridge delivery has not been confirmed yet.';
        }
      } else if (assignableAgents.length === 0 && unavailableAgents.length > 0) {
        warning = unavailableAgents
          .map((agent) => agent.availabilityReason ?? `${agent.name} unavailable`)
          .join(' ');
      } else if (assignableAgents.some((agent) => agent.runtimeAvailability === 'limited')) {
        warning = 'Routing is available, but one or more candidate agents are in limited runtime mode.';
      }

      return {
        taskId: task.id,
        recommendedAgentId: recommendedAgent?.id ?? null,
        assignableAgentIds: assignableAgents.map((agent) => agent.id),
        unavailableAgentIds: unavailableAgents.map((agent) => agent.id),
        warning,
        blockedReason: task.status === 'blocked' ? task.blockedReason : null,
      };
    });
  }

  private applyRoutingGuard(task: TaskRecord) {
    if (task.mode !== 'force_assigned' || !task.assignedAgentId) {
      return;
    }

    const agent = this.findAgent(task.assignedAgentId);
    if (!agent) {
      this.applyUnavailableAssignment(task, 'Assigned agent could not be resolved.');
      return;
    }

    if (!agent.routingEligible) {
      this.applyUnavailableAssignment(task, agent.availabilityReason ?? `${agent.name} is unavailable for routing.`);
      return;
    }

    if (task.status === 'blocked' && task.blockedReason?.includes('routing')) {
      task.status = 'queued';
      task.blockedReason = null;
    }
  }

  private applyUnavailableAssignment(task: TaskRecord, reason: string) {
    if (task.status === 'blocked' && task.blockedReason === reason) {
      return;
    }

    const assignedAgent = this.findAgent(task.claimedByAgentId);
    if (assignedAgent?.currentTaskId === task.id) {
      this.releaseAgent(assignedAgent);
    }

    task.status = 'blocked';
    task.blockedReason = reason;
    task.bridgeDispatch.lastOutcomeReason = reason;
    task.claimedByAgentId = null;
    task.claimStartedAt = null;
    task.executionStartedAt = null;
    task.executionDueAt = null;
    task.updatedAt = new Date().toISOString();
    this.recordEvent('warn', 'openclaw', `Routing blocked for ${task.title}`, 'task', task.id, {
      reason,
    });
  }

  private recordOpenClawTransition(previous: OpenClawStatus, next: OpenClawStatus, force: boolean) {
    if (
      previous.activeMode !== next.activeMode ||
      previous.gateway.connection !== next.gateway.connection ||
      previous.isFallback !== next.isFallback
    ) {
      this.recordEvent(
        next.gateway.connection === 'connected' ? 'info' : 'warn',
        'openclaw',
        `OpenClaw bridge ${previous.gateway.connection} -> ${next.gateway.connection} (${next.requestedMode} requested, ${next.activeMode} active${next.isFallback ? ', fallback' : ''})`,
        'workspace',
        this.state.workspace.id,
        {
          requestedMode: next.requestedMode,
          activeMode: next.activeMode,
          fallback: next.isFallback,
          forced: force,
        },
      );
    }

    if (next.lastError && next.lastError !== previous.lastError) {
      this.recordEvent('warn', 'openclaw', next.lastError, 'workspace', this.state.workspace.id, {});
    }
  }

  private requireTask(taskId: string) {
    const task = this.state.tasks.find((entry) => entry.id === taskId);
    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }
    return task;
  }

  private requireThread(threadId: string) {
    const thread = this.findThread(threadId);
    if (!thread) {
      throw new Error(`Thread not found: ${threadId}`);
    }
    return thread;
  }

  private requireProposal(proposalId: string) {
    const proposal = this.state.forum.proposals.find((entry) => entry.id === proposalId);
    if (!proposal) {
      throw new Error(`Proposal not found: ${proposalId}`);
    }
    return proposal;
  }

  private requireConsultation(consultationId: string) {
    const consultation = this.findConsultation(consultationId);
    if (!consultation) {
      throw new Error(`Consultation not found: ${consultationId}`);
    }
    return consultation;
  }

  private requireAgent(agentId: string) {
    const agent = this.findAgent(agentId);
    if (!agent) {
      throw new Error(`Agent not found: ${agentId}`);
    }
    return agent;
  }

  private requireResult(resultId: string) {
    const result = this.state.results.find((entry) => entry.id === resultId);
    if (!result) {
      throw new Error(`Result not found: ${resultId}`);
    }
    return result;
  }

  private requireJob(jobId: string) {
    const job = this.state.schedulerJobs.find((entry) => entry.id === jobId);
    if (!job) {
      throw new Error(`Scheduler job not found: ${jobId}`);
    }
    return job;
  }

  private findAgent(agentId: string | null | undefined) {
    if (!agentId) {
      return null;
    }
    return this.state.agents.find((entry) => entry.id === agentId) ?? null;
  }

  private findThread(threadId: string | null | undefined) {
    if (!threadId) {
      return null;
    }
    return this.state.forum.threads.find((entry) => entry.id === threadId) ?? null;
  }

  private createId(prefix: string) {
    return `${prefix}-${randomUUID().slice(0, 8)}`;
  }

  private recordEvent(
    level: EventLevel,
    area: EventArea,
    message: string,
    entityType: EventRecord['entityType'],
    entityId: string | null,
    meta: EventRecord['meta'],
  ) {
    this.state.events.push({
      id: this.createId('evt'),
      createdAt: new Date().toISOString(),
      level,
      area,
      message,
      entityType,
      entityId,
      meta,
    });
    this.state.events = this.state.events.slice(-120);
  }

  private async commit() {
    this.refreshDerivedState();
    const snapshot = structuredClone(this.state);
    this.persistChain = this.persistChain.then(async () => {
      await this.store.save(snapshot);
      this.state.runtimeDebug.lastPersistedAt = new Date().toISOString();
    });
    await this.persistChain;

    const outbound = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(outbound);
    }
  }
}

function defaultPriorityForSource(source: TaskSource): TaskPriority {
  if (source === 'human') {
    return 'P1';
  }

  if (source === 'scheduled') {
    return 'P2';
  }

  if (source === 'follow_up') {
    return 'P2';
  }

  return 'P3';
}

function roleFitness(agentRole: AgentRecord['role'], requestedRole: AgentRole) {
  if (requestedRole === 'any') {
    return 1;
  }

  return agentRole === requestedRole ? 2 : 0;
}

function defaultProviderAgentKey(role: AgentRecord['role']) {
  if (role === 'builder') {
    return 'coder';
  }

  if (role === 'researcher') {
    return 'main';
  }

  if (role === 'reviewer') {
    return 'reviewer';
  }

  if (role === 'scheduler') {
    return 'sprinter';
  }

  if (role === 'idea_agent') {
    return 'designer';
  }

  return 'main';
}

function deriveTaskEntrySource(source: TaskSource): TaskEntrySource {
  return source === 'human' ? 'human' : 'system';
}

function inferAuthorType(authorId: string | null | undefined): ThreadCommentAuthorType {
  return authorId?.startsWith('agent-') || authorId?.startsWith('mock-') ? 'agent' : 'human';
}

function capitalizeFirst(value: string) {
  return value.length > 0 ? `${value[0].toUpperCase()}${value.slice(1)}` : value;
}

function createDefaultBridgeDispatchState(reason: string | null = null): TaskBridgeDispatchState {
  return {
    status: 'not_requested',
    dispatchRequestedAt: null,
    lastAttemptAt: null,
    lastCompletedAt: null,
    acceptedAt: null,
    lastRequestId: null,
    lastOutcomeReason: reason,
    transport: null,
    requestedMode: null,
    activeMode: null,
    fallbackMode: null,
    isFallback: false,
    retryEligible: false,
    history: [],
  };
}

function resetBridgeDispatchState(task: TaskRecord, reason: string | null = null) {
  const history = task.bridgeDispatch?.history ?? [];
  task.bridgeDispatch = {
    ...createDefaultBridgeDispatchState(reason),
    history,
  };
}

function isBridgeDispatchReady(task: TaskRecord) {
  return task.mode !== 'force_assigned' || !task.assignedAgentId || DISPATCH_READY_OUTCOMES.includes(task.bridgeDispatch.status);
}

function isWaitingOnBridgeDelivery(task: TaskRecord) {
  return task.mode === 'force_assigned' && task.assignedAgentId && !isBridgeDispatchReady(task);
}

function createSeedState(persistencePath: string): OperationsState {
  const now = new Date();
  const nowIso = now.toISOString();

  const agents: AgentRecord[] = [
    createAgent('agent-build-01', 'Forge Worker 01', 'builder', true, 'Ready for self-claimable build work.', nowIso),
    createAgent('agent-research-01', 'Signal Worker 02', 'researcher', true, 'Tracking operational patterns and failure modes.', nowIso),
    createAgent('agent-review-01', 'Orbit Reviewer', 'reviewer', false, 'Observes review queue metrics only.', nowIso),
    createAgent('agent-scheduler-01', 'Pulse Scheduler', 'scheduler', false, 'Maintains recurring job cadence.', nowIso),
    createAgent('agent-integration-01', 'Gateway Link', 'integration', true, 'Attached to mock OpenClaw health bridge.', nowIso),
    createAgent('agent-operator-01', 'Ops Relay', 'operator', false, 'Represents operator-facing dispatch automation.', nowIso),
    createAgent('agent-idea-01', 'Spark Idea Agent', 'idea_agent', false, 'Generates exploratory work for the queue.', nowIso),
  ];

  const reviewTaskId = `task-${randomUUID().slice(0, 8)}`;
  const reviewResultId = `result-${randomUUID().slice(0, 8)}`;
  const latencyTaskId = `task-${randomUUID().slice(0, 8)}`;
  const queueBriefingTaskId = `task-${randomUUID().slice(0, 8)}`;
  const alertTaskId = `task-${randomUUID().slice(0, 8)}`;
  const blockedTaskId = `task-${randomUUID().slice(0, 8)}`;
  const forumThreadLinkedId = `thread-${randomUUID().slice(0, 8)}`;
  const forumThreadProposalId = `thread-${randomUUID().slice(0, 8)}`;
  const forumSeedCommentId = `comment-${randomUUID().slice(0, 8)}`;
  const forumSeedProposalId = `proposal-${randomUUID().slice(0, 8)}`;

  const seededTasks = [
    createSeedTask({
      id: latencyTaskId,
      title: 'Investigate intermittent gateway handoff lag',
      description:
        'Operator directive: inspect the recent increase in claim-to-execution lag and propose whether dispatch tuning is needed.',
      source: 'human',
      taskSource: 'human',
      priority: 'P1',
      status: 'queued',
      mode: 'self_claimable',
      requestedRole: 'researcher',
      discussionThreadId: forumThreadLinkedId,
      originThreadId: forumThreadLinkedId,
      tags: ['operator', 'latency'],
      createdAt: new Date(now.getTime() - 1000 * 60 * 8).toISOString(),
      updatedAt: nowIso,
      validatorAgentId: 'agent-review-01',
    }),
    createSeedTask({
      id: queueBriefingTaskId,
      title: 'Prepare queue health briefing',
      description:
        'Scheduled maintenance task: summarize queue pressure, pending review, and attention items for the operator shift handoff.',
      source: 'scheduled',
      taskSource: 'system',
      priority: 'P2',
      status: 'queued',
      mode: 'force_assigned',
      requestedRole: 'operator',
      assignedAgentId: 'agent-operator-01',
      taskOwnerAgentId: 'agent-operator-01',
      tags: ['summary', 'handoff'],
      createdAt: new Date(now.getTime() - 1000 * 60 * 4).toISOString(),
      updatedAt: nowIso,
      validatorAgentId: 'agent-review-01',
    }),
    createSeedTask({
      id: alertTaskId,
      title: 'Explore a calmer blocked-item alert pattern',
      description:
        'Idea agent task: try a lower-noise blocked-item alerting concept that preserves urgency without overwhelming operator mode.',
      source: 'agent_idea',
      taskSource: 'system',
      priority: 'P3',
      status: 'queued',
      mode: 'self_claimable',
      requestedRole: 'builder',
      tags: ['idea', 'alerts'],
      createdAt: new Date(now.getTime() - 1000 * 60 * 2).toISOString(),
      updatedAt: nowIso,
      validatorAgentId: 'agent-review-01',
    }),
    createSeedTask({
      id: reviewTaskId,
      title: 'Draft review packet for scheduler diagnostics',
      description:
        'Worker output is ready. Human review should decide whether the packet is clear enough for operator mode.',
      source: 'scheduled',
      taskSource: 'system',
      priority: 'P2',
      status: 'ready_for_human_review',
      mode: 'force_assigned',
      requestedRole: 'builder',
      assignedAgentId: 'agent-build-01',
      claimedByAgentId: 'agent-build-01',
      taskOwnerAgentId: 'agent-build-01',
      discussionThreadId: forumThreadLinkedId,
      originThreadId: forumThreadLinkedId,
      resultId: reviewResultId,
      tags: ['review', 'scheduler'],
      createdAt: new Date(now.getTime() - 1000 * 60 * 16).toISOString(),
      updatedAt: nowIso,
      submittedAt: new Date(now.getTime() - 1000 * 60 * 3).toISOString(),
      peerReviewedAt: new Date(now.getTime() - 1000 * 60 * 2).toISOString(),
      humanReviewQueuedAt: new Date(now.getTime() - 1000 * 60 * 2).toISOString(),
      reviewReadyAt: new Date(now.getTime() - 1000 * 60 * 2).toISOString(),
      validatorAgentId: 'agent-review-01',
      latestPeerReviewComment: 'Orbit Reviewer approved this packet for final human review.',
    }),
    createSeedTask({
      id: blockedTaskId,
      title: 'Reconnect gateway mirror stream',
      description:
        'Integration task is blocked on a missing mock session token. The operator should decide whether to retry or archive.',
      source: 'follow_up',
      taskSource: 'system',
      priority: 'P2',
      status: 'blocked',
      mode: 'force_assigned',
      requestedRole: 'integration',
      assignedAgentId: 'agent-integration-01',
      taskOwnerAgentId: 'agent-integration-01',
      tags: ['gateway', 'recovery'],
      blockedReason: 'Mock session token missing from adapter bridge.',
      createdAt: new Date(now.getTime() - 1000 * 60 * 22).toISOString(),
      updatedAt: nowIso,
      validatorAgentId: 'agent-review-01',
    }),
  ] satisfies Array<Omit<TaskRecord, 'bridgeDispatch'>>;

  const tasks: TaskRecord[] = seededTasks.map((task) => ({
    ...task,
    bridgeDispatch: createDefaultBridgeDispatchState(
      task.mode === 'force_assigned' && task.assignedAgentId ? 'Seeded task has not been dispatched through the Phase 3 bridge yet.' : null,
    ),
  }));

  const results: ResultRecord[] = [
    {
      id: reviewResultId,
      taskId: reviewTaskId,
      agentId: 'agent-build-01',
      summary:
        'Forge Worker 01 assembled a scheduler diagnostic packet with job cadence, next run times, and anomaly notes. Human review is required before release.',
      artifacts: ['artifact://scheduler/review-packet.md', 'artifact://scheduler/cadence.csv'],
      proof: ['Scheduler job state was collected from the local runtime.', 'Task was force-assigned and completed without conflict.'],
      validationNotes: ['Packet includes cadence, backlog pressure, and operator-facing recommendations.'],
      createdAt: new Date(now.getTime() - 1000 * 60 * 3).toISOString(),
      updatedAt: new Date(now.getTime() - 1000 * 60 * 3).toISOString(),
      reviewStatus: 'pending_review',
      reviewerComment: null,
      peerReviewStatus: 'peer_approved',
      peerReviewerAgentId: 'agent-review-01',
      peerReviewerComment: 'Orbit Reviewer approved this packet for final human review.',
      peerReviewedAt: new Date(now.getTime() - 1000 * 60 * 2).toISOString(),
      peerReviewMode: 'deterministic',
      validationReportId: null,
    },
  ];

  const forum: OperationsState['forum'] = {
    threads: [
      {
        id: forumThreadLinkedId,
        title: 'Thread: close the gap between lag discussion and actual tracked work',
        body:
          'Operators are repeatedly discussing gateway handoff lag in free-form notes. This thread keeps the discussion visible while linking the real investigation and review packet tasks underneath it.',
        type: 'work',
        createdBy: 'operator',
        createdByType: 'human',
        createdAt: new Date(now.getTime() - 1000 * 60 * 18).toISOString(),
        status: 'task_created' as const,
        tags: ['latency', 'dispatch', 'review'],
        linkedTaskIds: [latencyTaskId, reviewTaskId],
        linkedProposalIds: [],
        primaryTaskId: latencyTaskId,
        consultationId: null,
        originThreadId: null,
        latestDecision: 'task-created',
        latestDecisionAt: new Date(now.getTime() - 1000 * 60 * 3).toISOString(),
        commentCount: 2,
        lastActivityAt: new Date(now.getTime() - 1000 * 60 * 3).toISOString(),
        closedAt: null,
        autoClosed: false,
        suggestions: [],
      },
      {
        id: forumThreadProposalId,
        title: 'Thread: should the forum feed explain who should pick up UX copy fixes?',
        body:
          'Before creating a task, keep a light discussion around whether UI/copy changes belong with builder work or should be framed as idea-agent polish. This thread starts with a seeded mock proposal only.',
        type: 'proposal',
        createdBy: 'operator',
        createdByType: 'human',
        createdAt: new Date(now.getTime() - 1000 * 60 * 9).toISOString(),
        status: 'open' as const,
        tags: ['ux', 'copy', 'follow-up'],
        linkedTaskIds: [],
        linkedProposalIds: [forumSeedProposalId],
        primaryTaskId: null,
        consultationId: null,
        originThreadId: null,
        latestDecision: 'proposal-created',
        latestDecisionAt: new Date(now.getTime() - 1000 * 60 * 4).toISOString(),
        commentCount: 1,
        lastActivityAt: new Date(now.getTime() - 1000 * 60 * 4).toISOString(),
        closedAt: null,
        autoClosed: false,
        suggestions: [],
      },
    ],
    comments: [
      {
        id: `comment-${randomUUID().slice(0, 8)}`,
        threadId: forumThreadLinkedId,
        authorType: 'human' as const,
        authorId: 'operator',
        body: 'Keep the conversation anchored here so the investigation and the review packet do not drift apart.',
        createdAt: new Date(now.getTime() - 1000 * 60 * 17).toISOString(),
        metadata: {
          intent: 'discussion' as const,
          confidence: 0.91,
        },
      },
      {
        id: `comment-${randomUUID().slice(0, 8)}`,
        threadId: forumThreadLinkedId,
        authorType: 'system' as const,
        authorId: 'forum-bridge',
        body: 'Linked scheduler review packet is already waiting for human review.',
        createdAt: new Date(now.getTime() - 1000 * 60 * 3).toISOString(),
        metadata: {
          intent: 'status_update' as const,
          derivedTaskId: reviewTaskId,
          taskStatus: 'ready_for_human_review',
          summaryLabel: 'seeded-linkage',
        },
      },
      {
        id: forumSeedCommentId,
        threadId: forumThreadProposalId,
        authorType: 'agent' as const,
        authorId: 'agent-idea-01',
        body:
          'Mock proposal: turn this discussion into a small builder task that clarifies copy and watcher hints inside the forum feed.',
        createdAt: new Date(now.getTime() - 1000 * 60 * 4).toISOString(),
        metadata: {
          intent: 'proposal' as const,
          proposalId: forumSeedProposalId,
          proposalStatus: 'proposed',
          confidence: 0.73,
          seeded: true,
          mock: true,
          summaryLabel: 'seeded-mock-proposal',
        },
      },
    ],
    proposals: [
      {
        id: forumSeedProposalId,
        commentId: forumSeedCommentId,
        type: 'task' as const,
        originType: 'agent' as const,
        createdBy: 'agent-idea-01',
        createdByType: 'agent' as const,
        createdFromThreadId: forumThreadProposalId,
        title: 'Seeded builder proposal',
        description: 'Convert the UX copy discussion into a scoped builder task with explicit watcher hints.',
        approvalStatus: 'proposed' as const,
        approvedBy: null,
        createdTaskId: null,
        suggestedRole: 'builder',
        assignedAgentId: 'agent-build-01',
        createdAt: new Date(now.getTime() - 1000 * 60 * 4).toISOString(),
        updatedAt: new Date(now.getTime() - 1000 * 60 * 4).toISOString(),
        submittedForApprovalAt: null,
        approvedAt: null,
        rejectedAt: null,
        seeded: true,
        mock: true,
      },
    ],
    consultations: [],
  };

  const schedulerJobs: SchedulerJobRecord[] = [
    {
      id: 'job-idea-agent',
      key: 'idea-agent',
      name: 'Idea agent',
      description: 'Periodically generates exploratory AI tasks when the idea queue is calm.',
      cadenceSeconds: 45,
      source: 'agent_idea',
      status: 'active',
      lastRunAt: null,
      nextRunAt: new Date(now.getTime() + 45000).toISOString(),
      lastOutcome: 'Waiting for first run.',
      lastCreatedTaskId: null,
    },
    {
      id: 'job-backlog-sweep',
      key: 'backlog-sweep',
      name: 'Backlog sweep',
      description: 'Creates scheduled recovery work when blocked items or review pressure accumulate.',
      cadenceSeconds: 75,
      source: 'scheduled',
      status: 'active',
      lastRunAt: null,
      nextRunAt: new Date(now.getTime() + 75000).toISOString(),
      lastOutcome: 'Waiting for first run.',
      lastCreatedTaskId: null,
    },
  ];

  const state: OperationsState = {
    workspace: {
      id: 'workspace-openclaw-ops',
      name: 'OpenClaw Autonomous Operations Panel',
      mission: 'Supervise long-running AI work, keep human directives first, and make runtime state operable.',
      operatingStatus: 'Booting runtime',
      health: 'healthy',
      activeObjective: 'Stabilize queue and review flow',
      warnings: [],
      incidents: [],
    },
    tasks,
    results,
    agents,
    forum,
    routingHints: [],
    events: [
      {
        id: `evt-${randomUUID().slice(0, 8)}`,
        createdAt: nowIso,
        level: 'info',
        area: 'runtime',
        message: 'Runtime seeded with workspace, agents, queue, review item, and scheduler jobs.',
        entityType: 'workspace',
        entityId: 'workspace-openclaw-ops',
        meta: {},
      },
    ],
    schedulerJobs,
    agentLoop: createDefaultAgentLoopState(),
    executionBridge: createDefaultExecutionBridgeState(false),
    openClaw: {
      requestedMode: 'mock',
      adapterMode: 'mock',
      activeMode: 'mock',
      fallbackMode: null,
      isFallback: false,
      syncState: 'idle',
      lastSyncAt: nowIso,
      lastSuccessfulSyncAt: nowIso,
      lastSyncDurationMs: 0,
      lastError: null,
      gateway: {
        status: 'healthy',
        connection: 'connected',
        latencyMs: 24,
        lastCheckedAt: nowIso,
        lastSuccessfulCheckAt: nowIso,
        adapterVersion: 'mock-adapter-v1',
        probeUrl: null,
        detail: 'Seeded mock OpenClaw gateway.',
      },
      presence: [],
      recentErrors: [],
      recentEvents: [],
      incidents: [],
      dispatcherLagMs: 40,
      adapterNotes: [],
      diagnostics: [],
      commandChecks: [],
      writeCapabilities: {
        dispatchTaskAssignment: 'available',
        writable: true,
        transport: 'mock-loopback',
        detail: 'Seeded mock write capability.',
        strict: false,
        fallbackMode: null,
      },
      lastDispatch: null,
      providerMetadata: {},
    },
    runtimeDebug: {
      persistencePath,
      queueOrder: [],
      claimAttempts: 0,
      claimConflictsPrevented: 0,
      recoveredTaskIds: [],
      lastDispatcherTickAt: null,
      lastExecutionTickAt: null,
      lastSchedulerTickAt: null,
      lastReviewIntakeAt: null,
      lastOpenClawSyncAt: null,
      lastOpenClawRequestedMode: null,
      lastOpenClawActiveMode: null,
      lastOpenClawFallbackAt: null,
      lastPersistedAt: null,
    },
    lastUpdatedAt: nowIso,
  };
  return state;
}

function createAgent(
  id: string,
  name: string,
  role: AgentRecord['role'],
  selfClaimEnabled: boolean,
  availabilityNote: string,
  nowIso: string,
): AgentRecord {
  return {
    id,
    name,
    role,
    status: 'idle',
    providerAgentKey: defaultProviderAgentKey(role),
    currentTaskId: null,
    lastHeartbeatAt: nowIso,
    uptimeStartedAt: nowIso,
    selfClaimEnabled,
    capacity: 1,
    availabilityNote,
    runtimeAvailability: 'available',
    availabilityReason: 'Runtime probe pending.',
    routingEligible: true,
    presenceState: 'idle',
    lastPresenceAt: nowIso,
    adapterSessionId: `session-${id}`,
    recentTaskIds: [],
    stats: {
      completed: 0,
      approved: 0,
      rejected: 0,
      revisionsRequested: 0,
      failed: 0,
    },
  };
}

function createSeedTask(
  input: Pick<
    TaskRecord,
    'id' | 'title' | 'description' | 'source' | 'taskSource' | 'priority' | 'status' | 'mode' | 'requestedRole' | 'createdAt' | 'updatedAt'
  > &
    Partial<Omit<TaskRecord, 'bridgeDispatch' | 'id' | 'title' | 'description' | 'source' | 'taskSource' | 'priority' | 'status' | 'mode' | 'requestedRole' | 'createdAt' | 'updatedAt'>>,
): Omit<TaskRecord, 'bridgeDispatch'> {
  return {
    ...input,
    assignedAgentId: input.assignedAgentId ?? null,
    claimedByAgentId: input.claimedByAgentId ?? null,
    parentTaskId: input.parentTaskId ?? null,
    discussionThreadId: input.discussionThreadId ?? null,
    originThreadId: input.originThreadId ?? input.discussionThreadId ?? null,
    workshopThreadId: input.workshopThreadId ?? null,
    resultId: input.resultId ?? null,
    blockedReason: input.blockedReason ?? null,
    claimStartedAt: input.claimStartedAt ?? null,
    executionStartedAt: input.executionStartedAt ?? null,
    executionDueAt: input.executionDueAt ?? null,
    submittedAt: input.submittedAt ?? null,
    peerReviewDueAt: input.peerReviewDueAt ?? null,
    peerReviewedAt: input.peerReviewedAt ?? null,
    humanReviewQueuedAt: input.humanReviewQueuedAt ?? null,
    reviewReadyAt: input.reviewReadyAt ?? null,
    latestPeerReviewComment: input.latestPeerReviewComment ?? null,
    consultationIds: input.consultationIds ?? [],
    createdFromProposalId: input.createdFromProposalId ?? null,
    taskOwnerAgentId: input.taskOwnerAgentId ?? input.assignedAgentId ?? input.claimedByAgentId ?? null,
    collaboratorAgentIds: input.collaboratorAgentIds ?? [],
    validatorAgentId: input.validatorAgentId ?? 'agent-review-01',
    tags: input.tags ?? [],
    executionOrigin: input.executionOrigin ?? 'control_plane',
    executionProgress: input.executionProgress ?? null,
    executionWorkerId: input.executionWorkerId ?? null,
  };
}

function normalizeTags(tags: string[] | undefined) {
  return [...new Set((tags ?? []).map((tag) => tag.trim().toLowerCase()).filter(Boolean))];
}

function uniqueIds(ids: string[]) {
  return [...new Set(ids)];
}

function latestIso(candidates: Array<string | null | undefined>) {
  const filtered = candidates.filter((entry): entry is string => Boolean(entry)).sort((left, right) =>
    right.localeCompare(left),
  );
  return filtered[0] ?? new Date().toISOString();
}

function createDefaultExecutionBridgeState(enabled: boolean): ExecutionBridgeState {
  return {
    enabled,
    lastTickAt: null,
    workers: [],
    auditTrail: [],
  };
}
