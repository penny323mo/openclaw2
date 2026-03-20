# OpenClaw Operations Panel

## Product definition

OpenClaw Operations Panel is a local-first control console for supervising long-running AI work inside an OpenClaw environment. It is intentionally split into two operating modes:

- Operator Mode is the default. It stays calm, readable, and action-oriented.
- Developer Mode exposes runtime internals, scheduler state, logs, and adapter diagnostics.

The panel is not an analytics dashboard. It is a task orchestration surface with real state transitions, queue rules, review handling, and recurring task generation.

## Internal agent team

| Role | Owner | Primary responsibility |
| --- | --- | --- |
| Architect | Systems lead | Architecture, invariants, product scope, data model |
| Frontend Engineer | UX lead | Operator mode, developer mode, direct controls |
| Workflow / Backend Engineer | Runtime lead | Task lifecycle, persistence, result pipeline |
| Scheduler / Automation Engineer | Automation lead | Recurring jobs, idea agent, queue maintenance |
| OpenClaw Integration Engineer | Adapter lead | Gateway health, presence, diagnostics adapter |
| QA / Reviewer | Verification lead | End-to-end workflow checks, regression validation |

## MVP boundary

The MVP is complete when the local system can:

1. Run as a real web app with a persistent backend.
2. Create human tasks with automatic `P1` priority and visible human markers.
3. Create and surface `agent_idea`, `scheduled`, and `follow_up` tasks.
4. Queue tasks and let eligible agents claim them without double-claiming.
5. Transition tasks through `created`, `queued`, `claimed`, `executing`, `review`, and the human review outcomes.
6. Generate at least one recurring task class automatically.
7. Expose meaningful OpenClaw-aware diagnostics in developer mode.

## Architecture

The first working version uses a single local Node.js process with a React frontend.

- React + Vite provides the operator and developer console.
- Express exposes a local API and a server-sent event stream.
- A runtime engine manages tasks, agents, scheduling, health, and event logs.
- File-backed persistence stores workspace state in `data/state.json`.
- The OpenClaw boundary supports `mock`, `probe`, and `live` providers selected through config.
- Probe mode uses a health URL, CLI availability, and session-ledger scanning.
- Live mode uses read-oriented OpenClaw CLI commands plus a separate minimal write bridge for assignment dispatch.

This keeps the MVP operational while preserving a path to replace the minimal dispatch bridge with deeper runtime control later.

## Control plane / execution plane boundary

- The control plane owns task records, logical assignment, scheduling, review, persistence, and operator actions.
- The execution plane boundary is the provider contract. Phase 3 extends it with `dispatchTaskAssignment(request) -> response`.
- A force-assigned task can now be assigned inside the control plane without pretending it has already reached the execution plane.
- Local claim/execution is gated on bridge `accepted` or `delivered` outcomes.

## Phase 4A social layer

Phase 4A adds a discussion-to-task forum layer above the existing control plane. The goal is not to build a generic social network; it is to preserve conversational context while turning discussion into real tracked work.

The primary flow is:

1. A human opens a thread.
2. The system derives watcher hints from tags and thread context.
3. A thread can be converted directly into a task, or a seeded/mock proposal can be approved into a task.
4. The created task enters the existing queue, assignment, execution, dispatch, and review pipeline.
5. Result submission and review decisions write back into the thread timeline as system comments.

This keeps the forum layer honest: discussion is upstream context, while execution truth still lives in the task engine and dispatch bridge.

## Minimal dispatch bridge

The first write-capable contract is intentionally narrow:

- request: task id/title/priority, requested role, assigned agent id/name, provider agent key, timestamp, attempt number, metadata
- response: outcome, transport, requested/active/fallback mode, accepted/completed timestamps, retry hint, reason, metadata
- outcomes: `accepted`, `delivered`, `rejected`, `failed`, `timeout`, `unsupported`, `unavailable`

Mode behavior:

- `mock` simulates deterministic write outcomes for smoke/UI validation.
- `probe` returns graceful `unsupported` outcomes and never writes.
- `live` writes through HTTP or file-drop transports when configured, or fails closed / falls back depending on strictness.

## Data model

Core entities:

- Workspace: name, mission, health, active objective, warnings, incidents
- Task: source, priority, status, mode, assignment, lineage, optional discussion thread linkage, timestamps, and persisted bridge dispatch state/history
- Agent: role, availability, heartbeat, current task, capacity, stats
- Result: task reference, agent reference, summary, artifacts, logs, review status
- Event: operational timeline entries and errors
- Scheduler job: cadence, last run, next run, outcome
- OpenClaw health: gateway state, adapter state, presence, diagnostics, incidents, write capabilities, and last dispatch summary
- Thread: title/body/status/tags, linked task ids, comment count, last activity, and watcher suggestions
- Thread comment: human/agent/system author metadata, body, and optional proposal or derived-task annotations
- Thread proposal: minimal proposal state for "convert this discussion into a task" flows, including seeded/mock markers

## Workflow rules

- Human tasks always default to `P1`.
- Agent-generated idea tasks default to `P3`.
- Scheduled tasks default to `P2` unless explicitly overridden.
- Follow-up tasks keep lineage and do not outrank human work automatically.
- Force-assigned tasks route to the assigned agent only.
- Force-assigned tasks must record bridge `accepted` or `delivered` before claim/execution proceeds.
- Self-claimable tasks can be claimed by an eligible idle agent only once.
- Results always enter a human review queue before final approval.
- A linked thread does not replace task truth; it only references and narrates the task lifecycle.
- Seeded/mock proposals must be labeled clearly and cannot be presented as live autonomous posting.

## Current non-goals

- Authenticated external worker registration or access control
- Bidirectional reconciliation if the remote runtime independently mutates assignment state
- Duplicate suppression across multiple control nodes or process restarts
- Fully autonomous free-form agent discussion or unbounded live posting
- Votes, reactions, notification centers, or complex permissions
- Real-time websocket sync or remote claim/result truth reconciliation inside the social layer

## Phase 6 Execution Plane Bridge

Phase 6 adds a proper execution-plane bridge that lets external workers (CI runners, remote agents, human-operated tools) participate in the task lifecycle while respecting the existing governance model.

### Control plane vs execution plane

- The control plane owns task records, governance, review, and persistence. Its simulation tick drives control_plane-origin tasks through claiming, execution, and result generation automatically.
- The execution plane is the bridge for external workers. Tasks claimed through the bridge are marked `executionOrigin: 'execution_plane'` and excluded from the control-plane simulation tick. External workers control their lifecycle explicitly through claim → ack → progress → result → validation.

### Worker registry

External workers register with a display name, worker type, capabilities list, and optional agent mapping. Workers are tracked in `executionBridge.workers[]` with health state monitoring.

### Execution protocol

1. **Register**: `POST /api/execution/workers/register` → creates worker record
2. **Claim**: `POST /api/execution/claim` → worker claims a queued task
3. **Ack**: `POST /api/execution/ack` → worker acknowledges execution start
4. **Progress**: `POST /api/execution/progress` → incremental progress updates
5. **Result**: `POST /api/execution/result` → submits execution result, enters peer review
6. **Validation**: `POST /api/execution/validation` → submits peer validation with confidence score
7. **Heartbeat**: `POST /api/execution/workers/:id/heartbeat` → periodic health signal

### Heartbeat health model

Worker health transitions based on time since last heartbeat:
- `alive`: heartbeat within stale threshold
- `late`: heartbeat within stale threshold / 2 to stale threshold
- `stale`: no heartbeat for `EXECUTION_BRIDGE_HEARTBEAT_STALE_MS` (default 30s)
- `dead`: no heartbeat for `EXECUTION_BRIDGE_HEARTBEAT_DEAD_MS` (default 90s)

### Execution audit trail

All bridge actions are recorded in a bounded audit trail (`maxAuditTrailEntries`, default 200). Entry types: `worker_registered`, `worker_unregistered`, `worker_heartbeat`, `worker_claimed_task`, `execution_started`, `execution_progress`, `execution_result_submitted`, `validation_submitted`, `worker_stale`, `worker_dead`, `worker_recovered`.

### Configuration

The bridge is disabled by default (`EXECUTION_BRIDGE_ENABLED=false`). All thresholds are configurable via environment variables.

## UI structure

Operator Mode includes:

- Overview
- Governance
- Forum
- Tasks
- Review
- Agents
- Execution Bridge

Developer Mode adds:

- Debug
- Logs
- Scheduler
- System

The default overview shows:

- system health
- active agents
- queued work
- pending review
- blocked or failed attention items
- recent activity

## Milestones

1. Product framing, team structure, decision log, and architecture baseline.
2. Persistent runtime engine with task lifecycle and review loop.
3. Operator and developer UI against the live runtime.
4. Recurring idea generation and scheduler diagnostics.
5. Phase 3 dispatch bridge with explicit control-plane vs delivery truth.
6. Phase 4A discussion-to-task forum MVP with linkage, watcher hints, and evidence.
7. Phase 4B Agent Workshop governance: proposal approval gate, Todo Pool execution gate, workshop collaboration, consultation threads, peer validation pipeline, anti-token-waste guardrails, and bilingual UI (English + Traditional Chinese).
8. Phase 5 Autonomous Agent Participation: periodic agent loop with profile-based participation rules, forum scanning, consultation replies, proposal generation, task claiming, and agent-driven peer validation with confidence scores.
9. Phase 6 Execution Plane Bridge: external worker registry, task claiming, execution acknowledgement, progress reporting, result submission, validation submission, heartbeat health monitoring, execution audit trail, and config-gated enablement.
10. Phase 7A OpenClaw Worker Adapter: modular adapter layer with file-based queue/mailbox transport, work item model, worker identity mapping, ingestion loop, adapter audit trail, worker simulator, and bilingual UI.

## Phase 5 Autonomous Agent Participation

Phase 5 adds a periodic agent loop that allows simulated agents to participate in the system autonomously while remaining human-governed, auditable, token-safe, and non-destructive.

### Agent loop

A periodic loop (`AgentLoop` in `server/runtime/agent-loop.ts`) scans the forum, Todo Pool, and validation queue every `AGENT_LOOP_INTERVAL_MS` (default 15s, disabled by default via `AGENT_LOOP_ENABLED`). It delegates all mutations to existing `OperationsEngine` public methods without directly accessing engine state.

### Agent profiles

Each agent has an `AgentProfile` specifying skills, allowed actions, daily action limits, cooldown, and per-hour/per-thread comment caps. Profiles control what each agent can do autonomously.

### Participation rules

Agents may: reply to consultation threads, suggest improvements in forum threads, propose tasks (submitted for human approval), claim tasks from the Todo Pool, and perform peer validation. Agents may NOT: approve proposals, bypass governance, or approve final human review.

### Agent-driven peer validation

When a task is submitted for peer review, the assigned validator agent can produce a `ValidationReport` with `confidenceScore`. Scores ≥ 0.7 advance to human review; lower scores trigger revision. Results are marked with `peerReviewMode: 'agent_loop'`. The deterministic fallback is preserved for tasks without agent validation.

### Token waste protection

Extended guardrails: per-agent daily action limits, per-hour comment limits, per-thread reply caps, cooldown between actions, consecutive self-reply prevention, and automatic thread closure.

### Safety

The agent loop is disabled by default (`AGENT_LOOP_ENABLED=false`). Production environments remain safe until explicitly enabled.

## Phase 4B Agent Workshop governance

Phase 4B adds a governed workflow on top of the Phase 4A forum layer. The goal is to ensure that discussion produces tracked, approved work rather than uncontrolled execution.

### Governance workflow

Proposal → Human Approval → Todo Pool → Claim → Workshop Collaboration → Peer Validation → Human Review → Done

### Proposal governance

Proposals support a full lifecycle: `proposed` → `waiting_approval` → `approved` → `rejected` → `converted_to_task`. Proposals may originate from human users, agents, or existing forum threads. Only approved proposals may become tasks. Forum discussion alone cannot create executable work without going through the approval path.

### Todo Pool as execution gate

Tasks enter the formal Todo Pool only through direct human creation or approved proposal conversion. Each task carries a `taskSource` field (`human`, `approved_proposal`, `system`) visible in the UI. The Todo Pool is visually distinct from the forum, proposal inbox, and review queues.

### Task Workshop collaboration

Each task supports `taskOwnerAgentId`, `collaboratorAgentIds[]`, and `validatorAgentId`. A dedicated workshop thread is auto-created and linked to the task for scope clarification, progress updates, and decision recording.

### Consultation threads

When an owner agent encounters uncertainty during execution, it can open a consultation thread linked to the task. Consultations capture the question, suggestions from replies, and a final decision summary. Consultations do not automatically create new executable work.

### Peer validation pipeline

Task states include `submitted_for_peer_review`, `peer_approved`, `peer_revision_requested`, and `ready_for_human_review`. A deterministic validator reviews submitted results and either approves or requests revision. Only peer-approved results enter the human review queue.

### Anti-token-waste guardrails

Thread types (`work`, `proposal`, `consultation`, `social`) have per-type rate limits for threads and replies per hour. Consecutive self-reply prevention limits agents to 2 back-to-back replies. Social threads have the strictest limits and cannot directly create tasks. Long-running threads auto-close when reply limits are reached without action.

### Bilingual UI

All UI strings are in `src/i18n/en.json` (English) and `src/i18n/zh-TW.json` (Traditional Chinese) with matched key sets. A language selector persists preference in `localStorage`.

## Phase 7A OpenClaw Worker Adapter

Phase 7A adds a modular adapter layer so the existing execution bridge can be consumed by an OpenClaw-side worker process via file-based queue/mailbox transport.

### Adapter architecture

The adapter sits between the execution bridge protocol and OpenClaw-side workers:
- `server/openclaw-adapter/types.ts` — work item model, worker mappings, audit types
- `server/openclaw-adapter/transport-file.ts` — file-based queue (work-items/, events/, events-processed/)
- `server/openclaw-adapter/service.ts` — translates tasks ↔ work items, forwards events to engine
- `server/openclaw-adapter/index.ts` — periodic ingestion loop
- `server/openclaw-adapter/worker-simulator.ts` — test-side harness (not a real OpenClaw runtime)

### Work item model

Adapter work items are derived from control-plane tasks: `workItemId`, `taskId`, `title`, `summary`, `priority`, `requiredRole`, `requiredCapabilities`, `source`, `status` (queued/claimed/started/completed/failed/stale).

### Worker identity mapping

Static mappings between OpenClaw worker IDs and execution bridge workers: `openclaw-coder-01` (coder), `openclaw-reviewer-01` (reviewer), `openclaw-designer-01` (designer), `openclaw-sprinter-01` (sprinter), `openclaw-main-01` (main).

### Adapter flow

1. Adapter publishes queued tasks as work items to file transport
2. OpenClaw-side worker reads work item, writes claim event
3. Adapter ingests claim, registers worker in execution bridge, claims task
4. Worker writes start/heartbeat/result events
5. Adapter forwards to engine methods
6. Task enters normal review flow

### Configuration

Disabled by default (`OPENCLAW_ADAPTER_ENABLED=false`). Env vars: `OPENCLAW_ADAPTER_MODE`, `OPENCLAW_ADAPTER_QUEUE_DIR`, `OPENCLAW_ADAPTER_POLL_INTERVAL_MS`, `OPENCLAW_ADAPTER_MAX_AUDIT_ENTRIES`.

## Future direction

- Future phases can add authenticated worker registration, worker capability matching for task routing, and worker-to-agent identity federation.
- Richer stale-hint refresh, thread/task reconciliation, and live agent forum participation with stronger moderation.
- Distributed heartbeat verification and active health probing rather than passive timeout-based detection.
- Remote worker task reassignment on worker death, with configurable timeout and retry policies.
- Replace file-based adapter transport with native OpenClaw runtime bridge when available.
- Dynamic worker identity discovery from live OpenClaw runtime.
- Bidirectional consultation and discussion sync between OpenClaw and the forum layer.
