# Risk Log

## RSK-001 Adapter realism

- Date: 2026-03-15
- Risk: The MVP will use a mock OpenClaw adapter until a real runtime bridge is available.
- Impact: Developer-mode system visibility could look richer than the true integration depth if the boundary is not explicit.
- Mitigation: Keep the adapter contract isolated and document exactly which fields are simulated.

## RSK-002 Single-process orchestration limits

- Date: 2026-03-15
- Risk: A single process cannot model distributed lock contention perfectly.
- Impact: Dispatcher behavior is accurate for the local MVP but not a full distributed scheduler.
- Mitigation: Enforce atomic in-process claims and document the follow-up need for external locking in a multi-node deployment.

## RSK-003 Scheduler noise

- Date: 2026-03-15
- Risk: Automatic idea generation could flood the queue and reduce operator clarity.
- Impact: Operator mode becomes noisy and defeats the product goal.
- Mitigation: Cap concurrent idea tasks, default them to lower priority, and surface the source clearly.

## RSK-004 False delivery state

- Date: 2026-03-15
- Risk: The UI could imply a force-assigned task was delivered when it was only assigned inside the control plane.
- Impact: Operators may trust execution to happen when the bridge never accepted the assignment.
- Mitigation: Persist explicit `bridgeDispatch` state and gate local claim/execution on `accepted` or `delivered` only.

## RSK-005 Lost acknowledgement

- Date: 2026-03-15
- Risk: A transport may receive the dispatch while the control plane times out before seeing the acknowledgement.
- Impact: The control plane can show `timeout` even though downstream delivery succeeded.
- Mitigation: Keep per-task dispatch history, expose retry eligibility, and leave future reconciliation as a follow-up capability.

## RSK-006 Duplicate dispatch

- Date: 2026-03-15
- Risk: Retrying failed or timed-out assignments can create duplicate delivery envelopes.
- Impact: A downstream runtime could process the same assignment more than once.
- Mitigation: Include request ids and attempt numbers in the contract; keep duplicate suppression explicit as a non-goal for this phase.

## RSK-007 Stale assignment

- Date: 2026-03-15
- Risk: A task can stay pinned to an agent after runtime availability or transport conditions change.
- Impact: Operators may keep looking at an outdated target while the bridge cannot deliver.
- Mitigation: Surface waiting-on-bridge warnings, preserve reassignment as an explicit retry action, and keep availability hints visible.

## RSK-008 Write path timeout

- Date: 2026-03-15
- Risk: Live dispatch can hang or exceed timeout thresholds.
- Impact: Operators cannot tell whether to wait, retry, or assume the task is still local-only.
- Mitigation: Treat timeout as a first-class bridge outcome and record it in task state, reports, and event logs.

## RSK-009 Transport mismatch

- Date: 2026-03-15
- Risk: The configured write transport may not target the same runtime that the read diagnostics are observing.
- Impact: Read state and write delivery could describe different systems.
- Mitigation: Show write transport details, fallback markers, and last dispatch metadata in the system panel until a native unified runtime contract exists.

## RSK-010 Thread/task drift

- Date: 2026-03-15
- Risk: A thread can look current while its linked task has already moved or diverged.
- Impact: Operators could trust stale discussion context and miss the true execution state.
- Mitigation: Persist explicit `discussionThreadId` on tasks, derive thread status from linked task state, and echo result/review events back into the thread timeline.

## RSK-011 Proposal spam or low-signal churn

- Date: 2026-03-15
- Risk: A forum layer can generate too many low-quality proposals, drowning out real operator intent.
- Impact: The queue becomes noisy and the social layer stops being useful.
- Mitigation: Keep Phase 4A proposals minimal, require explicit approval before task creation, and label seeded/mock proposals clearly.

## RSK-012 Seeded comments mistaken for autonomy

- Date: 2026-03-15
- Risk: Operators may interpret a seeded/mock agent proposal as proof that live autonomous forum participation already exists.
- Impact: Product truthfulness erodes and follow-up expectations become unrealistic.
- Mitigation: Mark seeded proposals and comments in state, UI, docs, and smoke evidence; keep live autonomous posting explicitly out of scope.

## RSK-013 Stale watcher hints

- Date: 2026-03-15
- Risk: Deterministic role/tag suggestions can become outdated as tags drift or linked tasks change.
- Impact: Operators may route work based on hints that no longer reflect the current thread.
- Mitigation: Recompute suggestions from persisted tags/thread context plus linked task state on every derived-state refresh, and treat them as hints rather than hard routing truth.

## RSK-014 Deterministic peer review mistaken for real validation

- Date: 2026-03-15
- Risk: Operators may assume peer validation is performed by a live autonomous agent when it is actually a deterministic simulation.
- Impact: Peer-approved results may receive less scrutiny during human review if the operator trusts the simulation as genuine.
- Mitigation: Mark peer review mode as `deterministic` on results, surface the mode in UI badges, and document the distinction clearly.

## RSK-015 Rate limit bypass through thread type misclassification

- Date: 2026-03-15
- Risk: Agents could circumvent strict social thread limits by creating work or consultation threads for non-work purposes.
- Impact: Token waste and noise could still accumulate if thread types are gamed.
- Mitigation: Keep thread type visible to operators, document expected usage, and leave explicit reclassification as a future moderation action.

## RSK-016 Consultation thread scope creep into uncontrolled work

- Date: 2026-03-15
- Risk: A consultation discussion could produce a new work idea that an agent acts on without going through the proposal approval gate.
- Impact: Bypasses the governance model and creates untracked execution.
- Mitigation: Consultation threads do not expose task-creation actions. New ideas must be raised as proposals and wait for human approval.

## RSK-017 Bilingual dictionary key drift

- Date: 2026-03-15
- Risk: Adding new UI strings to one language file without updating the other creates missing translations.
- Impact: Users see raw key paths instead of translated labels.
- Mitigation: The governance smoke test asserts key-set parity between `en.json` and `zh-TW.json`, catching drift in CI.

## RSK-018 Agent loop accidentally enabled in production

- Date: 2026-03-15
- Risk: An operator could enable the agent loop in a production environment without understanding the implications.
- Impact: Autonomous agents could generate unwanted proposals and forum noise.
- Mitigation: The agent loop is disabled by default. Enabling requires explicit `AGENT_LOOP_ENABLED=true`. All agent actions are logged, auditable, and still gated by human proposal approval.

## RSK-019 Agent validation confidence score miscalibration

- Date: 2026-03-15
- Risk: The confidence score heuristic in agent-driven peer validation may not reflect true result quality.
- Impact: Low-quality results could receive high confidence and reach human review without adequate scrutiny.
- Mitigation: Human review remains the final gate. Results are marked with `peerReviewMode: 'agent_loop'` so operators can distinguish agent validation from deterministic simulation.

## RSK-020 Agent loop action spam under high-frequency interval

- Date: 2026-03-15
- Risk: A short `AGENT_LOOP_INTERVAL_MS` combined with many idle agents could produce excessive forum comments and proposals.
- Impact: Token waste and operator noise.
- Mitigation: Per-agent daily limits, hourly comment caps, per-thread reply limits, cooldown enforcement, and consecutive self-reply prevention. Action log is bounded to 200 entries.

## RSK-021 Unauthenticated worker registration

- Date: 2026-03-16
- Risk: The execution bridge accepts worker registrations from any HTTP client without authentication or access control.
- Impact: Unauthorized workers could register, claim tasks, and submit results. In a public-facing deployment, this would compromise execution integrity.
- Mitigation: The bridge is disabled by default. Current deployment is local-first. Future phases should add API key or token-based authentication for worker registration.

## RSK-022 Stale worker holding task indefinitely

- Date: 2026-03-16
- Risk: A worker could claim a task, stop sending heartbeats, and the task would remain in `claimed` or `in_progress` state indefinitely.
- Impact: The task is stuck and no other worker can claim it.
- Mitigation: The bridge tick detects stale and dead workers. Currently, it marks worker health but does not automatically release tasks. Future phases should add configurable task timeout and automatic release to `queued` when a worker is declared dead.

## RSK-023 Execution bridge enabled without monitoring

- Date: 2026-03-16
- Risk: Operators could enable the bridge without watching the Execution Bridge UI panel or audit trail.
- Impact: Worker health issues, stale tasks, or audit trail overflow could go unnoticed.
- Mitigation: Bridge events appear in the global event log. Worker metrics appear in the snapshot summary. The UI panel surfaces health badges and audit entries.

## RSK-024 Audit trail data loss on high-throughput bridge usage

- Date: 2026-03-16
- Risk: The bounded audit trail discards older entries when the limit is exceeded. Under high-throughput usage, important audit entries could be lost.
- Impact: Forensic investigation of past bridge actions may be incomplete.
- Mitigation: The trail retains 75% of max entries on trim, preserving recent history. Critical events (registration, claim, result) also appear in the global event log which has its own retention. Future phases could add external log export.

## RSK-025 Adapter file transport race conditions

- Date: 2026-03-16
- Risk: Multiple workers writing events to the same queue directory simultaneously could produce file-name collisions or read partial writes.
- Impact: Worker events could be lost or corrupted.
- Mitigation: Event filenames include timestamps and worker IDs to minimize collision risk. The adapter moves files atomically via `rename`. Future phases should add file locking or switch to a proper message queue.

## RSK-026 Adapter work item stale if task claimed by control-plane dispatcher

- Date: 2026-03-16
- Risk: The control-plane dispatcher could auto-claim a queued task before the adapter has a chance to publish or process a worker claim for it.
- Impact: An adapter-published work item could become stale because the underlying task is no longer queued.
- Mitigation: The adapter only publishes tasks that are still `queued` and not already `execution_plane` origin. Stale work items are visible in the adapter audit trail.

## RSK-027 Adapter simulated transport mistaken for real OpenClaw integration

- Date: 2026-03-16
- Risk: Operators could interpret the file-based adapter as proof that full OpenClaw runtime integration already exists.
- Impact: Product truthfulness erodes and follow-up expectations become unrealistic.
- Mitigation: The adapter is clearly labeled as a simulated MVP transport in the UI, audit trail, worker notes, documentation, and smoke test evidence.
