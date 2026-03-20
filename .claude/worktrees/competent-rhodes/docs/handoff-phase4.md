# OpenClaw Ops Console Handoff

## Current Version

- Version: `0.1.0`
- Status: Phase 4 implemented in-place on top of the Phase 3 beta
- Stack: Next.js App Router, React 19, Tailwind CSS 4, SQLite (`better-sqlite3`), local OpenClaw CLI + filesystem integration

## Completed Phases

- Phase 1: local-first dashboard skeleton, seeded operational data, shared shell layout
- Phase 2: SQLite-backed local state, page routes, task/approval/scheduler/incidents/logs flows
- Phase 3: Source Truth matrix, freshness/confidence badges, bilingual UI, basic safety enforcement, audit logging, real local OpenClaw source integration
- Phase 4: native control classification, Recovery Center, field-level truthfulness, hardened action history, recovery history, expanded bilingual coverage

## Real Data Sources

Primary live sources now in use:

- OpenClaw config: `~/.openclaw/openclaw.json`
- OpenClaw approvals config: `~/.openclaw/exec-approvals.json`
- OpenClaw cron store: `~/.openclaw/cron/jobs.json`
- OpenClaw logs: `~/.openclaw/logs/`
- OpenClaw agent session ledgers: `~/.openclaw/agents/*/sessions/sessions.json`
- OpenClaw workspaces / memory / docs under `~/.openclaw/workspace*`
- Local gateway health endpoint: `http://127.0.0.1:18792/`
- Repo-local SQLite overlay: `data/openclaw.sqlite`
- Repo-local log overlay: `logs/system.jsonl`

Connector notes:

- `system` is still a composite snapshot
- `agents` are sourced from config + session ledgers + logs
- `tasks` are reconstructed from session/log signals plus dashboard overlay state
- `scheduler` uses native cron data where present, with overlay state where needed
- `logs` merge native OpenClaw logs with dashboard event overlays
- `recovery` and `actions` are connector-driven views backed by SQLite history tables and capability inspection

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

## Known Limitations

- Non-main agent ping has no verified native CLI path, so it remains overlay-only.
- Task rerun/kill remain overlay-only because reconstructed dashboard tasks do not map cleanly to a native OpenClaw task lifecycle control.
- Approval decisioning is still dashboard-managed; only native approval policy inspection is wired.
- `system` remains a composed operational view rather than a single native endpoint payload.
- Recovery and action-history pages are heavier server renders than simpler pages because they recompute connector-driven views on demand.
- Some field truth notes remain connector-derived rather than directly surfaced from native APIs.

## Next Phase Goal

Recommended Phase 5 goal:

- deepen native execution control beyond service and cron operations
- reduce overlay dependence for task and approval workflows where OpenClaw exposes safe native hooks
- add richer native run/run-history correlation for cron, heartbeat, and system events
- improve recovery performance by caching expensive connector inspections
- expand field-level truth to more cross-linked provenance details without making pages noisy
- add deeper review/drill workflows for recovery rehearsals and operator sign-off

## Current Acceptance Snapshot

- Phase 4 routes present: `/recovery`, `/actions`
- Field-level truth present on: `/system`, `/agents`, `/tasks`, `/scheduler`, `/incidents`, `/logs`
- Action history includes: status, control mode, source path, blocking reason, target label
- Recovery history is stored separately from general action audit
- Bilingual support covers new Phase 4 routes and labels
- Verification last passed:
  - `npm run lint`
  - `npm run build`
  - `npm run verify:smoke`
