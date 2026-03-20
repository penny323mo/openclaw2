# OpenClaw Ops Console Handoff

## Current Version

- Version: `0.1.0`
- Status: Phase 5 implemented in-place on top of the Phase 4 console
- Stack: Next.js App Router, React 19, Tailwind CSS 4, SQLite (`better-sqlite3`), local OpenClaw CLI + filesystem integration

## Completed Phases

- Phase 1: local-first dashboard skeleton, seeded operational data, shared shell layout
- Phase 2: SQLite-backed local state, page routes, task/approval/scheduler/incidents/logs flows
- Phase 3: Source Truth matrix, freshness/confidence badges, bilingual UI, basic safety enforcement, audit logging, real local OpenClaw source integration
- Phase 4: native control classification, Recovery Center, field-level truthfulness, hardened action history, recovery history, expanded bilingual coverage
- Phase 5: connector snapshot/cache layer, background refresh, report export, deeper native control discovery

## Real Data Sources

Primary live sources now in use:

- OpenClaw config: `~/.openclaw/openclaw.json`
- OpenClaw approvals config: `~/.openclaw/exec-approvals.json`
- OpenClaw cron store: `~/.openclaw/cron/jobs.json`
- OpenClaw logs: `~/.openclaw/logs/`
- OpenClaw agent session ledgers: `~/.openclaw/agents/*/sessions/sessions.json`
- OpenClaw workspaces / memory / docs under `~/.openclaw/workspace*`
- Local gateway health endpoint: `http://127.0.0.1:18792/`
- Native gateway runtime inspection: `openclaw gateway status --json`
- Native gateway health inspection: `openclaw gateway health --json`
- Native system presence inspection: `openclaw system presence --json`
- Native approval policy inspection: `openclaw approvals get --json`
- Native scheduler runtime inspection: `openclaw cron status --json`
- Repo-local SQLite overlay: `data/openclaw.sqlite`
- Repo-local log overlay: `logs/system.jsonl`

Connector notes:

- `system` is still a composite snapshot, but now prefers native gateway runtime discovery before falling back to the lightweight health probe
- `agents` are sourced from config + session ledgers + logs
- `tasks` are reconstructed from session/log signals plus dashboard overlay state
- `scheduler` uses native cron file/runtime data where present, with overlay state where needed
- `logs` merge native OpenClaw logs with dashboard event overlays
- `recovery` and `actions` are connector-driven views backed by SQLite history tables and capability inspection
- expensive shared snapshots are cached through `lib/openclaw/cache.ts` using SQLite + in-memory stale-while-revalidate

## Phase 5 Additions

### Snapshot / Cache Layer

- new cache helper: `lib/openclaw/cache.ts`
- backing table: `connector_snapshot`
- cached shared snapshots:
  - endpoint probes
  - native control discovery
  - agents
  - tasks
  - approvals
  - schedules
  - logs
  - incidents
  - memory
  - docs
  - team
  - system
  - source truth registry
  - runbooks
  - phase report
- cache behavior:
  - serve warm snapshot immediately
  - if stale, refresh in background
  - if expired, recompute synchronously
  - action writes invalidate related snapshot prefixes automatically

### Native Discovery

Phase 5 added real local CLI probing instead of static assumptions. Current discovered surfaces:

- `openclaw gateway status --json`
- `openclaw gateway health --json`
- `openclaw system presence --json`
- `openclaw system event --mode now --json`
- `openclaw system heartbeat enable|disable`
- `openclaw approvals get --json`
- `openclaw cron status --json`
- `openclaw cron list --json --all`
- `openclaw agents --help`

This discovery is surfaced on `/source-truth` and reused by capability classification plus report export.

### Export / Report

New route:

- `/api/reports/phase5/export?format=md`
- `/api/reports/phase5/export?format=json`

Report includes:

- current system counters
- per-module source/fallback/confidence summary
- native discovery results
- action summary by control mode
- recent recovery attempts
- known limitations

## Control Matrix

### Native

- `restart gateway`
  - command: `openclaw gateway restart`
- `run doctor`
  - command: `openclaw doctor --non-interactive`
- `scheduler run-now`
  - command: `openclaw cron run <jobId>`
- `scheduler enable/disable`
  - command: `openclaw cron enable <jobId>` / `openclaw cron disable <jobId>`
- `approval snapshot inspection`
  - command: `openclaw approvals get --json`
- `gateway runtime / health inspection`
  - commands: `openclaw gateway status --json`, `openclaw gateway health --json`
- `scheduler runtime inspection`
  - command: `openclaw cron status --json`

### Semi-native

- `ping main agent`
  - command: `openclaw system event --mode now --json`
  - note: uses native system event / heartbeat wake path, not an agent-specific direct RPC
- `main heartbeat run-now`
  - command: `openclaw system event --mode now --json`
- `main heartbeat enable/disable`
  - command: `openclaw system heartbeat enable` / `openclaw system heartbeat disable`
- `runtime health monitor run-now`
  - command: `openclaw health --json`
- `system presence inspection`
  - command: `openclaw system presence --json`

### Overlay

- `ping non-main agent`
- `pause agent`
- `task rerun`
- `task kill`
- `task assign`
- `task status move`
- `approval approve/reject`
- `incident resolve`
- `pause system`
- `read-only / safe mode toggles`

Overlay means:

- the dashboard records and enforces the action locally
- the UI, audit log, and action result explicitly label it as overlay
- no fake native claim is made

## Key Files Touched In Phase 5

- `lib/openclaw/cache.ts`
- `lib/openclaw/connector.ts`
- `lib/db/index.ts`
- `lib/types/openclaw.ts`
- `app/api/reports/phase5/export/route.ts`
- `app/(dashboard)/source-truth/page.tsx`
- `app/(dashboard)/system/page.tsx`
- `app/(dashboard)/recovery/page.tsx`
- `app/(dashboard)/actions/page.tsx`
- `scripts/smoke.mjs`
- `README.md`
- `docs/current-status.md`

## Known Limitations

- Non-main agent ping has no verified native CLI path, so it remains overlay-only.
- Task rerun/kill remain overlay-only because reconstructed dashboard tasks do not map cleanly to a native OpenClaw task lifecycle control.
- Approval decisioning is still dashboard-managed; only native approval policy inspection is wired.
- `system` remains a composed operational view rather than a single native endpoint payload.
- Some field truth notes remain connector-derived rather than directly surfaced from native APIs.
- `cron list --json --all` can return zero jobs even when the file-backed scheduler view still has derived/overlay schedules, so runtime and file views may diverge.

## Next Phase Goal

Recommended Phase 6 goal:

- reduce overlay dependence for task and approval workflows where OpenClaw exposes safe native hooks
- add native cron run-history correlation into scheduler and recovery views
- add report/history drill-down links without making the UI denser
- expand cache invalidation granularity if more write-heavy native controls are added
- deepen native agent control discovery beyond config/bindings management

## Current Acceptance Snapshot

- Phase 5 report export route present: `/api/reports/phase5/export`
- Source Truth now includes a native discovery panel
- Shared snapshots are cached and background-refreshed
- Action writes invalidate related cached snapshots
- Verification last passed:
  - `npm run lint`
  - `npm run build`
  - `npm run verify:smoke`
