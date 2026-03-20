# Current Status

## Version

- `0.15.0-beta`
- Current state: Phase 15 Office home and Lite / Dev dual mode verified
- Current documented baseline marker: `phase-15-beta-baseline`
- Latest handoff: `docs/handoff-phase15.md`
- Prior git rollback anchors still available:
  - `phase-14-beta-baseline`
  - `phase-6-baseline`
  - `v0.7.0-beta`

## Completed Phases

- Phase 1: dashboard foundation
- Phase 2: local SQLite operational flows
- Phase 3: source truth, bilingual UI, basic enforcement, audit, real local data
- Phase 4: native control classification, recovery center, field-level truth, hardened action history
- Phase 5: snapshot/cache layer, background refresh, report export, deeper native control discovery
- Phase 6: observability polish, refresh rails, deeper native evidence, bilingual report productization
- Phase 7: git/versioning discipline, incident workflow productization, heavier-data performance refinement
- Phase 8: native control deepening, incident packaging/handoff, performance second pass
- Phase 9: native control second deepening, operator ergonomics, source-truth heavy-path optimization
- Phase 10: office prototype, presence visualization, quick inspection, bilingual office hardening
- Phase 11: navigation hardening, UI simplification, office control-room rework
- Phase 11 hotfix: local dev chunk-load recovery verification and Turbopack stale-chunk documentation
- Phase 12: pixel office visual layer, agent avatars, zone scene upgrade, in-place Office polish
- Phase 13: office coordination layer, refined presence semantics, operational filters, daily-use Office entrypoint polish
- Phase 14: beta baseline lock, support bundle export, and release-readiness / recovery documentation
- Phase 15: Office home default landing, persisted Lite / Dev display modes, and lighter daily-use information hierarchy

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
- cron create/remove
- cron run-history inspection
- approval policy snapshot / replace hooks
- gateway probe inspection

### Semi-native

- ping main agent
- ping configured non-main agent (direct-turn wake path)
- main heartbeat run-now
- main heartbeat enable/disable
- heartbeat last-event inspection
- runtime health monitor run-now
- system presence inspection

### Overlay

- agent pause
- task rerun / kill / assign / status move
- approval decisions
- incident acknowledge / owner / notes / lifecycle transitions / resolve
- pause system
- read-only / safe mode toggles

## Phase 15 Deliverables

- Promoted `/office` to the effective home screen:
  - `/` now lands on `/office`
  - sidebar still preserves direct access to every operational route
  - Office now sits at the top of navigation as the primary command-center entry
- Added a shared persisted dashboard display mode:
  - `Lite` for low-noise daily monitoring
  - `Dev` for fuller truth, debug, and operational detail
  - mode persists in cookie + `localStorage` and survives navigation / reload
- Rebalanced Office for home-screen use without rebuilding the product:
  - Lite keeps the scene-first map central, trims top controls, simplifies inspect, and surfaces urgent agents to click first
  - Dev keeps richer inspect detail, fuller truth/freshness/confidence context, and broader action/link disclosure
  - both modes continue using real connector-derived data, existing safe actions, and bilingual labels
- Applied low-risk lighter-density behavior on selected heavy routes:
  - `/system`
  - `/actions`
  - `/incidents`
  - `/source-truth`
  - snapshot cache diagnostics now stay out of Lite unless the user switches to Dev
- Updated docs and smoke coverage for the new Office-home flow and mode-aware rendering

## Locked Beta Baseline

### Stable for daily use

- `/system`
- `/source-truth`
- `/actions`
- `/incidents`
- `/recovery`
- `/scheduler`
- `/logs`
- `/office`
- existing incident packaging, incident handoff, ops summary, action export, recovery export, and capability export flows

### Intentionally beta

- Office remains a truthful derived coordination snapshot rather than a streaming world-state model.
- The current baseline uses a documented release marker instead of adding a new git tag from a dirty working tree.
- Advanced scheduler/task/approval mutation surfaces remain intentionally constrained until stronger verified native controls exist.

### Overlay-only

- agent pause
- task rerun / kill / assign / status move
- approval decisions
- incident acknowledgement / owner / notes / lifecycle transitions / resolve
- pause system
- read-only / safe mode toggles

## Key Routes

- `/system`
- `/source-truth`
- `/recovery`
- `/actions`
- `/agents`
- `/tasks`
- `/approvals`
- `/scheduler`
- `/logs`
- `/incidents`
- `/office`
- `/api/reports/support-bundle/export`

## Known Limitations

- Agent pause remains overlay-only.
- Task rerun and kill remain overlay-only because no verified native task lifecycle command has been discovered.
- Approval decisions remain dashboard-managed even though native approval policy inspection and replacement hooks exist.
- Scheduler edit remains discoverable natively but is not wired to a dashboard mutation form.
- `system` remains a composite operational view over native, semi-native, and overlay sources.
- Cold `/source-truth` refresh remains the heaviest fan-out path because runtime probes still need fresh evidence.
- Office remains a derived operational snapshot, not a live simulation.
- In local `next dev` with Turbopack, stale browser requests for obsolete chunk hashes can still surface as `ChunkLoadError` until `.next` is deleted and the dev server is restarted cleanly.

## Release Readiness Snapshot

- build passes
- smoke passes
- `/` lands on `/office`
- Lite / Dev toggle persists
- critical routes render
- Office works
- incidents/actions/source-truth render
- export routes work, including support bundle export
- language switching works
- sidebar/navigation remain stable
- known limitations are documented

## Handoff Convention

- After each completed phase, add a new handoff file at `docs/handoff-phaseX.md`.
- Keep `docs/current-status.md` updated to point to the latest handoff file and locked baseline state.
- Keep git/versioning notes aligned in `docs/versioning.md` and `docs/phase-log.md`.

## Last Verified

- `npm run lint`
- `npm run build`
- `npm run verify:smoke`
- Production-route verification for `/`, `/office`, `/system`, `/source-truth`, `/actions`, and `/incidents`
- Support bundle export verified in markdown and JSON
