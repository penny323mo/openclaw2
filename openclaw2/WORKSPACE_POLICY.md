# Workspace Policy

Rules for AI agents and collaborators modifying this repository.

## Core rules

1. **Do not rewrite architecture.** Extend the existing system; do not rebuild it. The control plane, execution bridge, and adapter layers are stable contracts.

2. **Do not mutate engine state directly.** All state mutations go through `OperationsEngine` public methods. Never import engine internals or write to `data/state.json` directly.

3. **Do not bypass governance.** Proposals must be approved before becoming tasks. Human review is the final gate for all results. The Todo Pool is the only execution entry point.

4. **Maintain bilingual UI.** All new UI strings must be added to both `src/i18n/en.json` and `src/i18n/zh-TW.json` with matched key sets. The governance smoke test asserts key-set parity.

5. **Maintain audit trails.** New features that create events should use the existing bounded audit trail pattern (max entries, trim to 75%). Critical events should also appear in the global event log.

6. **Keep modules portable.** The agent loop and adapter import the engine as `type` only. New modules should follow this pattern.

7. **Run validation before completing work.** All suites must pass:

```bash
npm run typecheck
npm run build
npm run smoke
npm run forum-smoke
npm run governance-smoke
npm run integration-smoke
npm run bridge-smoke
npm run agent-loop-smoke
npm run execution-bridge-smoke
npm run openclaw-adapter-smoke
```

## State management

- Persistence is file-backed via `FileStore` to `data/state.json`.
- State normalization happens in `normalizeLoadedState()` — new fields must have backward-compatible defaults.
- Seed state is created in `createSeedState()` — new state sections must be initialized here.
- Summary metrics are computed in `computeSummary()` — new counters belong there.

## Task lifecycle

- Human tasks default to `P1`. Agent ideas default to `P3`. Scheduled tasks default to `P2`.
- Force-assigned tasks require bridge `accepted` or `delivered` before claim/execution.
- Tasks claimed through the execution bridge get `executionOrigin: 'execution_plane'` and are excluded from the control-plane simulation tick.
- Results always enter human review before final approval.

## Config conventions

- All feature flags are disabled by default (execution bridge, agent loop, adapter).
- Config is read from environment variables using `readBoolean`/`readNumber` helpers in `server/config.ts`.
- New config sections follow the existing pattern: interface, env vars, safe defaults.

## Code style

- TypeScript strict mode. No `any` types without justification.
- Const arrays for enum-like values with `as const` and derived union types.
- Smoke tests follow the established pattern: spawn isolated server on unique port, run assertions, generate report JSON to `output/reports/`.
- New API routes go under `/api/` with RESTful conventions.

## Documentation

- Update `CURRENT_PHASE.md` when completing or starting a milestone.
- Update `PROJECT_STATUS.md` when adding new validated components.
- Update `docs/decision-log.md` for architecture decisions (DEC-NNN).
- Update `docs/risk-log.md` for new risks (RSK-NNN).
- Update `docs/progress-log.md` for completed work.
