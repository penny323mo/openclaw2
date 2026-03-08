# Current Status

## Version

- `0.1.0`
- Current state: Phase 6 complete
- Latest handoff: `docs/handoff-phase6.md`

## Completed Phases

- Phase 1: dashboard foundation
- Phase 2: local SQLite operational flows
- Phase 3: source truth, bilingual UI, basic enforcement, audit, real local data
- Phase 4: native control classification, recovery center, field-level truth, hardened action history
- Phase 5: snapshot/cache layer, background refresh, report export, deeper native control discovery
- Phase 6: observability polish, refresh rails, deeper native evidence, and bilingual report productization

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
- incident resolve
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

## Known Limitations

- Non-main agent ping is still overlay-only.
- Task rerun/kill are still overlay-only.
- Approval actions are dashboard-managed.
- Task rerun/kill still lack native task lifecycle mapping.
- Approval decisioning is still dashboard-managed even though native approval policy inspection is available.
- `system` is still a composite view over native and overlay sources.

## Handoff Convention

- After each completed phase, add a new handoff file at `docs/handoff-phaseX.md`.
- Keep `docs/current-status.md` updated to point to the latest handoff file and acceptance snapshot.

## Phase 6 Deliverables

- Heavy operational pages now show clearer freshness rails with:
  - last updated
  - snapshot age
  - last successful refresh
  - live / cached / stale-while-revalidate / fallback
  - cache hit/miss and cache origin
  - stale warnings and expandable cache diagnostics
- Manual refresh is available for:
  - `/system`
  - `/source-truth`
  - `/recovery`
  - `/actions`
  - `/logs`
  - `/scheduler`
- Refresh remains a safe read path and is allowed in read-only mode.
- Native discovery now records richer evidence from:
  - `openclaw gateway probe --json`
  - `openclaw system heartbeat last --json`
  - `openclaw approvals set --help`
  - `openclaw cron edit --help`
- Capability reporting now exposes clearer explanations, evidence, and verification timestamps.
- Incident, recovery, action-history, and ops-summary exports support localized markdown/json output.
- SSE live events now emit an immediate connection event before slower snapshot work completes.

## Last Verified

- `npm run lint`
- `npm run build`
- `npm run verify:smoke`
