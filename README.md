# OpenClaw Ops Console

Local-first mission control dashboard for monitoring, control, approvals, scheduling, logs, and incident recovery around an existing OpenClaw installation.

## Stack

- Next.js App Router
- React 19
- Tailwind CSS 4
- SQLite via `better-sqlite3`
- SSE for live activity updates

## What is included

- Shared dark operations shell with hardened desktop sidebar, top bar, and live activity rail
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
- Locked beta baseline documentation plus support bundle export for support/debug handoff
- `/office` as the default home screen with persisted `Lite` / `Dev` display modes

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

## Phase 8 upgrades

- Deepened native control evidence and classification in-place:
  - native discovery now splits static CLI/help probing from runtime probing so cold heavy views can reuse unchanged discovery snapshots
  - non-main configured agent ping can use the verified direct-turn gateway surface as a semi-native wake path
  - task rerun/kill remain overlay-only, now backed by explicit negative evidence that the local CLI does not expose a native task lifecycle surface
  - approval queue decisions remain overlay-only, now backed by explicit negative evidence that the CLI exposes policy hooks but not per-request approve/reject commands
  - scheduler capability reporting now includes native add/edit/remove/run-history surfaces beyond run-now and enable/disable
- Added richer incident handoff and packaging flows:
  - `/api/reports/incidents/package?format=md|json`
  - `/api/reports/incidents/[id]/package?format=md|json`
  - `/api/incidents/[id]/handoff?variant=short|full`
  - active-incident bundle export, single-incident package export, and handoff-ready markdown summaries now include source-truth, freshness, control notes, recommended next steps, and unresolved gaps
- Upgraded the incident page for daily triage:
  - filters for active/resolved scope, status, severity, owner, and acknowledgement state
  - quick counts for active vs resolved incidents
  - copy handoff summary, package export, open related logs, open related actions, and open recovery-step shortcuts
- Performance second pass:
  - native discovery static/runtime cache split reduces repeated cold CLI help probing
  - incident package and handoff exports now reuse connector-side cached bundles
  - large log parsing now tail-reads only the most recent bytes for oversized files instead of reading the full file each time
  - scheduler manual refresh no longer forces a native discovery refresh unless the operator explicitly refreshes native discovery

## Phase 9 upgrades

- Native control second deepening:
  - re-verified local CLI/runtime surfaces for agent management, approval policy hooks, cron add/remove/run-history, and task lifecycle negative evidence
  - control capability metadata now clearly records `verifiedAt`, `limitation`, evidence, safe-to-expose status, and blocked/unsupported reasoning
  - scheduler create/remove are now safely wired to verified native cron surfaces, while task lifecycle and approval queue decisions remain explicitly overlay-only where no stronger native surface exists
- Operator ergonomics:
  - `/incidents` and `/actions` now expose quick triage views, preset links, and lightweight last-used filter persistence
  - `/source-truth` now includes a compact capability panel and capability export shortcuts in markdown and JSON
  - incident workflow panels now optimize daily handoff with one-click summary copy, package export, and direct jumps to related logs, actions, and recovery
- Source-truth heavy-path optimization:
  - source-truth page rendering now reuses a bundled snapshot over registry, endpoint probes, native discovery, and capability classification
  - capability classification is cached separately and reused by source-truth, exports, and incident handoff/package flows
  - cache diagnostics now read cache metadata directly instead of rebuilding heavy snapshots just to show freshness

## Phase 10 upgrades

- Upgraded `/office` in place into a lightweight office prototype driven by real connector-backed agent, task, incident, log, and action data.
- Added presence tiles for all core agents (`main`, `coder`, `designer`, `reviewer`, `sprinter`) with derived status, last active, and task/incident indicators.
- Added practical office zones:
  - `Control Desk`
  - `Build Desk`
  - `Review Desk`
  - `Sprint Desk`
  - `Incident / Recovery Zone`
  - `Idle / Offline Zone`
- Added quick inspection on agent click with:
  - recent task summary
  - recent incident summary
  - recent action summary
  - source / freshness / confidence context
  - quick links to agents, logs, incidents, and actions
  - safe quick actions for ping, recovery, and handoff copy where available
- Added explicit office truthfulness cues:
  - source label
  - freshness
  - confidence
  - derived-state disclaimer
- Hardened office UX quality:
  - fixed hydration mismatch around dynamic time/freshness labels
  - fixed immediate language switching so server-rendered Office content refreshes in the newly selected locale
- Extended bilingual coverage for all Office-specific labels in `English` and `繁體中文`

## Phase 11 upgrades

- Hardened navigation and desktop interaction stability in place:
  - sidebar now stays sticky, calm, and clickable through repeated route changes
  - Office quick inspect no longer uses a desktop-blocking full-screen overlay
  - top bar search results and locale refresh paths no longer leave stale interaction state behind
  - smoke startup now falls back to a free local port when `127.0.0.1:3000` is occupied
- Simplified high-density operational pages without removing capability:
  - `/system` now leads with status and primary actions, with deeper runtime/truth details moved behind disclosure
  - `/incidents` now exposes triage summary first and keeps workflow detail expandable per incident
  - `/actions` now prioritizes recent scanability and moves deeper metadata behind per-entry detail panels
  - `/source-truth` now shows summary and compact capability view first, with module evidence and discovery details progressively disclosed
- Reworked `/office` from a card wall into a calmer presence/control-room layout:
  - presence-first zone map remains backed by real connector data
  - agent tiles now default to name, role, status, last active, and minimal incident/task cues
  - detailed task/incident/action/source context remains available in quick inspect
  - derived-state messaging stays visible but subtle in both `English` and `繁體中文`

## Phase 12 upgrades

- Reworked `/office` into a lightweight pixel-style office floor plan while preserving the existing connector-derived zone and status logic.
- Added visible pixel bot avatars for all five core agents with role-specific accents and truthful placement:
  - `main`
  - `coder`
  - `designer`
  - `reviewer`
  - `sprinter`
- Kept Office quick inspect as a side panel with task, incident, action, source, freshness, confidence, and safe quick-action context.
- Preserved Office truthfulness cues and bilingual coverage while toning Office-level actions to match the pixel scene.

## Phase 13 upgrades

- Upgraded `/office` in place from a presence-first scene into a practical coordination layer and daily-use operational entrypoint.
- Refined truthful Office presence semantics to distinguish:
  - `Working`
  - `Waiting`
  - `Warning`
  - `Recovery`
  - `Idle`
  - `Offline`
- Added a coordination-first Office rail with:
  - lightweight presets for `All`, `Active`, `Working`, `Warning`, `Recovery`, and `Idle / Offline`
  - compact counts for active agents, warning agents, recovery agents, and unresolved incidents
  - honest control disclosure for per-agent safe actions and non-bulk group shortcuts
- Added practical coordination shortcuts without inventing unsupported native controls:
  - refresh Office
  - ping main
  - ping active / warning / working agents through existing per-agent controls
  - open unresolved incidents
  - open recovery for affected agents
  - open incident-related agents
- Reworked Office inspect priority so affected agents emphasize recovery, incidents, logs, and handoff while working agents emphasize current task, actions, and logs.
- Kept freshness, source label, confidence, derived-state disclosure, connector/caching behavior, and bilingual support intact.

## Phase 14 upgrades

- Locked the current console as a stable beta baseline:
  - version `0.14.0-beta`
  - documented baseline marker `phase-14-beta-baseline`
  - explicit relation to `phase-6-baseline`, `v0.7.0-beta`, and `docs/handoff-phase13.md`
- Added release-readiness documentation:
  - `docs/release-checklist.md`
  - `docs/baseline-summary.md`
- Added support/debug export:
  - `/api/reports/support-bundle/export?format=md`
  - `/api/reports/support-bundle/export?format=json`
  - readable support summary, environment summary, source-truth summary, control summary, incident/action/recovery summary, freshness/cache summary, and known limitations
- Added maintenance and recovery documentation:
  - `docs/backup-guide.md`
  - `docs/restore-guide.md`
  - `docs/support-runbook.md`
- Added a subtle `Export Support Bundle` entry point and quiet baseline/version panel on `/system`.
- Extended bilingual coverage for all new Phase 14 user-facing labels in `English` and `繁體中文`.

## Phase 15 upgrades

- Made `/office` the default landing route for the control panel while preserving direct access to `/system`, `/incidents`, `/actions`, `/source-truth`, `/recovery`, and the rest of the dashboard.
- Added a shared persisted dashboard display mode with `Lite` and `Dev` variants:
  - `Lite` prioritizes low-noise daily inspection, key counts, and a simpler Office inspect rail
  - `Dev` keeps richer truth, diagnostic, and operational detail
- Rebalanced `/office` for true home-screen use:
  - Office remains scene-first and connector-driven
  - Lite highlights key status, urgent agents, and minimal safe actions
  - Dev preserves fuller inspect, truth, and control context
- Applied low-risk density reductions on heavier routes:
  - snapshot cache diagnostics now stay out of Lite by default
  - `/system`, `/actions`, `/incidents`, and `/source-truth` trim secondary detail in Lite while keeping real data and direct route access
- Preserved route stability, sidebar behavior, bilingual rendering, real data flow, support bundle/export flows, and existing recovery/action/incident/source-truth architecture.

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

Open [http://localhost:3000/office](http://localhost:3000/office).

## Run in production mode

```bash
npm run build
npm start
```

## Verification

Smoke verification will start a local production server automatically when `SMOKE_BASE_URL` is not already reachable:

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

Phase 9 smoke also checks:

- compact capability rendering on `/source-truth`
- capability matrix export in markdown and JSON
- incident/action preset route rendering
- saved filter persistence for incidents and actions

Phase 10 smoke also checks:

- `/office` route rendering
- office-derived truth/freshness copy
- Office zone labels in English and Traditional Chinese

Phase 12 verification additionally confirms:

- `/office` renders a pixel-style office scene over the existing data flow
- all five core agents have visible office avatars
- avatar click opens quick inspect with task / incident / action summaries
- English and Traditional Chinese Office copy both render correctly

Phase 13 verification additionally confirms:

- `/office` renders Office summary, coordination presets, and agent-group coordination panels
- Office filter presets narrow the visible scene without breaking quick inspect
- Office inspect prioritizes recovery/incidents/logs for affected agents and task/actions/logs for working agents
- Office coordination copy and status semantics render in both `English` and `繁體中文`

Phase 14 verification additionally confirms:

- support bundle export succeeds in markdown and JSON
- support bundle includes current version, baseline marker, environment summary, and known limitations
- `/system` exposes the support bundle export entry point and baseline panel without disturbing the existing layout
- release/baseline/backup/restore/runbook docs exist and match the current repo state

Phase 15 verification additionally confirms:

- `/` lands on `/office`
- the Office `Lite` / `Dev` toggle persists across navigation and reload
- Lite renders a simpler Office home view while Dev restores richer operational detail
- `/system`, `/actions`, `/incidents`, and `/source-truth` respect lighter density defaults without falling back to sample data

Phase 5 report smoke target:

```bash
curl -I "http://127.0.0.1:3000/api/reports/phase5/export?format=md"
```

## Release Readiness Docs

- `docs/release-checklist.md`
- `docs/baseline-summary.md`
- `docs/backup-guide.md`
- `docs/restore-guide.md`
- `docs/support-runbook.md`
- `docs/handoff-phase15.md`

## Operator guide

1. Open `/office` first for the daily home view, scene-first agent presence, warnings, incidents, and quick inspection.
2. Switch Office between `Lite` and `Dev` depending on whether you need low-noise daily monitoring or fuller debugging detail.
3. Open `/system` for gateway, incident, approval, and error overview.
4. Open `/source-truth` to inspect provenance, fallback status, endpoint probes, and module confidence.
5. Open `/recovery` for runbooks, safe recovery actions, and recovery history.
6. Open `/actions` to audit attempted, blocked, approved, rejected, completed, and failed actions.
7. Use the top bar to toggle `Read-only` or `Safe mode`.
8. Visit `/agents` to ping or pause agents.
9. Use `/tasks` to create tasks, assign ownership, move task status, and inspect task history.
10. Review risky actions in `/approvals`.
11. Trigger jobs or disable schedules in `/scheduler`.
12. Search or export logs from `/logs`.
13. Inspect indexed memory and docs from `/memory` and `/docs`.
14. Work recovery flows from `/incidents`.
15. Use `/projects` and `/team` for grouped operational context.
16. Export `/api/reports/support-bundle/export` when handing the state to another operator, AI session, or issue report.

## Versioning And Rollback

- Current package version: `0.15.0-beta`
- Current documented baseline marker: `phase-15-beta-baseline`
- Prior rollback tags retained in repo:
  - `phase-6-baseline`
  - `v0.7.0-beta`
- Latest handoff doc: `docs/handoff-phase15.md`
- Phase and release discipline:
  - `docs/current-status.md` points to the active phase and handoff
  - `docs/handoff-phaseX.md` captures what changed in each completed phase
  - `docs/phase-log.md` acts as the lightweight changelog/phase log
  - `docs/versioning.md` defines the tag/version convention
  - `docs/rollback-guide.md` documents how to inspect, roll back, and verify
  - `docs/release-checklist.md`, `docs/baseline-summary.md`, `docs/backup-guide.md`, `docs/restore-guide.md`, and `docs/support-runbook.md` keep the locked beta baseline operable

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
  - task status / assign / rerun / kill overlays
  - approval queue overlays
  - incident resolution overlays
  - read-only / safe mode / pause-system overlays
- Native fallback behavior is explicit in the Source Truth page, truth badges, and action history control-mode labels.
- Office presence remains a truthful derived snapshot of recent activity, not a live simulation or pathfinding world state.
