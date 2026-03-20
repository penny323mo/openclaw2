# OpenClaw Ops Console Handoff

## Version

- `0.8.0-beta`
- Phase 8 complete

## Phase 8 Scope

Phase 8 focused on:

- native control deepening
- incident packaging and handoff
- performance second pass

The existing routes, layout, connector layer, cache layer, i18n layer, Source Truth, Recovery, Action History, and export structure were preserved and upgraded in place.

## What Changed

### Native control deepening

- Split native discovery into static and runtime snapshots so unchanged CLI/help probing can be reused across cold heavy views.
- Deepened real local probing against the installed `openclaw` CLI (`2026.3.3`) and runtime:
  - `openclaw agent --help`
  - `openclaw agents list --json`
  - `openclaw approvals get --json`
  - `openclaw approvals allowlist --help`
  - `openclaw approvals set --help`
  - `openclaw cron add --help`
  - `openclaw cron edit --help`
  - `openclaw cron rm --help`
  - `openclaw cron status --json`
  - `openclaw cron list --json --all`
  - `openclaw system presence --json`
  - `openclaw system heartbeat last --json`
  - `openclaw gateway status --json`
  - `openclaw gateway probe --json`
- Upgraded non-main configured agent ping from overlay-only to a semi-native direct-turn wake path.
- Kept task rerun/kill as overlay-only and documented the negative finding that no native `openclaw task` lifecycle surface was verified locally.
- Kept approval decisions as overlay-only and documented the negative finding that the CLI exposes approval policy hooks, but no per-request approve/reject queue command.
- Extended the capability matrix with `limitation`, `verifiedAt`, and richer evidence-backed rows including scheduler add/remove and approval policy replace surfaces.

### Incident packaging and handoff

- Added active-incident and single-incident package export routes:
  - `/api/reports/incidents/package`
  - `/api/reports/incidents/[id]/package`
- Added handoff summary route:
  - `/api/incidents/[id]/handoff`
- Incident packages now include:
  - incident metadata
  - notes
  - timeline
  - related task / agent
  - recent linked logs
  - linked actions
  - linked recovery attempts
  - source-truth summary
  - freshness summary
  - control mode notes
  - recommended next steps
  - unresolved questions / gaps
- Incident page now supports:
  - triage filters for scope, status, severity, owner, and acknowledgement state
  - active/resolved summary counts
  - copy handoff summary
  - package export shortcuts
  - related logs / actions / recovery shortcuts

### Performance second pass

- Native discovery now reuses separate static and runtime caches.
- Incident package and handoff generation now reuse connector-side cached bundles.
- Large log parsing now tail-reads only the retained recent bytes for oversized files before line parsing.
- Scheduler refresh no longer forces native discovery to rerun on every refresh request.
- `getPerformanceDiagnostics()` and `docs/performance-notes.md` were updated to reflect the new Phase 8 optimization set.

## Key Files

- `lib/openclaw/connector.ts`
- `lib/parsers/logs.ts`
- `lib/types/openclaw.ts`
- `app/(dashboard)/incidents/page.tsx`
- `components/incidents/incident-workflow-panel.tsx`
- `components/incidents/copy-handoff-button.tsx`
- `app/(dashboard)/source-truth/page.tsx`
- `app/api/incidents/[id]/handoff/route.ts`
- `app/api/reports/incidents/package/route.ts`
- `app/api/reports/incidents/[id]/package/route.ts`
- `scripts/smoke.mjs`
- `README.md`
- `docs/current-status.md`
- `docs/performance-notes.md`

## Verification

- `npm run lint`
- `npm run build`
- `npm run verify:smoke`

Phase 8 smoke additionally covers:

- incident package export in markdown and JSON
- localized handoff summary generation
- native-discovery refresh scope
- incident filter route rendering

## Non-blocking Limitations

- Non-main agent pause is still overlay-only.
- Task rerun/kill still do not map to a verified native task lifecycle command.
- Approval queue decisions still remain dashboard-managed.
- Scheduler create/remove are discoverable natively but not yet wired to destructive dashboard controls.
- Cold `/source-truth` refresh is still the heaviest multi-snapshot page even after the discovery split.
