# Release Checklist

## Baseline

- Current version: `0.14.0-beta`
- Locked beta baseline marker: `phase-14-beta-baseline`
- Latest handoff: `docs/handoff-phase14.md`
- Prior anchors kept for rollback context:
  - `phase-6-baseline`
  - `v0.7.0-beta`

## Beta Readiness Checklist

- [x] `npm run lint` passes
- [x] `npm run build` passes
- [x] `npm run verify:smoke` passes
- [x] Critical routes render:
  - `/system`
  - `/source-truth`
  - `/actions`
  - `/incidents`
  - `/office`
- [x] Office coordination render, inspect flow, and bilingual copy still work
- [x] Incidents, actions, and source-truth render without regressing Phase 13 behavior
- [x] Export routes work:
  - ops summary
  - incidents
  - incident package
  - recovery
  - actions
  - capability export
  - support bundle
- [x] Language switching still works for English and Traditional Chinese
- [x] Sidebar/navigation stability remains intact
- [x] Known limitations are documented in README, current status, baseline summary, and support bundle

## Release Notes Scope

- Lock the current console as a stable beta baseline.
- Keep the existing connector, cache, i18n, source-truth, recovery, actions, incident packaging, and Office architecture intact.
- Productize support/debug handoff through a readable support bundle export.
- Document backup, restore, and failure recovery so future security and maintenance work starts from a stable base.

## Before The Next Phase

1. Update `package.json` version when a new baseline is intentionally cut.
2. Add the next `docs/handoff-phaseX.md`.
3. Update `docs/current-status.md`, `docs/phase-log.md`, and `docs/versioning.md`.
4. Re-run `npm run lint`, `npm run build`, and `npm run verify:smoke`.
5. Re-export `/api/reports/support-bundle/export?format=md` and confirm the bundle still reflects reality.
