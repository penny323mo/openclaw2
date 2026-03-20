import type { BrainstormSession, BrainstormStyle, ThoughtEntry } from "./types";
import { generateId } from "./session";
import { isIdle } from "./idle-detection";

// ---------------------------------------------------------------------------
// Mock templates — structured, varied, topic/style-aware
// ---------------------------------------------------------------------------

type TemplateSet = { ideas: string[]; critiques: string[]; refinements: string[] };

function t(topic: string | null): string {
  return topic || "the system";
}

const TEMPLATES: Record<BrainstormStyle, TemplateSet> = {
  creative: {
    ideas: [
      "What if {topic} could be reimagined as a self-organizing network where each node adapts based on usage patterns?",
      "Consider treating {topic} like a living document — components evolve, split, and merge based on real-world feedback loops.",
      "Imagine a mode where {topic} operates in reverse: start from the desired outcome and work backward through constraints.",
      "We could introduce a generative layer on top of {topic} that produces alternative configurations automatically.",
      "What if users could fork {topic} into experimental branches and merge back the successful experiments?",
      "Picture {topic} as a conversation — each interaction shapes the next state, creating emergent behavior.",
      "Instead of static rules, {topic} could use a scoring heuristic that shifts priorities based on context signals.",
      "What about a shadow mode where {topic} runs two strategies simultaneously and surfaces the better outcome?",
      "Consider a playground layer where operators can simulate {topic} changes before committing them.",
      "What if {topic} had a memory of past decisions and could suggest patterns it has seen work before?",
    ],
    critiques: [
      "This sounds creative but could become unpredictable — how do we maintain operational guarantees?",
      "The adaptive behavior risks creating inconsistency across sessions. Users may not trust outputs they cannot predict.",
      "Self-organization is elegant in theory but debugging emergent behavior is notoriously difficult.",
      "Forking sounds powerful but introduces state divergence and eventual merge conflicts.",
      "Running parallel strategies doubles resource consumption — is the insight worth the cost?",
      "A memory-based suggestion system could reinforce bad patterns if early decisions were suboptimal.",
      "The generative layer adds complexity. Every new abstraction is a new failure mode.",
      "Reverse-engineering from outcomes assumes we can define success criteria precisely upfront.",
      "Simulation layers are only useful if they model reality accurately — which is the hard part.",
      "Context-based scoring requires defining what context means, which is domain-dependent and fragile.",
    ],
    refinements: [
      "Constrain adaptiveness to a whitelist of safe mutations, so behavior stays within known bounds.",
      "Add a confidence score to each suggestion so operators can gauge reliability before acting.",
      "Use the fork/merge idea but limit it to sandboxed environments with automatic rollback on failure.",
      "Implement the shadow mode as a dry-run: both strategies run, but only the primary one commits.",
      "Keep the memory layer read-only and surface it as hints rather than automatic decisions.",
      "Layer the generative approach behind a review gate — suggestions need explicit approval.",
      "Start with a narrow simulation scope (one module) and expand only after validation.",
      "Define a fallback strategy so that if the adaptive layer fails, the system degrades gracefully.",
      "Add an audit trail for every emergent decision so operators can trace causation.",
      "Use the scoring heuristic only for ranking, not for automated action — keep humans in the loop.",
    ],
  },
  critical: {
    ideas: [
      "We should stress-test {topic} under adversarial conditions — what happens when every assumption breaks simultaneously?",
      "Map every dependency of {topic} and identify single points of failure that are currently unmonitored.",
      "What if we built a formal verification layer that proves {topic} invariants hold under all state transitions?",
      "Introduce chaos testing: randomly disable components of {topic} and measure recovery behavior.",
      "We need a threat model for {topic} — who benefits from it failing and what would that attack look like?",
      "Consider auditing every decision path in {topic} for bias: does it favor certain outcomes structurally?",
      "What if {topic} logged not just what happened but why each decision was made — full causal tracing?",
      "Build a regression oracle that detects when {topic} behavior drifts from its baseline specification.",
      "Examine the failure modes of {topic} that are currently classified as impossible — are they really?",
      "What happens to {topic} at 10x scale? At 100x? Identify the first bottleneck that breaks.",
    ],
    critiques: [
      "Adversarial testing is valuable but expensive to maintain — it tends to rot when the system evolves.",
      "Formal verification assumes a complete specification, which rarely exists for evolving systems.",
      "Chaos testing without precise recovery SLOs just creates anxiety without actionable insights.",
      "Threat modeling is only useful if updated continuously — a stale threat model is worse than none.",
      "Causal tracing at full fidelity generates enormous data volumes that nobody will actually review.",
      "Regression oracles have a baseline problem — who decides what the correct baseline is?",
      "Dependency mapping at full depth creates overwhelming graphs that obscure critical paths.",
      "Bias auditing requires defining fairness criteria, which is contested and context-dependent.",
      "Scale analysis is speculative — real bottlenecks often appear in unexpected places.",
      "The impossible failure modes may stay impossible. Investigating them has opportunity cost.",
    ],
    refinements: [
      "Focus adversarial testing on the top 5 most damaging failure scenarios, not exhaustive coverage.",
      "Use lightweight property-based testing instead of full formal verification for the critical paths.",
      "Define specific recovery SLOs per component before running chaos experiments.",
      "Keep the threat model as a living document reviewed quarterly, not a one-time artifact.",
      "Implement sampled causal tracing — capture 1% of decisions in full detail, summarize the rest.",
      "Use differential testing against the previous release as the regression baseline.",
      "Reduce dependency graphs to critical-path-only views for operational use.",
      "Start bias auditing with measurable outcomes (response times, approval rates) before tackling intent.",
      "Profile at 2x current load first — that is the realistic next scale point.",
      "Timebox impossible-failure investigation to 1 day per quarter — limited but not zero investment.",
    ],
  },
  strategic: {
    ideas: [
      "Align {topic} roadmap with the top 3 business outcomes this quarter — cut everything that does not map.",
      "What if {topic} had tiered service levels — critical paths get maximum reliability, secondary paths get best-effort?",
      "Consider positioning {topic} as a platform rather than a tool — enable others to build on top of it.",
      "We could create a decision framework for {topic} trade-offs: speed vs. safety vs. cost, with explicit weights.",
      "What partnerships or integrations would multiply the value of {topic} without internal engineering effort?",
      "Build a maturity model for {topic}: define what good-enough, strong, and world-class look like.",
      "What if we measured {topic} success not by uptime but by operator confidence scores?",
      "Consider a phased rollout strategy where {topic} capabilities unlock based on demonstrated stability.",
      "Identify the one metric that, if improved by 30%, would make {topic} clearly successful.",
      "What if {topic} had an explicit deprecation path for legacy behaviors — sunset with clear timelines?",
    ],
    critiques: [
      "Aligning to quarterly outcomes risks short-term thinking — some investments pay off over years.",
      "Tiered service levels create second-class citizens and political battles over classification.",
      "Platform thinking adds abstraction layers that slow down iteration for the primary use case.",
      "Decision frameworks become bureaucratic if they require committee approval for every trade-off.",
      "External partnerships create dependencies on teams with different priorities and timelines.",
      "Maturity models are motivating but can become checkbox exercises that miss actual quality.",
      "Confidence scores are subjective and hard to benchmark across teams.",
      "Phased rollouts delay value delivery and create complex feature-flag maintenance burden.",
      "Optimizing one metric often creates blind spots in others — Goodhart's Law.",
      "Deprecation timelines create migration pressure that teams deprioritize until the deadline.",
    ],
    refinements: [
      "Balance quarterly alignment with a 20% allocation for longer-horizon strategic investments.",
      "Define tiers objectively using dependency impact analysis, not political negotiation.",
      "Build the platform interface only where 3+ consumers exist — avoid speculative abstraction.",
      "Make the decision framework lightweight: a one-page template, not a review board.",
      "Evaluate partnerships on a trial basis with clear exit criteria before committing.",
      "Use the maturity model for self-assessment only — not as a reporting requirement.",
      "Combine confidence scores with objective metrics for a balanced success picture.",
      "Limit phased rollout to 2 stages maximum to keep complexity manageable.",
      "Define a primary metric with 2-3 guardrail metrics that must not regress.",
      "Provide migration tooling alongside deprecation timelines to reduce friction.",
    ],
  },
  technical: {
    ideas: [
      "Refactor {topic} into an event-sourced architecture where every state change is a replayable event.",
      "Introduce a type-level state machine for {topic} transitions — invalid states become compile-time errors.",
      "What if {topic} used content-addressable storage for all artifacts — automatic deduplication and integrity?",
      "Build a distributed tracing integration so every {topic} operation is visible end-to-end in the trace graph.",
      "Consider a CRDT-based approach for {topic} state that enables conflict-free concurrent mutations.",
      "What if {topic} exposed a query language for its internal state — like GraphQL but for operational data?",
      "Implement a write-ahead log for {topic} so that crash recovery is deterministic and auditable.",
      "Consider replacing polling-based checks in {topic} with a push-based reactive pipeline.",
      "Build a snapshot-and-restore mechanism so any {topic} state can be captured and replayed in test.",
      "What if {topic} had compile-time schema validation for all configuration — no runtime surprises?",
    ],
    critiques: [
      "Event sourcing adds complexity to queries — reading current state requires replaying the log.",
      "Type-level state machines are powerful but create steep learning curves for new contributors.",
      "Content-addressable storage has garbage collection challenges — orphaned blobs accumulate.",
      "Distributed tracing instrumentation adds latency and code noise to every function boundary.",
      "CRDTs work for simple data types but become complex for structured domain objects.",
      "Custom query languages require building parsers, optimizers, and documentation — high cost.",
      "Write-ahead logs need compaction strategies or they grow unboundedly.",
      "Push-based pipelines are harder to debug than polling because timing issues are non-deterministic.",
      "Snapshot-and-restore fidelity depends on capturing all side effects, which is rarely complete.",
      "Compile-time schema validation assumes schemas are known at build time — dynamic configs break this.",
    ],
    refinements: [
      "Use event sourcing only for the audit-critical paths; keep CRUD for simple config state.",
      "Provide a state-machine visualization tool alongside the type definitions to ease onboarding.",
      "Implement reference-counting GC for content-addressable storage with periodic sweeps.",
      "Use sampling-based tracing (1-5%) in production, full tracing only in staging.",
      "Apply CRDTs to the specific fields that see concurrent writes; use last-writer-wins elsewhere.",
      "Start with a simple filter/projection API before committing to a full query language.",
      "Set a WAL retention policy (e.g., 7 days) with automatic compaction.",
      "Add structured logging to the push pipeline so that events can be replayed for debugging.",
      "Focus snapshot-and-restore on deterministic state only — mark non-deterministic parts explicitly.",
      "Validate static schemas at build time, validate dynamic schemas at load time with clear error reporting.",
    ],
  },
};

const QUESTIONS: Record<BrainstormStyle, string[]> = {
  creative: [
    "What user behavior are we not seeing that could reshape this approach?",
    "If we had unlimited resources, what would we try first?",
    "What adjacent domain has solved a similar problem in an unexpected way?",
    "What would a competitor do differently with the same constraints?",
  ],
  critical: [
    "What is the most likely failure mode we have not yet considered?",
    "Which assumption, if proven wrong, would invalidate this direction?",
    "Where is the weakest link in this chain of reasoning?",
    "What would a hostile auditor challenge first?",
  ],
  strategic: [
    "Which stakeholder perspective are we missing in this analysis?",
    "What is the opportunity cost of pursuing this direction?",
    "How does this align with where the market is heading in 18 months?",
    "What would make us abandon this approach — and is that likely?",
  ],
  technical: [
    "What happens when this component fails — have we designed for that?",
    "Is there an existing open-source solution that solves 80% of this?",
    "What is the migration path from the current implementation?",
    "Which part of this design is hardest to change later?",
  ],
};

// ---------------------------------------------------------------------------
// Generator
// ---------------------------------------------------------------------------

function pick<T>(arr: T[], index: number): T {
  return arr[index % arr.length];
}

export type SingleTickResult = {
  entry: ThoughtEntry;
  idle: boolean;
  openQuestion: string | null;
};

export function generateThought(session: BrainstormSession): SingleTickResult {
  const style = session.style;
  const topic = t(session.topic);
  const round = session.roundCount;
  const templates = TEMPLATES[style];

  const idea = pick(templates.ideas, round).replaceAll("{topic}", topic);
  const critique = pick(templates.critiques, round).replaceAll("{topic}", topic);
  const refinement = pick(templates.refinements, round).replaceAll("{topic}", topic);

  const idle = isIdle(idea, session.ideaPool);

  // Surface an open question every 3rd round
  const openQuestion = round % 3 === 2 ? pick(QUESTIONS[style], Math.floor(round / 3)) : null;

  const entry: ThoughtEntry = {
    id: generateId(),
    round: round + 1,
    timestamp: Date.now(),
    idea,
    critique,
    refinement,
  };

  return { entry, idle, openQuestion };
}
