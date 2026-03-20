# OpenClaw Ops Console Handoff

## Version

- `0.15.0-beta`
- Phase 15 complete
- Documented baseline marker: `phase-15-beta-baseline`

## Phase 15 Scope

Phase 15 keeps the existing connector-driven dashboard architecture intact and focuses on product entrypoint and information density. `/office` becomes the primary home screen, a persisted `Lite` / `Dev` display mode is added, and Office is rebalanced for faster daily-use scanning without removing real data, existing routes, recovery/action/incident/source-truth flows, or bilingual support.

## What Changed

### Office as home

- `/` now redirects to `/office`
- sidebar navigation now surfaces `/office` first and marks it as the home entry
- direct access to `/system`, `/incidents`, `/actions`, `/source-truth`, `/recovery`, and the rest of the dashboard remains unchanged

### Lite / Dev mode

- Added a shared dashboard display-mode provider with persisted cookie + `localStorage` state
- Added visible `Lite` / `Dev` toggles:
  - in the global top bar for non-Office routes
  - in the Office control bar for the Office home screen
- mode survives navigation and reload without introducing hydration mismatch

### Office rebalance

- Lite Office now behaves like the daily command-center home:
  - scene-first map remains central
  - top controls are reduced
  - summary rail highlights key status and urgent agents to inspect first
  - inspect rail trims back to essentials and safe actions
  - footer/source disclosure is lighter
- Dev Office keeps richer operational disclosure:
  - fuller inspect sections
  - source / freshness / confidence context
  - more related links and operational cues
- both modes still use:
  - real connector-backed Office snapshots
  - real status derivation
  - existing safe action endpoints
  - bilingual labels

### Low-risk lighter density outside Office

- `SnapshotStatusRail` now keeps cache-diagnostic disclosure in Dev mode
- selected heavier pages trim secondary detail in Lite while preserving route behavior and real data:
  - `/system`
  - `/actions`
  - `/incidents`
  - `/source-truth`

## Verification

- Passed:
  - `npm run lint`
  - `npm run build`
  - `SMOKE_BASE_URL=http://127.0.0.1:3400 npm run verify:smoke`
- Verified behavior:
  - `/` lands on `/office`
  - Office `Lite` / `Dev` toggle renders and persists
  - Lite is visibly simpler than Dev on `/office`
  - Office still renders real connector-backed data in both modes
  - bilingual Office copy renders in both locales
  - sidebar remains stable and scrollable

## Key Files

- `app/page.tsx`
- `app/(dashboard)/layout.tsx`
- `app/(dashboard)/system/page.tsx`
- `app/(dashboard)/actions/page.tsx`
- `app/(dashboard)/incidents/page.tsx`
- `app/(dashboard)/source-truth/page.tsx`
- `components/dashboard/topbar.tsx`
- `components/dashboard/sidebar.tsx`
- `components/dashboard/display-mode-provider.tsx`
- `components/dashboard/display-mode-toggle.tsx`
- `components/office/office-console.tsx`
- `components/shared/snapshot-status-rail.tsx`
- `lib/dashboard/display-mode.ts`
- `lib/dashboard/display-mode-server.ts`
- `lib/i18n/en.ts`
- `lib/i18n/zh-Hant.ts`
- `scripts/smoke.mjs`
- `README.md`
- `docs/current-status.md`
- `docs/handoff-phase15.md`

## Non-blocking Limitations

- Office remains a truthful derived operational snapshot rather than a live simulation.
- Lite reductions on non-Office pages are intentionally conservative; Office remains the primary Phase 15 focus.
- Smoke verification against an explicit external `SMOKE_BASE_URL` may need a warm target if the first health request hits a cold local server.
