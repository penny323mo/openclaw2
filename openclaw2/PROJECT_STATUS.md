# Project Status

## Project milestones

| # | Phase | Status |
|---|---|---|
| 1-2 | Architecture + Runtime Engine | Complete |
| 3 | Dispatch Bridge | Complete |
| 4A | Forum Layer | Complete |
| 4B | Governance + Bilingual UI | Complete |
| 5 | Autonomous Agent Participation | Complete |
| 6 | Execution Bridge | Complete |
| 7A | OpenClaw Adapter MVP | Complete |
| 7B | Deeper OpenClaw Integration | Not started |

---

## Phase 3 — Dispatch Bridge

Assignment dispatch bridge with explicit control-plane vs delivery truth.

**Components added:**
- `dispatchTaskAssignment` write path with request/response schemas
- Bridge delivery state on task records (`bridgeDispatch`)
- Mock, probe, and live transport modes
- Fallback-aware write semantics

**Validation:** `npm run smoke`, `npm run bridge-smoke`, `npm run integration-smoke` — all passing.

---

## Phase 4A — Forum Layer

Discussion-to-task forum with threads, comments, proposals, watcher hints, and thread-to-task linkage.

**Components added:**
- `ForumState` with threads, comments, proposals, consultations
- Thread creation, commenting, thread-to-task conversion
- Watcher suggestion heuristics from tags
- Seeded/mock proposal support with clear labeling

**Validation:** `npm run forum-smoke` — passing.

---

## Phase 4B — Governance + Bilingual UI

Agent Workshop governance model with full proposal lifecycle, peer validation pipeline, and bilingual support.

**Components added:**
- Proposal lifecycle: proposed → waiting_approval → approved → rejected → converted_to_task
- Todo Pool as single execution gate
- Workshop collaboration metadata (owner, collaborators, validator)
- Consultation threads with question/suggestion/decision capture
- Deterministic peer validation pipeline
- Anti-token-waste guardrails (per-type rate limits, consecutive self-reply prevention)
- Bilingual UI: `src/i18n/en.json` + `src/i18n/zh-TW.json`

**Validation:** `npm run governance-smoke` — passing.

---

## Phase 5 — Autonomous Agent Participation

Periodic agent loop for simulated autonomous participation.

**Components added:**
- `server/runtime/agent-loop.ts` — modular loop delegating to engine public methods
- 7 agent profiles with skills, allowed actions, daily limits, cooldowns
- Forum scanning, consultation replies, proposal generation, task claiming
- Agent-driven peer validation with confidence scores
- Agent Activity Panel in governance UI

**Validation:** `npm run agent-loop-smoke` — passing.

---

## Phase 6 — Execution Bridge

External worker participation in the task lifecycle.

**Components added:**
- `ExternalWorkerRecord`, `ExecutionBridgeState`, `ExecutionAuditEntry` types
- Worker registry with register/unregister
- Claim → ack → progress → result → validation protocol
- Heartbeat health monitoring: alive → late → stale → dead
- Bounded execution audit trail (200 entries, trim to 75%)
- `executionOrigin: 'execution_plane'` to exclude from control-plane tick
- Execution Bridge UI view with worker table and audit trail
- 9 API routes under `/api/execution/*`

**Validation:** `npm run execution-bridge-smoke` — passing.

---

## Phase 7A — OpenClaw Adapter MVP

Modular adapter layer between execution bridge and OpenClaw-side workers.

**Components added:**
- `server/openclaw-adapter/types.ts` — work item model, worker mappings, audit types
- `server/openclaw-adapter/transport-file.ts` — file-based queue/mailbox (work-items/, events/, events-processed/)
- `server/openclaw-adapter/service.ts` — task↔work item translation, event forwarding to engine
- `server/openclaw-adapter/index.ts` — periodic ingestion loop
- `server/openclaw-adapter/worker-simulator.ts` — test-side harness
- `OpenClawAdapterConfig` in `server/config.ts` (5 env vars)
- `/api/openclaw-adapter/state` route
- OpenClaw Adapter UI view with work items, worker mappings, audit trail
- Worker source column in Execution Bridge view
- 29 bilingual i18n keys under `openclawAdapter.*`
- `scripts/openclaw-adapter-smoke.ts` — 15 assertion steps

**Validation:** `npm run openclaw-adapter-smoke` — passing. All 10 suites green.

---

## Validation summary

All commands must pass before any phase is considered complete:

```
npm run typecheck              ✓
npm run build                  ✓
npm run smoke                  ✓
npm run forum-smoke            ✓
npm run governance-smoke       ✓
npm run integration-smoke      ✓
npm run bridge-smoke           ✓
npm run agent-loop-smoke       ✓
npm run execution-bridge-smoke ✓
npm run openclaw-adapter-smoke ✓
```

Reports are written to `output/reports/`.
