# Restore Guide

## Goal

Restore the Phase 14 beta baseline without rebuilding the product architecture or losing the existing connector/cache/source-truth/recovery model.

## Restore The Repo Baseline

1. Restore the repo files from backup or switch to the intended branch/commit.
2. Confirm these files exist:
   - `package.json`
   - `docs/current-status.md`
   - `docs/handoff-phase14.md`
   - `docs/release-checklist.md`
   - `docs/baseline-summary.md`
3. Confirm the expected version in `package.json` is `0.14.0-beta`.

## Reinstall Dependencies

```bash
npm install
```

## Restore Local State

### Preferred

- Restore `data/openclaw.sqlite`
- If you captured them during a live copy, also restore:
  - `data/openclaw.sqlite-wal`
  - `data/openclaw.sqlite-shm`
- Restore `logs/system.jsonl` if you want the console-local log history

### External OpenClaw Context

Restore these if the console should reconnect to the original real-data sources:

- `~/.openclaw/openclaw.json`
- `~/.openclaw/exec-approvals.json`
- `~/.openclaw/cron/jobs.json`
- `~/.openclaw/logs/`
- `~/.openclaw/agents/*/sessions/sessions.json`
- relevant `~/.openclaw/workspace*` files

## If No Durable State Was Backed Up

You can still restore a runnable local baseline, but it becomes a clean local console state:

```bash
npm run db:seed
```

Use this only when durable SQLite state is unavailable. It restores local demo/seeded tables, not the previous operator state.

## Rebuild

```bash
npm run build
```

## Re-Run Verification

```bash
npm run lint
npm run build
npm run verify:smoke
```

## Verify Support Bundle After Restore

```bash
curl "http://127.0.0.1:3000/api/reports/support-bundle/export?format=md"
curl "http://127.0.0.1:3000/api/reports/support-bundle/export?format=json"
```

Confirm the exported bundle reports:

- version `0.14.0-beta`
- baseline marker `phase-14-beta-baseline`
- the expected OpenClaw paths and SQLite file presence
- the expected system / incident / action / recovery summaries

## If Dev Mode Is Broken After Restore

1. Delete `.next/`
2. Restart `npm run dev`
3. Reload the browser

This is the expected first response when the failure mode is a stale chunk cache rather than a code regression.
