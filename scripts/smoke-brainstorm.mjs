/**
 * smoke-brainstorm.mjs
 *
 * Static analysis smoke test for the real Brainstorm v2 implementation.
 * Does NOT require a live server or OpenClaw binary.
 *
 * Run: node scripts/smoke-brainstorm.mjs
 */

import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

function read(relPath) {
  return readFileSync(resolve(root, relPath), "utf8");
}

const results = [];
let passed = 0;
let failed = 0;

function check(id, description, fn) {
  try {
    fn();
    console.log(`  PASS  [${id}] ${description}`);
    results.push({ id, description, ok: true });
    passed++;
  } catch (err) {
    console.error(`  FAIL  [${id}] ${description}`);
    console.error(`         ${err.message}`);
    results.push({ id, description, ok: false, error: err.message });
    failed++;
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertIncludes(src, needle, message) {
  if (!src.includes(needle)) {
    throw new Error(message ?? `Expected source to include: ${needle}`);
  }
}

function assertNotIncludes(src, needle, message) {
  if (src.includes(needle)) {
    throw new Error(message ?? `Expected source NOT to include: ${needle}`);
  }
}

// ---------------------------------------------------------------------------
// Load source files once
// ---------------------------------------------------------------------------

const db             = read("lib/db/index.ts");
const types          = read("lib/types/brainstorm.ts");
const connector      = read("lib/openclaw/connector.ts");
const brainstorm     = read("lib/openclaw/brainstorm.ts");
const sessionsRoute  = read("app/api/brainstorm/sessions/route.ts");
const sessionRoute   = read("app/api/brainstorm/sessions/[id]/route.ts");
const actionsRoute   = read("app/api/brainstorm/sessions/[id]/actions/route.ts");
const panel          = read("components/brainstorm/brainstorm-panel.tsx");
const creator        = read("components/brainstorm/session-creator.tsx");
const sessionView    = read("components/brainstorm/session-view.tsx");
const turnCard       = read("components/brainstorm/turn-card.tsx");
const page           = read("app/(dashboard)/brainstorm/page.tsx");
const enI18n         = read("lib/i18n/en.ts");
const zhI18n         = read("lib/i18n/zh-Hant.ts");

// ---------------------------------------------------------------------------
// Case 1: DB schema — brainstorm tables exist
// ---------------------------------------------------------------------------

console.log("\nCase 1: DB schema — brainstorm tables");

check("1.1", "DB: ensureBrainstormSchema creates brainstorm_session table", () => {
  assertIncludes(db, "CREATE TABLE IF NOT EXISTS brainstorm_session");
  assertIncludes(db, "mode TEXT NOT NULL");
  assertIncludes(db, "agent_ids TEXT NOT NULL");
  assertIncludes(db, "max_rounds INTEGER NOT NULL");
  assertIncludes(db, "current_round INTEGER NOT NULL");
  assertIncludes(db, "stop_reason TEXT");
});

check("1.2", "DB: ensureBrainstormSchema creates brainstorm_turn table", () => {
  assertIncludes(db, "CREATE TABLE IF NOT EXISTS brainstorm_turn");
  assertIncludes(db, "session_id TEXT NOT NULL");
  assertIncludes(db, "agent_name TEXT NOT NULL");
  assertIncludes(db, "phase TEXT");
  assertIncludes(db, "prompt TEXT NOT NULL");
});

check("1.3", "DB: brainstorm_turn has an index on session_id + round", () => {
  assertIncludes(db, "idx_brainstorm_turn_session");
  assertIncludes(db, "ON brainstorm_turn(session_id, round ASC)");
});

check("1.4", "DB: ensureBrainstormSchema is called from getDb()", () => {
  const getDbSection = db.slice(db.indexOf("export function getDb("));
  assertIncludes(getDbSection, "ensureBrainstormSchema(db)");
});

// ---------------------------------------------------------------------------
// Case 2: Types — BrainstormSession, BrainstormTurn, BrainstormMode
// ---------------------------------------------------------------------------

console.log("\nCase 2: Types");

check("2.1", "Types: BrainstormMode union includes single and multi", () => {
  assertIncludes(types, `"single" | "multi"`);
});

check("2.2", "Types: BrainstormSessionStatus covers all states", () => {
  assertIncludes(types, "pending");
  assertIncludes(types, "running");
  assertIncludes(types, "done");
  assertIncludes(types, "failed");
  assertIncludes(types, "stopped");
});

check("2.3", "Types: BrainstormTurn has prompt field (operator visibility)", () => {
  const turnType = types.slice(
    types.indexOf("export type BrainstormTurn = {"),
    types.indexOf("};", types.indexOf("export type BrainstormTurn = {")),
  );
  assertIncludes(turnType, "prompt: string");
});

check("2.4", "Types: BrainstormSessionDetail extends BrainstormSession with turns array", () => {
  assertIncludes(types, "BrainstormSession & {");
  assertIncludes(types, "turns: BrainstormTurn[]");
});

// ---------------------------------------------------------------------------
// Case 3: Connector — executeAgentTurn and writeOperationalEvent exported
// ---------------------------------------------------------------------------

console.log("\nCase 3: Connector dispatch surface");

check("3.1", "Connector: executeAgentTurn is exported", () => {
  assertIncludes(connector, "export async function executeAgentTurn(");
});

check("3.2", "Connector: executeAgentTurn checks send_agent_message capability before calling", () => {
  const turnSection = connector.slice(
    connector.indexOf("export async function executeAgentTurn("),
    connector.indexOf("\n}", connector.lastIndexOf("export async function executeAgentTurn(")),
  );
  assertIncludes(turnSection, `getActionCapability("send_agent_message")`);
  assertIncludes(turnSection, "capability.available");
  assertIncludes(turnSection, "blocked: true");
});

check("3.3", "Connector: executeAgentTurn uses runOpenClawAsync (non-blocking)", () => {
  const turnSection = connector.slice(
    connector.indexOf("export async function executeAgentTurn("),
  );
  assertIncludes(turnSection, "runOpenClawAsync([");
  assertIncludes(turnSection, `"--timeout", "60"`);
});

check("3.4", "Connector: writeOperationalEvent is exported", () => {
  assertIncludes(connector, "export function writeOperationalEvent(");
});

check("3.5", "Connector: writeOperationalEvent delegates to private writeEvent", () => {
  const evtSection = connector.slice(
    connector.indexOf("export function writeOperationalEvent("),
    connector.indexOf("\n}", connector.indexOf("export function writeOperationalEvent(")),
  );
  assertIncludes(evtSection, "writeEvent(source, severity, eventType, message");
});

// ---------------------------------------------------------------------------
// Case 4: Brainstorm engine — session lifecycle
// ---------------------------------------------------------------------------

console.log("\nCase 4: Brainstorm engine — session lifecycle");

check("4.1", "Engine: createBrainstormSession is exported", () => {
  assertIncludes(brainstorm, "export function createBrainstormSession(");
});

check("4.2", "Engine: runBrainstormSession is exported and guards on pending status", () => {
  assertIncludes(brainstorm, "export async function runBrainstormSession(");
  const runSection = brainstorm.slice(
    brainstorm.indexOf("export async function runBrainstormSession("),
    brainstorm.indexOf("export function createBrainstormSession"),
  );
  assertIncludes(runSection, `session.status !== "pending"`);
});

check("4.3", "Engine: stopBrainstormSession is exported and guards on active states only", () => {
  assertIncludes(brainstorm, "export function stopBrainstormSession(");
  const stopSection = brainstorm.slice(
    brainstorm.indexOf("export function stopBrainstormSession("),
  );
  assertIncludes(stopSection, `session.status !== "running" && session.status !== "pending"`);
});

check("4.4", "Engine: session start writes an audit event via writeOperationalEvent", () => {
  const runSection = brainstorm.slice(
    brainstorm.indexOf("export async function runBrainstormSession("),
    brainstorm.indexOf("export function createBrainstormSession"),
  );
  assertIncludes(runSection, "writeOperationalEvent(");
  assertIncludes(runSection, "brainstorm_session_started");
});

check("4.5", "Engine: session done writes an audit event", () => {
  const runSection = brainstorm.slice(
    brainstorm.indexOf("export async function runBrainstormSession("),
    brainstorm.indexOf("export function createBrainstormSession"),
  );
  assertIncludes(runSection, "brainstorm_session_done");
});

check("4.6", "Engine: session stop writes an audit event", () => {
  assertIncludes(brainstorm, "brainstorm_session_stopped");
});

check("4.7", "Engine: re-reads session from DB before each round to detect operator stop", () => {
  const runSection = brainstorm.slice(
    brainstorm.indexOf("export async function runBrainstormSession("),
    brainstorm.indexOf("export function createBrainstormSession"),
  );
  assertIncludes(runSection, "getBrainstormSession(sessionId)");
  assertIncludes(runSection, `current.status !== "running"`);
});

// ---------------------------------------------------------------------------
// Case 5: Multi-agent broadcast — parallel dispatch per round
// ---------------------------------------------------------------------------

console.log("\nCase 5: Multi-agent broadcast — real parallel dispatch");

check("5.1", "Engine: runMultiBroadcastRound function exists", () => {
  assertIncludes(brainstorm, "async function runMultiBroadcastRound(");
});

check("5.2", "Engine: multi mode dispatches all agents in parallel via Promise.allSettled", () => {
  const multiSection = brainstorm.slice(
    brainstorm.indexOf("async function runMultiBroadcastRound("),
    brainstorm.indexOf("async function runBrainstormSession("),
  );
  assertIncludes(multiSection, "Promise.allSettled(");
  assertIncludes(multiSection, "executeAgentTurn(agentId, prompt)");
});

check("5.3", "Engine: multi mode creates one turn record per agent before parallel dispatch", () => {
  const multiSection = brainstorm.slice(
    brainstorm.indexOf("async function runMultiBroadcastRound("),
    brainstorm.indexOf("async function runBrainstormSession("),
  );
  assertIncludes(multiSection, "createTurnRecord(");
  // All turn records created first, then allSettled
  const createIdx = multiSection.indexOf("createTurnRecord(");
  const allSettledIdx = multiSection.indexOf("Promise.allSettled(");
  assert(createIdx < allSettledIdx, "turn records must be created before Promise.allSettled fires");
});

check("5.4", "Engine: multi mode only fails session if ALL agents are blocked", () => {
  const multiSection = brainstorm.slice(
    brainstorm.indexOf("async function runMultiBroadcastRound("),
    brainstorm.indexOf("async function runBrainstormSession("),
  );
  assertIncludes(multiSection, "allBlocked");
  assertIncludes(multiSection, "if (allBlocked)");
});

check("5.5", "Engine: single mode uses runSingleRound (separate function from multi)", () => {
  assertIncludes(brainstorm, "async function runSingleRound(");
  // runBrainstormSession dispatches correctly by mode
  const runSection = brainstorm.slice(
    brainstorm.indexOf("export async function runBrainstormSession("),
    brainstorm.indexOf("export function createBrainstormSession"),
  );
  assertIncludes(runSection, `session.mode === "single"`);
  assertIncludes(runSection, "runSingleRound(session, round)");
  assertIncludes(runSection, "runMultiBroadcastRound(session, round)");
});

check("5.6", "Engine: single mode uses SINGLE_PHASES for idea→critique→refinement", () => {
  assertIncludes(brainstorm, 'SINGLE_PHASES: BrainstormPhase[] = ["idea", "critique", "refinement"]');
  const singleSection = brainstorm.slice(
    brainstorm.indexOf("async function runSingleRound("),
    brainstorm.indexOf("async function runMultiBroadcastRound("),
  );
  assertIncludes(singleSection, "SINGLE_PHASES[round % SINGLE_PHASES.length]");
});

// ---------------------------------------------------------------------------
// Case 6: API routes
// ---------------------------------------------------------------------------

console.log("\nCase 6: API routes");

check("6.1", "Sessions route POST: creates session then fires runBrainstormSession via after()", () => {
  assertIncludes(sessionsRoute, `import { after }`);
  assertIncludes(sessionsRoute, "createBrainstormSession(");
  assertIncludes(sessionsRoute, "after(async () => {");
  assertIncludes(sessionsRoute, "runBrainstormSession(sessionId)");
  // after() must come after createBrainstormSession
  const createIdx = sessionsRoute.indexOf("createBrainstormSession(");
  const afterIdx = sessionsRoute.indexOf("after(async () => {");
  assert(afterIdx > createIdx, "after() must fire after createBrainstormSession");
});

check("6.2", "Sessions route POST: validates topic, mode, agentIds", () => {
  assertIncludes(sessionsRoute, `topic is required`);
  assertIncludes(sessionsRoute, `mode must be`);
  assertIncludes(sessionsRoute, `agentIds must be`);
});

check("6.3", "Session detail route: returns session + turns from getBrainstormSessionDetail", () => {
  assertIncludes(sessionRoute, "getBrainstormSessionDetail(id)");
  assertIncludes(sessionRoute, `"Session not found."`, `{ status: 404 }`);
});

check("6.4", "Actions route: stop action calls stopBrainstormSession", () => {
  assertIncludes(actionsRoute, `action === "stop"`);
  assertIncludes(actionsRoute, "stopBrainstormSession(id");
});

// ---------------------------------------------------------------------------
// Case 7: UI components
// ---------------------------------------------------------------------------

console.log("\nCase 7: UI components");

check("7.1", "Page: uses real server component with getAgentsSnapshot + getBrainstormSessions", () => {
  assertIncludes(page, "getAgentsSnapshot");
  assertIncludes(page, "getBrainstormSessions");
  assertIncludes(page, "BrainstormPanel");
  assertNotIncludes(page, "BrainstormProvider");
  assertNotIncludes(page, "BrainstormShell");
});

check("7.2", "Panel: uses ref-based polling (fixes interval not starting before first fetch)", () => {
  assertIncludes(panel, "isTerminalRef");
  assertIncludes(panel, "useRef(false)");
  assertIncludes(panel, "clearInterval(interval)");
  assertIncludes(panel, "TERMINAL_STATUSES");
});

check("7.3", "Panel: polling interval fires regardless of activeDetail state (not gated on isActiveRunning)", () => {
  // The old pattern had `if (!isActiveRunning) return` which broke polling on session list click
  assertNotIncludes(panel, "isActiveRunning");
  // Instead: setInterval always created, cleared via ref when terminal
  assertIncludes(panel, "setInterval(");
});

check("7.4", "Panel: session list click resets activeDetail to null (triggers fresh poll)", () => {
  assertIncludes(panel, "setActiveDetail(null)");
  assertIncludes(panel, "function selectSession(");
});

check("7.5", "SessionView: turn cards grouped by round for multi-agent clarity", () => {
  assertIncludes(sessionView, "groupByRound(");
  assertIncludes(sessionView, "roundNumbers");
});

check("7.6", "SessionView: uses t('common.confirm') and t('common.cancel') — no hardcoded strings", () => {
  assertIncludes(sessionView, `t("common.confirm")`);
  assertIncludes(sessionView, `t("common.cancel")`);
  assertNotIncludes(sessionView, `"Confirm"`);
  assertNotIncludes(sessionView, `"Cancel"`);
});

check("7.7", "SessionView: shows brainstorm.label.broadcastRound label for multi mode rounds", () => {
  assertIncludes(sessionView, `t("brainstorm.label.broadcastRound")`);
  assertIncludes(sessionView, `t("brainstorm.label.agentsThisRound")`);
});

check("7.8", "TurnCard: shows collapsible prompt for operator inspection", () => {
  assertIncludes(turnCard, "<details>");
  assertIncludes(turnCard, `t("brainstorm.label.prompt")`);
  assertIncludes(turnCard, "turn.prompt");
  assertIncludes(turnCard, "<summary");
});

check("7.9", "SessionCreator: validates single=1 agent, multi>=2 agents", () => {
  assertIncludes(creator, `"brainstorm.error.singleOneAgent"`);
  assertIncludes(creator, `"brainstorm.error.multiTwoAgents"`);
});

// ---------------------------------------------------------------------------
// Case 8: i18n coverage
// ---------------------------------------------------------------------------

console.log("\nCase 8: i18n coverage");

check("8.1", "en.ts: common.confirm and common.cancel exist", () => {
  assertIncludes(enI18n, `"common.confirm": "Confirm"`);
  assertIncludes(enI18n, `"common.cancel": "Cancel"`);
});

check("8.2", "zh-Hant.ts: common.confirm and common.cancel exist", () => {
  assertIncludes(zhI18n, `"common.confirm"`);
  assertIncludes(zhI18n, `"common.cancel"`);
});

check("8.3", "en.ts: brainstorm.label.prompt exists", () => {
  assertIncludes(enI18n, `"brainstorm.label.prompt"`);
});

check("8.4", "en.ts: brainstorm.label.broadcastRound and agentsThisRound exist", () => {
  assertIncludes(enI18n, `"brainstorm.label.broadcastRound"`);
  assertIncludes(enI18n, `"brainstorm.label.agentsThisRound"`);
});

check("8.5", "en.ts: all session status keys present", () => {
  for (const s of ["pending", "running", "done", "failed", "stopped"]) {
    assertIncludes(enI18n, `"brainstorm.session.status.${s}"`);
  }
});

check("8.6", "en.ts: all turn status keys present", () => {
  for (const s of ["pending", "running", "done", "failed", "blocked"]) {
    assertIncludes(enI18n, `"brainstorm.turn.status.${s}"`);
  }
});

check("8.7", "zh-Hant.ts: brainstorm label keys match en.ts coverage", () => {
  assertIncludes(zhI18n, `"brainstorm.label.prompt"`);
  assertIncludes(zhI18n, `"brainstorm.label.broadcastRound"`);
  assertIncludes(zhI18n, `"brainstorm.label.agentsThisRound"`);
});

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

const total = passed + failed;
console.log(`\n─────────────────────────────────────────`);
console.log(`  ${passed}/${total} checks passed`);
if (failed > 0) {
  console.log(`  ${failed} FAILED`);
  process.exit(1);
} else {
  console.log(`  All brainstorm smoke checks passed.`);
}
