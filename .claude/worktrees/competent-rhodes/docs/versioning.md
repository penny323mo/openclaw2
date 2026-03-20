# Versioning

## Current Convention

- Package/application version: `0.7.0-beta`
- Human-readable release marker: `v0.7.0-beta`
- Phase baseline tags:
  - `phase-6-baseline`: last stable baseline captured before Phase 7 work began
  - `v0.7.0-beta`: verified Phase 7 release tag

## Practical Rules

- Keep `package.json` on the current beta version for the active phase.
- Create a git tag at the end of each verified phase.
- Inspect the current verified release tag with `git describe --tags --always --match 'v*'`.
- Keep `docs/current-status.md` pointing at the latest handoff file.
- Add a new `docs/handoff-phaseX.md` after each completed phase.
- Record the phase summary in `docs/phase-log.md`.

## Mapping Between Docs And Git

- `docs/current-status.md`: active version, active phase, latest handoff
- `docs/handoff-phase6.md`: last pre-Phase 7 feature baseline
- `docs/handoff-phase7.md`: current feature handoff
- `phase-6-baseline`: git rollback anchor for the last stable pre-Phase 7 state
- `v0.7.0-beta`: git rollback anchor for the verified Phase 7 state

## Repo Hygiene

- Version source, docs, scripts, public assets, and durable configuration.
- Do not version generated/runtime artifacts such as:
  - `node_modules/`
  - `.next/`
  - `data/openclaw.sqlite*`
  - `logs/*.jsonl`
  - `data/memory/daily/`

## Branching

- Keep `main` as the local baseline branch.
- If temporary branches are needed, use the `codex/` prefix.
