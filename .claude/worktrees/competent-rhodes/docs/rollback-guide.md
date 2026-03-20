# Rollback Guide

## Inspect The Current Version

1. Check the package version:
   - `node -p "require('./package.json').version"`
2. Check the latest documented phase:
   - open `docs/current-status.md`
3. Check the current git ref:
   - `git describe --tags --always --match 'v*'`
   - `git log --oneline --decorate -n 5`

## Identify A Stable Baseline

- Pre-Phase 7 stable baseline: `phase-6-baseline`
- Current verified Phase 7 baseline: `v0.7.0-beta`
- List available rollback anchors:
  - `git tag --list`

## Revert Locally

### Inspect Without Moving HEAD

- `git show phase-6-baseline --stat`
- `git diff phase-6-baseline..v0.7.0-beta`

### Check Out A Stable Baseline

- `git switch --detach phase-6-baseline`

### Create A Named Rollback Branch

- `git switch -c codex/rollback-phase6 phase-6-baseline`

### Return To The Current Phase 7 State

- `git switch main`
- `git reset --hard v0.7.0-beta`

## Verify After Rollback

1. `npm install`
2. `npm run build`
3. `npm start`
4. `npm run verify:smoke`
5. Manually check:
   - `/system`
   - `/source-truth`
   - `/recovery`
   - `/actions`
   - `/logs`
   - `/scheduler`
   - `/incidents`

## What To Confirm

- dashboard routes still render
- read-only and safe-mode enforcement still work
- source-truth and recovery exports still generate
- incident page behavior matches the selected baseline
- refresh behavior and freshness rails still make sense for that baseline
