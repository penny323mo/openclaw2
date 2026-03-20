# OpenClaw Ops Console Handoff

## Version

- `0.10.0-beta`
- Phase 13 complete

## Phase 13 Scope

Phase 13 upgraded `/office` in place from the Phase 12 pixel presence/inspect surface into a practical coordination layer and daily-use operational entrypoint while preserving the existing connector, cache, i18n, source-truth, recovery, actions, incident packaging, and real-data derivation model.

## What Changed

### Office coordination layer

- Added a coordination-first Office panel without rebuilding the route or replacing the pixel scene.
- Added lightweight Office presets:
  - `All`
  - `Active`
  - `Working`
  - `Warning`
  - `Recovery`
  - `Idle / Offline`
- Added compact Office summary counts for:
  - connected agents
  - active agents
  - warning agents
  - recovery agents
  - unresolved incidents
- Added practical Office-level launches and safe existing controls:
  - `Refresh Office`
  - `Ping Main Agent`
  - per-agent ping actions inside coordination groups
  - `Open Unresolved Incidents`
  - `Open Recovery For Affected Agents`
  - `Open Incident-Related Agents`
- Group shortcuts remain honest:
  - no unsupported bulk native control was invented
  - per-agent safe actions remain individually labeled and executed
  - control mode remains visible where relevant

### Refined presence semantics

- Extended Office status vocabulary to:
  - `Working`
  - `Waiting`
  - `Warning`
  - `Recovery`
  - `Idle`
  - `Offline`
- Added consistent status cues across:
  - badges
  - dots/markers
  - legend text
  - inspect summaries
- `Recovery` is still real derived data, not choreography:
  - it only appears when warning conditions exist and recent recovery-oriented action history is present
  - otherwise affected agents remain in `Warning`
- Updated connector Office metadata to disclose that recovery derivation depends on recent recovery-oriented actions against warning conditions.

### Better Office entry and inspect flow

- Reworked the top Office area into:
  - summary/truth rail
  - status legend
  - coordination groups for active, working, warning, and recovery agents
- Kept the pixel office scene and quick inspect, but made the side panel more useful for handoff and triage:
  - affected agents now prioritize recovery, incidents, logs, and handoff copy
  - working agents now prioritize current task, actions, and logs
  - other agents keep agent page, logs, and linked task close at hand
- Reduced panel clutter by merging quick-entry actions into a single coordination-priority card instead of spreading them across multiple loosely related cards.

### Bilingual support

- Extended Office coordination copy and refined status semantics in both `English` and `繁體中文`.
- Added translations for:
  - `Recovery`
  - `Active Agents`
  - `Warning Agents`
  - `Show Working`
  - `Show Warnings`
  - `Related Logs`
  - `Related Incidents`
  - `Related Actions`
  - `Open Recovery`
  - `Coordination`
  - `Agent Status`
  - `Office Summary`
  - `Unresolved Incidents`
  - `Snapshot Stale`

## Verification

- Passed:
  - `npm run lint`
  - `npm run build`
  - `npm run verify:smoke`
- Production-browser verified:
  - `/office` renders summary, coordination presets, and coordination groups over the existing pixel scene
  - `/office` filter presets narrow the visible scene without breaking quick inspect
  - clicking an avatar still opens the quick inspect panel
  - affected-agent inspect prioritizes recovery/incidents/logs/handoff
  - Traditional Chinese Office coordination copy renders correctly
  - `/system`, `/incidents`, and `/actions` still render after the Office upgrade
- Verified safe Office action endpoints directly:
  - `POST /api/refresh` with `{ "scope": "office" }`
  - `POST /api/control/ping-main-agent`

## Key Files

- `app/(dashboard)/office/page.tsx`
- `components/office/office-console.tsx`
- `lib/openclaw/connector.ts`
- `lib/types/openclaw.ts`
- `lib/i18n/en.ts`
- `lib/i18n/zh-Hant.ts`
- `scripts/smoke.mjs`
- `README.md`
- `docs/current-status.md`
- `docs/handoff-phase13.md`

## Non-blocking Limitations

- Office remains a truthful derived operational snapshot, not a live simulation.
- `Recovery` is intentionally conservative and only appears when recent recovery-oriented action exists alongside warning conditions.
- Group coordination shortcuts still rely on existing per-agent controls; no unsupported native bulk action surface was invented.
