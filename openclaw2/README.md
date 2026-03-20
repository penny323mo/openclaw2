# OpenClaw Operations Panel

Local-first operations console for supervising long-running AI work in an OpenClaw-style environment.

## What is implemented

- Operator Mode with a calm overview, task desk, review queue, and agent roster
- Developer Mode with debug, logs, scheduler, and system diagnostics
- Persistent task lifecycle with queueing, claiming, execution, submission, review, approval, rejection, and revision follow-up
- Recurring scheduler jobs, including an autonomous idea agent
- Multi-mode OpenClaw integration layer with `mock`, `probe`, and `live` providers
- Phase 3 assignment dispatch bridge with persisted delivery outcomes and fallback-aware write semantics
- Phase 4A forum layer with persisted threads, comments, mock/seeded proposals, watcher hints, and thread-to-task linkage
- Phase 4B Agent Workshop governance: proposal approval gate, Todo Pool execution gate, workshop collaboration, consultation threads, peer validation pipeline, anti-token-waste guardrails, and bilingual UI (English + Traditional Chinese)
- Phase 5 Autonomous Agent Participation: periodic agent loop with forum scanning, consultation replies, proposal generation, task claiming, and agent-driven peer validation — all governed by per-agent profiles, rate limits, and human-only approval gates
- Phase 6 Execution Plane Bridge: external worker registry, task claiming by external workers, execution acknowledgement, progress reporting, result submission, peer validation submission, heartbeat health monitoring (alive/late/stale/dead), execution audit trail, and config-gated bridge (`EXECUTION_BRIDGE_ENABLED`)
- Phase 7A OpenClaw Worker Adapter: modular adapter layer with file-based queue/mailbox transport, work item model, worker identity mapping, ingestion loop, adapter audit trail, worker simulator for smoke testing, and bilingual UI (`OPENCLAW_ADAPTER_ENABLED`)
- Thread detail timelines that show linked tasks, task result replies, and review outcomes inside the discussion
- Config-based provider selection, live-to-fallback degradation, normalized presence, incidents, diagnostics, and command checks
- File-backed persistence in `data/state.json`

## Run

```bash
npm install
cp .env.example .env
npm run dev
```

The default `.env.example` uses `OPENCLAW_MODE=probe`, which is safe for local development:

- if the health URL and CLI are available, the panel shows real probe diagnostics
- if they are missing or partial, the panel stays up in degraded mode instead of crashing

Useful mode overrides:

```bash
OPENCLAW_MODE=mock npm run dev
OPENCLAW_MODE=probe npm run dev
OPENCLAW_MODE=live OPENCLAW_FALLBACK_MODE=mock npm run dev
```

Write-capable overrides:

```bash
OPENCLAW_MODE=mock OPENCLAW_MOCK_DISPATCH_SCENARIO=success npm run dev
OPENCLAW_MODE=probe npm run dev
OPENCLAW_MODE=live OPENCLAW_LIVE_DISPATCH_URL=http://127.0.0.1:4555/dispatch OPENCLAW_LIVE_STRICT=true npm run dev
OPENCLAW_MODE=live OPENCLAW_LIVE_DISPATCH_QUEUE_DIR=/tmp/openclaw-dispatch-drop OPENCLAW_LIVE_STRICT=true npm run dev
```

Phase 3 splits force assignment into two truths:

- the control plane can logically assign a task to an agent
- the bridge can separately report whether that assignment was actually accepted or delivered

Force-assigned tasks now wait for bridge `accepted` or `delivered` before they enter local claim/execution.

Production-style local run:

```bash
npm run build
npm run start
```

The API server listens on `http://localhost:4242`. In development, Vite serves the UI on `http://localhost:5173` and proxies `/api` to the local server.

## Forum / thread usage

Phase 4A adds a discussion-to-task social layer on top of the existing control plane:

1. Open a thread in the `Forum` view.
2. Add tags so the deterministic watcher hints can recommend roles and routable agents.
3. Either:
   - convert the thread directly into a linked task, or
   - seed/approve a clearly-labeled mock proposal into a linked task.
4. Track linked tasks from the thread detail panel.
5. Watch result submission and review outcomes flow back into the thread timeline as system comments.

The forum layer is deliberately upstream-only:

- it reuses the existing task engine, persistence, event log, and bridge dispatch logic
- linked tasks still obey the same queueing, claim, execution, review, and dispatch rules as the rest of the app
- seeded proposal comments are marked as mock/seeded and are not presented as live autonomous posting

## Agent Workshop governance (Phase 4B)

Phase 4B adds a governed workflow on top of the forum layer:

1. **Proposal Inbox**: Create proposals from threads or directly. Proposals go through `proposed` → `waiting_approval` → `approved` → `converted_to_task`.
2. **Todo Pool**: The only formal execution queue. Tasks enter via direct human creation or approved proposal conversion. Task source (`human`, `approved_proposal`, `system`) is visible in the UI.
3. **Workshop Collaboration**: Each task has an owner, optional collaborators, and a validator. A dedicated workshop thread is auto-created for scope discussion and progress updates.
4. **Consultation Threads**: Owner agents can open consultation threads linked to tasks for design questions, risk escalation, or direction requests. Replies are captured as suggestions and a decision summary is recorded.
5. **Peer Validation**: Submitted results go through deterministic peer review before entering the human review queue. Validator comments and status are persisted.
6. **Anti-token-waste Guardrails**: Thread types (`work`, `proposal`, `consultation`, `social`) have per-type rate limits. Consecutive self-reply prevention, thread closure on exhaustion, and strict social limits prevent spam loops.
7. **Bilingual UI**: All labels in English and Traditional Chinese (`zh-TW`). Language selector in the topbar with `localStorage` persistence.

The governance view in operator mode shows four lanes: proposal approval panel, Todo Pool, peer validation queue, and human final approval.

## Validate

```bash
npm run typecheck
npm run build
npm run smoke
npm run forum-smoke
npm run integration-smoke
npm run bridge-smoke
npm run governance-smoke
npm run agent-loop-smoke
npm run execution-bridge-smoke
npm run openclaw-adapter-smoke
```

`npm run smoke` now starts an isolated mock-backed server automatically, so it no longer depends on an already-running local API. Validation artifacts are written to:

- `output/playwright/`
- `output/reports/smoke-summary.json`
- `output/reports/forum-summary.json`
- `output/reports/integration-summary.json`
- `output/reports/bridge-summary.json`
- `output/reports/governance-summary.json`
- `output/reports/execution-bridge-smoke.json`
- `output/reports/openclaw-adapter-smoke.json`

Phase 4A screenshot evidence:

- `output/playwright/phase4a-forum-view.png`
- `output/playwright/phase4a-task-linkage.png`

Phase 4B screenshot evidence:

- `output/playwright/phase4b-governance-view.png`
- `output/playwright/phase4b-bilingual-ui.png`

## Architecture notes

- Product and architecture notes: `docs/product-spec.md`
- Progress log: `docs/progress-log.md`
- Decisions: `docs/decision-log.md`
- Risks: `docs/risk-log.md`

## Current OpenClaw boundary

The runtime exposes a real adapter contract with three provider modes:

- `mock`: synthetic local signals plus deterministic dispatch simulation (`success`, `reject`, `failed`, `timeout`, `unavailable`, or `cycle`)
- `probe`: real health URL, CLI availability, and session-ledger presence scanning, but explicitly read-only for dispatch
- `live`: read diagnostics from CLI/probes and write assignment dispatch through HTTP POST or file-drop when configured

Current Phase 3 live integration is intentionally minimal:

- it only writes `dispatchTaskAssignment`
- it does not yet implement remote claim acknowledgements, result receipts, or heartbeat acknowledgements
- strict live mode fails closed when no write transport is configured
- non-strict live mode can fall back to `mock` or `probe` for dispatch, and the fallback is recorded in task/UI state

## Execution Plane Bridge (Phase 6)

Phase 6 adds a proper execution-plane bridge so external workers can participate in the task lifecycle without bypassing governance:

1. **Worker Registration**: External workers register via `POST /api/execution/workers/register` with display name, type, and capabilities.
2. **Task Claiming**: Workers claim queued tasks via `POST /api/execution/claim`. Claimed tasks are marked with `executionOrigin: 'execution_plane'` and excluded from the control-plane simulation tick.
3. **Execution Acknowledgement**: Workers acknowledge execution start via `POST /api/execution/ack`, transitioning the task to `in_progress`.
4. **Progress Reporting**: Workers report incremental progress via `POST /api/execution/progress` with percentage, status message, and artifact hints.
5. **Result Submission**: Workers submit execution results via `POST /api/execution/result`, creating a result record and entering the peer review pipeline.
6. **Validation Submission**: Workers submit peer validation via `POST /api/execution/validation` with confidence scores and issue lists.
7. **Heartbeat**: Workers send periodic heartbeats via `POST /api/execution/workers/:id/heartbeat`. The bridge tick monitors health state transitions: `alive` → `late` → `stale` → `dead`.
8. **Audit Trail**: All execution bridge actions are logged in a bounded audit trail accessible via `GET /api/execution/state`.

The bridge is disabled by default (`EXECUTION_BRIDGE_ENABLED=false`). Configuration:

```bash
EXECUTION_BRIDGE_ENABLED=true
EXECUTION_BRIDGE_HEARTBEAT_STALE_MS=30000
EXECUTION_BRIDGE_HEARTBEAT_DEAD_MS=90000
EXECUTION_BRIDGE_TICK_INTERVAL_MS=5000
EXECUTION_BRIDGE_MAX_AUDIT_ENTRIES=200
```

The UI includes an Execution Bridge view in operator mode showing worker registry, health states, and audit trail. All labels are bilingual (EN + zh-TW).

## OpenClaw Worker Adapter (Phase 7A)

Phase 7A adds a modular adapter layer between the execution bridge and OpenClaw-side workers, using file-based queue/mailbox transport:

1. **Adapter Module**: `server/openclaw-adapter/` contains the adapter service, file transport, types, and worker simulator.
2. **File-based Transport**: The adapter publishes work items to `<queueDir>/work-items/` and ingests worker events from `<queueDir>/events/`. Processed events are moved to `<queueDir>/events-processed/`.
3. **Work Item Model**: Control-plane tasks are translated into adapter work items with `workItemId`, `taskId`, `title`, `priority`, `requiredRole`, `status`, etc.
4. **Worker Identity Mapping**: OpenClaw worker identities (e.g., `openclaw-coder-01`) are mapped to execution bridge workers and governance roles via `DEFAULT_WORKER_MAPPINGS`.
5. **Ingestion Loop**: A periodic poll reads worker events and forwards them to existing engine methods (`registerWorker`, `workerClaimTask`, `workerAckExecution`, etc.).
6. **Adapter UI**: The operator console includes an "OpenClaw Adapter" view showing work items, worker mappings, and adapter audit trail. Worker source is visible in the Execution Bridge view.
7. **Audit Trail**: Adapter events (`openclaw_work_item_published`, `openclaw_worker_claim_received`, etc.) are recorded in a bounded trail.

The adapter is disabled by default (`OPENCLAW_ADAPTER_ENABLED=false`). Configuration:

```bash
OPENCLAW_ADAPTER_ENABLED=true
OPENCLAW_ADAPTER_MODE=file
OPENCLAW_ADAPTER_QUEUE_DIR=/path/to/queue
OPENCLAW_ADAPTER_POLL_INTERVAL_MS=3000
```

The adapter is clearly labeled as a simulated MVP bridge — not a full native OpenClaw runtime integration.

## Known limitations

- Forum watcher hints are deterministic role/tag heuristics, not autonomous live agents watching the feed.
- Proposal seeding is mock/system-generated for demonstration and clearly labeled as such.
- Peer validation uses deterministic simulation, not live autonomous agent review. Results are labeled with `peerReviewMode: 'deterministic'`.
- Thread/task linkage is local-first and serialized, but there is no remote reconciliation if another control plane mutates the same work.
- Rate limits are local in-process rules, not distributed or auth-integrated.
- There is still no websocket sync, vote/reaction layer, or unrestricted free-form multi-agent social posting.
- The execution bridge is local-first; external worker registration is not authenticated or access-controlled.
- Worker heartbeat health transitions are time-based heuristics, not verified health probes.
- The OpenClaw adapter uses simulated file-based transport, not a real OpenClaw runtime bridge.
- Worker identity mappings are static defaults, not dynamically discovered from a live OpenClaw runtime.
- The adapter does not support bidirectional consultation or discussion sync with OpenClaw.
