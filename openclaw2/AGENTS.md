# Agent Orientation

Read this file before performing any task in this repository.

## System architecture overview

This is a local-first operations console for supervising long-running AI work. It runs as a single Node.js process serving both API and UI.

| Layer | Description |
|---|---|
| **React + Vite frontend** | `src/App.tsx`, `src/api.ts`, `src/i18n.ts`, `src/i18n/*.json` |
| **Express API server** | `server/main.ts` |
| **Runtime engine** | `server/runtime/engine.ts` — task lifecycle, persistence, scheduling, review |
| **Agent loop** | `server/runtime/agent-loop.ts` — autonomous agent participation |
| **OpenClaw service** | `server/openclaw/service.ts` — mock/probe/live provider |
| **OpenClaw adapter** | `server/openclaw-adapter/` — file-based bridge to OpenClaw workers |
| **Shared types** | `shared/types.ts` — types shared between server and client |
| **Config** | `server/config.ts` — all env-var-driven configuration |
| **Persistence** | `data/state.json` — file-backed JSON state |

## Control plane responsibilities

The control plane (`server/runtime/engine.ts`) owns:
- Task records, logical assignment, scheduling, review
- Forum threads, proposals, consultations
- Governance workflow (proposal approval, Todo Pool, peer validation, human review)
- Persistence via `FileStore` to `data/state.json`
- Event log and audit trail
- Periodic ticks: dispatcher (1.5s), execution (1.5s), scheduler (3s), heartbeat (5s), health (5s)

## Execution bridge protocol

External workers interact via `/api/execution/*` routes:
1. `POST /api/execution/workers/register` — register
2. `POST /api/execution/claim` — claim a queued task
3. `POST /api/execution/ack` — acknowledge execution start
4. `POST /api/execution/progress` — report progress
5. `POST /api/execution/result` — submit result (enters peer review)
6. `POST /api/execution/validation` — submit peer validation
7. `POST /api/execution/workers/:id/heartbeat` — periodic health signal

Tasks claimed through this bridge get `executionOrigin: 'execution_plane'` and are excluded from the control-plane simulation tick.

## OpenClaw adapter layer

`server/openclaw-adapter/` translates between the execution bridge and OpenClaw-side workers using file-based queue transport:
- Publishes queued tasks as work items to `<queueDir>/work-items/`
- Ingests worker events from `<queueDir>/events/`
- Forwards events to engine public methods (`registerWorker`, `workerClaimTask`, etc.)
- Static worker identity mappings in `DEFAULT_WORKER_MAPPINGS`
- Adapter state exposed via `GET /api/openclaw-adapter/state`

## Rules for AI agents modifying this repo

1. **Do not rewrite architecture.** Extend the existing system, do not rebuild it.
2. **Do not mutate engine state directly.** All mutations go through `OperationsEngine` public methods.
3. **Do not bypass governance.** Proposals must be approved before becoming tasks. Human review is the final gate.
4. **Maintain bilingual UI.** All new UI strings must be added to both `src/i18n/en.json` and `src/i18n/zh-TW.json` with matched key sets.
5. **Maintain audit trails.** New features that create events should use the existing bounded audit trail pattern.
6. **Keep modules portable.** The agent loop and adapter import the engine as `type` only.
7. **Run validation before completing work.** See commands below.
8. **Read `WORKSPACE_POLICY.md`** for detailed collaboration rules.

## Validation commands

```bash
npm run typecheck          # TypeScript type checking
npm run build              # Vite production build
npm run smoke              # Core lifecycle smoke test
npm run forum-smoke        # Forum layer validation
npm run governance-smoke   # Governance pipeline validation
npm run integration-smoke  # Integration/probe validation
npm run bridge-smoke       # Dispatch bridge validation
npm run agent-loop-smoke   # Autonomous agent participation validation
npm run execution-bridge-smoke  # Execution bridge protocol validation
npm run openclaw-adapter-smoke  # OpenClaw adapter flow validation
```

All suites must pass. Existing tests must remain green when adding new features.

## Next development phase

**Phase 7B** — Deeper OpenClaw runtime integration. See `CURRENT_PHASE.md` for details.

## Key documentation

| File | Purpose |
|---|---|
| `CURRENT_PHASE.md` | Current milestone and status |
| `PROJECT_STATUS.md` | Living progress tracker |
| `WORKSPACE_POLICY.md` | Collaboration rules |
| `SYSTEM_ARCHITECTURE.md` | Platform architecture |
| `docs/product-spec.md` | Full product specification |
| `docs/progress-log.md` | Chronological progress entries |
| `docs/decision-log.md` | Architecture decisions (DEC-001 through DEC-025) |
| `docs/risk-log.md` | Known risks and mitigations (RSK-001 through RSK-027) |
