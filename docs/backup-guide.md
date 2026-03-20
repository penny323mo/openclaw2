# Backup Guide

## Goal

Preserve enough code, state, and local OpenClaw context to restore the Phase 14 beta baseline without re-inventing the operational model.

## Back Up These

### Repo baseline

- tracked source files under `app/`, `components/`, `lib/`, `scripts/`, and `docs/`
- `package.json`
- `package-lock.json`
- any local config files intentionally added to the repo

### Durable local state

- `data/openclaw.sqlite`
- if SQLite is copied while the app is active, also copy:
  - `data/openclaw.sqlite-wal`
  - `data/openclaw.sqlite-shm`
- `logs/system.jsonl` when you need recent local console history

### External OpenClaw files referenced by the console

- `~/.openclaw/openclaw.json`
- `~/.openclaw/exec-approvals.json`
- `~/.openclaw/cron/jobs.json`
- `~/.openclaw/logs/`
- `~/.openclaw/agents/*/sessions/sessions.json`
- any `~/.openclaw/workspace*` content that the console depends on for source-truth, docs, or memory discovery

## Do Not Back Up As Durable Baseline State

- `node_modules/`
- `.next/`
- generated temporary output under `output/`
- browser cache / local dev chunk artifacts
- transient connector snapshot cache rows if you already have the main SQLite file

## Practical Backup Sequence

1. Prefer a quiet window with no ongoing writes.
2. Copy the repo working tree or commit/tag the desired baseline.
3. Copy `data/openclaw.sqlite` and its WAL/SHM sidecars if present.
4. Copy `logs/system.jsonl` only if recent console-local history matters.
5. Copy the external `~/.openclaw/*` files that represent real config, approvals, cron, sessions, and logs.
6. Keep `docs/current-status.md` and `docs/handoff-phase14.md` with the backup so the restore target is unambiguous.

## Minimum Safe Backup Set

If you only have time for one concise backup bundle, preserve:

- repo source + docs
- `data/openclaw.sqlite` (+ `-wal` / `-shm` if present)
- `~/.openclaw/openclaw.json`
- `~/.openclaw/exec-approvals.json`
- `~/.openclaw/cron/jobs.json`
- `~/.openclaw/logs/`

## Verification After Backup

- Confirm the copied repo still contains `docs/baseline-summary.md` and `docs/release-checklist.md`.
- Confirm the copied state contains `data/openclaw.sqlite`.
- If external OpenClaw context matters, confirm the copied backup contains the expected `~/.openclaw/*` files.
