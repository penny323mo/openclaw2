# OpenClaw Ops Console Handoff

## Version

- `0.9.0-beta`
- Phase 10 complete

## Phase 10 Scope

Phase 10 focused on upgrading the existing `/office` route in place into a lightweight office prototype for presence visualization, quick inspection, and safe action entry.

The existing routes, layout, connector layer, cache layer, i18n layer, Source Truth, Recovery, Action History, Incident Packaging, and export routes were preserved.

## What Changed

### Office prototype

- Upgraded `/office` to render a real connector-backed office snapshot instead of a decorative placeholder view.
- Kept the office lightweight and maintainable by using CSS/grid zones rather than canvas or game mechanics.
- Rendered all core agents:
  - `main`
  - `coder`
  - `designer`
  - `reviewer`
  - `sprinter`

### Presence and zone derivation

- Added connector-side office helpers so office-state derivation stays centralized:
  - `getOfficeSnapshot()`
  - `getAgentPresence()`
  - `getAgentOfficeState()`
  - `getOfficeZones()`
  - `refreshOfficeSnapshot()`
- Presence state is derived from real current signals:
  - agent runtime status
  - recent task status
  - recent incident status
  - recent action history
  - recent log/session activity
- Zone placement is derived from role and operational state:
  - `main` defaults to `Control Desk`
  - `reviewer` defaults to `Review Desk`
  - `sprinter` defaults to `Sprint Desk`
  - build-oriented agents default to `Build Desk`
  - warning states move to `Incident / Recovery Zone`
  - idle/offline states move to `Idle / Offline Zone`

### Quick inspection and office actions

- Clicking an agent tile opens a quick inspection panel with:
  - agent identity and role
  - last active timestamp
  - recent task summary
  - recent incident summary
  - recent action summary
  - source / freshness / confidence details
- Added quick links from the office panel to:
  - agent page
  - related logs
  - related incidents
  - related actions
- Added safe office-level and agent-level actions using existing supported controls:
  - refresh office
  - open incidents
  - open actions
  - open recovery
  - ping main
  - agent ping
  - copy handoff summary when a relevant incident exists

### Truthfulness and bilingual support

- Added explicit office truth/freshness messaging:
  - source label
  - freshness label
  - confidence label
  - derived-state disclaimer
- Extended Office-specific terminology in both `English` and `繁體中文`.
- Fixed immediate language switching so server-rendered Office content refreshes in the selected locale.
- Fixed hydration mismatch around dynamic Office freshness/time labels.

## Docs and verification

- Updated:
  - `README.md`
  - `docs/current-status.md`
  - `docs/phase-log.md`
  - `docs/handoff-phase10.md`
- Verified:
  - `npm run lint`
  - `npm run build`
  - `npm run verify:smoke`
- Browser-verified:
  - `/office` renders real agent-based office state
  - clicking an agent opens useful quick inspection UI
  - office quick links navigate correctly
  - Office translations switch correctly between English and Traditional Chinese
  - hydration console error on `/office` is gone

## Key Files

- `app/(dashboard)/office/page.tsx`
- `components/office/office-console.tsx`
- `components/shared/snapshot-status-rail.tsx`
- `components/i18n/language-provider.tsx`
- `lib/openclaw/connector.ts`
- `lib/types/openclaw.ts`
- `lib/i18n/en.ts`
- `lib/i18n/zh-Hant.ts`
- `lib/i18n/labels.ts`
- `scripts/smoke.mjs`
- `README.md`
- `docs/current-status.md`
- `docs/phase-log.md`
- `docs/handoff-phase10.md`

## Non-blocking Limitations

- Office state remains a truthful derived snapshot over recent operational data, not a fully live simulation.
- Main-agent ping can still take longer than simple overlay actions because it uses the verified semi-native path.
