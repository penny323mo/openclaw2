# Decision Log

## DEC-001 Single-process runtime

- Date: 2026-03-15
- Decision: Build the MVP as a single Node.js process serving both API and runtime orchestration.
- Reason: The project starts from an empty repo, so a single-process runtime minimizes setup friction while still supporting a real queue, scheduler, and live state.

## DEC-002 File-backed persistence

- Date: 2026-03-15
- Decision: Persist operational state to `data/state.json`.
- Reason: File persistence is enough to satisfy reload durability for the MVP and avoids introducing a database before the operational model is proven.

## DEC-003 Mock OpenClaw adapter with real boundary

- Date: 2026-03-15
- Decision: Use a mock adapter that exposes gateway health, presence, incidents, and diagnostics through the same contract a real OpenClaw bridge would implement.
- Reason: The environment does not expose a ready-made OpenClaw runtime interface in this repo, so the deepest real substitute is a mock adapter with explicit swap boundaries.

## DEC-004 Human review as the final gate

- Date: 2026-03-15
- Decision: Every execution result enters human review rather than auto-approval.
- Reason: The product is positioned as an operations control console, so human oversight is a core invariant rather than an optional add-on.

## DEC-005 Operator-first navigation

- Date: 2026-03-15
- Decision: Use a single-page console with mode-sensitive navigation instead of a multi-route app for the MVP.
- Reason: This keeps the flow fast, reduces routing overhead in a greenfield build, and preserves direct access to operational actions.

## DEC-006 Minimal dispatch round-trip before deeper runtime writes

- Date: 2026-03-15
- Decision: Add a single real write path for `dispatchTaskAssignment` before attempting full native OpenClaw claim/result integration.
- Reason: A minimal dispatch round-trip proves the bridge contract, keeps operator truthfulness intact, and provides a testable boundary without pretending the runtime integration is production-complete.

## DEC-007 Minimal forum MVP before autonomous social agents

- Date: 2026-03-15
- Decision: Add a narrow thread/comment/proposal layer that links into the existing task engine instead of building a free-form agent social network first.
- Reason: The product already had durable task, review, and dispatch truth. Phase 4A should extend that value by preserving conversational context and creating tracked work, not by inventing a second ungrounded execution model.

## DEC-008 Discussion-to-task over standalone forum toy

- Date: 2026-03-15
- Decision: Treat the forum as an upstream intake surface for tasks, with result/review replies flowing back into the thread.
- Reason: This keeps the new social layer anchored to the operator workflow. Threads remain useful only if they can create linked tasks, expose watcher hints, and retain execution outcomes in one traceable place.

## DEC-009 Proposal approval as the only path from discussion to execution

- Date: 2026-03-15
- Decision: Forum discussion cannot directly create executable tasks. All forum-originated work must go through proposal creation, human approval, and explicit conversion.
- Reason: Without a formal approval gate, the forum could generate uncontrolled work items that bypass operator oversight. The proposal lifecycle preserves auditability and keeps the operator in control.

## DEC-010 Todo Pool as the single execution gate

- Date: 2026-03-15
- Decision: Tasks enter the Todo Pool only via direct human creation or approved proposal conversion. The Todo Pool is the only queue agents should continuously inspect for work.
- Reason: A single execution gate prevents work from entering the system through informal channels and ensures all active work has explicit authorization.

## DEC-011 Deterministic peer validation before human review

- Date: 2026-03-15
- Decision: Use deterministic validator simulation for peer review rather than requiring live autonomous agent review.
- Reason: Live autonomous peer review is not yet safe or reliable. Deterministic simulation proves the pipeline shape and UI flow while keeping the system honest about what is simulated.

## DEC-012 Thread-type-based rate limits over global caps

- Date: 2026-03-15
- Decision: Apply per-thread-type rate limits (work, proposal, consultation, social) rather than a single global cap.
- Reason: Different thread types have different signal-to-noise expectations. Social threads need much stricter limits than work threads to prevent token waste, while consultation threads need enough room for multi-agent collaboration.

## DEC-013 Bilingual UI via static JSON dictionaries

- Date: 2026-03-15
- Decision: Move all UI strings into `src/i18n/en.json` and `src/i18n/zh-TW.json` with a simple dot-path translator function, rather than using a heavy i18n framework.
- Reason: The app has a bounded set of labels and the two-language requirement does not justify the complexity of a full i18n framework. Static JSON keeps the dictionaries inspectable and the translator function trivial.

## DEC-014 Agent loop as a separate module delegating to engine

- Date: 2026-03-15
- Decision: Implement the agent loop as a standalone module (`server/runtime/agent-loop.ts`) that reads state via `engine.getSnapshot()` and mutates state only through existing public engine methods.
- Reason: Keeps the agent loop modular and portable. The worker logic can later be moved to the OpenClaw execution side with minimal refactor since it has no direct state access.

## DEC-015 Agent loop disabled by default

- Date: 2026-03-15
- Decision: The agent loop is disabled by default via `AGENT_LOOP_ENABLED=false` and requires explicit opt-in.
- Reason: Production environments must remain safe. Autonomous agent participation is a control-plane-side prototype, not a production feature.

## DEC-016 Agent-driven peer validation alongside deterministic fallback

- Date: 2026-03-15
- Decision: Agent validation produces `ValidationReport` with confidence scores. The existing deterministic tag-based path is preserved as the fallback for tasks without agent validation.
- Reason: Backward compatibility with Phase 4B. Existing tests and flows continue to work unchanged while new agent-validated results are clearly marked with `peerReviewMode: 'agent_loop'`.

## DEC-017 Execution bridge as HTTP endpoints on the existing server

- Date: 2026-03-16
- Decision: Implement the execution plane bridge as `/api/execution/*` routes on the existing Express server rather than a separate service or file-based protocol.
- Reason: The project uses a single-process architecture. Adding HTTP endpoints follows the established pattern, keeps deployment simple, and allows the bridge to reuse existing engine mutations and persistence without introducing a second state channel.

## DEC-018 ExecutionOrigin to distinguish control-plane vs execution-plane tasks

- Date: 2026-03-16
- Decision: Add `executionOrigin: 'control_plane' | 'execution_plane'` to `TaskRecord`. The control-plane simulation tick skips tasks with `execution_plane` origin.
- Reason: Without this distinction, the built-in execution tick would interfere with externally managed tasks by auto-progressing or auto-completing them. The origin field ensures external workers retain full lifecycle control.

## DEC-019 Execution bridge disabled by default

- Date: 2026-03-16
- Decision: The execution bridge is disabled by default via `EXECUTION_BRIDGE_ENABLED=false` and requires explicit opt-in.
- Reason: Same safety principle as DEC-015. Production environments must not accept external worker registrations or task claims unless deliberately configured.

## DEC-020 Passive heartbeat-based health detection

- Date: 2026-03-16
- Decision: Worker health is derived from elapsed time since last heartbeat using configurable thresholds (`alive` → `late` → `stale` → `dead`), rather than active health probes.
- Reason: Active probing requires workers to expose a health endpoint and the bridge to know their addresses. Passive heartbeat monitoring keeps the bridge simple and works with any transport (HTTP, CLI, file-drop) as long as workers can POST heartbeats.

## DEC-021 Bounded execution audit trail

- Date: 2026-03-16
- Decision: The execution audit trail is bounded to `maxAuditTrailEntries` (default 200) and trimmed to 75% when exceeded.
- Reason: The audit trail grows with every bridge action. Without bounding, long-running instances would accumulate unbounded state in the JSON persistence file. The 75% trim preserves recent history while preventing growth.

## DEC-022 File-based transport as Phase 7A MVP adapter

- Date: 2026-03-16
- Decision: Use file-based queue/mailbox transport for the OpenClaw Worker Adapter MVP. The adapter writes work items to a queue directory, and OpenClaw-side workers write events back.
- Reason: File-based transport is simple, auditable, easy to simulate, and easy to migrate later. It avoids tight coupling to OpenClaw internals while proving the adapter path end-to-end.

## DEC-023 Static worker identity mappings for Phase 7A

- Date: 2026-03-16
- Decision: Worker identity mappings between OpenClaw worker IDs and execution bridge workers are static defaults in the adapter module.
- Reason: Dynamic worker discovery requires a live OpenClaw runtime. Static mappings prove the identity mapping path and are sufficient for the MVP. Future phases can add dynamic discovery.

## DEC-024 Adapter disabled by default

- Date: 2026-03-16
- Decision: The OpenClaw adapter is disabled by default via `OPENCLAW_ADAPTER_ENABLED=false` and requires explicit opt-in.
- Reason: Same safety principle as DEC-015 and DEC-019. Production environments must not publish work items or accept OpenClaw worker events unless deliberately configured.

## DEC-025 Adapter delegates to execution bridge engine methods

- Date: 2026-03-16
- Decision: The adapter does not mutate engine state directly. All worker actions are forwarded through existing execution bridge engine methods (`registerWorker`, `workerClaimTask`, etc.).
- Reason: Keeps the adapter modular and portable. A later real OpenClaw-side implementation can replace the transport without rewriting the control plane.
