# OpenClaw Ops Console Handoff

## Version

- `0.9.0-beta`
- Phase 11 complete

## Phase 11 Scope

Phase 11 focused on hardening desktop navigation, simplifying high-density operational pages, and reworking `/office` into a calmer presence-first control-room view without replacing the existing connector, cache, i18n, Source Truth, Recovery, Action History, or incident packaging architecture.

## What Changed

### Sidebar and navigation hardening

- Reworked the dashboard shell so the sidebar and live activity rail use stable sticky positioning on desktop.
- Reduced sidebar visual weight while keeping the active route clear.
- Removed the Office desktop blocking overlay path by switching quick inspect to a sticky desktop side panel and keeping the full-screen overlay only for smaller screens.
- Closed the top-bar search results interaction gap that could leave stale result state around after navigation.
- Kept locale switching optimistic on the client while letting the refreshed server locale remain the final source of truth.

### Page simplification

- `/system`
  - reduced first-view action noise
  - kept status KPIs and primary controls visible first
  - moved deeper runtime/truth detail into disclosure
- `/incidents`
  - kept quick triage views and counts visible first
  - moved workflow-heavy notes/timeline/control detail behind per-incident expansion
- `/actions`
  - simplified first-view filters and summary counts
  - made recent action rows easier to scan
  - moved low-priority metadata behind per-entry details
- `/source-truth`
  - kept compact capability view and overview summary first
  - moved heavy module field tables, discovery evidence, and diagnostics into progressive disclosure panels

### Office control-room rework

- Reframed `/office` around presence, zones, and at-a-glance operational state rather than stacked card density.
- Simplified default agent tiles to:
  - name
  - role
  - status
  - last active
  - minimal task/incident cue
- Preserved detailed task, incident, action, source, freshness, and quick-link context in quick inspect.
- Kept zone layout aligned with the existing derived office model:
  - `Control Desk`
  - `Build Desk`
  - `Review Desk`
  - `Sprint Desk`
  - `Incident / Recovery Zone`
  - `Idle / Offline Zone`
- Kept the derived-state disclaimer visible but subtle in both supported locales.

### Bilingual and verification changes

- Added translated labels for new simplified Office copy and shared `View Details` text.
- Updated root metadata generation to follow the active locale instead of staying fixed in English.
- Hardened smoke verification so local port collisions on `127.0.0.1:3000` do not produce false failures.

## Docs and verification

- Updated:
  - `README.md`
  - `docs/current-status.md`
  - `docs/phase-log.md`
  - `docs/handoff-phase11.md`
- Verified:
  - `npm run lint`
  - `npm run build`
  - `npm run verify:smoke`
- Browser-verified:
  - sidebar remains clickable through repeated route changes
  - Office quick inspect opens and does not block desktop sidebar navigation
  - locale switching preserves translated page content while keeping navigation usable
  - Office refresh does not leave the sidebar in a blocked or dimmed interaction state

## Key Files

- `app/layout.tsx`
- `app/(dashboard)/layout.tsx`
- `app/(dashboard)/system/page.tsx`
- `app/(dashboard)/office/page.tsx`
- `app/(dashboard)/incidents/page.tsx`
- `app/(dashboard)/actions/page.tsx`
- `app/(dashboard)/source-truth/page.tsx`
- `components/dashboard/sidebar.tsx`
- `components/dashboard/topbar.tsx`
- `components/dashboard/live-activity-panel.tsx`
- `components/i18n/language-provider.tsx`
- `components/office/office-console.tsx`
- `components/shared/panel.tsx`
- `components/shared/snapshot-status-rail.tsx`
- `lib/i18n/en.ts`
- `lib/i18n/zh-Hant.ts`
- `scripts/smoke.mjs`
- `README.md`
- `docs/current-status.md`
- `docs/phase-log.md`
- `docs/handoff-phase11.md`

## Non-blocking Limitations

- Office presence remains a truthful derived snapshot, not a literal live simulation.
- Task lifecycle actions and approval decisions remain overlay-driven because stronger native surfaces are still not verified.
- `/source-truth` remains the heaviest read path when fresh runtime probes are required.
