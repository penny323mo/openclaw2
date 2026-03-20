# Versioning

## Current Convention

- Package/application version: `0.14.0-beta`
- Current documented beta baseline marker: `phase-14-beta-baseline`
- Latest handoff: `docs/handoff-phase14.md`
- Prior git rollback anchors still retained in the repo:
  - `phase-6-baseline`
  - `v0.7.0-beta`

## Practical Rules

- Keep `package.json` on the current verified beta version for the active phase.
- Record the locked baseline in docs even when a clean git tag is not being created.
- Preserve older rollback tags instead of overloading them to mean the current baseline.
- Inspect the latest git tag with:
  - `git describe --tags --always --match 'v*'`
- Keep `docs/current-status.md` pointing at the latest handoff file.
- Add a new `docs/handoff-phaseX.md` after each completed phase.
- Record the completed phase in `docs/phase-log.md`.

## Mapping Between Docs And Git

- `docs/current-status.md`
  - active version
  - active phase
  - active documented baseline marker
- `docs/handoff-phase14.md`
  - current locked beta baseline handoff
- `phase-6-baseline`
  - last stable pre-Phase 7 git rollback anchor
- `v0.7.0-beta`
  - last documented git release tag currently present
- `phase-14-beta-baseline`
  - current documented release marker for the locked beta baseline

## Repo Hygiene

- Version source, scripts, docs, durable configuration, and intentional release metadata.
- Do not version generated/runtime artifacts such as:
  - `node_modules/`
  - `.next/`
  - generated `output/`
  - transient browser chunk caches
- Treat these as durable local state rather than source:
  - `data/openclaw.sqlite`
  - `data/openclaw.sqlite-wal`
  - `data/openclaw.sqlite-shm`
  - `logs/system.jsonl`

## Branching

- Keep `main` as the local baseline branch.
- If temporary branches are needed, use the `codex/` prefix.
