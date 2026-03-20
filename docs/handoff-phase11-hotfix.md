# OpenClaw Ops Console Phase 11 Hotfix Handoff

## Version

- `0.9.0-beta`
- Phase 11 hotfix verified on 2026-03-09

## Summary

This hotfix did not require an application source-code patch. The production-blocking local dev crash was caused by a stale client chunk request during `next dev` with Turbopack after prior dashboard/layout work changed the active chunk graph.

The browser was requesting:

- `/_next/static/chunks/a821c168405202a5.js`

That hash no longer belonged to the rebuilt app. After deleting `.next` and restarting the dev server cleanly, the stale chunk request disappeared, the dashboard loaded normally, and the currently emitted dashboard chunks returned `200 OK`.

## Root Cause

- The failure was a stale dev chunk mismatch, not an active runtime bug in the current source tree.
- Evidence:
  - `.next/dev/trace` recorded repeated `ensure-page` attempts for `/_next/static/chunks/a821c168405202a5.js`.
  - After the clean restart, requesting that chunk directly returned `404 Not Found`.
  - Rebuilt dashboard route chunks loaded successfully in browser network logs.
  - High-risk files were audited for invalid client/server boundaries, dynamic imports, import cycles, and early browser-only API access; no code-level failure was found.

## Recovery Procedure

1. Stop any running local Next dev server for this repo.
2. Delete `.next`.
3. Restart with `npm run dev`.
4. Reload the affected dashboard route.
5. If the browser still holds the old chunk graph, do a hard refresh once.

## Files Audited

- `app/(dashboard)/office/page.tsx`
- `components/office/office-console.tsx`
- `components/i18n/language-provider.tsx`
- `components/dashboard/sidebar.tsx`
- `components/dashboard/topbar.tsx`
- `app/(dashboard)/layout.tsx`
- `app/layout.tsx`

## Trigger Surface

- The stale chunk request was part of the dashboard client shell.
- The observed failure surfaced while loading dashboard routes that include the shared dashboard layout and Office/navigation client components.
- Verified healthy after recovery on:
  - `/office`
  - `/system`
  - `/incidents`
  - `/actions`
  - `/source-truth`

## Verification

- Clean dev recovery completed after deleting `.next`.
- Browser verification passed for:
  - initial dashboard load
  - sidebar navigation clicks
  - locale switching
  - `/office`
  - `/system`
  - `/incidents`
  - `/actions`
  - `/source-truth`
- Command verification passed:
  - `npm run lint`
  - `npm run build`
  - `npm run verify:smoke`

## Prevention Note

- When dashboard shell files change and local dev throws `ChunkLoadError` for a hash-like chunk path, treat it first as a stale Turbopack dev artifact.
- The safest recovery path is:
  - stop dev
  - delete `.next`
  - restart `npm run dev`
  - reload the page
- Do not assume a new code bug unless the failure reproduces after a clean rebuild.
