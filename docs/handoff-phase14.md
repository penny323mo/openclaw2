# OpenClaw Ops Console Handoff

## Version

- `0.14.0-beta`
- Phase 14 complete
- Locked beta baseline marker: `phase-14-beta-baseline`

## Phase 14 Scope

Phase 14 locks the current OpenClaw Ops Console into a stable beta baseline, adds a support/debug handoff bundle, and documents backup / restore / recovery procedures without rebuilding the project or changing the established connector, cache, i18n, source-truth, recovery, actions, incident packaging, or Office architecture.

## What Changed

### Beta baseline lock

- Defined the current locked baseline as:
  - version `0.14.0-beta`
  - documented marker `phase-14-beta-baseline`
- Added and aligned:
  - `docs/release-checklist.md`
  - `docs/baseline-summary.md`
  - README versioning/current-status references
- Added a practical beta-readiness checklist covering build, smoke, critical routes, Office, exports, language switching, navigation stability, and documented limitations.

### Support bundle export

- Added `/api/reports/support-bundle/export?format=md`
- Added `/api/reports/support-bundle/export?format=json`
- Support bundle content now includes:
  - current version / baseline marker / prior baseline relation
  - git describe / head / branch / dirty state when available
  - sanitized environment and file-presence summary
  - system health summary
  - source-truth summary
  - native / semi-native / overlay control summary
  - active incidents
  - recent actions
  - recent recovery attempts
  - cache/freshness summary
  - endpoint probe summary
  - relevant paths/routes
  - known limitations
  - lightweight performance diagnostics

### Release readiness and recovery docs

- Added:
  - `docs/backup-guide.md`
  - `docs/restore-guide.md`
  - `docs/support-runbook.md`
- Updated:
  - `README.md`
  - `docs/current-status.md`
  - `docs/phase-log.md`
  - `docs/versioning.md`
- Kept docs focused on actual repo/runtime commands rather than aspirational workflow text.

### Lightweight productization

- Added a subtle `Export Support Bundle` action on `/system`.
- Added a quiet baseline/version panel on `/system` showing:
  - version
  - baseline marker
  - last verified build
  - limitation count

### Bilingual support

- Extended English and Traditional Chinese labels for:
  - Beta Baseline
  - Release Checklist
  - Baseline Summary
  - Support Bundle
  - Support Summary
  - Backup Guide
  - Restore Guide
  - Recovery Runbook
  - Stable
  - Beta
  - Known Limitations
  - Current Version
  - Last Verified Build
  - Export Support Bundle

## Verification

- Passed:
  - `npm run lint`
  - `npm run build`
  - `npm run verify:smoke`
- Export verification additionally confirmed:
  - support bundle markdown export succeeds
  - support bundle JSON export succeeds
  - support bundle includes baseline marker, environment summary, and known limitations
- Route verification additionally confirmed:
  - `/system`
  - `/source-truth`
  - `/actions`
  - `/incidents`
  - `/office`

## Key Files

- `app/api/reports/support-bundle/export/route.ts`
- `app/(dashboard)/system/page.tsx`
- `lib/openclaw/connector.ts`
- `lib/types/openclaw.ts`
- `lib/i18n/en.ts`
- `lib/i18n/zh-Hant.ts`
- `scripts/smoke.mjs`
- `README.md`
- `docs/current-status.md`
- `docs/release-checklist.md`
- `docs/baseline-summary.md`
- `docs/backup-guide.md`
- `docs/restore-guide.md`
- `docs/support-runbook.md`
- `docs/handoff-phase14.md`

## Non-blocking Limitations

- Agent pause remains overlay-only.
- Task rerun / kill remain overlay-only.
- Approval decisions remain overlay-managed.
- Scheduler edit remains CLI-discoverable but not productized in the dashboard.
- Office remains a derived operational snapshot rather than a live simulation.
