# OpenClaw Ops Console Handoff

## Version

- `0.7.0-beta`
- Phase 7 complete

## Phase 7 Scope

Phase 7 focused on:

- git / versioning / rollback discipline
- incident workflow productization
- performance refinement for heavier local data

The existing routes, connector layer, cache layer, i18n layer, and dashboard structure were preserved.

## What Changed

### Git / rollback discipline

- Initialized git in-place for this repo during Phase 7.
- Added `.gitignore` coverage for local runtime noise:
  - `logs/*.jsonl`
  - `data/openclaw.sqlite*`
  - `data/memory/daily/`
  - `.next/`
- Captured the pre-Phase 7 baseline as tag `phase-6-baseline`.
- Added:
  - `docs/versioning.md`
  - `docs/rollback-guide.md`
  - `docs/phase-log.md`

### Incident workflow productization

- Extended incidents with persisted overlay workflow fields:
  - owner
  - acknowledged time / actor
  - updated time
- Added structured workflow event persistence in SQLite for:
  - acknowledgement
  - owner changes
  - note creation
  - lifecycle changes
- Added incident lifecycle support for:
  - `open`
  - `acknowledged`
  - `investigating`
  - `mitigated`
  - `resolved`
- Added incident page workflow controls for:
  - acknowledge
  - owner update
  - note entry
  - lifecycle update
  - compact timeline review
- Incident export now includes:
  - acknowledgement state
  - owner
  - notes
  - timeline
  - linked actions
  - recovery attempts
  - source-truth summary
  - freshness summary

### Performance refinement

- Added file-level cache reuse in `lib/parsers/logs.ts` keyed by file size and mtime.
- Added cached incident workflow indexing in the connector so `/incidents` and incident export reuse the same derived workflow bundle.
- Added incident-scoped refresh handling in `/api/refresh`.
- Added lightweight connector performance diagnostics via `getPerformanceDiagnostics()`.
- Documented remaining expensive paths in `docs/performance-notes.md`.

## Key Files

- `lib/db/index.ts`
- `lib/types/openclaw.ts`
- `lib/openclaw/connector.ts`
- `lib/parsers/logs.ts`
- `app/(dashboard)/incidents/page.tsx`
- `components/incidents/incident-workflow-panel.tsx`
- `app/api/incidents/[id]/actions/route.ts`
- `scripts/smoke.mjs`
- `README.md`
- `docs/versioning.md`
- `docs/rollback-guide.md`
- `docs/performance-notes.md`

## Verification

- `npm run lint`
- `npm run build`
- `npm run verify:smoke`

Phase 7 smoke covers:

- dashboard route rendering
- incident acknowledgement
- incident owner persistence
- incident note persistence
- incident export workflow metadata
- incident refresh scope
- SSE first-chunk behavior

## Non-blocking Limitations

- Non-main agent ping remains overlay-only.
- Task rerun/kill remain overlay-driven and do not yet map to a verified native lifecycle command.
- Cold source-truth refresh remains the heaviest fan-out path.
