# OpenClaw Ops Console Handoff

## Version

- `0.10.0-beta`
- Phase 12 complete

## Phase 12 Scope

Phase 12 upgraded `/office` in place from the calmer Phase 11 presence-first control-room view into a pixel-style office prototype while preserving the existing connector, cache, i18n, Source Truth, Recovery, Action History, incident packaging, and real-data derivation model.

## What Changed

### Pixel office scene

- Reworked the main Office surface into a pixel-style operational floor plan rather than bordered presence boxes.
- Kept the existing Office route and data model, but restyled the scene with lightweight DOM/CSS composition instead of heavy canvas or game systems.
- Added visually distinct scene zones that read like real places:
  - `Control Desk`
  - `Build Desk`
  - `Review Desk`
  - `Sprint Desk`
  - `Incident / Recovery Zone`
  - `Idle / Offline Zone`
- Each zone now includes floor tiles, desk shapes, signboards, and subtle status decoration so the office reads as a single scene rather than a stack of cards.

### Agent pixel avatars

- Added visible pixel bot avatars for all core agents:
  - `main`
  - `coder`
  - `designer`
  - `reviewer`
  - `sprinter`
- Avatars remain derived from the real Office snapshot and are not static decorative art.
- Role differentiation is conveyed by:
  - color palette
  - silhouette accents
  - status marker
  - label treatment
- Status remains mapped from real derived Office state:
  - `Working`
  - `Idle`
  - `Waiting`
  - `Warning`
  - `Offline`

### Real-data zone mapping retained

- Preserved connector-driven office derivation and did not replace it with fake placement.
- The current mapping remains:
  - warning agents -> `Incident / Recovery Zone`
  - idle or offline agents -> `Idle / Offline Zone`
  - `main` -> `Control Desk`
  - `reviewer` -> `Review Desk`
  - `sprinter` -> `Sprint Desk`
  - remaining build-oriented agents -> `Build Desk`
- Office truth metadata remains connector-backed and continues to describe the view as a derived operational snapshot.

### Inspect and actions preserved

- Preserved Office quick inspect as a useful side panel instead of pushing detail back onto every avatar.
- Clicking an avatar still opens useful inspection content:
  - agent name / role
  - last active
  - recent task summary
  - recent incident summary
  - recent action summary
  - source / freshness / confidence
  - quick links to agents, logs, incidents, and actions
  - safe quick actions for ping, recovery, and handoff copy
- Kept Office-level actions:
  - `Refresh Office`
  - `Open Incidents`
  - `Open Actions`
  - `Open Recovery`
  - `Ping Main Agent`
- Added a low-risk `className` escape hatch to `ActionButton` so Office-specific actions could be styled to match the pixel scene without changing action behavior elsewhere.

### Bilingual support

- Updated Office copy so the new pixel office flow remains clean in both `English` and `繁體中文`.
- Updated Office description and quick-inspect prompt to match avatar-driven interaction.
- Added translated `Zone / 區域` labeling inside the inspect summary.

## Docs and verification

- Updated:
  - `README.md`
  - `docs/current-status.md`
  - `docs/handoff-phase12.md`
- Verified:
  - `npm run lint`
  - `npm run build`
  - `npm run verify:smoke`
- Browser-verified in production mode:
  - `/office` renders a visible pixel-style office scene
  - all five core agent avatars are present
  - clicking an avatar opens the quick inspect panel
  - Traditional Chinese Office labels render correctly
  - `/system`, `/incidents`, `/actions`, and `/source-truth` still render after the Office upgrade

## Key Files

- `app/(dashboard)/office/page.tsx`
- `components/office/office-console.tsx`
- `components/shared/action-button.tsx`
- `lib/i18n/en.ts`
- `lib/i18n/zh-Hant.ts`
- `README.md`
- `docs/current-status.md`
- `docs/handoff-phase12.md`

## Non-blocking Limitations

- Office presence remains a truthful derived snapshot, not a live simulation.
- The pixel office scene is static composition only; there is no walking animation or pathfinding.
- Overlay-only controls remain overlay-only where stronger native OpenClaw surfaces still do not exist.
