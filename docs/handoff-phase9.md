# OpenClaw Ops Console Handoff

## Version

- `0.9.0-beta`
- Phase 9 complete

## Phase 9 Scope

Phase 9 focused on:

- native control second deepening
- operator ergonomics
- source-truth heavy path optimization

The existing routes, layout, connector layer, cache layer, i18n layer, Source Truth, Recovery, Action History, Incident Packaging, and export routes were preserved and upgraded in place.

## What Changed

### Native control second deepening

- Re-inspected the installed local OpenClaw CLI and runtime surfaces for:
  - agent management and direct-turn wake paths
  - approval snapshot / allowlist / policy replacement hooks
  - scheduler add / remove / edit / run-history
  - task lifecycle coverage
- Expanded the control capability registry so rows now consistently carry:
  - `controlMode`
  - `evidence`
  - `verifiedAt`
  - `limitation`
  - `safeToExposeInDashboard`
- Preserved honest overlay classification where stronger native support could not be verified:
  - isolated agent pause/resume remains overlay-only
  - approval queue approve/reject remains overlay-only
  - task rerun/kill remain overlay-only
- Safely exposed stronger native scheduler surfaces already verified locally:
  - scheduler create
  - scheduler remove
  - cron run-history read path

### Operator ergonomics

- Added quick triage presets and shortcut links on:
  - `/incidents`
  - `/actions`
- Added lightweight saved-filter persistence for incidents and actions through:
  - `/api/preferences/filters`
- Added a compact capability panel to `/source-truth` with:
  - native / semi-native / overlay / blocked counts
  - concise blocked reasons
  - capability export links
- Improved incident daily-use workflow with:
  - copy short/full handoff summary
  - export single-incident package in markdown / JSON
  - open related logs
  - open related actions
  - open related recovery

### Source-truth heavy path optimization

- Added a cached source-truth bundle that reuses:
  - source-truth registry snapshot
  - endpoint probe snapshot
  - native discovery snapshot
  - control capability bundle
- Added a dedicated cached capability bundle reused by:
  - `/source-truth`
  - capability export
  - incident package / handoff control summaries
- Reduced duplicate work in diagnostics by reading cache metadata directly instead of rebuilding operational snapshots only to display freshness information.

### Docs and verification

- Updated:
  - `README.md`
  - `docs/current-status.md`
  - `docs/performance-notes.md`
  - `docs/phase-log.md`
  - `docs/versioning.md`
  - `docs/rollback-guide.md`
- Smoke verification now self-starts a local production server when needed and additionally covers:
  - capability export
  - compact capability rendering
  - incident/action preset rendering
  - saved-filter persistence

## Key Files

- `lib/openclaw/connector.ts`
- `lib/types/openclaw.ts`
- `app/(dashboard)/source-truth/page.tsx`
- `app/(dashboard)/incidents/page.tsx`
- `app/(dashboard)/actions/page.tsx`
- `app/(dashboard)/scheduler/page.tsx`
- `components/source-truth/capability-compact-panel.tsx`
- `components/incidents/incident-workflow-panel.tsx`
- `components/incidents/copy-handoff-button.tsx`
- `components/shared/filter-persistence-beacon.tsx`
- `app/api/preferences/filters/route.ts`
- `app/api/reports/capabilities/export/route.ts`
- `scripts/smoke.mjs`

## Verification

- `npm run lint`
- `npm run build`
- `npm run verify:smoke`

Phase 9 smoke additionally covers:

- capability export in markdown and JSON
- compact capability rendering on `/source-truth`
- incident/action preset route rendering
- saved-filter persistence for incidents and actions

## Non-blocking Limitations

- Non-main agent pause is still overlay-only because no verified isolated native pause/resume surface was found.
- Approval queue decisions remain dashboard-managed because only policy-level approval hooks were verified locally.
- Task rerun/kill still do not map to a verified native task lifecycle command.
- Scheduler edit is discoverable natively but is not yet exposed through a dashboard mutation form.
- Cold `/source-truth` refresh remains the heaviest path because runtime probes still depend on real CLI latency.
