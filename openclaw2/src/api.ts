import type {
  AddThreadCommentInput,
  ApproveThreadProposalInput,
  AssignTaskInput,
  ConvertProposalToTaskInput,
  CreateConsultationInput,
  CreateProposalInput,
  CreateThreadInput,
  CreateThreadTaskInput,
  CreateTaskInput,
  OperationsSnapshot,
  ProposalDecisionInput,
  ReviewInput,
  ResolveConsultationInput,
  SeedThreadProposalInput,
  SubmitProposalForApprovalInput,
  TaskActionInput,
  TaskPriority,
  UpdateTaskCollaborationInput,
} from '../shared/types';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Request failed: ${response.status}`);
  }

  return (await response.json()) as T;
}

export function fetchSnapshot() {
  return request<OperationsSnapshot>('/api/snapshot');
}

export function createTask(input: CreateTaskInput) {
  return request('/api/tasks', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function createThread(input: CreateThreadInput) {
  return request('/api/threads', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function addThreadComment(threadId: string, input: AddThreadCommentInput) {
  return request(`/api/threads/${threadId}/comments`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function createProposal(threadId: string, input: CreateProposalInput) {
  return request(`/api/threads/${threadId}/proposals`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function createTaskFromThread(threadId: string, input: CreateThreadTaskInput) {
  return request(`/api/threads/${threadId}/tasks`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function seedThreadProposal(threadId: string, input: SeedThreadProposalInput = {}) {
  return request(`/api/threads/${threadId}/proposals/seed`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function approveThreadProposal(proposalId: string, input: ApproveThreadProposalInput = {}) {
  return request(`/api/proposals/${proposalId}/approve`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function submitProposalForApproval(proposalId: string, input: SubmitProposalForApprovalInput = {}) {
  return request(`/api/proposals/${proposalId}/submit`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function approveProposal(proposalId: string, input: ProposalDecisionInput = {}) {
  return request(`/api/proposals/${proposalId}/decision/approve`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function rejectProposal(proposalId: string, input: ProposalDecisionInput = {}) {
  return request(`/api/proposals/${proposalId}/decision/reject`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function convertProposalToTask(proposalId: string, input: ConvertProposalToTaskInput = {}) {
  return request(`/api/proposals/${proposalId}/convert`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function assignTask(taskId: string, input: AssignTaskInput) {
  return request(`/api/tasks/${taskId}/assign`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateTaskCollaboration(taskId: string, input: UpdateTaskCollaborationInput) {
  return request(`/api/tasks/${taskId}/collaboration`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function createConsultation(taskId: string, input: CreateConsultationInput) {
  return request(`/api/tasks/${taskId}/consultations`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function resolveConsultation(consultationId: string, input: ResolveConsultationInput) {
  return request(`/api/consultations/${consultationId}/resolve`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateTaskPriority(taskId: string, priority: TaskPriority) {
  return request(`/api/tasks/${taskId}/priority`, {
    method: 'POST',
    body: JSON.stringify({ priority }),
  });
}

export function applyTaskAction(taskId: string, input: TaskActionInput) {
  return request(`/api/tasks/${taskId}/actions`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function reviewResult(resultId: string, input: ReviewInput) {
  return request(`/api/results/${resultId}/review`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function runSchedulerJob(jobId: string) {
  return request(`/api/scheduler/${jobId}/run`, {
    method: 'POST',
  });
}

export function reprobeOpenClaw() {
  return request('/api/openclaw/reprobe', {
    method: 'POST',
  });
}
