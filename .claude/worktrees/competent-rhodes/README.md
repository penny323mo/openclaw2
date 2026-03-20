# OpenClaw Ops Console

Local-first mission control dashboard for monitoring, control, approvals, scheduling, logs, and incident recovery around an existing OpenClaw installation.

## Stack

- Next.js App Router
- React 19
- Tailwind CSS 4
- SQLite via `better-sqlite3`
- SSE for live activity updates

## What is included

- Shared dark operations shell with sidebar, top bar, and live activity rail
- Stable connector layer in [`lib/openclaw/connector.ts`](./lib/openclaw/connector.ts)
- SQLite-backed local metadata and state store
- Seeded operational data for agents, tasks, approvals, schedules, incidents, projects, team, docs, and memory
- File indexing and preview for `data/memory` and `data/docs`
- Centralized log console with export
- Safety controls for read-only mode and safe mode
- Audit trail for operator control actions
- Source Truth matrix with per-module provenance, fallback, and cadence metadata
- Source, freshness, and confidence badges on key operational pages
- English and Traditional Chinese language switching with persisted operator preference
- Native/local endpoint probing with graceful fallbacks when endpoints are unavailable or auth-protected

## Phase 3 upgrades

- Added `/source-truth` to explain where System, Agents, Tasks, Scheduler, Logs, Incidents, Approvals, Memory, Docs, and Team data comes from
- Added centralized truth metadata in the connector so pages can render:
  - source label
  - freshness
  - confidence
  - fallback state
- Strengthened API-side enforcement for state-changing actions:
  - read-only blocks writes
  - safe mode blocks high-risk actions
  - approval-gated task execution cannot be bypassed by direct API calls
  - blocked attempts are audited
- Added action result notices for overlay/native control feedback
- Added bilingual UI switching between `English` and `繁體中文`

## Phase 4 upgrades

- Added native and semi-native control classification through the connector:
  - native: `gateway restart`, `doctor`, native cron run/toggle
  - semi-native: `ping main agent` via `openclaw system event`, main heartbeat run/toggle
  - overlay: agent pause, non-main agent ping, task rerun/kill, dashboard-only controls
- Added `/recovery` Runbook and Recovery Center with:
  - trigger-aware playbooks for gateway, agent, scheduler, approval backlog, repeated task failures, and noisy log spikes
  - safe action buttons that reuse existing policy enforcement
  - recovery history for each attempted runbook action
- Added `/actions` Action History with filtering by action, result/status, target, control mode, and since-date
- Upgraded action result payloads and audit history with:
  - `controlMode`
  - `sourcePath`
  - blocked reason
  - action status
- Added field-level truth metadata for priority operational fields on:
  - `/system`
  - `/agents`
  - `/tasks`
  - `/scheduler`
  - `/incidents`
  - `/logs`
- Extended Source Truth to cover recovery and action history provenance
- Extended bilingual coverage for all new Phase 4 routes and controls

## Phase 5 upgrades

- Added a connector snapshot/cache layer backed by SQLite and in-memory stale-while-revalidate refresh:
  - repeated `/system`, `/recovery`, `/source-truth`, and shared snapshot reads now reuse cached payloads
  - stale snapshots are served immediately while background refresh repopulates them
  - cache invalidates automatically after control-state, task, schedule, incident, recovery, and event/audit writes
- Added deeper native control discovery using the real local `openclaw` CLI:
  - `gateway status --json`
  - `gateway health --json`
  - `system presence --json`
  - `approvals get --json`
  - `cron status --json`
  - `cron list --json --all`
  - heartbeat / system-event / agent-management surface checks
- Upgraded system truth to prefer native gateway runtime discovery before falling back to the simple health probe
- Upgraded scheduler truth to include native cron runtime discovery context alongside file-backed schedule data
- Added a Phase 5 operational report export:
  - route: `/api/reports/phase5/export?format=md`
  - optional JSON export: `/api/reports/phase5/export?format=json`
- Added Source Truth native discovery visibility and export-report shortcuts on key operational pages

## Phase 6 upgrades

- Added clearer observability rails on heavy operational pages:
  - `/system`
  - `/source-truth`
  - `/recovery`
  - `/actions`
  - `/logs`
  - `/scheduler`
- Snapshot rails now show:
  - last updated time
  - snapshot age
  - last successful refresh
  - live / cached / stale-while-revalidate / fallback state
  - cache hit or miss
  - cache origin
  - background refresh state
  - stale threshold, stale-at, and expires-at details
- Added safe manual `Refresh now` controls through `/api/refresh`
  - refresh is allowed even in read-only mode because it is a safe read path
  - refresh keeps connector cache semantics instead of forcing permanent polling
- Added stronger stale warnings for operationally important snapshots
- Expanded Source Truth cache diagnostics into an operator-visible debug panel
- Deepened native discovery evidence with additional verified CLI surfaces:
  - `openclaw gateway probe --json`
  - `openclaw system heartbeat last --json`
  - `openclaw approvals set --help`
  - `openclaw cron edit --help`
- Improved control capability reporting:
  - clearer evidence lists
  - last verified time
  - explicit overlay explanation for approval decisions
- Productized report exports for daily operations and incidents:
  - bilingual markdown and JSON support for incident, recovery, action-history, and ops-summary exports
  - localized freshness summaries, control mode labels, and source-truth summaries
- Hardened SSE behavior so `/api/events` emits an immediate connection event before slower snapshot work completes

## Phase 7 upgrades

- Added practical git/versioning discipline without rebuilding the project:
  - initialized git in-place for this repo during Phase 7
  - captured the pre-Phase 7 baseline as tag `phase-6-baseline`
  - documented the working version/tag convention in `docs/versioning.md`
  - added an operator rollback guide in `docs/rollback-guide.md`
  - added a running phase log in `docs/phase-log.md`
- Productized the incident workflow while preserving the existing route/layout structure:
  - incident acknowledgement without forcing resolution
  - lightweight incident ownership (`operator`, `agent`, or free-text)
  - structured incident notes persisted in SQLite
  - compact incident timeline combining creation, logs, actions, recovery attempts, workflow changes, and notes
  - practical lifecycle support: `Open`, `Acknowledged`, `Investigating`, `Mitigated`, `Resolved`
  - richer incident export with owner, acknowledgement, notes, timeline, linked actions, recovery attempts, source-truth summary, and freshness summary
- Refined heavier local-data paths:
  - file-level log parsing cache reuses unchanged log reads until file size/mtime changes
  - incident workflow data is indexed once per refresh window and reused by `/incidents` and export routes
  - `/api/refresh` now supports incident-scoped refresh so incident workflows can refresh without broader invalidation
  - lightweight diagnostics are available through the connector via `getPerformanceDiagnostics()`

## Source truth model

The connector now exposes structured truth metadata for major modules. Each module can declare:

- source type
- exact path or endpoint
- authoritative vs derived
- fallback state
- update cadence
- updated timestamp
- confidence level

The UI renders this through shared badges and the `/source-truth` matrix.

## Local endpoint integration notes

The dashboard probes local endpoints and only integrates the ones that return useful machine-readable truth:

- `http://127.0.0.1:18792/`
  - integrated for gateway health/liveness
  - current response: plain-text `OK`
- `http://127.0.0.1:18789/`
  - reachable
  - returns the OpenClaw control HTML shell
  - not used as a status source because it does not expose useful status JSON here
- `http://127.0.0.1:18791/`
  - reachable
  - requires auth (`401 Unauthorized`)
  - listed in Source Truth but not integrated for anonymous status reads

## Language switching

- Use the top bar language selector to switch between `English` and `繁體中文`
- The selected language is persisted in a cookie and mirrored to `localStorage`
- Shared dashboard UI, navigation, high-traffic pages, source/freshness/confidence labels, and control labels follow the selected language

## Project layout

```text
app/
  (dashboard)/
  api/
components/
lib/
  api/
  db/
  openclaw/
  parsers/
  store/
  types/
data/
  docs/
  memory/
logs/
scripts/
tests/
public/
```

## Install

```bash
npm install
```

## Initialize local data

```bash
npm run db:seed
```

This creates `data/openclaw.sqlite` and refreshes the filesystem indexes for `data/memory` and `data/docs`.

## Run in development

```bash
npm run dev
```

Open [http://localhost:3000/system](http://localhost:3000/system).

## Run in production mode

```bash
npm run build
npm start
```

## Verification

Start the app first, then run:

```bash
npm run verify:smoke
```

Full verification:

```bash
npm run lint
npm run build
npm run verify:smoke
```

Phase 6 smoke also checks:

- localized markdown exports
- refresh route success for representative scopes
- SSE emits an immediate `data:` chunk

Phase 7 smoke also checks:

- incident acknowledgement
- incident ownership persistence
- incident notes persistence
- incident export workflow metadata
- incident-scoped refresh

Phase 5 report smoke target:

```bash
curl -I "http://127.0.0.1:3000/api/reports/phase5/export?format=md"
```

## Operator guide

1. Open `/system` for gateway, incident, approval, and error overview.
2. Open `/source-truth` to inspect provenance, fallback status, endpoint probes, and module confidence.
3. Open `/recovery` for runbooks, safe recovery actions, and recovery history.
4. Open `/actions` to audit attempted, blocked, approved, rejected, completed, and failed actions.
5. Use the top bar to toggle `Read-only` or `Safe mode`.
6. Visit `/agents` to ping or pause agents.
7. Use `/tasks` to create tasks, assign ownership, move task status, and inspect task history.
8. Review risky actions in `/approvals`.
9. Trigger jobs or disable schedules in `/scheduler`.
10. Search or export logs from `/logs`.
11. Inspect indexed memory and docs from `/memory` and `/docs`.
12. Work recovery flows from `/incidents`.
13. Use `/projects`, `/team`, and `/office` for grouped operational context.

## Versioning And Rollback

- Current package version: `0.7.0-beta`
- Baseline tag captured before Phase 7 changes: `phase-6-baseline`
- Latest handoff doc: `docs/handoff-phase7.md`
- Phase and release discipline:
  - `docs/current-status.md` points to the active phase and handoff
  - `docs/handoff-phaseX.md` captures what changed in each completed phase
  - `docs/phase-log.md` acts as the lightweight changelog/phase log
  - `docs/versioning.md` defines the tag/version convention
  - `docs/rollback-guide.md` documents how to inspect, roll back, and verify

## Local data directories

- `data/memory`: markdown memory files grouped into daily journals and long-term notes
- `data/docs`: generated documents, markdown notes, text files, and JSON docs
- `logs`: local JSONL log files merged into the dashboard console

## Notes

- The dashboard is local-first and ships with seeded data so it is runnable immediately.
- The connector layer is the only place that knows about SQLite and local file parsing.
- The current SSE rail uses lightweight synthetic heartbeat events plus recent log entries.
- Some controls are still dashboard overlays rather than native OpenClaw controls:
  - agent pause overlays
  - non-main agent ping overlays
  - task status / assign / rerun / kill overlays
  - approval queue overlays
  - incident resolution overlays
  - read-only / safe mode / pause-system overlays
- Native fallback behavior is explicit in the Source Truth page, truth badges, and action history control-mode labels.
