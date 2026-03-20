import type {
  AgentRole,
  BrainstormSession,
  BrainstormStyle,
  ConversationMessage,
  MessageType,
} from "./types";
import { generateId } from "./session";
import { isIdle } from "./idle-detection";

// ---------------------------------------------------------------------------
// Turn order
// ---------------------------------------------------------------------------

const AGENT_ORDER: AgentRole[] = ["coder", "designer", "reviewer", "sprinter", "main"];

export function nextSpeaker(lastSpeaker: AgentRole | null): AgentRole {
  if (!lastSpeaker) return AGENT_ORDER[0];
  const idx = AGENT_ORDER.indexOf(lastSpeaker);
  return AGENT_ORDER[(idx + 1) % AGENT_ORDER.length];
}

// ---------------------------------------------------------------------------
// Role-aware mock content
// ---------------------------------------------------------------------------

type RoleTemplates = Record<AgentRole, { ideas: string[]; critiques: string[]; refinements: string[]; alternatives: string[] }>;

function tp(topic: string | null): string {
  return topic || "the system";
}

function roleTemplates(style: BrainstormStyle): RoleTemplates {
  const creative = style === "creative";
  const critical = style === "critical";
  const strategic = style === "strategic";

  return {
    coder: {
      ideas: [
        `From an implementation standpoint, we could decompose ${creative ? "this creative" : "this"} idea into microservices — one for state management, one for event routing.`,
        `What if we use a finite state machine to model the lifecycle of {topic}? Every transition would be explicit and testable.`,
        `I'd suggest building a plugin architecture so {topic} can be extended without modifying the core.`,
        `We could introduce a middleware pipeline for {topic} — each concern (validation, auth, logging) becomes a composable layer.`,
        `Consider implementing {topic} with optimistic updates and server reconciliation for responsive UX.`,
        `A worker-based architecture would let {topic} process heavy operations off the main thread.`,
        `What about using a compile-step to validate {topic} configuration? Catch errors before runtime.`,
        `We could leverage incremental computation — only reprocess the parts of {topic} that actually changed.`,
      ],
      critiques: [
        `That approach has a cold-start problem — the first request will be slow while connections initialize.`,
        `The middleware pattern sounds clean but debugging through 8 layers of wrapping is painful in practice.`,
        `Plugin architectures tend to accumulate technical debt as plugin APIs evolve inconsistently.`,
        `Optimistic updates create reconciliation edge cases that are hard to test exhaustively.`,
      ],
      refinements: [
        `We could add connection pooling and warm-up routines to mitigate the cold-start issue.`,
        `Limit the middleware stack to 3 core layers and make each one independently testable.`,
        `Define a strict plugin API version contract with automated compatibility checks.`,
        `Build a reconciliation test harness that simulates common conflict scenarios.`,
      ],
      alternatives: [
        `Instead of microservices, a modular monolith with clear boundaries might give us the same separation with less operational overhead.`,
        `Rather than a full plugin system, we could use a hook-based extension point at key lifecycle moments.`,
        `What if we skip the middleware pattern entirely and use a simple chain-of-responsibility with typed handlers?`,
        `Instead of optimistic updates, we could use streaming responses so the UI updates progressively.`,
      ],
    },
    designer: {
      ideas: [
        `Thinking about the user experience — {topic} should feel like a conversation, not a control panel.`,
        `What if {topic} used progressive disclosure? Show the simple view first, reveal complexity on demand.`,
        `We could add contextual hints that explain why each option exists — reduce cognitive load.`,
        `Consider a visual timeline for {topic} — operators see not just current state but the story of how we got here.`,
        `What if {topic} used spatial layout to communicate relationships? Proximity implies connection.`,
        `A dashboard-first approach: surface the 3 most important signals, hide everything else behind a single click.`,
        `We should design for the worst moment: when something is broken, {topic} should be simplest and clearest.`,
        `What about a focus mode that strips away all non-essential information for high-pressure scenarios?`,
      ],
      critiques: [
        `Progressive disclosure can hide critical information at the worst time — when the user needs it most.`,
        `Spatial layouts are hard to make responsive and accessible across screen sizes.`,
        `Contextual hints add visual noise if the user already understands the interface.`,
        `Timeline views become cluttered quickly when there are many events in a short window.`,
      ],
      refinements: [
        `Make progressive disclosure context-aware — during incidents, auto-expand the critical sections.`,
        `Use spatial layout only for the overview; switch to a list view for detailed inspection.`,
        `Show hints only for first-time interactions and let users dismiss them permanently.`,
        `Add time-range filtering to the timeline with sensible defaults (last hour, last day).`,
      ],
      alternatives: [
        `Instead of progressive disclosure, use a split-pane layout — summary on the left, detail on the right.`,
        `Rather than spatial proximity, use color coding to show relationships between components.`,
        `What if we replaced static hints with a quick-search command palette that answers questions on demand?`,
        `Instead of a timeline, use a changelog-style view with grouped entries by significance.`,
      ],
    },
    reviewer: {
      ideas: [
        `Before we go further, we need to define the failure modes of {topic} — what breaks first under load?`,
        `I want to see an access control model for {topic}: who can do what, and what happens when permissions are wrong?`,
        `We should establish acceptance criteria before building: what does "done" look like for {topic}?`,
        `Consider the rollback story — if {topic} goes wrong, how fast can we revert to the previous known-good state?`,
        `What is the blast radius of a bug in {topic}? Does a single failure cascade or is it contained?`,
        `We need to think about observability: when {topic} misbehaves, how do we even know?`,
        `Has anyone considered the migration path? Existing users will have state that needs to be transformed.`,
        `What are the regulatory or compliance implications of {topic}? Some of these changes may need review.`,
      ],
      critiques: [
        `I'm rejecting this direction — it introduces a single point of failure without a fallback path.`,
        `This approach assumes network reliability. In production, that assumption will fail.`,
        `The proposed solution handles the happy path well but ignores partial failure scenarios.`,
        `This design has an implicit ordering dependency that will cause race conditions at scale.`,
      ],
      refinements: [
        `Add a circuit breaker so that when the single point fails, the system degrades gracefully instead of halting.`,
        `Design for network partition from the start — use idempotent operations and explicit retry policies.`,
        `Add specific error handling for the top 3 partial failure scenarios identified in our risk analysis.`,
        `Make the ordering dependency explicit with a sequence counter and conflict detection.`,
      ],
      alternatives: [
        `Instead of accepting this risk, what if we redesigned the dependency graph to eliminate the single point entirely?`,
        `Rather than assuming reliability, what if we built on an eventually-consistent model from day one?`,
        `What if we scoped {topic} to a smaller initial surface and validated it thoroughly before expanding?`,
        `Instead of fixing the race condition, what if we changed the architecture so ordering does not matter?`,
      ],
    },
    sprinter: {
      ideas: [
        `Building on what was just said — what if we extended {topic} to support batch operations as well?`,
        `That last point about {topic} could also apply to the monitoring layer — same pattern, different context.`,
        `If we generalize this approach, {topic} could become a reusable primitive for other modules too.`,
        `What if {topic} also emitted structured events that downstream systems could subscribe to?`,
        `We could combine the last two ideas: a {topic} pipeline that both processes and observes in one pass.`,
        `That critique about failure modes suggests a broader opportunity: a resilience testing framework for all modules.`,
        `If {topic} supports undo, we could build a time-travel debugging interface on top of it.`,
        `The rollback discussion opens up another avenue: what if {topic} maintained a checkpoint history automatically?`,
      ],
      critiques: [
        `Generalizing too early creates abstractions that serve no one well — solve the specific problem first.`,
        `Event emission from every module creates a noisy event bus that is hard to reason about.`,
        `Combining processing and observation in one pipeline creates tight coupling between concerns.`,
        `Checkpoint history grows storage unboundedly if we do not define retention policies.`,
      ],
      refinements: [
        `Generalize only after we have 3 concrete use cases — use the Rule of Three.`,
        `Define event schemas strictly and use topic-based routing to manage event bus complexity.`,
        `Separate the observation pipeline with a tap/clone approach so processing is not affected.`,
        `Set a fixed checkpoint retention window (e.g., last 10 or last 24 hours) with automatic pruning.`,
      ],
      alternatives: [
        `Instead of generalizing, create a shared library of tested utilities that modules opt into.`,
        `Rather than a global event bus, use direct point-to-point notification for the specific consumers that need it.`,
        `What if we deferred the observability extension and focused on getting the core pipeline bulletproof first?`,
        `Instead of automatic checkpoints, give operators an explicit "save state" action for intentional snapshots.`,
      ],
    },
    main: {
      ideas: [
        `Synthesizing the discussion: the core theme emerging is that {topic} needs both flexibility and safety guardrails.`,
        `I see two competing directions — let us name them and evaluate each on the criteria we have established.`,
        `The team is converging on a layered approach. Let me formalize it: core, extension, observation.`,
        `Based on what reviewer and coder said, I think the priority is: solve the reliability gap first, then extend.`,
        `We have enough ideas. Let me rank the top 3 by feasibility and impact so we can focus.`,
        `The debate between generalization and specificity keeps recurring. I propose: build specific, design generalizable.`,
        `I notice we have not addressed the operator workflow yet. Let me reframe: what does the daily interaction with {topic} look like?`,
        `Drawing the threads together: {topic} should be a reliable core with optional extensions that fail independently.`,
      ],
      critiques: [
        `We are spending too much time on architecture and not enough on the actual user problem.`,
        `The ranking is useful but we are missing data — some of these feasibility estimates are guesses.`,
        `The layered approach assumes clean boundaries that may not exist in the current codebase.`,
        `We have been discussing {topic} in isolation but it interacts with 3 other modules we have not considered.`,
      ],
      refinements: [
        `Let us timebox the architecture discussion and switch to user-story-driven analysis for the next rounds.`,
        `Mark the uncertain feasibility estimates explicitly and plan spikes to validate them.`,
        `Start by mapping the actual module boundaries in code before committing to the layered architecture.`,
        `Add the top 3 module interactions to the discussion scope for the next cycle.`,
      ],
      alternatives: [
        `Instead of ranking by feasibility, what if we ranked by risk-of-not-doing — which gap hurts most if left open?`,
        `Rather than formalizing layers now, what if we prototyped the core module and let the architecture emerge?`,
        `What if we paused the brainstorm and did a brief spike to validate the top assumption before continuing?`,
        `Instead of broad synthesis, let me pick the single most promising thread and deep-dive on that.`,
      ],
    },
  };
}

const QUESTIONS: Record<AgentRole, string[]> = {
  coder: [
    "What is the expected throughput we are designing for?",
    "Are there existing libraries we should evaluate before building custom?",
  ],
  designer: [
    "Have we talked to operators about what they actually struggle with today?",
    "What is the most common error state users encounter?",
  ],
  reviewer: [
    "What is the worst-case recovery time if this approach fails in production?",
    "Who owns the on-call response for this component?",
  ],
  sprinter: [
    "What adjacent problems could we solve with minimal extra effort?",
    "Is there a way to validate this idea with a small experiment first?",
  ],
  main: [
    "Are we aligned on the definition of done for this discussion?",
    "Which open question should we prioritize resolving next?",
  ],
};

// ---------------------------------------------------------------------------
// Generator
// ---------------------------------------------------------------------------

function pick<T>(arr: T[], index: number): T {
  return arr[index % arr.length];
}

function chooseMessageType(role: AgentRole, round: number): MessageType {
  // Reviewer critiques more often; sprinter extends; main synthesizes
  if (role === "reviewer") {
    return round % 3 === 0 ? "critique" : round % 3 === 1 ? "alternative" : "idea";
  }
  if (role === "sprinter") {
    return round % 2 === 0 ? "idea" : "alternative";
  }
  if (role === "main") {
    return round % 3 === 0 ? "refinement" : "idea";
  }
  // coder and designer: mostly ideas with occasional refinements
  return round % 4 === 3 ? "refinement" : "idea";
}

export type MultiTickResult = {
  message: ConversationMessage;
  idle: boolean;
  openQuestion: string | null;
};

export function generateMessage(session: BrainstormSession): MultiTickResult {
  const speaker = nextSpeaker(session.lastSpeaker);
  const style = session.style;
  const topic = tp(session.topic);
  const round = session.roundCount;
  const templates = roleTemplates(style)[speaker];
  const msgType = chooseMessageType(speaker, round);

  let pool: string[];
  switch (msgType) {
    case "critique":
      pool = templates.critiques;
      break;
    case "refinement":
      pool = templates.refinements;
      break;
    case "alternative":
      pool = templates.alternatives;
      break;
    default:
      pool = templates.ideas;
  }

  const content = pick(pool, Math.floor(round / AGENT_ORDER.length)).replaceAll("{topic}", topic);

  // Reviewer can reject ideas
  const rejected = speaker === "reviewer" && msgType === "critique" && round % 5 === 0;

  // Extract the core idea for the idea pool (ideas and alternatives)
  const extractedIdea = msgType === "idea" || msgType === "alternative" ? content : null;

  const idle = extractedIdea ? isIdle(extractedIdea, session.ideaPool) : false;

  // Surface an open question every full rotation
  const rotationComplete = AGENT_ORDER.indexOf(speaker) === AGENT_ORDER.length - 1;
  const openQuestion = rotationComplete ? pick(QUESTIONS[speaker], Math.floor(round / AGENT_ORDER.length)) : null;

  const message: ConversationMessage = {
    id: generateId(),
    round: round + 1,
    timestamp: Date.now(),
    speaker,
    content,
    type: msgType,
    extractedIdea,
    rejected,
  };

  return { message, idle, openQuestion };
}
