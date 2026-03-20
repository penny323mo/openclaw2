# System Architecture

## Overview

OpenClaw Operations Panel is a local-first control console for supervising long-running AI work. It runs as a single Node.js process serving both API and UI.

```
┌─────────────────────────────────────────────────┐
│                  React + Vite UI                │
│         Operator Mode / Developer Mode          │
└──────────────────────┬──────────────────────────┘
                       │ HTTP / SSE
┌──────────────────────┴──────────────────────────┐
│                Express API Server               │
│                 server/main.ts                  │
└──┬───────────┬───────────┬──────────────────────┘
   │           │           │
   ▼           ▼           ▼
┌──────┐  ┌────────┐  ┌──────────────┐
│Engine│  │Agent   │  │OpenClaw      │
│      │  │Loop    │  │Adapter       │
└──┬───┘  └────┬───┘  └──────┬───────┘
   │           │              │
   │     (public methods)     │
   │◄──────────┘              │
   │◄─────────────────────────┘
   │
   ▼
┌──────────────────┐
│  FileStore       │
│  data/state.json │
└──────────────────┘
```

## Layers

### React + Vite Frontend

- Entry: `src/App.tsx`
- API client: `src/api.ts`
- Bilingual i18n: `src/i18n/en.json`, `src/i18n/zh-TW.json`
- Operator Mode: Overview, Governance, Forum, Tasks, Review, Agents, Execution Bridge, OpenClaw Adapter
- Developer Mode adds: Debug, Logs, Scheduler, System

### Express API Server

- Entry: `server/main.ts`
- REST routes under `/api/`
- Server-sent events for live updates
- Wires engine, agent loop, and adapter together

### Control Plane — Operations Engine

- Location: `server/runtime/engine.ts`
- Owns: task records, assignment, scheduling, review, forum, governance, persistence
- Periodic ticks: dispatcher (1.5s), execution (1.5s), scheduler (3s), heartbeat (5s), health (5s)
- All state mutations go through public methods
- Persists to `data/state.json` via `FileStore`

### Agent Loop

- Location: `server/runtime/agent-loop.ts`
- Periodic loop (default 15s, disabled by default)
- 7 agent profiles with skills, daily limits, cooldowns
- Participates in: forum replies, consultations, proposals, task claims, peer validation
- Cannot: approve proposals, bypass governance, approve final review
- Imports engine as `type` only

### Execution Bridge

- Protocol: register → claim → ack → progress → result → validation → heartbeat
- Routes: `/api/execution/*` (9 endpoints)
- Workers tracked with health states: alive → late → stale → dead
- Tasks claimed via bridge get `executionOrigin: 'execution_plane'`
- Bounded audit trail (200 entries, trim to 75%)
- Disabled by default (`EXECUTION_BRIDGE_ENABLED=false`)

### OpenClaw Adapter

- Location: `server/openclaw-adapter/`
- File-based queue transport: `work-items/`, `events/`, `events-processed/`
- Translates tasks ↔ work items, forwards worker events to engine
- Static worker identity mappings (5 default workers)
- Adapter audit trail
- Disabled by default (`OPENCLAW_ADAPTER_ENABLED=false`)

## Task Flow

```
Human/Agent/Scheduled
        │
        ▼
   ┌─────────┐     ┌──────────┐
   │ Proposal │────▶│ Approval │
   └─────────┘     └────┬─────┘
                        │
                        ▼
                   ┌──────────┐
                   │ Todo Pool│ (queued)
                   └────┬─────┘
                        │
              ┌─────────┴──────────┐
              ▼                    ▼
     Control Plane           Execution Plane
     (auto-claim)            (external worker)
              │                    │
              ▼                    ▼
         ┌─────────┐         ┌─────────┐
         │Executing│         │Executing│
         └────┬────┘         └────┬────┘
              │                    │
              └────────┬───────────┘
                       ▼
                 ┌───────────┐
                 │Peer Review│
                 └─────┬─────┘
                       ▼
                 ┌───────────┐
                 │Human Review│
                 └─────┬─────┘
                       ▼
                   Done / Rejected
```

## OpenClaw Provider Modes

| Mode | Behavior |
|---|---|
| `mock` | Simulated responses for smoke/UI validation |
| `probe` | Read-only health checks, graceful `unsupported` for writes |
| `live` | Real OpenClaw CLI/HTTP integration |

Provider configured via `OPENCLAW_MODE` env var. Default: `mock`.

## Key Files

| File | Purpose |
|---|---|
| `server/main.ts` | Express server entry point |
| `server/runtime/engine.ts` | Control plane engine |
| `server/runtime/agent-loop.ts` | Autonomous agent loop |
| `server/openclaw-adapter/` | OpenClaw adapter layer |
| `server/config.ts` | Environment-driven config |
| `shared/types.ts` | Shared types (server + client) |
| `src/App.tsx` | React UI entry |
| `src/api.ts` | Frontend API client |
| `data/state.json` | File-backed persistence |
