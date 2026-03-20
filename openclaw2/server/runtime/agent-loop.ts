import { randomUUID } from 'node:crypto';

import type {
  AgentActionRecord,
  AgentLoopActionType,
  AgentLoopState,
  AgentProfile,
  AgentRecord,
  AgentRole,
  AgentSkill,
  OperationsSnapshot,
  TaskRecord,
  ThreadRecord,
  ValidationReport,
} from '../../shared/types';
import type { AgentLoopConfig } from '../config';
import type { OperationsEngine } from './engine';

const SKILL_TO_ROLES: Record<AgentSkill, AgentRole[]> = {
  coding: ['builder'],
  research: ['researcher'],
  validation: ['reviewer'],
  scheduling: ['scheduler'],
  design: ['idea_agent'],
  operations: ['operator'],
  integration: ['integration'],
};

const ROLE_TO_SKILLS: Partial<Record<AgentRole, AgentSkill[]>> = {
  builder: ['coding', 'integration'],
  researcher: ['research', 'operations'],
  reviewer: ['validation'],
  scheduler: ['scheduling'],
  idea_agent: ['design', 'research'],
  operator: ['operations'],
  integration: ['integration'],
};

const THREAD_ROLE_SIGNALS: Record<string, string[]> = {
  builder: ['bug', 'build', 'implementation', 'backend', 'frontend', 'feature', 'refactor', 'fix', 'api'],
  researcher: ['investigate', 'analysis', 'triage', 'incident', 'latency', 'exploration', 'research'],
  reviewer: ['review', 'risk', 'validation', 'qa', 'regression', 'audit'],
  scheduler: ['split', 'follow-up', 'blocked', 'backlog', 'cadence', 'handoff'],
  idea_agent: ['ui', 'ux', 'copy', 'design', 'concept', 'experience'],
  operator: ['decision', 'approval', 'ops', 'handoff', 'operator', 'policy'],
  integration: ['bridge', 'dispatch', 'runtime', 'integration', 'gateway', 'probe', 'live'],
};

const CONSULTATION_TEMPLATES = [
  'Based on the discussion context, I suggest focusing on the core requirement first and iterating from there.',
  'This looks like it could benefit from a phased approach — handle the critical path first.',
  'I recommend validating the assumption before committing to a full implementation.',
  'Consider breaking this into smaller verifiable steps to reduce risk.',
];

const SUGGESTION_TEMPLATES = [
  'This thread could benefit from a concrete proposal to move it forward.',
  'Have we considered the impact on existing governance flow? Worth a quick review.',
  'A scoped task from this discussion would help track the outcome.',
];

const PROPOSAL_TEMPLATES = [
  { title: 'Implement discussed improvement', description: 'Convert the discussion into a tracked task to implement the suggested improvement.' },
  { title: 'Address thread concern', description: 'Create a governed task to address the concern raised in this discussion.' },
  { title: 'Follow up on discussion outcome', description: 'The discussion has matured enough to warrant a formal task proposal.' },
];

const VALIDATION_SUMMARIES = [
  'Result reviewed: implementation aligns with task requirements.',
  'Validation complete: output meets expected quality standards.',
  'Reviewed submitted work: no critical issues detected.',
];

const VALIDATION_ISSUE_POOL = [
  'Minor: consider adding edge case handling.',
  'Note: documentation could be more thorough.',
  'Suggestion: error messages could be more descriptive.',
];

export const DEFAULT_AGENT_PROFILES: AgentProfile[] = [
  {
    agentId: 'agent-build-01',
    skills: ['coding', 'integration'],
    allowedActions: ['forum_reply', 'task_claimed', 'proposal_created'],
    dailyActionLimit: 20,
    cooldownSeconds: 30,
    maxCommentsPerHour: 6,
    maxRepliesPerThread: 3,
  },
  {
    agentId: 'agent-research-01',
    skills: ['research', 'operations'],
    allowedActions: ['forum_reply', 'consultation_response', 'proposal_created'],
    dailyActionLimit: 25,
    cooldownSeconds: 20,
    maxCommentsPerHour: 8,
    maxRepliesPerThread: 4,
  },
  {
    agentId: 'agent-review-01',
    skills: ['validation'],
    allowedActions: ['forum_reply', 'peer_validation'],
    dailyActionLimit: 30,
    cooldownSeconds: 15,
    maxCommentsPerHour: 8,
    maxRepliesPerThread: 3,
  },
  {
    agentId: 'agent-scheduler-01',
    skills: ['scheduling'],
    allowedActions: ['forum_reply', 'proposal_created'],
    dailyActionLimit: 15,
    cooldownSeconds: 45,
    maxCommentsPerHour: 4,
    maxRepliesPerThread: 2,
  },
  {
    agentId: 'agent-idea-01',
    skills: ['design', 'research'],
    allowedActions: ['forum_reply', 'proposal_created'],
    dailyActionLimit: 15,
    cooldownSeconds: 30,
    maxCommentsPerHour: 4,
    maxRepliesPerThread: 2,
  },
  {
    agentId: 'agent-operator-01',
    skills: ['operations'],
    allowedActions: [],
    dailyActionLimit: 0,
    cooldownSeconds: 0,
    maxCommentsPerHour: 0,
    maxRepliesPerThread: 0,
  },
  {
    agentId: 'agent-integration-01',
    skills: ['integration'],
    allowedActions: ['forum_reply'],
    dailyActionLimit: 10,
    cooldownSeconds: 60,
    maxCommentsPerHour: 3,
    maxRepliesPerThread: 2,
  },
];

export function createDefaultAgentLoopState(): AgentLoopState {
  return {
    enabled: false,
    lastTickAt: null,
    profiles: DEFAULT_AGENT_PROFILES,
    actions: [],
    validationReports: [],
  };
}

export class AgentLoop {
  private readonly engine: OperationsEngine;
  private readonly config: AgentLoopConfig;
  private timer: NodeJS.Timeout | null = null;

  constructor(engine: OperationsEngine, config: AgentLoopConfig) {
    this.engine = engine;
    this.config = config;
  }

  start() {
    if (!this.config.enabled) {
      console.log('Agent loop is disabled (AGENT_LOOP_ENABLED=false)');
      return;
    }

    if (this.timer) {
      return;
    }

    console.log(`Agent loop started (interval: ${this.config.intervalMs}ms)`);
    this.timer = setInterval(() => void this.safeTick(), this.config.intervalMs);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async safeTick() {
    try {
      await this.tick();
    } catch (error) {
      console.error('Agent loop tick error:', error instanceof Error ? error.message : error);
    }
  }

  async tick() {
    const snapshot = this.engine.getSnapshot();
    const loopState = snapshot.agentLoop;
    if (!loopState) {
      return;
    }

    const profiles = loopState.profiles;
    const now = new Date().toISOString();
    for (const profile of profiles) {
      if (profile.allowedActions.length === 0 || profile.dailyActionLimit === 0) {
        continue;
      }

      const agent = snapshot.agents.find((a) => a.id === profile.agentId);
      if (!agent || agent.status === 'offline') {
        continue;
      }

      if (this.isOnCooldown(profile, loopState, now)) {
        continue;
      }

      if (this.isDailyLimitReached(profile, loopState, now)) {
        continue;
      }

      if (this.isHourlyCommentLimitReached(profile, loopState, now)) {
        continue;
      }

      // Peer validation (highest priority — unblocks pipeline)
      if (profile.allowedActions.includes('peer_validation')) {
        const validated = await this.tryPeerValidation(snapshot, profile, agent);
        if (validated) {
          continue;
        }
      }

      // Task claiming
      if (profile.allowedActions.includes('task_claimed')) {
        const claimed = await this.tryTaskClaim(snapshot, profile, agent);
        if (claimed) {
          continue;
        }
      }

      // Consultation response
      if (profile.allowedActions.includes('consultation_response')) {
        const replied = await this.tryConsultationResponse(snapshot, profile, agent, loopState);
        if (replied) {
          continue;
        }
      }

      // Proposal generation
      if (profile.allowedActions.includes('proposal_created')) {
        const proposed = await this.tryProposalGeneration(snapshot, profile, agent, loopState);
        if (proposed) {
          continue;
        }
      }

      // Forum reply (lowest priority)
      if (profile.allowedActions.includes('forum_reply')) {
        await this.tryForumReply(snapshot, profile, agent, loopState);
      }
    }

    this.engine.updateAgentLoopTickTimestamp(now);
  }

  private isOnCooldown(profile: AgentProfile, loopState: AgentLoopState, now: string): boolean {
    if (profile.cooldownSeconds <= 0) {
      return false;
    }

    const lastAction = this.getLastAgentAction(profile.agentId, loopState);
    if (!lastAction) {
      return false;
    }

    const elapsed = (new Date(now).getTime() - new Date(lastAction.createdAt).getTime()) / 1000;
    return elapsed < profile.cooldownSeconds;
  }

  private isDailyLimitReached(profile: AgentProfile, loopState: AgentLoopState, now: string): boolean {
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const count = loopState.actions.filter(
      (a) => a.agentId === profile.agentId && new Date(a.createdAt) >= todayStart,
    ).length;
    return count >= profile.dailyActionLimit;
  }

  private isHourlyCommentLimitReached(profile: AgentProfile, loopState: AgentLoopState, now: string): boolean {
    if (profile.maxCommentsPerHour <= 0) {
      return true;
    }

    const oneHourAgo = new Date(new Date(now).getTime() - 60 * 60 * 1000).toISOString();
    const commentActions: AgentLoopActionType[] = ['forum_reply', 'consultation_response'];
    const count = loopState.actions.filter(
      (a) => a.agentId === profile.agentId && commentActions.includes(a.actionType) && a.createdAt > oneHourAgo,
    ).length;
    return count >= profile.maxCommentsPerHour;
  }

  private getLastAgentAction(agentId: string, loopState: AgentLoopState): AgentActionRecord | undefined {
    for (let i = loopState.actions.length - 1; i >= 0; i--) {
      if (loopState.actions[i].agentId === agentId) {
        return loopState.actions[i];
      }
    }
    return undefined;
  }

  private getAgentThreadReplyCount(agentId: string, threadId: string, snapshot: OperationsSnapshot): number {
    return snapshot.forum.comments.filter(
      (c) => c.threadId === threadId && c.authorId === agentId && c.authorType === 'agent',
    ).length;
  }

  private hasConsecutiveSelfReplies(agentId: string, threadId: string, snapshot: OperationsSnapshot): boolean {
    const threadComments = snapshot.forum.comments
      .filter((c) => c.threadId === threadId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const last2 = threadComments.slice(-2);
    return last2.length >= 2 && last2.every((c) => c.authorId === agentId && c.authorType === 'agent');
  }

  private agentMatchesThread(profile: AgentProfile, thread: ThreadRecord, agent: AgentRecord): boolean {
    const agentRole = agent.role;
    const signals = THREAD_ROLE_SIGNALS[agentRole] ?? [];
    const threadTags = thread.tags.map((t) => t.toLowerCase());
    return signals.some((signal) => threadTags.includes(signal));
  }

  private async tryPeerValidation(
    snapshot: OperationsSnapshot,
    profile: AgentProfile,
    agent: AgentRecord,
  ): Promise<boolean> {
    const pendingTasks = snapshot.tasks.filter(
      (t) => t.status === 'submitted_for_peer_review' && t.validatorAgentId === agent.id,
    );

    if (pendingTasks.length === 0) {
      return false;
    }

    const task = pendingTasks[0];
    const result = snapshot.results.find((r) => r.taskId === task.id);
    if (!result) {
      return false;
    }

    const hasTags = (tags: string[]) => task.tags.some((t) => tags.includes(t));
    const hasRiskTags = hasTags(['peer-revision', 'validation-risk', 'needs-second-pass']);
    const confidenceScore = hasRiskTags ? 0.4 + Math.random() * 0.2 : 0.75 + Math.random() * 0.2;
    const issuesFound: string[] = [];

    if (confidenceScore < 0.7) {
      issuesFound.push(VALIDATION_ISSUE_POOL[Math.floor(Math.random() * VALIDATION_ISSUE_POOL.length)]);
    }

    const summary = VALIDATION_SUMMARIES[Math.floor(Math.random() * VALIDATION_SUMMARIES.length)];

    await this.engine.addValidationReport({
      taskId: task.id,
      resultId: result.id,
      validatorAgentId: agent.id,
      summary,
      issuesFound,
      confidenceScore: Math.round(confidenceScore * 100) / 100,
    });

    this.engine.recordAgentAction({
      agentId: agent.id,
      actionType: 'peer_validation',
      targetId: task.id,
      summary: `Validated task "${task.title}" with confidence ${Math.round(confidenceScore * 100)}%`,
      createdAt: new Date().toISOString(),
    });

    return true;
  }

  private async tryTaskClaim(
    snapshot: OperationsSnapshot,
    profile: AgentProfile,
    agent: AgentRecord,
  ): Promise<boolean> {
    if (agent.status !== 'idle' || agent.currentTaskId) {
      return false;
    }

    const matchingTasks = snapshot.tasks.filter((t) => {
      if (t.status !== 'queued' || t.mode !== 'self_claimable') {
        return false;
      }
      if (t.requestedRole !== 'any' && t.requestedRole !== agent.role) {
        return false;
      }
      return true;
    });

    if (matchingTasks.length === 0) {
      return false;
    }

    const task = matchingTasks[0];
    const claimed = await this.engine.agentClaimTask(agent.id, task.id);
    if (!claimed) {
      return false;
    }

    this.engine.recordAgentAction({
      agentId: agent.id,
      actionType: 'task_claimed',
      targetId: task.id,
      summary: `Claimed task "${task.title}"`,
      createdAt: new Date().toISOString(),
    });

    return true;
  }

  private async tryConsultationResponse(
    snapshot: OperationsSnapshot,
    profile: AgentProfile,
    agent: AgentRecord,
    loopState: AgentLoopState,
  ): Promise<boolean> {
    const consultationThreads = snapshot.forum.threads.filter(
      (t) => t.type === 'consultation' && t.status === 'open',
    );

    for (const thread of consultationThreads) {
      if (!this.agentMatchesThread(profile, thread, agent)) {
        continue;
      }

      if (this.getAgentThreadReplyCount(agent.id, thread.id, snapshot) >= profile.maxRepliesPerThread) {
        continue;
      }

      if (this.hasConsecutiveSelfReplies(agent.id, thread.id, snapshot)) {
        continue;
      }

      const body = CONSULTATION_TEMPLATES[Math.floor(Math.random() * CONSULTATION_TEMPLATES.length)];

      try {
        await this.engine.addThreadComment(thread.id, {
          authorType: 'agent',
          authorId: agent.id,
          body,
          metadata: { intent: 'consultation' },
        });

        this.engine.recordAgentAction({
          agentId: agent.id,
          actionType: 'consultation_response',
          targetId: thread.id,
          summary: `Replied to consultation "${thread.title}"`,
          createdAt: new Date().toISOString(),
        });

        return true;
      } catch {
        continue;
      }
    }

    return false;
  }

  private async tryProposalGeneration(
    snapshot: OperationsSnapshot,
    profile: AgentProfile,
    agent: AgentRecord,
    loopState: AgentLoopState,
  ): Promise<boolean> {
    const matureThreads = snapshot.forum.threads.filter((t) => {
      if (t.status !== 'open' || t.type === 'social') {
        return false;
      }
      if (t.commentCount < 3) {
        return false;
      }
      if (t.linkedProposalIds.length > 0) {
        return false;
      }
      return this.agentMatchesThread(profile, t, agent);
    });

    if (matureThreads.length === 0) {
      return false;
    }

    const thread = matureThreads[0];
    const template = PROPOSAL_TEMPLATES[Math.floor(Math.random() * PROPOSAL_TEMPLATES.length)];

    try {
      await this.engine.createProposal(thread.id, {
        title: template.title,
        description: template.description,
        createdBy: agent.id,
        createdByType: 'agent',
        originType: 'agent',
        suggestedRole: (agent.role as string) === 'any' ? 'builder' : agent.role,
        submitForApproval: true,
      });

      this.engine.recordAgentAction({
        agentId: agent.id,
        actionType: 'proposal_created',
        targetId: thread.id,
        summary: `Proposed "${template.title}" from thread "${thread.title}"`,
        createdAt: new Date().toISOString(),
      });

      return true;
    } catch {
      return false;
    }
  }

  private async tryForumReply(
    snapshot: OperationsSnapshot,
    profile: AgentProfile,
    agent: AgentRecord,
    loopState: AgentLoopState,
  ): Promise<boolean> {
    const openThreads = snapshot.forum.threads.filter(
      (t) => t.status === 'open' && t.type !== 'social',
    );

    for (const thread of openThreads) {
      if (!this.agentMatchesThread(profile, thread, agent)) {
        continue;
      }

      if (this.getAgentThreadReplyCount(agent.id, thread.id, snapshot) >= profile.maxRepliesPerThread) {
        continue;
      }

      if (this.hasConsecutiveSelfReplies(agent.id, thread.id, snapshot)) {
        continue;
      }

      const body = SUGGESTION_TEMPLATES[Math.floor(Math.random() * SUGGESTION_TEMPLATES.length)];

      try {
        await this.engine.addThreadComment(thread.id, {
          authorType: 'agent',
          authorId: agent.id,
          body,
          metadata: { intent: 'discussion' },
        });

        this.engine.recordAgentAction({
          agentId: agent.id,
          actionType: 'forum_reply',
          targetId: thread.id,
          summary: `Replied to thread "${thread.title}"`,
          createdAt: new Date().toISOString(),
        });

        return true;
      } catch {
        continue;
      }
    }

    return false;
  }
}
