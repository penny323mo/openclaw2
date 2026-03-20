import { useEffect, useState, type FormEvent } from 'react';

import {
  addThreadComment,
  approveThreadProposal,
  applyTaskAction,
  assignTask,
  convertProposalToTask,
  createConsultation,
  createProposal,
  createTask,
  createTaskFromThread,
  createThread,
  fetchSnapshot,
  rejectProposal,
  reprobeOpenClaw,
  resolveConsultation,
  reviewResult,
  runSchedulerJob,
  seedThreadProposal,
  submitProposalForApproval,
  updateTaskCollaboration,
  updateTaskPriority,
} from './api';
import { createTranslator, LANGUAGES, type Language, type Translator } from './i18n';
import type {
  AgentActionRecord,
  AgentRecord,
  AgentRole,
  CreateTaskInput,
  ExecutionAuditEntry,
  ExecutionBridgeState,
  ExternalWorkerRecord,
  OpenClawAdapterSnapshot,
  OperationsSnapshot,
  ProposalRecord,
  ReviewDecision,
  ResultRecord,
  SchedulerJobRecord,
  TaskMode,
  TaskPriority,
  TaskRecord,
  TaskRoutingHint,
  ThreadCommentRecord,
  ThreadRecord,
  ThreadType,
} from '../shared/types';

type DisplayMode = 'operator' | 'developer';
type ViewId =
  | 'overview'
  | 'governance'
  | 'forum'
  | 'tasks'
  | 'review'
  | 'agents'
  | 'execution_bridge'
  | 'openclaw_adapter'
  | 'debug'
  | 'logs'
  | 'scheduler'
  | 'system';

const OPERATOR_VIEWS: ViewId[] = ['overview', 'governance', 'forum', 'tasks', 'review', 'agents', 'execution_bridge', 'openclaw_adapter'];
const DEVELOPER_VIEWS: ViewId[] = ['debug', 'logs', 'scheduler', 'system'];
const TASK_PRIORITY_OPTIONS: TaskPriority[] = ['P1', 'P2', 'P3', 'P4'];
const THREAD_TYPE_OPTIONS: ThreadType[] = ['work', 'proposal', 'consultation', 'social'];
const TASK_ROLE_OPTIONS: AgentRole[] = ['researcher', 'builder', 'reviewer', 'integration', 'operator', 'scheduler', 'idea_agent', 'any'];

function getInitialMode(): DisplayMode {
  if (typeof window === 'undefined') {
    return 'operator';
  }

  return window.localStorage.getItem('openclaw-mode') === 'developer' ? 'developer' : 'operator';
}

function getInitialLanguage(): Language {
  if (typeof window === 'undefined') {
    return 'en';
  }

  const stored = window.localStorage.getItem('openclaw-language');
  return stored === 'zh-TW' ? 'zh-TW' : 'en';
}

export default function App() {
  const [snapshot, setSnapshot] = useState<OperationsSnapshot | null>(null);
  const [mode, setMode] = useState<DisplayMode>(getInitialMode);
  const [language, setLanguage] = useState<Language>(getInitialLanguage);
  const [view, setView] = useState<ViewId>('overview');
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(true);
  const [actionLabel, setActionLabel] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [adapterState, setAdapterState] = useState<OpenClawAdapterSnapshot | null>(null);

  const t = createTranslator(language);

  useEffect(() => {
    document.body.dataset.mode = mode;
    window.localStorage.setItem('openclaw-mode', mode);
    if (mode === 'operator' && DEVELOPER_VIEWS.includes(view)) {
      setView('overview');
    }
  }, [mode, view]);

  useEffect(() => {
    window.localStorage.setItem('openclaw-language', language);
  }, [language]);

  useEffect(() => {
    let cancelled = false;
    let eventSource: EventSource | null = null;

    const load = async () => {
      try {
        const next = await fetchSnapshot();
        if (!cancelled) {
          setSnapshot(next);
          setErrorMessage(null);
        }
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(error instanceof Error ? error.message : t('app.loadingBody'));
        }
      }
    };

    void load();
    eventSource = new EventSource('/api/stream');
    eventSource.addEventListener('snapshot', (event) => {
      const messageEvent = event as MessageEvent<string>;
      setSnapshot(JSON.parse(messageEvent.data) as OperationsSnapshot);
      setErrorMessage(null);
    });
    eventSource.onerror = () => {
      eventSource?.close();
      eventSource = null;
    };

    const interval = window.setInterval(() => {
      void load();
    }, 10000);

    // Fetch adapter state
    const loadAdapter = async () => {
      try {
        const resp = await fetch('/api/openclaw-adapter/state');
        if (resp.ok) {
          const data = await resp.json() as OpenClawAdapterSnapshot;
          if (!cancelled) setAdapterState(data);
        }
      } catch { /* adapter may not be available */ }
    };
    void loadAdapter();
    const adapterInterval = window.setInterval(() => void loadAdapter(), 5000);

    return () => {
      cancelled = true;
      eventSource?.close();
      window.clearInterval(interval);
      window.clearInterval(adapterInterval);
    };
  }, [t]);

  useEffect(() => {
    if (!snapshot) {
      return;
    }

    if (snapshot.forum.threads.length === 0) {
      setSelectedThreadId(null);
      return;
    }

    if (!selectedThreadId || !snapshot.forum.threads.some((thread) => thread.id === selectedThreadId)) {
      setSelectedThreadId(snapshot.forum.threads[0].id);
    }
  }, [selectedThreadId, snapshot]);

  const runAction = async (label: string, work: () => Promise<unknown>) => {
    try {
      setActionLabel(label);
      setErrorMessage(null);
      await work();
      const next = await fetchSnapshot();
      setSnapshot(next);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : label);
    } finally {
      setActionLabel(null);
    }
  };

  if (!snapshot) {
    return (
      <div className="loading-shell">
        <div className="loading-card">
          <p className="eyebrow">{t('app.name')}</p>
          <h1>{t('app.loadingTitle')}</h1>
          <p>{t('app.loadingBody')}</p>
        </div>
      </div>
    );
  }

  const tasks = [...snapshot.tasks].sort(sortTasks);
  const visibleViews = mode === 'operator' ? OPERATOR_VIEWS : [...OPERATOR_VIEWS, ...DEVELOPER_VIEWS];
  const threadMap = toMap(snapshot.forum.threads, 'id');
  const routingHintMap = toMap(snapshot.routingHints, 'taskId') as Record<string, TaskRoutingHint>;
  const reviewResults = snapshot.results.filter((result) => isResultAwaitingHumanReview(result, snapshot.tasks));
  const threadComments = groupByThread(snapshot.forum.comments);
  const threadProposals = groupByProposalThread(snapshot.forum.proposals);

  const openThread = (threadId: string) => {
    setSelectedThreadId(threadId);
    setView('forum');
  };

  return (
    <div className="app-shell">
      <div className="background-grid" />

      <header className="topbar">
        <div className="brand-lockup">
          <p className="eyebrow">{t('topbar.eyebrow')}</p>
          <div className="brand-row">
            <h1>{snapshot.workspace.name}</h1>
            <span className={`health-pill health-${snapshot.workspace.health}`}>{snapshot.workspace.health}</span>
          </div>
          <p className="mission">{snapshot.workspace.mission}</p>
        </div>

        <div className="topbar-actions">
          <div className="runtime-summary">
            <span>
              {t('topbar.activeAgents')} {snapshot.summary.activeAgents}
            </span>
            <span>
              {t('topbar.queued')} {snapshot.summary.todoPool}
            </span>
            <span>
              {t('topbar.review')} {snapshot.summary.pendingReview}
            </span>
            <span>
              {t('topbar.bridge')} {snapshot.openClaw.activeMode}
            </span>
            <span>
              {t('topbar.write')} {snapshot.openClaw.writeCapabilities.dispatchTaskAssignment.replace('_', ' ')}
            </span>
          </div>

          <button
            className="primary-button"
            onClick={() => {
              setView('tasks');
              setComposerOpen(true);
            }}
          >
            {t('topbar.createTask')}
          </button>

          <div className="mode-switch">
            <button className={mode === 'operator' ? 'selected' : ''} onClick={() => setMode('operator')}>
              {t('topbar.operatorMode')}
            </button>
            <button className={mode === 'developer' ? 'selected' : ''} onClick={() => setMode('developer')}>
              {t('topbar.developerMode')}
            </button>
          </div>

          <label className="language-switch">
            <span>{t('topbar.language')}</span>
            <select value={language} onChange={(event) => setLanguage(event.target.value as Language)}>
              {LANGUAGES.map((entry) => (
                <option key={entry} value={entry}>
                  {entry}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      <nav className="view-nav">
        {visibleViews.map((entry) => (
          <button key={entry} className={view === entry ? 'selected' : ''} onClick={() => setView(entry)}>
            {t(`views.${entry}`)}
          </button>
        ))}
      </nav>

      <section className="workspace-banner">
        <div>
          <p className="eyebrow">{t('app.currentObjective')}</p>
          <h2>{snapshot.workspace.activeObjective}</h2>
          <p>{snapshot.workspace.operatingStatus}</p>
        </div>

        <div className="workspace-banner__meta">
          <span>
            {t('system.latency')} {snapshot.openClaw.gateway.latencyMs} ms
          </span>
          <span>{formatRelativeTime(snapshot.lastUpdatedAt, language)}</span>
          <span>
            {t('detail.lastPersisted')} {formatTime(snapshot.runtimeDebug.lastPersistedAt, language)}
          </span>
        </div>
      </section>

      <section className={`runtime-bridge-banner bridge-${snapshot.openClaw.gateway.connection}`}>
        <div>
          <p className="eyebrow">{t('app.runtimeBridge')}</p>
          <h3>
            {snapshot.openClaw.requestedMode} / {snapshot.openClaw.activeMode}
            {snapshot.openClaw.isFallback ? ` / ${snapshot.openClaw.fallbackMode}` : ''}
          </h3>
          <p>{snapshot.openClaw.gateway.detail}</p>
          <p className="muted-copy bridge-copy">{describeWriteCapability(snapshot.openClaw.writeCapabilities, t)}</p>
        </div>
        <div className="runtime-bridge-banner__meta">
          <span className={`health-pill health-${snapshot.openClaw.gateway.status}`}>{snapshot.openClaw.gateway.connection}</span>
          <span>
            {t('system.lastSync')} {formatTime(snapshot.openClaw.lastSyncAt, language)}
          </span>
          <span>
            {t('system.lastSuccessfulSync')} {formatTime(snapshot.openClaw.lastSuccessfulSyncAt, language)}
          </span>
          <button className="ghost-button" onClick={() => void runAction(t('buttons.reprobe'), () => reprobeOpenClaw())}>
            {t('buttons.reprobe')}
          </button>
        </div>
      </section>

      {actionLabel ? <div className="floating-notice">{actionLabel}</div> : null}
      {errorMessage ? <div className="error-banner">{errorMessage}</div> : null}

      {view === 'overview' ? (
        <OverviewView
          t={t}
          language={language}
          snapshot={snapshot}
          tasks={tasks}
          reviewResults={reviewResults}
          threadMap={threadMap}
          routingHintMap={routingHintMap}
          composerOpen={composerOpen}
          setComposerOpen={setComposerOpen}
          onCreateTask={(input) => runAction(t('buttons.queueHumanTask'), () => createTask(input))}
          onReview={(resultId, decision, comment) => runAction(t(`buttons.${reviewButtonKey(decision)}`), () => reviewResult(resultId, { decision, comment }))}
          onOpenThread={openThread}
        />
      ) : null}

      {view === 'governance' ? (
        <GovernanceView
          t={t}
          language={language}
          snapshot={snapshot}
          tasks={tasks}
          proposals={snapshot.forum.proposals}
          results={snapshot.results}
          agents={snapshot.agents}
          threadMap={threadMap}
          onSubmitProposal={(proposalId) => runAction(t('buttons.submitProposal'), () => submitProposalForApproval(proposalId))}
          onApproveProposal={(proposalId) => runAction(t('buttons.legacyApprove'), () => approveThreadProposal(proposalId))}
          onRejectProposal={(proposalId) => runAction(t('buttons.rejectProposal'), () => rejectProposal(proposalId))}
          onConvertProposal={(proposalId) => runAction(t('buttons.convertProposal'), () => convertProposalToTask(proposalId))}
          onReview={(resultId, decision, comment) => runAction(t(`buttons.${reviewButtonKey(decision)}`), () => reviewResult(resultId, { decision, comment }))}
          onOpenThread={openThread}
        />
      ) : null}

      {view === 'forum' ? (
        <ForumView
          t={t}
          language={language}
          snapshot={snapshot}
          tasks={tasks}
          agents={snapshot.agents}
          selectedThreadId={selectedThreadId}
          threadComments={threadComments}
          threadProposals={threadProposals}
          routingHintMap={routingHintMap}
          onSelectThread={setSelectedThreadId}
          onCreateThread={(input) => runAction(t('forum.createThread'), () => createThread(input))}
          onAddComment={(threadId, body) =>
            runAction(t('forum.postComment'), () =>
              addThreadComment(threadId, {
                authorType: 'human',
                authorId: 'operator',
                body,
                metadata: {
                  intent: 'discussion',
                },
              }),
            )
          }
          onCreateProposal={(threadId, input) => runAction(t('forum.createProposal'), () => createProposal(threadId, input))}
          onSubmitProposal={(proposalId) => runAction(t('buttons.submitProposal'), () => submitProposalForApproval(proposalId))}
          onApproveProposal={(proposalId) => runAction(t('buttons.legacyApprove'), () => approveThreadProposal(proposalId))}
          onRejectProposal={(proposalId) => runAction(t('buttons.rejectProposal'), () => rejectProposal(proposalId))}
          onConvertProposal={(proposalId) => runAction(t('buttons.convertProposal'), () => convertProposalToTask(proposalId))}
          onSeedProposal={(threadId) => runAction(t('forum.seedProposal'), () => seedThreadProposal(threadId))}
          onCreateTaskFromThread={(threadId, input) => runAction(t('topbar.createTask'), () => createTaskFromThread(threadId, input))}
          onResolveConsultation={(consultationId, decision) =>
            runAction(t('forum.resolveConsultation'), () => resolveConsultation(consultationId, { decision }))
          }
          onOpenThread={openThread}
        />
      ) : null}

      {view === 'tasks' ? (
        <TasksView
          t={t}
          language={language}
          tasks={tasks}
          agents={snapshot.agents}
          threadMap={threadMap}
          routingHintMap={routingHintMap}
          openClaw={snapshot.openClaw}
          composerOpen={composerOpen}
          setComposerOpen={setComposerOpen}
          onCreateTask={(input) => runAction(t('buttons.queueHumanTask'), () => createTask(input))}
          onPriorityChange={(taskId, priority) => runAction(t('common.priority'), () => updateTaskPriority(taskId, priority))}
          onAssign={(taskId, agentId) => runAction(t('buttons.assign'), () => assignTask(taskId, { agentId, mode: 'force_assigned' }))}
          onAllowSelfClaim={(taskId) => runAction(t('buttons.selfClaim'), () => applyTaskAction(taskId, { action: 'allow_self_claim' }))}
          onRequeue={(taskId) => runAction(t('buttons.requeue'), () => applyTaskAction(taskId, { action: 'requeue' }))}
          onBlock={(taskId) =>
            runAction(t('buttons.block'), () =>
              applyTaskAction(taskId, { action: 'block', comment: 'Operator paused this item for investigation.' }),
            )
          }
          onArchive={(taskId) => runAction(t('buttons.archive'), () => applyTaskAction(taskId, { action: 'archive' }))}
          onUpdateCollaboration={(taskId, input) =>
            runAction(t('buttons.updateWorkshopRoles'), () => updateTaskCollaboration(taskId, input))
          }
          onCreateConsultation={(taskId, input) => runAction(t('buttons.openConsultation'), () => createConsultation(taskId, input))}
          onOpenThread={openThread}
        />
      ) : null}

      {view === 'review' ? (
        <ReviewView
          t={t}
          language={language}
          results={snapshot.results}
          tasks={snapshot.tasks}
          agents={snapshot.agents}
          threadMap={threadMap}
          onReview={(resultId, decision, comment) => runAction(t(`buttons.${reviewButtonKey(decision)}`), () => reviewResult(resultId, { decision, comment }))}
          onOpenThread={openThread}
        />
      ) : null}

      {view === 'agents' ? <AgentsView t={t} language={language} agents={snapshot.agents} tasks={snapshot.tasks} openClaw={snapshot.openClaw} /> : null}
      {view === 'execution_bridge' ? <ExecutionBridgeView t={t} language={language} executionBridge={snapshot.executionBridge} summary={snapshot.summary} /> : null}
      {view === 'openclaw_adapter' ? <OpenClawAdapterView t={t} adapterState={adapterState} /> : null}
      {view === 'debug' ? <DebugView t={t} language={language} snapshot={snapshot} /> : null}
      {view === 'logs' ? <LogsView t={t} language={language} events={snapshot.events} /> : null}
      {view === 'scheduler' ? <SchedulerView t={t} language={language} jobs={snapshot.schedulerJobs} onRunJob={(jobId) => runAction(t('scheduler.runNow'), () => runSchedulerJob(jobId))} /> : null}
      {view === 'system' ? <SystemView t={t} language={language} snapshot={snapshot} onReprobe={() => runAction(t('buttons.reprobe'), () => reprobeOpenClaw())} /> : null}
    </div>
  );
}

function OverviewView({
  t,
  language,
  snapshot,
  tasks,
  reviewResults,
  threadMap,
  routingHintMap,
  composerOpen,
  setComposerOpen,
  onCreateTask,
  onReview,
  onOpenThread,
}: {
  t: Translator;
  language: Language;
  snapshot: OperationsSnapshot;
  tasks: TaskRecord[];
  reviewResults: ResultRecord[];
  threadMap: Record<string, ThreadRecord>;
  routingHintMap: Record<string, TaskRoutingHint>;
  composerOpen: boolean;
  setComposerOpen: (next: boolean) => void;
  onCreateTask: (input: CreateTaskInput) => Promise<void>;
  onReview: (resultId: string, decision: ReviewDecision, comment?: string) => Promise<void>;
  onOpenThread: (threadId: string) => void;
}) {
  const humanTasks = tasks.filter((task) => task.taskSource === 'human' && ['queued', 'claimed', 'in_progress', 'ready_for_human_review'].includes(task.status)).slice(0, 3);
  const activeTasks = tasks.filter((task) => ['queued', 'claimed', 'in_progress', 'submitted_for_peer_review', 'peer_approved'].includes(task.status)).slice(0, 4);
  const attentionTasks = tasks.filter((task) => ['blocked', 'failed', 'revision_requested', 'peer_revision_requested'].includes(task.status)).slice(0, 4);
  const recentEvents = [...snapshot.events].sort((left, right) => right.createdAt.localeCompare(left.createdAt)).slice(0, 8);

  return (
    <main className="overview-grid">
      <section className="panel hero-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('overview.eyebrow')}</p>
            <h3>{t('overview.title')}</h3>
          </div>
          <span className={`health-pill health-${snapshot.workspace.health}`}>{snapshot.workspace.operatingStatus}</span>
        </div>
        <div className="metrics-grid">
          <MetricCard label={t('overview.queuedTasks')} value={snapshot.summary.todoPool} tone="neutral" />
          <MetricCard label={t('overview.executing')} value={snapshot.summary.executingTasks} tone="neutral" />
          <MetricCard label={t('overview.pendingReview')} value={snapshot.summary.pendingReview} tone="warning" />
          <MetricCard label={t('overview.blocked')} value={snapshot.summary.blockedItems} tone="danger" />
          <MetricCard label={t('overview.humanDirectives')} value={snapshot.summary.humanDirectives} tone="human" />
          <MetricCard label={t('overview.aiIdeas')} value={snapshot.summary.agentIdeas} tone="ai" />
        </div>
      </section>

      <section className="panel composer-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('overview.createTaskEyebrow')}</p>
            <h3>{t('overview.createTaskTitle')}</h3>
          </div>
          <button className="ghost-button" onClick={() => setComposerOpen(!composerOpen)}>
            {composerOpen ? t('common.collapse') : t('common.open')}
          </button>
        </div>
        {composerOpen ? (
          <TaskComposer t={t} agents={snapshot.agents} openClaw={snapshot.openClaw} onSubmit={onCreateTask} compact />
        ) : (
          <p className="muted-copy">{t('messages.humanTaskDefaults')}</p>
        )}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('overview.humanQueueEyebrow')}</p>
            <h3>{t('overview.humanQueueTitle')}</h3>
          </div>
        </div>
        <TaskList t={t} language={language} tasks={humanTasks} agents={snapshot.agents} routingHintMap={routingHintMap} threadMap={threadMap} onOpenThread={onOpenThread} compact />
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('overview.activeFlowEyebrow')}</p>
            <h3>{t('overview.activeFlowTitle')}</h3>
          </div>
        </div>
        <TaskList t={t} language={language} tasks={activeTasks} agents={snapshot.agents} routingHintMap={routingHintMap} threadMap={threadMap} onOpenThread={onOpenThread} compact />
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('overview.reviewDeskEyebrow')}</p>
            <h3>{t('overview.reviewDeskTitle')}</h3>
          </div>
        </div>
        {reviewResults.length > 0 ? (
          <div className="stack">
            {reviewResults.slice(0, 3).map((result) => (
              <ReviewCard
                key={result.id}
                t={t}
                language={language}
                result={result}
                task={snapshot.tasks.find((task) => task.id === result.taskId) ?? null}
                agent={snapshot.agents.find((agent) => agent.id === result.agentId) ?? null}
                thread={threadMap[snapshot.tasks.find((task) => task.id === result.taskId)?.discussionThreadId ?? ''] ?? null}
                onReview={onReview}
                onOpenThread={onOpenThread}
                compact
              />
            ))}
          </div>
        ) : (
          <EmptyState t={t} title={t('messages.noReviewResultsTitle')} body={t('messages.noReviewResultsBody')} />
        )}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('overview.attentionEyebrow')}</p>
            <h3>{t('overview.attentionTitle')}</h3>
          </div>
        </div>
        <TaskList t={t} language={language} tasks={attentionTasks} agents={snapshot.agents} routingHintMap={routingHintMap} threadMap={threadMap} onOpenThread={onOpenThread} compact />
      </section>

      <section className="panel agents-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('overview.agentsEyebrow')}</p>
            <h3>{t('overview.agentsTitle')}</h3>
          </div>
        </div>
        <div className="stack">
          {snapshot.agents.slice(0, 5).map((agent) => (
            <AgentCard key={agent.id} t={t} language={language} agent={agent} task={snapshot.tasks.find((task) => task.id === agent.currentTaskId) ?? null} compact />
          ))}
        </div>
      </section>

      <section className="panel activity-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('overview.activityEyebrow')}</p>
            <h3>{t('overview.activityTitle')}</h3>
          </div>
        </div>
        <div className="event-feed">
          {recentEvents.map((event) => (
            <article key={event.id} className={`event-card event-${event.level}`}>
              <div className="event-card__header">
                <span>{event.area}</span>
                <span>{formatRelativeTime(event.createdAt, language)}</span>
              </div>
              <p>{event.message}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

function GovernanceView({
  t,
  language,
  snapshot,
  tasks,
  proposals,
  results,
  agents,
  threadMap,
  onSubmitProposal,
  onApproveProposal,
  onRejectProposal,
  onConvertProposal,
  onReview,
  onOpenThread,
}: {
  t: Translator;
  language: Language;
  snapshot: OperationsSnapshot;
  tasks: TaskRecord[];
  proposals: ProposalRecord[];
  results: ResultRecord[];
  agents: AgentRecord[];
  threadMap: Record<string, ThreadRecord>;
  onSubmitProposal: (proposalId: string) => Promise<void>;
  onApproveProposal: (proposalId: string) => Promise<void>;
  onRejectProposal: (proposalId: string) => Promise<void>;
  onConvertProposal: (proposalId: string) => Promise<void>;
  onReview: (resultId: string, decision: ReviewDecision, comment?: string) => Promise<void>;
  onOpenThread: (threadId: string) => void;
}) {
  const governedProposals = [...proposals].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  const todoTasks = tasks.filter((task) => task.status === 'queued');
  const peerTasks = tasks.filter((task) => ['submitted_for_peer_review', 'peer_approved', 'peer_revision_requested'].includes(task.status));
  const humanQueue = results.filter((result) => isResultAwaitingHumanReview(result, tasks));
  const agentActions = [...(snapshot.agentLoop?.actions ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 20);

  return (
    <main className="section-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('governance.proposalQueueEyebrow')}</p>
            <h3>{t('governance.proposalQueueTitle')}</h3>
          </div>
        </div>
        {governedProposals.length > 0 ? (
          <div className="proposal-grid">
            {governedProposals.map((proposal) => (
              <ProposalCard
                key={proposal.id}
                t={t}
                language={language}
                proposal={proposal}
                thread={threadMap[proposal.createdFromThreadId ?? ''] ?? null}
                agents={agents}
                onSubmitProposal={onSubmitProposal}
                onApproveProposal={onApproveProposal}
                onRejectProposal={onRejectProposal}
                onConvertProposal={onConvertProposal}
                onOpenThread={onOpenThread}
              />
            ))}
          </div>
        ) : (
          <EmptyState t={t} title={t('forum.noProposalsTitle')} body={t('forum.noProposalsBody')} />
        )}
      </section>

      <section className="governance-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">{t('governance.todoEyebrow')}</p>
              <h3>{t('governance.todoTitle')}</h3>
            </div>
          </div>
          <TaskList t={t} language={language} tasks={todoTasks} agents={agents} threadMap={threadMap} onOpenThread={onOpenThread} compact />
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">{t('governance.peerEyebrow')}</p>
              <h3>{t('governance.peerTitle')}</h3>
            </div>
          </div>
          <TaskList t={t} language={language} tasks={peerTasks} agents={agents} threadMap={threadMap} onOpenThread={onOpenThread} compact />
        </section>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('governance.humanEyebrow')}</p>
            <h3>{t('governance.humanTitle')}</h3>
          </div>
        </div>
        {humanQueue.length > 0 ? (
          <div className="review-grid">
            {humanQueue.map((result) => (
              <ReviewCard
                key={result.id}
                t={t}
                language={language}
                result={result}
                task={tasks.find((task) => task.id === result.taskId) ?? null}
                agent={agents.find((agent) => agent.id === result.agentId) ?? null}
                thread={threadMap[tasks.find((task) => task.id === result.taskId)?.discussionThreadId ?? ''] ?? null}
                onReview={onReview}
                onOpenThread={onOpenThread}
              />
            ))}
          </div>
        ) : (
          <EmptyState t={t} title={t('review.queueEmptyTitle')} body={t('review.queueEmptyBody')} />
        )}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('governance.agentActivityEyebrow')}</p>
            <h3>{t('governance.agentActivityTitle')}</h3>
          </div>
        </div>
        {agentActions.length > 0 ? (
          <div className="proposal-grid">
            {agentActions.map((action) => (
              <AgentActionCard key={action.id} t={t} action={action} agents={agents} />
            ))}
          </div>
        ) : (
          <EmptyState t={t} title={t('governance.noAgentActionsTitle')} body={t('governance.noAgentActionsBody')} />
        )}
      </section>
    </main>
  );
}

function AgentActionCard({ t, action, agents }: { t: Translator; action: AgentActionRecord; agents: AgentRecord[] }) {
  const agent = agents.find((a) => a.id === action.agentId);
  const actionLabels: Record<string, string> = {
    forum_reply: t('governance.agentActionForumReply'),
    consultation_response: t('governance.agentActionConsultation'),
    proposal_created: t('governance.agentActionProposal'),
    task_claimed: t('governance.agentActionClaim'),
    peer_validation: t('governance.agentActionValidation'),
  };

  return (
    <article className="card">
      <div className="card-heading">
        <span className={`pill pill-${action.actionType === 'peer_validation' ? 'info' : 'neutral'}`}>
          {actionLabels[action.actionType] ?? action.actionType}
        </span>
        <span className="meta">{agent?.name ?? action.agentId}</span>
      </div>
      <p className="card-body">{action.summary}</p>
      <p className="meta">{new Date(action.createdAt).toLocaleTimeString()}</p>
    </article>
  );
}

function ForumView({
  t,
  language,
  snapshot,
  tasks,
  agents,
  selectedThreadId,
  threadComments,
  threadProposals,
  routingHintMap,
  onSelectThread,
  onCreateThread,
  onAddComment,
  onCreateProposal,
  onSubmitProposal,
  onApproveProposal,
  onRejectProposal,
  onConvertProposal,
  onSeedProposal,
  onCreateTaskFromThread,
  onResolveConsultation,
  onOpenThread,
}: {
  t: Translator;
  language: Language;
  snapshot: OperationsSnapshot;
  tasks: TaskRecord[];
  agents: AgentRecord[];
  selectedThreadId: string | null;
  threadComments: Record<string, ThreadCommentRecord[]>;
  threadProposals: Record<string, ProposalRecord[]>;
  routingHintMap: Record<string, TaskRoutingHint>;
  onSelectThread: (threadId: string) => void;
  onCreateThread: (input: { title: string; body: string; createdBy: string; createdByType: 'human'; threadType: ThreadType; tags?: string[] }) => Promise<void>;
  onAddComment: (threadId: string, body: string) => Promise<void>;
  onCreateProposal: (threadId: string, input: { description: string; title?: string; createdBy: string; createdByType: 'human'; suggestedRole: AgentRole; assignedAgentId?: string | null; submitForApproval?: boolean }) => Promise<void>;
  onSubmitProposal: (proposalId: string) => Promise<void>;
  onApproveProposal: (proposalId: string) => Promise<void>;
  onRejectProposal: (proposalId: string) => Promise<void>;
  onConvertProposal: (proposalId: string) => Promise<void>;
  onSeedProposal: (threadId: string) => Promise<void>;
  onCreateTaskFromThread: (threadId: string, input: { requestedRole: AgentRole; priority: TaskPriority; mode: TaskMode; assignedAgentId?: string | null; taskOwnerAgentId?: string | null; validatorAgentId?: string | null; collaboratorAgentIds?: string[] }) => Promise<void>;
  onResolveConsultation: (consultationId: string, decision: string) => Promise<void>;
  onOpenThread: (threadId: string) => void;
}) {
  const [threadTitle, setThreadTitle] = useState('');
  const [threadBody, setThreadBody] = useState('');
  const [threadTags, setThreadTags] = useState('');
  const [threadType, setThreadType] = useState<ThreadType>('work');
  const [commentBody, setCommentBody] = useState('');
  const [proposalDescription, setProposalDescription] = useState('');
  const [proposalRole, setProposalRole] = useState<AgentRole>('builder');
  const [proposalAgentId, setProposalAgentId] = useState('');
  const [submitForApprovalNow, setSubmitForApprovalNow] = useState(true);
  const [taskRole, setTaskRole] = useState<AgentRole>('builder');
  const [taskMode, setTaskMode] = useState<TaskMode>('self_claimable');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('P1');
  const [taskAgentId, setTaskAgentId] = useState('');
  const [consultationDecision, setConsultationDecision] = useState('');

  const selectedThread = snapshot.forum.threads.find((thread) => thread.id === selectedThreadId) ?? snapshot.forum.threads[0] ?? null;
  const comments = selectedThread ? threadComments[selectedThread.id] ?? [] : [];
  const proposals = selectedThread ? threadProposals[selectedThread.id] ?? [] : [];
  const linkedTasks = selectedThread
    ? tasks.filter((task) => selectedThread.linkedTaskIds.includes(task.id) || task.discussionThreadId === selectedThread.id || task.workshopThreadId === selectedThread.id)
    : [];
  const consultation = selectedThread && selectedThread.consultationId ? snapshot.forum.consultations.find((entry) => entry.id === selectedThread.consultationId) ?? null : null;
  const eligibleAgents = agents.filter((agent) => taskRole === 'any' || agent.role === taskRole);
  const proposalAgents = agents.filter((agent) => proposalRole === 'any' || agent.role === proposalRole);

  useEffect(() => {
    if (!selectedThread) {
      return;
    }

    const suggestedRole = selectedThread.suggestions[0]?.role ?? 'builder';
    setTaskRole(suggestedRole);
    setProposalRole(suggestedRole);
    const preferredAgent = agents.find((agent) => agent.role === suggestedRole)?.id ?? '';
    setTaskAgentId(preferredAgent);
    setProposalAgentId(preferredAgent);
    setTaskPriority(selectedThread.type === 'proposal' ? 'P2' : 'P1');
    setCommentBody('');
    setProposalDescription('');
    setConsultationDecision('');
  }, [agents, selectedThread?.id, selectedThread?.type]);

  const submitThread = async (event: FormEvent) => {
    event.preventDefault();
    if (!threadTitle.trim() || !threadBody.trim()) {
      return;
    }

    await onCreateThread({
      title: threadTitle,
      body: threadBody,
      createdBy: 'operator',
      createdByType: 'human',
      threadType,
      tags: parseTags(threadTags),
    });
    setThreadTitle('');
    setThreadBody('');
    setThreadTags('');
    setThreadType('work');
  };

  const submitComment = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedThread || !commentBody.trim()) {
      return;
    }

    await onAddComment(selectedThread.id, commentBody);
    setCommentBody('');
  };

  const submitProposal = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedThread || !proposalDescription.trim()) {
      return;
    }

    await onCreateProposal(selectedThread.id, {
      description: proposalDescription,
      createdBy: 'operator',
      createdByType: 'human',
      suggestedRole: proposalRole,
      assignedAgentId: proposalAgentId || null,
      submitForApproval: submitForApprovalNow,
    });
    setProposalDescription('');
  };

  const submitThreadTask = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedThread) {
      return;
    }

    await onCreateTaskFromThread(selectedThread.id, {
      requestedRole: taskRole,
      priority: taskPriority,
      mode: taskMode,
      assignedAgentId: taskMode === 'force_assigned' ? taskAgentId || null : null,
      taskOwnerAgentId: taskMode === 'force_assigned' ? taskAgentId || null : null,
      validatorAgentId: 'agent-review-01',
      collaboratorAgentIds: [],
    });
  };

  return (
    <main className="forum-grid">
      <section className="panel forum-sidebar">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('forum.eyebrow')}</p>
            <h3>{t('forum.title')}</h3>
          </div>
          <span className="lineage-chip">{snapshot.forum.threads.length}</span>
        </div>

        <form className="composer-form compact" onSubmit={submitThread}>
          <label>
            {t('forum.threadTitle')}
            <input value={threadTitle} onChange={(event) => setThreadTitle(event.target.value)} />
          </label>
          <label>
            {t('forum.threadContext')}
            <textarea rows={4} value={threadBody} onChange={(event) => setThreadBody(event.target.value)} />
          </label>
          <div className="form-grid">
            <label>
              {t('forum.threadType')}
              <select value={threadType} onChange={(event) => setThreadType(event.target.value as ThreadType)}>
                {THREAD_TYPE_OPTIONS.map((entry) => (
                  <option key={entry} value={entry}>
                    {labelThreadType(entry, t)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('common.tags')}
              <input value={threadTags} onChange={(event) => setThreadTags(event.target.value)} />
            </label>
          </div>
          <button className="primary-button" type="submit">
            {t('forum.createThread')}
          </button>
        </form>

        <div className="thread-feed">
          {snapshot.forum.threads.map((thread) => (
            <button key={thread.id} className={`thread-feed-card ${thread.id === selectedThread?.id ? 'selected' : ''}`} onClick={() => onSelectThread(thread.id)}>
              <div className="thread-feed-card__header">
                <span className={`status-pill status-${thread.status}`}>{labelThreadStatus(thread.status, t)}</span>
                <span>{formatRelativeTime(thread.lastActivityAt, language)}</span>
              </div>
              <strong>{thread.title}</strong>
              <p>{thread.body}</p>
              <div className="task-card__meta">
                <span>{labelThreadType(thread.type, t)}</span>
                <span>{t('detail.commentsCount', { count: thread.commentCount })}</span>
                <span>{t('detail.tasksCount', { count: thread.linkedTaskIds.length })}</span>
              </div>
              <div className="composer-badges">
                {thread.latestDecision ? <span className="lineage-chip">{formatDecision(thread.latestDecision)}</span> : null}
                {thread.linkedProposalIds.length > 0 ? <span className="lineage-chip">{t('detail.proposalsCount', { count: thread.linkedProposalIds.length })}</span> : null}
              </div>
            </button>
          ))}
        </div>
      </section>

      <section className="panel forum-detail">
        {selectedThread ? (
          <div className="section-stack">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">{t('forum.threadDetailEyebrow')}</p>
                <h3>{selectedThread.title}</h3>
              </div>
              <span className={`status-pill status-${selectedThread.status}`}>{labelThreadStatus(selectedThread.status, t)}</span>
            </div>

            <p>{selectedThread.body}</p>

            <div className="thread-meta-grid">
              <div className="lineage-chip">{labelThreadType(selectedThread.type, t)}</div>
              <div className="lineage-chip">{selectedThread.createdBy}</div>
              {selectedThread.latestDecision ? (
                <div className="lineage-chip">{`${t('common.latestDecision')}: ${formatDecision(selectedThread.latestDecision)}`}</div>
              ) : null}
              {selectedThread.originThreadId ? (
                <button className="ghost-button tiny" onClick={() => onOpenThread(selectedThread.originThreadId as string)}>
                  {t('buttons.openForumThread')}
                </button>
              ) : null}
            </div>

            <div className="task-card__meta">
              <span>{`${t('common.startedBy')} ${selectedThread.createdBy}`}</span>
              <span>{`${t('detail.createdAt')} ${formatTime(selectedThread.createdAt, language)}`}</span>
              <span>{`${t('common.lastActivity')} ${formatRelativeTime(selectedThread.lastActivityAt, language)}`}</span>
            </div>

            <section className="forum-section">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">{t('forum.feedHintsEyebrow')}</p>
                  <h4>{t('forum.feedHintsTitle')}</h4>
                </div>
                <button className="ghost-button" onClick={() => void onSeedProposal(selectedThread.id)}>
                  {t('forum.seedProposal')}
                </button>
              </div>
              <div className="forum-suggestions">
                {selectedThread.suggestions.length > 0 ? (
                  selectedThread.suggestions.map((suggestion) => (
                    <article key={`${selectedThread.id}-${suggestion.role}`} className="forum-suggestion-card">
                      <div className="task-card__badges">
                        <span className="source-pill agent_idea">{labelRole(suggestion.role, t)}</span>
                        <span className="bridge-pill bridge-pending">{formatConfidence(suggestion.confidence)}</span>
                      </div>
                      <p>{suggestion.reason}</p>
                      <div className="task-card__meta">
                        <span>
                          {suggestion.suggestedAgentIds.length > 0
                            ? suggestion.suggestedAgentIds.map((agentId) => agents.find((agent) => agent.id === agentId)?.name ?? agentId).join(', ')
                            : t('messages.suggestionAgentsNone')}
                        </span>
                      </div>
                    </article>
                  ))
                ) : (
                  <EmptyState t={t} title={t('forum.noSuggestionsTitle')} body={t('forum.noSuggestionsBody')} />
                )}
              </div>
            </section>

            <section className="forum-section">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">{t('forum.createProposalEyebrow')}</p>
                  <h4>{t('forum.createProposalTitle')}</h4>
                </div>
              </div>
              <form className="composer-form compact" onSubmit={submitProposal}>
                <label>
                  {t('forum.proposalDescription')}
                  <textarea rows={4} value={proposalDescription} onChange={(event) => setProposalDescription(event.target.value)} />
                </label>
                <div className="form-grid">
                  <label>
                    {t('common.role')}
                    <select value={proposalRole} onChange={(event) => setProposalRole(event.target.value as AgentRole)}>
                      {TASK_ROLE_OPTIONS.map((entry) => (
                        <option key={entry} value={entry}>
                          {labelRole(entry, t)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t('common.agent')}
                    <select value={proposalAgentId} onChange={(event) => setProposalAgentId(event.target.value)}>
                      <option value="">{t('common.none')}</option>
                      {proposalAgents.map((agent) => (
                        <option key={agent.id} value={agent.id}>
                          {agent.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="inline-checkbox">
                  <input type="checkbox" checked={submitForApprovalNow} onChange={(event) => setSubmitForApprovalNow(event.target.checked)} />
                  <span>{t('forum.submitForApproval')}</span>
                </label>
                <button className="primary-button subtle" type="submit">
                  {t('forum.createProposal')}
                </button>
              </form>
            </section>

            <section className="forum-section">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">{t('forum.createTaskEyebrow')}</p>
                  <h4>{t('forum.createTaskTitle')}</h4>
                </div>
              </div>
              <form className="composer-form compact" onSubmit={submitThreadTask}>
                <div className="form-grid">
                  <label>
                    {t('common.role')}
                    <select value={taskRole} onChange={(event) => setTaskRole(event.target.value as AgentRole)}>
                      {TASK_ROLE_OPTIONS.map((entry) => (
                        <option key={entry} value={entry}>
                          {labelRole(entry, t)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t('common.priority')}
                    <select value={taskPriority} onChange={(event) => setTaskPriority(event.target.value as TaskPriority)}>
                      {TASK_PRIORITY_OPTIONS.map((entry) => (
                        <option key={entry} value={entry}>
                          {entry}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="form-grid">
                  <label>
                    {t('common.routing')}
                    <select value={taskMode} onChange={(event) => setTaskMode(event.target.value as TaskMode)}>
                      <option value="self_claimable">{labelMode('self_claimable', t)}</option>
                      <option value="force_assigned">{labelMode('force_assigned', t)}</option>
                    </select>
                  </label>
                  <label>
                    {t('common.agent')}
                    <select value={taskAgentId} onChange={(event) => setTaskAgentId(event.target.value)}>
                      <option value="">{t('common.none')}</option>
                      {eligibleAgents.map((agent) => (
                        <option key={agent.id} value={agent.id}>
                          {agent.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <button className="primary-button subtle" type="submit">
                  {t('topbar.createTask')}
                </button>
              </form>
            </section>

            <section className="forum-section">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">{t('forum.linkedProposalsEyebrow')}</p>
                  <h4>{t('forum.linkedProposalsTitle')}</h4>
                </div>
              </div>
              {proposals.length > 0 ? (
                <div className="proposal-grid">
                  {proposals.map((proposal) => (
                    <ProposalCard
                      key={proposal.id}
                      t={t}
                      language={language}
                      proposal={proposal}
                      thread={selectedThread}
                      agents={agents}
                      onSubmitProposal={onSubmitProposal}
                      onApproveProposal={onApproveProposal}
                      onRejectProposal={onRejectProposal}
                      onConvertProposal={onConvertProposal}
                      onOpenThread={onOpenThread}
                    />
                  ))}
                </div>
              ) : (
                <EmptyState t={t} title={t('forum.noProposalsTitle')} body={t('forum.noProposalsBody')} />
              )}
            </section>

            <section className="forum-section">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">{t('forum.linkedTasksEyebrow')}</p>
                  <h4>{t('forum.linkedTasksTitle')}</h4>
                </div>
              </div>
              <TaskList t={t} language={language} tasks={linkedTasks} agents={agents} routingHintMap={routingHintMap} onOpenThread={onOpenThread} compact />
            </section>

            {consultation ? (
              <section className="forum-section">
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">{t('forum.consultationEyebrow')}</p>
                    <h4>{t('forum.consultationTitle')}</h4>
                  </div>
                </div>
                <article className="consultation-card">
                  <p>{consultation.question}</p>
                  <div className="composer-badges">
                    <span className="lineage-chip">{consultation.initiatorAgentId}</span>
                    {consultation.decision ? <span className="lineage-chip">{consultation.decision}</span> : null}
                  </div>
                  {consultation.suggestions.length > 0 ? (
                    <div className="stack">
                      {consultation.suggestions.map((entry) => (
                        <article key={entry} className="note-card">
                          {entry}
                        </article>
                      ))}
                    </div>
                  ) : null}
                  {!consultation.decision ? (
                    <form
                      className="composer-form compact"
                      onSubmit={async (event) => {
                        event.preventDefault();
                        if (!consultationDecision.trim()) {
                          return;
                        }
                        await onResolveConsultation(consultation.id, consultationDecision);
                        setConsultationDecision('');
                      }}
                    >
                      <label>
                        {t('common.decision')}
                        <textarea rows={3} value={consultationDecision} onChange={(event) => setConsultationDecision(event.target.value)} />
                      </label>
                      <button className="ghost-button" type="submit">
                        {t('forum.resolveConsultation')}
                      </button>
                    </form>
                  ) : null}
                </article>
              </section>
            ) : null}

            <section className="forum-section">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">{t('forum.timelineEyebrow')}</p>
                  <h4>{t('forum.timelineTitle')}</h4>
                </div>
              </div>
              <div className="forum-timeline">
                {comments.length > 0 ? (
                  comments.map((comment) => (
                    <article key={comment.id} className={`timeline-card timeline-${comment.authorType}`}>
                      <div className="timeline-card__header">
                        <span className={`source-pill ${comment.authorType === 'human' ? 'human' : comment.authorType === 'agent' ? 'agent_idea' : 'scheduled'}`}>
                          {comment.authorType}
                        </span>
                        <span>{comment.authorId}</span>
                        <span>{formatRelativeTime(comment.createdAt, language)}</span>
                      </div>
                      <p>{comment.body}</p>
                      {comment.metadata ? (
                        <div className="composer-badges">
                          {comment.metadata.summaryLabel ? <span className="lineage-chip">{comment.metadata.summaryLabel}</span> : null}
                          {comment.metadata.proposalId ? <span className="lineage-chip">{t('common.proposal')}</span> : null}
                          {comment.metadata.derivedTaskId ? <span className="lineage-chip">{comment.metadata.derivedTaskId}</span> : null}
                          {comment.metadata.consultationId ? <span className="lineage-chip">{t('common.consultation')}</span> : null}
                          {typeof comment.metadata.confidence === 'number' ? <span className="lineage-chip">{formatConfidence(comment.metadata.confidence)}</span> : null}
                        </div>
                      ) : null}
                    </article>
                  ))
                ) : (
                  <EmptyState t={t} title={t('empty.nothingTitle')} body={t('empty.nothingBody')} />
                )}
              </div>

              <form className="composer-form compact" onSubmit={submitComment}>
                <label>
                  {t('forum.addComment')}
                  <textarea rows={3} value={commentBody} onChange={(event) => setCommentBody(event.target.value)} />
                </label>
                <button className="ghost-button" type="submit">
                  {t('forum.postComment')}
                </button>
              </form>
            </section>
          </div>
        ) : (
          <EmptyState t={t} title={t('forum.noThreadTitle')} body={t('forum.noThreadBody')} />
        )}
      </section>
    </main>
  );
}

function TasksView({
  t,
  language,
  tasks,
  agents,
  threadMap,
  routingHintMap,
  openClaw,
  composerOpen,
  setComposerOpen,
  onCreateTask,
  onPriorityChange,
  onAssign,
  onAllowSelfClaim,
  onRequeue,
  onBlock,
  onArchive,
  onUpdateCollaboration,
  onCreateConsultation,
  onOpenThread,
}: {
  t: Translator;
  language: Language;
  tasks: TaskRecord[];
  agents: AgentRecord[];
  threadMap: Record<string, ThreadRecord>;
  routingHintMap: Record<string, TaskRoutingHint>;
  openClaw: OperationsSnapshot['openClaw'];
  composerOpen: boolean;
  setComposerOpen: (next: boolean) => void;
  onCreateTask: (input: CreateTaskInput) => Promise<void>;
  onPriorityChange: (taskId: string, priority: TaskPriority) => Promise<void>;
  onAssign: (taskId: string, agentId: string) => Promise<void>;
  onAllowSelfClaim: (taskId: string) => Promise<void>;
  onRequeue: (taskId: string) => Promise<void>;
  onBlock: (taskId: string) => Promise<void>;
  onArchive: (taskId: string) => Promise<void>;
  onUpdateCollaboration: (taskId: string, input: { taskOwnerAgentId?: string | null; validatorAgentId?: string | null; collaboratorAgentIds?: string[] }) => Promise<void>;
  onCreateConsultation: (taskId: string, input: { initiatorAgentId: string; question: string }) => Promise<void>;
  onOpenThread: (threadId: string) => void;
}) {
  const todoTasks = tasks.filter((task) => task.status === 'queued');
  const workshopTasks = tasks.filter((task) => ['claimed', 'in_progress', 'submitted_for_peer_review', 'peer_approved', 'peer_revision_requested'].includes(task.status));
  const humanReviewTasks = tasks.filter((task) => task.status === 'ready_for_human_review');
  const historyTasks = tasks.filter((task) => ['blocked', 'failed', 'revision_requested', 'done', 'rejected', 'archived'].includes(task.status));

  return (
    <main className="section-stack">
      <section className="panel composer-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('tasks.eyebrow')}</p>
            <h3>{t('tasks.title')}</h3>
          </div>
          <button className="ghost-button" onClick={() => setComposerOpen(!composerOpen)}>
            {composerOpen ? t('common.collapse') : t('common.open')}
          </button>
        </div>
        {composerOpen ? <TaskComposer t={t} agents={agents} openClaw={openClaw} onSubmit={onCreateTask} /> : null}
      </section>

      <section className="task-columns">
        <TaskColumn t={t} title={t('tasks.todoTitle')} eyebrow={t('tasks.todoEyebrow')} body={t('tasks.todoBody')}>
          <TaskStack
            t={t}
            language={language}
            tasks={todoTasks}
            agents={agents}
            threadMap={threadMap}
            routingHintMap={routingHintMap}
            onPriorityChange={onPriorityChange}
            onAssign={onAssign}
            onAllowSelfClaim={onAllowSelfClaim}
            onRequeue={onRequeue}
            onBlock={onBlock}
            onArchive={onArchive}
            onUpdateCollaboration={onUpdateCollaboration}
            onCreateConsultation={onCreateConsultation}
            onOpenThread={onOpenThread}
          />
        </TaskColumn>
        <TaskColumn t={t} title={t('tasks.workshopTitle')} eyebrow={t('tasks.workshopEyebrow')} body={t('tasks.workshopBody')}>
          <TaskStack
            t={t}
            language={language}
            tasks={workshopTasks}
            agents={agents}
            threadMap={threadMap}
            routingHintMap={routingHintMap}
            onPriorityChange={onPriorityChange}
            onAssign={onAssign}
            onAllowSelfClaim={onAllowSelfClaim}
            onRequeue={onRequeue}
            onBlock={onBlock}
            onArchive={onArchive}
            onUpdateCollaboration={onUpdateCollaboration}
            onCreateConsultation={onCreateConsultation}
            onOpenThread={onOpenThread}
          />
        </TaskColumn>
        <TaskColumn t={t} title={t('tasks.reviewTitle')} eyebrow={t('tasks.reviewEyebrow')} body={t('tasks.reviewBody')}>
          <TaskStack
            t={t}
            language={language}
            tasks={humanReviewTasks}
            agents={agents}
            threadMap={threadMap}
            routingHintMap={routingHintMap}
            onPriorityChange={onPriorityChange}
            onAssign={onAssign}
            onAllowSelfClaim={onAllowSelfClaim}
            onRequeue={onRequeue}
            onBlock={onBlock}
            onArchive={onArchive}
            onUpdateCollaboration={onUpdateCollaboration}
            onCreateConsultation={onCreateConsultation}
            onOpenThread={onOpenThread}
          />
        </TaskColumn>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('tasks.historyEyebrow')}</p>
            <h3>{t('tasks.historyTitle')}</h3>
          </div>
        </div>
        <p className="muted-copy">{t('tasks.historyBody')}</p>
        <TaskStack
          t={t}
          language={language}
          tasks={historyTasks}
          agents={agents}
          threadMap={threadMap}
          routingHintMap={routingHintMap}
          onPriorityChange={onPriorityChange}
          onAssign={onAssign}
          onAllowSelfClaim={onAllowSelfClaim}
          onRequeue={onRequeue}
          onBlock={onBlock}
          onArchive={onArchive}
          onUpdateCollaboration={onUpdateCollaboration}
          onCreateConsultation={onCreateConsultation}
          onOpenThread={onOpenThread}
        />
      </section>
    </main>
  );
}

function ReviewView({
  t,
  language,
  results,
  tasks,
  agents,
  threadMap,
  onReview,
  onOpenThread,
}: {
  t: Translator;
  language: Language;
  results: ResultRecord[];
  tasks: TaskRecord[];
  agents: AgentRecord[];
  threadMap: Record<string, ThreadRecord>;
  onReview: (resultId: string, decision: ReviewDecision, comment?: string) => Promise<void>;
  onOpenThread: (threadId: string) => void;
}) {
  const pending = results.filter((result) => isResultAwaitingHumanReview(result, tasks)).sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  const decided = results.filter((result) => result.reviewStatus !== 'pending_review').sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));

  return (
    <main className="section-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('review.queueEyebrow')}</p>
            <h3>{t('review.queueTitle')}</h3>
          </div>
        </div>
        {pending.length > 0 ? (
          <div className="review-grid">
            {pending.map((result) => (
              <ReviewCard
                key={result.id}
                t={t}
                language={language}
                result={result}
                task={tasks.find((task) => task.id === result.taskId) ?? null}
                agent={agents.find((agent) => agent.id === result.agentId) ?? null}
                thread={threadMap[tasks.find((task) => task.id === result.taskId)?.discussionThreadId ?? ''] ?? null}
                onReview={onReview}
                onOpenThread={onOpenThread}
              />
            ))}
          </div>
        ) : (
          <EmptyState t={t} title={t('review.queueEmptyTitle')} body={t('review.queueEmptyBody')} />
        )}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('review.recentEyebrow')}</p>
            <h3>{t('review.recentTitle')}</h3>
          </div>
        </div>
        <div className="decision-strip">
          {decided.slice(0, 6).map((result) => {
            const task = tasks.find((entry) => entry.id === result.taskId);
            return (
              <article key={result.id} className={`decision-card decision-${result.reviewStatus}`}>
                <span>{result.reviewStatus.replace('_', ' ')}</span>
                <strong>{task?.title ?? t('common.none')}</strong>
                <p>{result.reviewerComment ?? t('common.none')}</p>
              </article>
            );
          })}
        </div>
      </section>
    </main>
  );
}

function AgentsView({
  t,
  language,
  agents,
  tasks,
  openClaw,
}: {
  t: Translator;
  language: Language;
  agents: AgentRecord[];
  tasks: TaskRecord[];
  openClaw: OperationsSnapshot['openClaw'];
}) {
  return (
    <main className="section-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('agents.eyebrow')}</p>
            <h3>{t('agents.title')}</h3>
          </div>
        </div>
        <p className="muted-copy">{t('agents.bridgeNotice', { connection: openClaw.gateway.connection, mode: openClaw.activeMode })}</p>
        <div className="agents-grid">
          {agents.map((agent) => (
            <AgentCard key={agent.id} t={t} language={language} agent={agent} task={tasks.find((task) => task.id === agent.currentTaskId) ?? null} />
          ))}
        </div>
      </section>
    </main>
  );
}

function ExecutionBridgeView({
  t,
  language,
  executionBridge,
  summary,
}: {
  t: Translator;
  language: Language;
  executionBridge: ExecutionBridgeState;
  summary: OperationsSnapshot['summary'];
}) {
  const healthTone = (h: string) =>
    h === 'alive' ? 'positive' : h === 'late' ? 'warning' : h === 'stale' ? 'warning' : 'danger';
  const healthLabel = (h: string) =>
    t(`executionBridge.heartbeat${h.charAt(0).toUpperCase() + h.slice(1)}`);
  const workers = executionBridge.workers ?? [];
  const audit = [...(executionBridge.auditTrail ?? [])].reverse().slice(0, 50);

  return (
    <main className="developer-grid">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('executionBridge.subtitle')}</p>
            <h3>{t('executionBridge.title')}</h3>
          </div>
          <span className={`status-badge ${executionBridge.enabled ? 'positive' : 'neutral'}`}>
            {executionBridge.enabled ? t('executionBridge.enabled') : t('executionBridge.disabled')}
          </span>
        </div>
        <div className="metrics-grid">
          <MetricCard label={t('executionBridge.registeredWorkers')} value={summary.registeredWorkers} tone="neutral" />
          <MetricCard label={t('executionBridge.activeWorkers')} value={summary.activeWorkers} tone="ai" />
          <MetricCard label={t('executionBridge.staleWorkers')} value={summary.staleWorkers} tone={summary.staleWorkers > 0 ? 'warning' : 'neutral'} />
          <MetricCard label={t('executionBridge.lastTick')} value={executionBridge.lastTickAt ?? '—'} tone="neutral" />
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h3>{t('executionBridge.workers')}</h3>
        </div>
        {workers.length === 0 ? (
          <p className="empty-notice">{t('executionBridge.noWorkers')}</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('executionBridge.workerName')}</th>
                <th>{t('executionBridge.workerType')}</th>
                <th>{t('executionBridge.status')}</th>
                <th>{t('executionBridge.healthState')}</th>
                <th>{t('executionBridge.currentTask')}</th>
                <th>{t('executionBridge.lastHeartbeat')}</th>
                <th>{t('common.source')}</th>
              </tr>
            </thead>
            <tbody>
              {workers.map((w) => (
                <tr key={w.id}>
                  <td>{w.displayName}</td>
                  <td>{w.workerType}</td>
                  <td><span className="status-badge neutral">{w.status}</span></td>
                  <td><span className={`status-badge ${healthTone(w.healthState)}`}>{healthLabel(w.healthState)}</span></td>
                  <td>{w.currentTaskId ?? '—'}</td>
                  <td>{w.lastHeartbeatAt ?? '—'}</td>
                  <td><span className={`status-badge ${w.notes?.includes('OpenClaw adapter') ? 'ai' : 'neutral'}`}>{w.notes?.includes('OpenClaw adapter') ? t('openclawAdapter.sourceAdapter') : t('openclawAdapter.sourceBridge')}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h3>{t('executionBridge.auditTrail')}</h3>
        </div>
        {audit.length === 0 ? (
          <p className="empty-notice">{t('executionBridge.noAuditEntries')}</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('executionBridge.timestamp')}</th>
                <th>{t('executionBridge.eventType')}</th>
                <th>{t('executionBridge.workerId')}</th>
                <th>{t('executionBridge.taskId')}</th>
                <th>{t('executionBridge.detail')}</th>
              </tr>
            </thead>
            <tbody>
              {audit.map((entry) => (
                <tr key={entry.id}>
                  <td>{entry.createdAt}</td>
                  <td><span className="status-badge neutral">{entry.eventType}</span></td>
                  <td>{entry.workerId}</td>
                  <td>{entry.taskId ?? '—'}</td>
                  <td>{entry.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}

function OpenClawAdapterView({
  t,
  adapterState,
}: {
  t: Translator;
  adapterState: OpenClawAdapterSnapshot | null;
}) {
  if (!adapterState) {
    return (
      <main className="developer-grid">
        <section className="panel">
          <div className="panel-heading">
            <h3>{t('openclawAdapter.title')}</h3>
            <span className="status-badge neutral">{t('openclawAdapter.disabled')}</span>
          </div>
          <p className="empty-notice">{t('openclawAdapter.noWorkItems')}</p>
        </section>
      </main>
    );
  }

  const workItems = adapterState.publishedWorkItems ?? [];
  const mappings = adapterState.workerMappings ?? [];
  const audit = [...(adapterState.auditTrail ?? [])].reverse().slice(0, 50);

  return (
    <main className="developer-grid">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('openclawAdapter.subtitle')}</p>
            <h3>{t('openclawAdapter.title')}</h3>
          </div>
          <span className={`status-badge ${adapterState.enabled ? 'positive' : 'neutral'}`}>
            {adapterState.enabled ? t('openclawAdapter.enabled') : t('openclawAdapter.disabled')}
          </span>
        </div>
        <div className="metrics-grid">
          <MetricCard label={t('openclawAdapter.mode')} value={adapterState.mode} tone="neutral" />
          <MetricCard label={t('openclawAdapter.workItems')} value={workItems.length} tone="ai" />
          <MetricCard label={t('openclawAdapter.lastPoll')} value={adapterState.lastPollAt ?? '—'} tone="neutral" />
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h3>{t('openclawAdapter.workItems')}</h3>
        </div>
        {workItems.length === 0 ? (
          <p className="empty-notice">{t('openclawAdapter.noWorkItems')}</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('openclawAdapter.workItemId')}</th>
                <th>{t('openclawAdapter.workItemTitle')}</th>
                <th>{t('openclawAdapter.workItemPriority')}</th>
                <th>{t('openclawAdapter.workItemRole')}</th>
                <th>{t('openclawAdapter.workItemStatus')}</th>
                <th>{t('openclawAdapter.workItemSource')}</th>
              </tr>
            </thead>
            <tbody>
              {workItems.map((item) => (
                <tr key={item.workItemId}>
                  <td>{item.workItemId}</td>
                  <td>{item.title}</td>
                  <td>{item.priority}</td>
                  <td>{item.requiredRole}</td>
                  <td><span className={`status-badge ${item.status === 'queued' ? 'neutral' : item.status === 'claimed' ? 'ai' : item.status === 'completed' ? 'positive' : 'warning'}`}>{item.status}</span></td>
                  <td>{item.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h3>{t('openclawAdapter.workerMappings')}</h3>
        </div>
        {mappings.length === 0 ? (
          <p className="empty-notice">{t('openclawAdapter.noWorkerMappings')}</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('openclawAdapter.openclawWorkerId')}</th>
                <th>{t('openclawAdapter.workerDisplayName')}</th>
                <th>{t('openclawAdapter.workerRole')}</th>
                <th>{t('openclawAdapter.workerCapabilities')}</th>
                <th>{t('openclawAdapter.mappedAgent')}</th>
              </tr>
            </thead>
            <tbody>
              {mappings.map((m) => (
                <tr key={m.openclawWorkerId}>
                  <td>{m.openclawWorkerId}</td>
                  <td>{m.displayName}</td>
                  <td>{m.role}</td>
                  <td>{m.capabilities.join(', ')}</td>
                  <td>{m.mappedAgentId ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h3>{t('openclawAdapter.auditTrail')}</h3>
        </div>
        {audit.length === 0 ? (
          <p className="empty-notice">{t('openclawAdapter.noAuditEntries')}</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('openclawAdapter.timestamp')}</th>
                <th>{t('openclawAdapter.eventType')}</th>
                <th>{t('openclawAdapter.openclawWorkerId')}</th>
                <th>{t('openclawAdapter.taskId')}</th>
                <th>{t('openclawAdapter.detail')}</th>
              </tr>
            </thead>
            <tbody>
              {audit.map((entry) => (
                <tr key={entry.id}>
                  <td>{entry.createdAt}</td>
                  <td><span className="status-badge neutral">{entry.eventType}</span></td>
                  <td>{entry.workerId ?? '—'}</td>
                  <td>{entry.taskId ?? '—'}</td>
                  <td>{entry.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}

function DebugView({ t, language, snapshot }: { t: Translator; language: Language; snapshot: OperationsSnapshot }) {
  const queueTasks = snapshot.runtimeDebug.queueOrder
    .map((taskId) => snapshot.tasks.find((task) => task.id === taskId))
    .filter((task): task is TaskRecord => Boolean(task));

  return (
    <main className="developer-grid">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('debug.dispatcherEyebrow')}</p>
            <h3>{t('debug.dispatcherTitle')}</h3>
          </div>
        </div>
        <div className="debug-grid">
          <MetricCard label={t('debug.claimAttempts')} value={snapshot.runtimeDebug.claimAttempts} tone="neutral" />
          <MetricCard label={t('debug.conflictsPrevented')} value={snapshot.runtimeDebug.claimConflictsPrevented} tone="neutral" />
          <MetricCard label={t('debug.dispatcherLag')} value={`${snapshot.openClaw.dispatcherLagMs} ms`} tone="warning" />
          <MetricCard label={t('debug.bridgeWaiting')} value={snapshot.tasks.filter((task) => isBridgeWaiting(task)).length} tone="warning" />
          <MetricCard label={t('debug.recovered')} value={snapshot.runtimeDebug.recoveredTaskIds.length} tone="danger" />
          <MetricCard label={t('debug.requestedMode')} value={snapshot.openClaw.requestedMode} tone="neutral" />
          <MetricCard label={t('debug.activeMode')} value={snapshot.openClaw.activeMode} tone={snapshot.openClaw.isFallback ? 'warning' : 'neutral'} />
          <MetricCard label={t('debug.lastDispatch')} value={snapshot.openClaw.lastDispatch?.outcome ?? t('common.none')} tone="neutral" />
        </div>
        <div className="runtime-table">
          {queueTasks.map((task, index) => (
            <div key={task.id} className="runtime-row">
              <span>#{index + 1}</span>
              <strong>{task.title}</strong>
              <span>{task.priority}</span>
              <span>{labelSource(task.source, t)}</span>
              <span>{labelMode(task.mode, t)}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('debug.ticksEyebrow')}</p>
            <h3>{t('debug.ticksTitle')}</h3>
          </div>
        </div>
        <dl className="detail-list">
          <div>
            <dt>{t('detail.persistencePath')}</dt>
            <dd>{snapshot.runtimeDebug.persistencePath}</dd>
          </div>
          <div>
            <dt>{t('detail.lastDispatcherTick')}</dt>
            <dd>{formatTime(snapshot.runtimeDebug.lastDispatcherTickAt, language)}</dd>
          </div>
          <div>
            <dt>{t('detail.lastExecutionTick')}</dt>
            <dd>{formatTime(snapshot.runtimeDebug.lastExecutionTickAt, language)}</dd>
          </div>
          <div>
            <dt>{t('detail.lastSchedulerTick')}</dt>
            <dd>{formatTime(snapshot.runtimeDebug.lastSchedulerTickAt, language)}</dd>
          </div>
          <div>
            <dt>{t('detail.lastReviewIntake')}</dt>
            <dd>{formatTime(snapshot.runtimeDebug.lastReviewIntakeAt, language)}</dd>
          </div>
          <div>
            <dt>{t('detail.lastPersisted')}</dt>
            <dd>{formatTime(snapshot.runtimeDebug.lastPersistedAt, language)}</dd>
          </div>
        </dl>
      </section>
    </main>
  );
}

function LogsView({ t, language, events }: { t: Translator; language: Language; events: OperationsSnapshot['events'] }) {
  const sorted = [...events].sort((left, right) => right.createdAt.localeCompare(left.createdAt));

  return (
    <main className="section-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('logs.eyebrow')}</p>
            <h3>{t('logs.title')}</h3>
          </div>
        </div>
        <div className="event-feed large-feed">
          {sorted.map((event) => (
            <article key={event.id} className={`event-card event-${event.level}`}>
              <div className="event-card__header">
                <span>{event.area}</span>
                <span>{formatTime(event.createdAt, language)}</span>
              </div>
              <p>{event.message}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

function SchedulerView({
  t,
  language,
  jobs,
  onRunJob,
}: {
  t: Translator;
  language: Language;
  jobs: SchedulerJobRecord[];
  onRunJob: (jobId: string) => Promise<void>;
}) {
  return (
    <main className="section-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('scheduler.eyebrow')}</p>
            <h3>{t('scheduler.title')}</h3>
          </div>
        </div>
        <div className="scheduler-grid">
          {jobs.map((job) => (
            <article key={job.id} className="scheduler-card">
              <div className="scheduler-card__top">
                <div>
                  <p className="eyebrow">{labelSource(job.source, t)}</p>
                  <h4>{job.name}</h4>
                </div>
                <button className="ghost-button" onClick={() => void onRunJob(job.id)}>
                  {t('scheduler.runNow')}
                </button>
              </div>
              <p>{job.description}</p>
              <dl className="detail-list">
                <div>
                  <dt>{t('scheduler.cadence')}</dt>
                  <dd>{job.cadenceSeconds}s</dd>
                </div>
                <div>
                  <dt>{t('scheduler.nextRun')}</dt>
                  <dd>{formatTime(job.nextRunAt, language)}</dd>
                </div>
                <div>
                  <dt>{t('scheduler.lastRun')}</dt>
                  <dd>{formatTime(job.lastRunAt, language)}</dd>
                </div>
                <div>
                  <dt>{t('scheduler.lastOutcome')}</dt>
                  <dd>{job.lastOutcome ?? t('common.none')}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

function SystemView({
  t,
  language,
  snapshot,
  onReprobe,
}: {
  t: Translator;
  language: Language;
  snapshot: OperationsSnapshot;
  onReprobe: () => Promise<void>;
}) {
  return (
    <main className="developer-grid">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('system.bridgeEyebrow')}</p>
            <h3>{t('system.bridgeTitle')}</h3>
          </div>
          <button className="ghost-button" onClick={() => void onReprobe()}>
            {t('buttons.reprobe')}
          </button>
        </div>
        <div className="metrics-grid">
          <MetricCard label={t('system.gateway')} value={snapshot.openClaw.gateway.connection} tone="neutral" />
          <MetricCard label={t('system.latency')} value={`${snapshot.openClaw.gateway.latencyMs} ms`} tone="neutral" />
          <MetricCard label={t('debug.requestedMode')} value={snapshot.openClaw.requestedMode} tone="neutral" />
          <MetricCard label={t('debug.activeMode')} value={snapshot.openClaw.activeMode} tone={snapshot.openClaw.isFallback ? 'warning' : 'neutral'} />
          <MetricCard label={t('system.dispatchPath')} value={snapshot.openClaw.writeCapabilities.dispatchTaskAssignment.replace('_', ' ')} tone="warning" />
          <MetricCard label={t('system.presenceSignals')} value={snapshot.openClaw.presence.length} tone="ai" />
        </div>
        <dl className="detail-list">
          <div>
            <dt>{t('system.lastSync')}</dt>
            <dd>{formatTime(snapshot.openClaw.lastSyncAt, language)}</dd>
          </div>
          <div>
            <dt>{t('system.lastSuccessfulSync')}</dt>
            <dd>{formatTime(snapshot.openClaw.lastSuccessfulSyncAt, language)}</dd>
          </div>
          <div>
            <dt>{t('system.fallback')}</dt>
            <dd>{snapshot.openClaw.isFallback ? snapshot.openClaw.fallbackMode ?? t('common.none') : t('common.none')}</dd>
          </div>
          <div>
            <dt>{t('system.lastError')}</dt>
            <dd>{snapshot.openClaw.lastError ?? t('common.none')}</dd>
          </div>
          <div>
            <dt>{t('system.writeTransport')}</dt>
            <dd>{snapshot.openClaw.writeCapabilities.transport}</dd>
          </div>
          <div>
            <dt>{t('system.writable')}</dt>
            <dd>{snapshot.openClaw.writeCapabilities.writable ? 'true' : 'false'}</dd>
          </div>
        </dl>
        <div className="stack">
          <article className="note-card">
            <strong>{t('system.dispatchBridge')}</strong>
            <p>{snapshot.openClaw.writeCapabilities.detail}</p>
          </article>
          {snapshot.openClaw.adapterNotes.map((note) => (
            <article key={note} className="note-card">
              {note}
            </article>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('system.lastDispatchEyebrow')}</p>
            <h3>{t('system.lastDispatchTitle')}</h3>
          </div>
        </div>
        {snapshot.openClaw.lastDispatch ? (
          <article className={`note-card dispatch-note dispatch-${dispatchTone(snapshot.openClaw.lastDispatch.outcome)}`}>
            <strong>{snapshot.openClaw.lastDispatch.outcome}</strong>
            <p>{snapshot.openClaw.lastDispatch.transport}</p>
            <small>{formatTime(snapshot.openClaw.lastDispatch.completedAt, language)}</small>
          </article>
        ) : (
          <EmptyState t={t} title={t('system.noDispatchTitle')} body={t('system.noDispatchBody')} />
        )}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('system.presenceEyebrow')}</p>
            <h3>{t('system.presenceTitle')}</h3>
          </div>
        </div>
        <div className="presence-grid">
          {snapshot.openClaw.presence.map((presence) => (
            <article key={presence.sessionId} className="presence-card">
              <strong>{presence.agentName}</strong>
              <span>{presence.state}</span>
              <p>{presence.sessionId}</p>
              <p>{presence.detail}</p>
              <small>{formatRelativeTime(presence.lastSeenAt, language)}</small>
            </article>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('system.diagnosticsEyebrow')}</p>
            <h3>{t('system.diagnosticsTitle')}</h3>
          </div>
        </div>
        <div className="stack">
          {snapshot.openClaw.diagnostics.map((diagnostic) => (
            <article key={diagnostic.id} className={`note-card ${diagnostic.status === 'error' ? 'danger' : ''}`}>
              <strong>{diagnostic.label}</strong>
              <p>{diagnostic.summary}</p>
              <small>{diagnostic.detail ?? diagnostic.source}</small>
            </article>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t('system.incidentsEyebrow')}</p>
            <h3>{t('system.incidentsTitle')}</h3>
          </div>
        </div>
        <div className="stack">
          {snapshot.openClaw.incidents.length > 0 ? (
            snapshot.openClaw.incidents.map((incident) => (
              <article key={incident} className="note-card danger">
                {incident}
              </article>
            ))
          ) : (
            <EmptyState t={t} title={t('system.noIncidentsTitle')} body={t('system.noIncidentsBody')} />
          )}
        </div>
      </section>
    </main>
  );
}

function TaskComposer({
  t,
  agents,
  openClaw,
  onSubmit,
  compact = false,
}: {
  t: Translator;
  agents: AgentRecord[];
  openClaw: OperationsSnapshot['openClaw'];
  onSubmit: (input: CreateTaskInput) => Promise<void>;
  compact?: boolean;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [requestedRole, setRequestedRole] = useState<AgentRole>('researcher');
  const [mode, setMode] = useState<TaskMode>('self_claimable');
  const [assignedAgentId, setAssignedAgentId] = useState(agents[0]?.id ?? '');

  const assignableAgents = agents.filter((agent) => requestedRole === 'any' || agent.role === requestedRole);

  useEffect(() => {
    if (assignableAgents.length > 0 && !assignableAgents.some((agent) => agent.id === assignedAgentId)) {
      setAssignedAgentId(assignableAgents[0].id);
    }
  }, [assignableAgents, assignedAgentId]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || !description.trim()) {
      return;
    }

    await onSubmit({
      title,
      description,
      source: 'human',
      taskSource: 'human',
      priority: 'P1',
      mode,
      requestedRole,
      assignedAgentId: mode === 'force_assigned' ? assignedAgentId : null,
      taskOwnerAgentId: mode === 'force_assigned' ? assignedAgentId : null,
      validatorAgentId: 'agent-review-01',
      tags: ['operator'],
    });

    setTitle('');
    setDescription('');
    setRequestedRole('researcher');
    setMode('self_claimable');
  };

  return (
    <form className={`composer-form ${compact ? 'compact' : ''}`} onSubmit={submit}>
      <div className="composer-badges">
        <span className="source-pill human">{labelTaskOrigin('human', t)}</span>
        <span className="priority-pill">P1</span>
      </div>
      <label>
        {t('common.title')}
        <input value={title} onChange={(event) => setTitle(event.target.value)} />
      </label>
      <label>
        {t('common.description')}
        <textarea rows={compact ? 3 : 4} value={description} onChange={(event) => setDescription(event.target.value)} />
      </label>
      <div className="form-grid">
        <label>
          {t('common.role')}
          <select value={requestedRole} onChange={(event) => setRequestedRole(event.target.value as AgentRole)}>
            {TASK_ROLE_OPTIONS.map((entry) => (
              <option key={entry} value={entry}>
                {labelRole(entry, t)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('common.routing')}
          <select value={mode} onChange={(event) => setMode(event.target.value as TaskMode)}>
            <option value="self_claimable">{labelMode('self_claimable', t)}</option>
            <option value="force_assigned">{labelMode('force_assigned', t)}</option>
          </select>
        </label>
      </div>
      {mode === 'force_assigned' ? (
        <label>
          {t('common.agent')}
          <select value={assignedAgentId} onChange={(event) => setAssignedAgentId(event.target.value)}>
            {assignableAgents.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="muted-copy">{t('messages.selfClaimMode')}</p>
      )}
      <p className="muted-copy">{describeWriteCapability(openClaw.writeCapabilities, t)}</p>
      <button className="primary-button" type="submit">
        {t('buttons.queueHumanTask')}
      </button>
    </form>
  );
}

function TaskColumn({
  t,
  eyebrow,
  title,
  body,
  children,
}: {
  t: Translator;
  eyebrow: string;
  title: string;
  body: string;
  children: React.ReactNode;
}) {
  return (
    <section className="panel task-column">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h3>{title}</h3>
        </div>
      </div>
      <p className="muted-copy">{body}</p>
      {children}
    </section>
  );
}

function TaskStack({
  t,
  language,
  tasks,
  agents,
  threadMap,
  routingHintMap,
  onPriorityChange,
  onAssign,
  onAllowSelfClaim,
  onRequeue,
  onBlock,
  onArchive,
  onUpdateCollaboration,
  onCreateConsultation,
  onOpenThread,
  compact = false,
}: {
  t: Translator;
  language: Language;
  tasks: TaskRecord[];
  agents: AgentRecord[];
  threadMap?: Record<string, ThreadRecord>;
  routingHintMap?: Record<string, TaskRoutingHint>;
  onPriorityChange?: (taskId: string, priority: TaskPriority) => Promise<void>;
  onAssign?: (taskId: string, agentId: string) => Promise<void>;
  onAllowSelfClaim?: (taskId: string) => Promise<void>;
  onRequeue?: (taskId: string) => Promise<void>;
  onBlock?: (taskId: string) => Promise<void>;
  onArchive?: (taskId: string) => Promise<void>;
  onUpdateCollaboration?: (taskId: string, input: { taskOwnerAgentId?: string | null; validatorAgentId?: string | null; collaboratorAgentIds?: string[] }) => Promise<void>;
  onCreateConsultation?: (taskId: string, input: { initiatorAgentId: string; question: string }) => Promise<void>;
  onOpenThread: (threadId: string) => void;
  compact?: boolean;
}) {
  if (tasks.length === 0) {
    return <EmptyState t={t} title={t('empty.nothingTitle')} body={t('empty.nothingBody')} />;
  }

  return (
    <div className="stack">
      {tasks.map((task) => (
        <TaskCard
          key={task.id}
          t={t}
          language={language}
          task={task}
          agents={agents}
          threadMap={threadMap ?? {}}
          routingHint={routingHintMap?.[task.id]}
          onPriorityChange={onPriorityChange}
          onAssign={onAssign}
          onAllowSelfClaim={onAllowSelfClaim}
          onRequeue={onRequeue}
          onBlock={onBlock}
          onArchive={onArchive}
          onUpdateCollaboration={onUpdateCollaboration}
          onCreateConsultation={onCreateConsultation}
          onOpenThread={onOpenThread}
          compact={compact}
        />
      ))}
    </div>
  );
}

function TaskList({
  t,
  language,
  tasks,
  agents,
  routingHintMap,
  threadMap,
  onOpenThread,
  compact = false,
}: {
  t: Translator;
  language: Language;
  tasks: TaskRecord[];
  agents: AgentRecord[];
  routingHintMap?: Record<string, TaskRoutingHint>;
  threadMap?: Record<string, ThreadRecord>;
  onOpenThread: (threadId: string) => void;
  compact?: boolean;
}) {
  return <TaskStack t={t} language={language} tasks={tasks} agents={agents} routingHintMap={routingHintMap} threadMap={threadMap} onOpenThread={onOpenThread} compact={compact} />;
}

function TaskCard({
  t,
  language,
  task,
  agents,
  threadMap,
  routingHint,
  onPriorityChange,
  onAssign,
  onAllowSelfClaim,
  onRequeue,
  onBlock,
  onArchive,
  onUpdateCollaboration,
  onCreateConsultation,
  onOpenThread,
  compact = false,
}: {
  t: Translator;
  language: Language;
  task: TaskRecord;
  agents: AgentRecord[];
  threadMap: Record<string, ThreadRecord>;
  routingHint?: TaskRoutingHint;
  onPriorityChange?: (taskId: string, priority: TaskPriority) => Promise<void>;
  onAssign?: (taskId: string, agentId: string) => Promise<void>;
  onAllowSelfClaim?: (taskId: string) => Promise<void>;
  onRequeue?: (taskId: string) => Promise<void>;
  onBlock?: (taskId: string) => Promise<void>;
  onArchive?: (taskId: string) => Promise<void>;
  onUpdateCollaboration?: (taskId: string, input: { taskOwnerAgentId?: string | null; validatorAgentId?: string | null; collaboratorAgentIds?: string[] }) => Promise<void>;
  onCreateConsultation?: (taskId: string, input: { initiatorAgentId: string; question: string }) => Promise<void>;
  onOpenThread: (threadId: string) => void;
  compact?: boolean;
}) {
  const [selectedAgentId, setSelectedAgentId] = useState(task.assignedAgentId ?? '');
  const [ownerId, setOwnerId] = useState(task.taskOwnerAgentId ?? task.assignedAgentId ?? '');
  const [validatorId, setValidatorId] = useState(task.validatorAgentId ?? '');
  const [collaborators, setCollaborators] = useState<string[]>(task.collaboratorAgentIds);
  const [consultationQuestion, setConsultationQuestion] = useState('');
  const [consultationAgentId, setConsultationAgentId] = useState(task.taskOwnerAgentId ?? task.assignedAgentId ?? agents[0]?.id ?? '');

  const requestedAgents = agents.filter((agent) => task.requestedRole === 'any' || agent.role === task.requestedRole);
  const discussionThread = task.discussionThreadId ? threadMap[task.discussionThreadId] ?? null : null;
  const workshopThread = task.workshopThreadId ? threadMap[task.workshopThreadId] ?? null : null;
  const owner = task.taskOwnerAgentId ? agents.find((agent) => agent.id === task.taskOwnerAgentId) ?? null : null;
  const validator = task.validatorAgentId ? agents.find((agent) => agent.id === task.validatorAgentId) ?? null : null;
  const allowActions = !compact && Boolean(onPriorityChange);

  useEffect(() => {
    setSelectedAgentId(task.assignedAgentId ?? '');
    setOwnerId(task.taskOwnerAgentId ?? task.assignedAgentId ?? '');
    setValidatorId(task.validatorAgentId ?? '');
    setCollaborators(task.collaboratorAgentIds);
  }, [task.assignedAgentId, task.collaboratorAgentIds, task.taskOwnerAgentId, task.validatorAgentId]);

  return (
    <article className="task-card" data-source={task.source} data-status={task.status}>
      <div className="task-card__header">
        <div className="task-card__badges">
          <span className={`source-pill ${task.source}`}>{labelSource(task.source, t)}</span>
          <span className="priority-pill">{task.priority}</span>
          <span className={`status-pill status-${task.status}`}>{labelTaskStatus(task.status, t)}</span>
          <span className="lineage-chip">{labelTaskOrigin(task.taskSource, t)}</span>
          {task.mode === 'force_assigned' || task.bridgeDispatch.history.length > 0 ? (
            <span className={`bridge-pill bridge-${dispatchTone(task.bridgeDispatch.status)}`}>{task.bridgeDispatch.status}</span>
          ) : null}
        </div>
        <span className="task-mode">{labelMode(task.mode, t)}</span>
      </div>

      <h4>{task.title}</h4>
      <p>{task.description}</p>

      <div className="task-card__meta">
        <span>{`${t('common.role')} ${labelRole(task.requestedRole, t)}`}</span>
        <span>{`${t('common.owner')} ${owner?.name ?? t('common.none')}`}</span>
        <span>{`${t('common.validator')} ${validator?.name ?? t('common.none')}`}</span>
        <span>{formatRelativeTime(task.updatedAt, language)}</span>
      </div>

      <div className="task-thread-links">
        {discussionThread ? (
          <button className="ghost-button tiny" onClick={() => onOpenThread(discussionThread.id)}>
            {`${t('common.discussionThread')}: ${discussionThread.title}`}
          </button>
        ) : null}
        {workshopThread ? (
          <button className="ghost-button tiny" onClick={() => onOpenThread(workshopThread.id)}>
            {`${t('common.workshopThread')}: ${workshopThread.title}`}
          </button>
        ) : null}
      </div>

      {task.collaboratorAgentIds.length > 0 ? (
        <div className="lineage-chip">{`${t('common.collaborators')}: ${task.collaboratorAgentIds.map((agentId) => agents.find((agent) => agent.id === agentId)?.name ?? agentId).join(', ')}`}</div>
      ) : null}
      {task.latestPeerReviewComment ? <div className="lineage-chip">{task.latestPeerReviewComment}</div> : null}
      {task.blockedReason ? <div className="lineage-chip danger">{task.blockedReason}</div> : null}
      {routingHint?.warning ? <div className="lineage-chip">{routingHint.warning}</div> : null}

      {task.mode === 'force_assigned' || task.bridgeDispatch.history.length > 0 ? (
        <div className={`bridge-state-card bridge-${dispatchTone(task.bridgeDispatch.status)}`}>
          <div className="bridge-state-card__header">
            <strong>{task.bridgeDispatch.status}</strong>
            <span>{task.bridgeDispatch.transport ?? t('messages.controlPlaneOnly')}</span>
          </div>
          <p>{task.bridgeDispatch.lastOutcomeReason ?? t('messages.controlPlaneOnly')}</p>
        </div>
      ) : null}

      {allowActions ? (
        <div className="task-controls">
          <div className="form-grid">
            <label>
              {t('common.priority')}
              <select value={task.priority} onChange={(event) => void onPriorityChange?.(task.id, event.target.value as TaskPriority)}>
                {TASK_PRIORITY_OPTIONS.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('buttons.assign')}
              <select value={selectedAgentId} onChange={(event) => setSelectedAgentId(event.target.value)}>
                <option value="">{t('common.none')}</option>
                {requestedAgents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="task-actions">
            <button className="ghost-button" disabled={!selectedAgentId} onClick={() => selectedAgentId && void onAssign?.(task.id, selectedAgentId)}>
              {t('buttons.assign')}
            </button>
            <button className="ghost-button" onClick={() => void onAllowSelfClaim?.(task.id)}>
              {t('buttons.selfClaim')}
            </button>
            {['queued', 'claimed', 'in_progress', 'submitted_for_peer_review', 'peer_approved'].includes(task.status) ? (
              <button className="ghost-button warning" onClick={() => void onBlock?.(task.id)}>
                {t('buttons.block')}
              </button>
            ) : null}
            {['blocked', 'rejected', 'revision_requested', 'peer_revision_requested', 'failed'].includes(task.status) ? (
              <button className="ghost-button" onClick={() => void onRequeue?.(task.id)}>
                {t('buttons.requeue')}
              </button>
            ) : null}
            {['done', 'rejected', 'archived'].includes(task.status) ? (
              <button className="ghost-button" onClick={() => void onArchive?.(task.id)}>
                {t('buttons.archive')}
              </button>
            ) : null}
          </div>

          <div className="form-grid">
            <label>
              {t('common.owner')}
              <select value={ownerId} onChange={(event) => setOwnerId(event.target.value)}>
                <option value="">{t('common.none')}</option>
                {requestedAgents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('common.validator')}
              <select value={validatorId} onChange={(event) => setValidatorId(event.target.value)}>
                <option value="">{t('common.none')}</option>
                {agents.filter((agent) => agent.id !== ownerId).map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="checkbox-grid">
            {agents
              .filter((agent) => agent.id !== ownerId && agent.id !== validatorId)
              .map((agent) => (
                <label key={agent.id} className="inline-checkbox">
                  <input
                    type="checkbox"
                    checked={collaborators.includes(agent.id)}
                    onChange={(event) =>
                      setCollaborators((current) =>
                        event.target.checked ? [...current, agent.id] : current.filter((entry) => entry !== agent.id),
                      )
                    }
                  />
                  <span>{agent.name}</span>
                </label>
              ))}
          </div>

          <button
            className="ghost-button"
            onClick={() =>
              void onUpdateCollaboration?.(task.id, {
                taskOwnerAgentId: ownerId || null,
                validatorAgentId: validatorId || null,
                collaboratorAgentIds: collaborators,
              })
            }
          >
            {t('buttons.updateWorkshopRoles')}
          </button>

          <label>
            {t('common.question')}
            <textarea rows={3} value={consultationQuestion} onChange={(event) => setConsultationQuestion(event.target.value)} />
          </label>
          <div className="form-grid">
            <label>
              {t('common.agent')}
              <select value={consultationAgentId} onChange={(event) => setConsultationAgentId(event.target.value)}>
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="ghost-button"
              onClick={() => {
                if (!consultationQuestion.trim()) {
                  return;
                }
                void onCreateConsultation?.(task.id, {
                  initiatorAgentId: consultationAgentId,
                  question: consultationQuestion,
                });
                setConsultationQuestion('');
              }}
            >
              {t('buttons.openConsultation')}
            </button>
          </div>
        </div>
      ) : null}
    </article>
  );
}

function ReviewCard({
  t,
  language,
  result,
  task,
  agent,
  thread,
  onReview,
  onOpenThread,
  compact = false,
}: {
  t: Translator;
  language: Language;
  result: ResultRecord;
  task: TaskRecord | null;
  agent: AgentRecord | null;
  thread: ThreadRecord | null;
  onReview: (resultId: string, decision: ReviewDecision, comment?: string) => Promise<void>;
  onOpenThread: (threadId: string) => void;
  compact?: boolean;
}) {
  const [comment, setComment] = useState('');

  return (
    <article className="review-card">
      <div className="task-card__badges">
        {task ? <span className={`source-pill ${task.source}`}>{labelSource(task.source, t)}</span> : null}
        <span className="status-pill status-review">{labelPeerStatus(result.peerReviewStatus, t)}</span>
      </div>
      <h4>{task?.title ?? t('common.none')}</h4>
      <p>{result.summary}</p>
      <div className="task-card__meta">
        <span>{agent?.name ?? t('common.none')}</span>
        <span>{formatRelativeTime(result.createdAt, language)}</span>
        {thread ? (
          <button className="ghost-button tiny" onClick={() => onOpenThread(thread.id)}>
            {thread.title}
          </button>
        ) : null}
      </div>
      {!compact ? (
        <>
          <textarea rows={3} value={comment} onChange={(event) => setComment(event.target.value)} />
          <div className="review-actions">
            <button className="primary-button subtle" onClick={() => void onReview(result.id, 'approve', comment)}>
              {t('buttons.approve')}
            </button>
            <button className="ghost-button" onClick={() => void onReview(result.id, 'request_revision', comment)}>
              {t('buttons.requestRevision')}
            </button>
            <button className="ghost-button warning" onClick={() => void onReview(result.id, 'reject', comment)}>
              {t('buttons.reject')}
            </button>
          </div>
        </>
      ) : (
        <div className="review-actions compact">
          <button className="primary-button subtle" onClick={() => void onReview(result.id, 'approve', comment)}>
            {t('buttons.approve')}
          </button>
          <button className="ghost-button" onClick={() => void onReview(result.id, 'request_revision', comment)}>
            {t('buttons.requestRevision')}
          </button>
          <button className="ghost-button warning" onClick={() => void onReview(result.id, 'reject', comment)}>
            {t('buttons.reject')}
          </button>
        </div>
      )}
    </article>
  );
}

function ProposalCard({
  t,
  language,
  proposal,
  thread,
  agents,
  onSubmitProposal,
  onApproveProposal,
  onRejectProposal,
  onConvertProposal,
  onOpenThread,
}: {
  t: Translator;
  language: Language;
  proposal: ProposalRecord;
  thread: ThreadRecord | null;
  agents: AgentRecord[];
  onSubmitProposal: (proposalId: string) => Promise<void>;
  onApproveProposal: (proposalId: string) => Promise<void>;
  onRejectProposal: (proposalId: string) => Promise<void>;
  onConvertProposal: (proposalId: string) => Promise<void>;
  onOpenThread: (threadId: string) => void;
}) {
  return (
    <article className="forum-proposal-card">
      <div className="task-card__badges">
        <span className="source-pill agent_idea">{labelProposalType(proposal.type, t)}</span>
        <span className={`status-pill status-${proposal.approvalStatus}`}>{labelProposalStatus(proposal.approvalStatus, t)}</span>
        {proposal.seeded ? <span className="lineage-chip">{t('messages.seededMock')}</span> : null}
      </div>
      <h4>{proposal.title}</h4>
      <p>{proposal.description}</p>
      <div className="task-card__meta">
        <span>{labelRole(proposal.suggestedRole, t)}</span>
        <span>{agents.find((agent) => agent.id === proposal.assignedAgentId)?.name ?? t('common.none')}</span>
        <span>{formatRelativeTime(proposal.updatedAt, language)}</span>
      </div>
      <div className="proposal-actions">
        {thread ? (
          <button className="ghost-button tiny" onClick={() => onOpenThread(thread.id)}>
            {thread.title}
          </button>
        ) : null}
        {proposal.createdTaskId ? <span className="lineage-chip">{proposal.createdTaskId}</span> : null}
      </div>
      <div className="proposal-actions">
        {proposal.approvalStatus === 'proposed' ? (
          <>
            <button className="ghost-button" onClick={() => void onSubmitProposal(proposal.id)}>
              {t('buttons.submitProposal')}
            </button>
            <button className="ghost-button" onClick={() => void onApproveProposal(proposal.id)}>
              {t('buttons.legacyApprove')}
            </button>
          </>
        ) : null}
        {proposal.approvalStatus === 'waiting_approval' ? (
          <>
            <button className="primary-button subtle" onClick={() => void onApproveProposal(proposal.id)}>
              {t('buttons.legacyApprove')}
            </button>
            <button className="ghost-button warning" onClick={() => void onRejectProposal(proposal.id)}>
              {t('buttons.rejectProposal')}
            </button>
          </>
        ) : null}
        {proposal.approvalStatus === 'approved' ? (
          <button className="primary-button subtle" onClick={() => void onConvertProposal(proposal.id)}>
            {t('buttons.convertProposal')}
          </button>
        ) : null}
      </div>
    </article>
  );
}

function AgentCard({
  t,
  language,
  agent,
  task,
  compact = false,
}: {
  t: Translator;
  language: Language;
  agent: AgentRecord;
  task: TaskRecord | null;
  compact?: boolean;
}) {
  return (
    <article className={`agent-card ${compact ? 'compact' : ''}`}>
      <div className="agent-card__header">
        <div>
          <p className="eyebrow">{labelRole(agent.role, t)}</p>
          <h4>{agent.name}</h4>
        </div>
        <span className={`status-pill status-${agent.status}`}>{agent.status}</span>
      </div>
      <p>{agent.availabilityNote}</p>
      <div className="task-card__meta">
        <span>{`${t('detail.heartbeat')} ${formatRelativeTime(agent.lastHeartbeatAt, language)}`}</span>
        <span>{`${t('detail.selfClaim')} ${agent.selfClaimEnabled}`}</span>
        <span>{`${t('detail.presence')} ${agent.presenceState}`}</span>
      </div>
      {!compact ? (
        <dl className="detail-list">
          <div>
            <dt>{t('detail.bridgeAgent')}</dt>
            <dd>{agent.providerAgentKey ?? t('common.none')}</dd>
          </div>
          <div>
            <dt>{t('detail.currentTask')}</dt>
            <dd>{task?.title ?? t('common.none')}</dd>
          </div>
          <div>
            <dt>{t('detail.availabilityNote')}</dt>
            <dd>{agent.availabilityReason ?? t('common.none')}</dd>
          </div>
          <div>
            <dt>{t('detail.completed')}</dt>
            <dd>{agent.stats.completed}</dd>
          </div>
          <div>
            <dt>{t('detail.approved')}</dt>
            <dd>{agent.stats.approved}</dd>
          </div>
          <div>
            <dt>{t('detail.revisionRequests')}</dt>
            <dd>{agent.stats.revisionsRequested}</dd>
          </div>
        </dl>
      ) : null}
    </article>
  );
}

function MetricCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string | number;
  tone: 'neutral' | 'warning' | 'danger' | 'human' | 'ai';
}) {
  return (
    <article className={`metric-card tone-${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

function EmptyState({ t, title, body }: { t: Translator; title: string; body: string }) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      <p>{body}</p>
    </div>
  );
}

function toMap<T, K extends keyof T>(entries: T[], key: K) {
  return Object.fromEntries(entries.map((entry) => [String(entry[key]), entry])) as Record<string, T>;
}

function groupByThread(entries: ThreadCommentRecord[]) {
  return entries.reduce<Record<string, ThreadCommentRecord[]>>((accumulator, entry) => {
    accumulator[entry.threadId] = [...(accumulator[entry.threadId] ?? []), entry].sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    return accumulator;
  }, {});
}

function groupByProposalThread(entries: ProposalRecord[]) {
  return entries.reduce<Record<string, ProposalRecord[]>>((accumulator, entry) => {
    const threadId = entry.createdFromThreadId ?? 'orphaned';
    accumulator[threadId] = [...(accumulator[threadId] ?? []), entry].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    return accumulator;
  }, {});
}

function sortTasks(left: TaskRecord, right: TaskRecord) {
  const priorityDelta = priorityValue(right.priority) - priorityValue(left.priority);
  if (priorityDelta !== 0) {
    return priorityDelta;
  }

  const sourceDelta = sourceValue(right.source) - sourceValue(left.source);
  if (sourceDelta !== 0) {
    return sourceDelta;
  }

  return right.updatedAt.localeCompare(left.updatedAt);
}

function priorityValue(priority: TaskPriority) {
  return { P1: 4, P2: 3, P3: 2, P4: 1 }[priority];
}

function sourceValue(source: TaskRecord['source']) {
  return { human: 4, follow_up: 3, scheduled: 2, agent_idea: 1 }[source];
}

function parseTags(raw: string) {
  return [...new Set(raw.split(',').map((entry) => entry.trim().toLowerCase()).filter(Boolean))];
}

function formatConfidence(value: number) {
  return `${Math.round(value * 100)}%`;
}

function formatRelativeTime(iso: string, language: Language) {
  const formatter = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
  const distanceMs = new Date(iso).getTime() - Date.now();
  const seconds = Math.round(distanceMs / 1000);
  if (Math.abs(seconds) < 60) {
    return formatter.format(seconds, 'second');
  }

  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) {
    return formatter.format(minutes, 'minute');
  }

  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) {
    return formatter.format(hours, 'hour');
  }

  const days = Math.round(hours / 24);
  return formatter.format(days, 'day');
}

function formatTime(iso: string | null, language: Language) {
  if (!iso) {
    return '...';
  }

  return new Intl.DateTimeFormat(language, {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    month: 'short',
    day: 'numeric',
  }).format(new Date(iso));
}

function labelRole(role: AgentRole, t: Translator) {
  return t(`labels.roles.${role}`);
}

function labelSource(source: TaskRecord['source'], t: Translator) {
  return t(`labels.sources.${source}`);
}

function labelTaskOrigin(source: TaskRecord['taskSource'], t: Translator) {
  return t(`labels.taskOrigins.${source}`);
}

function labelTaskStatus(status: TaskRecord['status'], t: Translator) {
  return t(`labels.taskStatuses.${status}`);
}

function labelThreadStatus(status: ThreadRecord['status'], t: Translator) {
  return t(`labels.threadStatuses.${status}`);
}

function labelThreadType(type: ThreadRecord['type'], t: Translator) {
  return t(`labels.threadTypes.${type}`);
}

function labelProposalStatus(status: ProposalRecord['approvalStatus'], t: Translator) {
  return t(`labels.proposalStatuses.${status}`);
}

function labelProposalType(type: ProposalRecord['type'], t: Translator) {
  return t(`labels.proposalTypes.${type}`);
}

function labelMode(mode: TaskMode, t: Translator) {
  return t(`labels.modes.${mode}`);
}

function labelPeerStatus(status: ResultRecord['peerReviewStatus'], t: Translator) {
  return t(`labels.peerStatuses.${status}`);
}

function reviewButtonKey(decision: ReviewDecision) {
  return decision === 'approve' ? 'approve' : decision === 'reject' ? 'reject' : 'requestRevision';
}

function isResultAwaitingHumanReview(result: ResultRecord, tasks: TaskRecord[]) {
  const task = tasks.find((entry) => entry.id === result.taskId);
  return result.reviewStatus === 'pending_review' && Boolean(task && task.status === 'ready_for_human_review');
}

function isBridgeWaiting(task: TaskRecord) {
  return task.mode === 'force_assigned' && task.assignedAgentId && !['accepted', 'delivered'].includes(task.bridgeDispatch.status);
}

function describeWriteCapability(capability: OperationsSnapshot['openClaw']['writeCapabilities'], t: Translator) {
  const prefix =
    capability.dispatchTaskAssignment === 'available'
      ? t('messages.writeAvailable')
      : capability.dispatchTaskAssignment === 'degraded'
        ? t('messages.writeDegraded')
        : capability.dispatchTaskAssignment === 'read_only'
          ? t('messages.writeReadOnly')
          : t('messages.writeUnavailable');

  return `${prefix} ${capability.detail}`;
}

function dispatchTone(status: TaskRecord['bridgeDispatch']['status']) {
  if (status === 'accepted' || status === 'delivered') {
    return 'success';
  }

  if (status === 'failed' || status === 'timeout') {
    return 'danger';
  }

  if (status === 'rejected' || status === 'unsupported' || status === 'unavailable') {
    return 'warning';
  }

  if (status === 'pending') {
    return 'pending';
  }

  return 'neutral';
}

function formatDecision(decision: string) {
  return decision.replaceAll('-', ' ');
}
