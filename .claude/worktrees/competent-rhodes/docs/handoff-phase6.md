# OpenClaw Ops Console Handoff

## Version

- `0.1.0`
- Phase 6 complete

## Phase 6 Scope

Phase 6 focused on:

- observability polish
- deeper native mapping evidence
- report / incident productization

The existing routes, connector layer, cache layer, i18n layer, and dashboard structure were preserved.

## What Changed

### Observability polish

- Heavy operational pages now use stronger snapshot rails on:
  - `/system`
  - `/source-truth`
  - `/recovery`
  - `/actions`
  - `/logs`
  - `/scheduler`
- Rails now expose:
  - snapshot state
  - cache hit/miss
  - cache origin
  - last updated
  - snapshot age
  - last successful refresh
  - stale threshold
  - stale-at / expires-at
  - background refresh state
- `Refresh now` goes through `/api/refresh` and remains allowed in read-only mode because it is a safe read path.
- Source Truth now includes a clearer cache diagnostics panel with per-snapshot cache metadata.

### Deeper native mapping

- Native discovery was extended with verified local CLI evidence for:
  - `openclaw gateway probe --json`
  - `openclaw system heartbeat last --json`
  - `openclaw approvals set --help`
  - `openclaw cron edit --help`
- Control capability reporting now includes:
  - stronger evidence trails
  - last verified timestamps
  - an explicit overlay explanation for approval decisions
- No fake native upgrades were introduced.
- Overlay-only limits remain explicit for:
  - non-main agent ping
  - task rerun / kill
  - approval request decisions
  - pause system

### Report productization

- Existing export routes were upgraded for readability and bilingual support:
  - `/api/reports/incidents/export`
  - `/api/reports/recovery/export`
  - `/api/reports/actions/export`
  - `/api/reports/ops-summary/export`
- Markdown exports now include stronger localized structure for:
  - freshness summary
  - control modes
  - action statuses
  - incident status / severity
  - source-truth summaries
  - stale warnings
- JSON export behavior remains intact.

### SSE reliability

- `/api/events` now emits an immediate connection event before slower live-event snapshot work completes.
- This prevents smoke checks and lightweight consumers from stalling during cold refresh cycles.

## Key Files

- `components/shared/action-button.tsx`
- `components/shared/snapshot-status-rail.tsx`
- `app/(dashboard)/source-truth/page.tsx`
- `app/api/events/route.ts`
- `lib/openclaw/connector.ts`
- `lib/i18n/en.ts`
- `lib/i18n/zh-Hant.ts`
- `scripts/smoke.mjs`

## Verification

- `npm run lint`
- `npm run build`
- `npm run verify:smoke`

Additional direct checks run during Phase 6:

- localized markdown export responses for `ops-summary`, `incidents`, and `actions`
- manual refresh POST checks for:
  - `system`
  - `source-truth`
  - `recovery`
  - `actions`
  - `logs`
  - `scheduler`

## Non-blocking limitations

- `system` remains a composite operational view, not a single native payload.
- Approval queue decisions are still dashboard-managed even though native policy inspection/edit hooks exist.
- Task lifecycle controls still do not map to a verified native replay/kill command for reconstructed dashboard task ids.
