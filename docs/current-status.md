# Current Status

## Version

- `0.7.0-beta`
- Current state: Phase 7 complete
- Latest handoff: `docs/handoff-phase7.md`
- Git baseline captured before Phase 7 changes: `phase-6-baseline`

## Completed Phases

- Phase 1: dashboard foundation
- Phase 2: local SQLite operational flows
- Phase 3: source truth, bilingual UI, basic enforcement, audit, real local data
- Phase 4: native control classification, recovery center, field-level truth, hardened action history
- Phase 5: snapshot/cache layer, background refresh, report export, deeper native control discovery
- Phase 6: observability polish, refresh rails, deeper native evidence, and bilingual report productization
- Phase 7: git/versioning discipline, incident workflow productization, and heavier-data performance refinement

## Core Data Sources

- `~/.openclaw/openclaw.json`
- `~/.openclaw/exec-approvals.json`
- `~/.openclaw/cron/jobs.json`
- `~/.openclaw/logs/`
- `~/.openclaw/agents/*/sessions/sessions.json`
- `~/.openclaw/workspace*`
- `http://127.0.0.1:18792/`
- `data/openclaw.sqlite`
- `logs/system.jsonl`

## Control Status

### Native

- gateway restart
- doctor
- cron run-now
- cron enable/disable
- approval policy snapshot / replace hooks
- gateway probe inspection

### Semi-native

- ping main agent
- main heartbeat run-now
- main heartbeat enable/disable
- heartbeat last-event inspection
- runtime health monitor run-now
- system presence inspection

### Overlay

- non-main agent ping
- agent pause
- task rerun / kill / assign / status move
- approval decisions
- incident acknowledge / owner / notes / lifecycle transitions / resolve
- pause system
- read-only / safe mode toggles

## Key Routes

- `/system`
- `/source-truth`
- `/recovery`
- `/actions`
- `/agents`
- `/tasks`
- `/scheduler`
- `/logs`
- `/incidents`

## Phase 7 Deliverables

- Git initialized in-place with a clean baseline tag: `phase-6-baseline`
- Practical versioning/rollback docs added:
  - `docs/versioning.md`
  - `docs/rollback-guide.md`
  - `docs/phase-log.md`
- Incident workflow now supports:
  - acknowledge without resolving
  - owner assignment / reassignment
  - structured persistent notes
  - lifecycle transitions: `open`, `acknowledged`, `investigating`, `mitigated`, `resolved`
  - compact incident timeline composed from workflow events, logs, action history, and recovery attempts
  - richer incident export metadata
- Performance refinements now include:
  - file-level log parsing reuse keyed by file mtime/size
  - cached incident workflow indexing reused by `/incidents` and incident export
  - incident-scoped refresh through `/api/refresh`
  - connector performance diagnostics via `getPerformanceDiagnostics()`

## Known Limitations

- Non-main agent ping is still overlay-only.
- Task rerun/kill are still overlay-only and do not map to a verified native task lifecycle command.
- Approval decisioning is still dashboard-managed even though native approval policy inspection is available.
- `system` remains a composite operational view over native and overlay sources.
- Cold `/source-truth` refresh and native CLI discovery are still the heaviest refresh paths.

## Handoff Convention

- After each completed phase, add a new handoff file at `docs/handoff-phaseX.md`.
- Keep `docs/current-status.md` updated to point to the latest handoff file and acceptance snapshot.
- Keep git baselines aligned with documented phases in `docs/versioning.md` and `docs/phase-log.md`.

## Last Verified

- `npm run lint`
- `npm run build`
- `npm run verify:smoke`
