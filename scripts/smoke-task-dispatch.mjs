/**
 * smoke-task-dispatch.mjs
 *
 * Static analysis smoke test for the task execution loop added in phase 16.
 * Does NOT require a live server or OpenClaw binary.
 * Reads source files directly and verifies wiring at the code level.
 *
 * Run: node scripts/smoke-task-dispatch.mjs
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

const db          = read("lib/db/index.ts");
const types       = read("lib/types/openclaw.ts");
const connector   = read("lib/openclaw/connector.ts");
const tasksRoute  = read("app/api/tasks/[id]/actions/route.ts");
const approvalsRoute = read("app/api/approvals/[id]/actions/route.ts");
const registry    = read("lib/actions/registry.ts");
const taskActions = read("components/tasks/task-actions.tsx");
const pipeline    = read("components/views/workflow-pipeline.tsx");
const enI18n      = read("lib/i18n/en.ts");
const zhI18n      = read("lib/i18n/zh-Hant.ts");

// ---------------------------------------------------------------------------
// Case 1: High-risk task with assigned agent → approve → auto-dispatch → result
// ---------------------------------------------------------------------------

console.log("\nCase 1: High-risk task + assigned agent → approve → auto-dispatch → result stored");

check("1.1", "DB: result column added via ensurePhase16Schema", () => {
  assertIncludes(db, "function ensurePhase16Schema");
  assertIncludes(db, `ALTER TABLE task ADD COLUMN result TEXT`);
});

check("1.2", "DB: ensurePhase16Schema is called from getDb()", () => {
  const getDbSection = db.slice(db.indexOf("export function getDb("));
  assertIncludes(getDbSection, "ensurePhase16Schema(db)");
});

check("1.3", "DB: CREATE TABLE task does NOT have result column (added via migration only)", () => {
  const createTableSection = db.slice(
    db.indexOf("CREATE TABLE IF NOT EXISTS task"),
    db.indexOf("CREATE TABLE IF NOT EXISTS approval"),
  );
  // result column should be absent from the original CREATE TABLE (it's a migration)
  assertNotIncludes(
    createTableSection,
    "result TEXT",
    "result column should be added via ALTER TABLE migration, not in CREATE TABLE — avoids column ordering issues on fresh DBs",
  );
});

check("1.4", "Types: Task type has optional result field", () => {
  assertIncludes(types, "result?: string | null");
});

check("1.5", "Connector: upsertTaskRecord includes result column in INSERT", () => {
  const upsertSection = connector.slice(
    connector.indexOf("function upsertTaskRecord"),
    connector.indexOf("function ensureTaskRecord"),
  );
  assertIncludes(upsertSection, "result");
  assertIncludes(upsertSection, "task.result ?? null");
});

check("1.6", "Connector: dispatchTaskToAgent is exported", () => {
  assertIncludes(connector, "export async function dispatchTaskToAgent(");
});

check("1.7", "Connector: dispatch uses openclaw agent CLI with 60s timeout", () => {
  const dispatchFn = connector.slice(
    connector.indexOf("export async function dispatchTaskToAgent("),
    connector.indexOf("export async function pauseAgent("),
  );
  assertIncludes(dispatchFn, `"agent"`);
  assertIncludes(dispatchFn, `"--agent"`);
  assertIncludes(dispatchFn, `"--message"`);
  assertIncludes(dispatchFn, `"--timeout", "60"`);
  assertIncludes(dispatchFn, "runOpenClaw");
});

check("1.8", "Connector: dispatch sets task.status = done and stores result on success", () => {
  const dispatchFn = connector.slice(
    connector.indexOf("export async function dispatchTaskToAgent("),
    connector.indexOf("export async function pauseAgent("),
  );
  assertIncludes(dispatchFn, `status = 'done'`);
  assertIncludes(dispatchFn, `result = ?`);
  assertIncludes(dispatchFn, "dispatch_task_done");
});

check("1.9", "Approvals route: imports dispatchTaskQueued, backgroundExecuteTask, and getTaskById", () => {
  assertIncludes(approvalsRoute, "dispatchTaskQueued");
  assertIncludes(approvalsRoute, "backgroundExecuteTask");
  assertIncludes(approvalsRoute, "getTaskById");
});

check("1.10", "Approvals route: approve path checks assigned_agent and calls dispatchTaskQueued", () => {
  const approveSection = approvalsRoute.slice(
    approvalsRoute.indexOf(`body.action === "approve"`),
    approvalsRoute.indexOf(`body.action === "reject"`),
  );
  assertIncludes(approveSection, "task?.assigned_agent");
  assertIncludes(approveSection, "dispatchTaskQueued");
  assertIncludes(approveSection, "approval.task_id");
});

// ---------------------------------------------------------------------------
// Case 2: High-risk task WITHOUT assigned agent → approve → in_progress, no dispatch
// ---------------------------------------------------------------------------

console.log("\nCase 2: High-risk task WITHOUT assigned agent → approve → in_progress, no dispatch");

check("2.1", "Approvals route: dispatch only fires when task.assigned_agent is truthy", () => {
  // The guard must be a conditional — dispatch inside an if block checking assigned_agent
  const section = approvalsRoute.slice(
    approvalsRoute.indexOf("if (body.action === \"approve\")"),
    approvalsRoute.indexOf("if (body.action === \"reject\")"),
  );
  assertIncludes(section, "task?.assigned_agent");
  // The dispatch call must be inside the if block, not unconditional
  const dispatchIdx = section.indexOf("dispatchTaskQueued");
  const assignedAgentIdx = section.indexOf("task?.assigned_agent");
  assert(assignedAgentIdx < dispatchIdx, "assigned_agent guard must appear before dispatchTaskQueued call");
});

check("2.2", "Connector: approveRequest still releases task to in_progress unconditionally", () => {
  const approveFn = connector.slice(
    connector.indexOf("export async function approveRequest("),
    connector.indexOf("export async function rejectRequest("),
  );
  assertIncludes(approveFn, `updateTaskAndLog`);
  assertIncludes(approveFn, `"in_progress"`);
  // approveRequest itself should NOT call dispatchTaskToAgent — dispatch is in the route
  assertNotIncludes(
    approveFn,
    "dispatchTaskToAgent",
    "approveRequest connector function should not call dispatchTaskToAgent directly (that's the route's responsibility)",
  );
});

check("2.3", "Connector: dispatchTaskToAgent throws if no assigned_agent", () => {
  const dispatchFn = connector.slice(
    connector.indexOf("export async function dispatchTaskToAgent("),
    connector.indexOf("export async function pauseAgent("),
  );
  assertIncludes(dispatchFn, "no assigned agent");
});

check("2.4", "Approvals route: returns original approvalResult when no agent (no dispatch)", () => {
  // After the auto-dispatch block there must be a plain return of approvalResult
  assertIncludes(approvalsRoute, "return NextResponse.json(approvalResult)");
});

// ---------------------------------------------------------------------------
// Case 3: Manual dispatch via Dispatch button
// ---------------------------------------------------------------------------

console.log("\nCase 3: Manual dispatch via Dispatch button");

check("3.1", "Tasks route: action=dispatch calls dispatchTaskQueued + after(backgroundExecuteTask)", () => {
  assertIncludes(tasksRoute, `body.action === "dispatch"`);
  const dispatchSection = tasksRoute.slice(
    tasksRoute.indexOf(`body.action === "dispatch"`),
    tasksRoute.indexOf(`body.action === "kill"`),
  );
  assertIncludes(dispatchSection, "dispatchTaskQueued(id");
  assertIncludes(dispatchSection, "backgroundExecuteTask(id)");
  assertIncludes(dispatchSection, "after(");
});

check("3.2", "task-actions.tsx: Dispatch button only renders when currentAgent is set", () => {
  // The guard `{currentAgent && (` wraps the dispatch ActionButton — check the full component
  assertIncludes(taskActions, "currentAgent && (");
  // The dispatch action label must appear inside that block (after the guard)
  const guardIdx = taskActions.indexOf("currentAgent && (");
  const dispatchLabelIdx = taskActions.indexOf(`"actions.dispatchTask"`);
  assert(guardIdx < dispatchLabelIdx, "currentAgent guard must appear before dispatch label");
});

check("3.3", "task-actions.tsx: Dispatch button calls action=dispatch endpoint", () => {
  assertIncludes(taskActions, `action: "dispatch"`);
});

check("3.4", "task-actions.tsx: Dispatch button has confirm dialog", () => {
  const dispatchBtn = taskActions.slice(
    taskActions.indexOf("dispatchTask"),
    taskActions.indexOf("actions.rerun"),
  );
  assertIncludes(dispatchBtn, "task.dispatchConfirm");
});

check("3.5", "Connector: dispatchTaskToAgent maps to main_agent_turn capability", () => {
  // Find the dispatch_task routing block inside getActionCapability
  assertIncludes(connector, `action === "dispatch_task"`);
  // The dispatch_task block must return capabilities.main_agent_turn
  const dispatchCapIdx = connector.indexOf(`action === "dispatch_task"`);
  const snippet = connector.slice(dispatchCapIdx, dispatchCapIdx + 120);
  assertIncludes(snippet, "capabilities.main_agent_turn");
});

check("3.6", "Registry: dispatch_task action entry exists with correct risk and confirmation", () => {
  assertIncludes(registry, `key: "dispatch_task"`);
  assertIncludes(registry, `"actions.dispatchTask"`);
  assertIncludes(registry, `"actionDesc.dispatch_task"`);
  // dispatch is medium risk and requires confirmation
  const dispatchEntry = registry.slice(
    registry.indexOf(`key: "dispatch_task"`),
    registry.indexOf(`key: "create_task"`),
  );
  assertIncludes(dispatchEntry, `risk: "medium"`);
  assertIncludes(dispatchEntry, `requiresConfirmation: true`);
  assertIncludes(dispatchEntry, `allowedInSafeMode: false`);
});

check("3.7", "Registry: dispatch_task is in AUDITED_ACTION_KEYS", () => {
  const keysSection = registry.slice(
    registry.indexOf("const AUDITED_ACTION_KEYS"),
    registry.indexOf("] as const") !== -1
      ? registry.indexOf("] as const")
      : registry.indexOf("];\n\n"),
  );
  assertIncludes(keysSection, `"dispatch_task"`);
});

// ---------------------------------------------------------------------------
// Case 4: Rerun with assigned agent → auto-dispatch
// ---------------------------------------------------------------------------

console.log("\nCase 4: Rerun with assigned agent → auto-dispatch");

check("4.1", "Tasks route: rerun path checks assigned_agent and calls dispatchTaskQueued", () => {
  const rerunSection = tasksRoute.slice(
    tasksRoute.indexOf(`body.action === "rerun"`),
    tasksRoute.indexOf(`body.action === "dispatch"`),
  );
  assertIncludes(rerunSection, "rerunTask(id");
  assertIncludes(rerunSection, "task?.assigned_agent");
  assertIncludes(rerunSection, "dispatchTaskQueued(id");
  assertIncludes(rerunSection, "backgroundExecuteTask(id)");
  assertIncludes(rerunSection, "after(");
});

check("4.2", "Tasks route: rerun auto-dispatch only fires if rerunResult.ok", () => {
  const rerunSection = tasksRoute.slice(
    tasksRoute.indexOf(`body.action === "rerun"`),
    tasksRoute.indexOf(`body.action === "dispatch"`),
  );
  assertIncludes(rerunSection, "rerunResult.ok");
  const okIdx = rerunSection.indexOf("rerunResult.ok");
  const dispatchIdx = rerunSection.indexOf("dispatchTaskQueued");
  assert(okIdx < dispatchIdx, "rerunResult.ok guard must appear before dispatchTaskQueued call");
});

check("4.3", "Tasks route: rerun returns original result when no agent assigned", () => {
  assertIncludes(tasksRoute, "return NextResponse.json(rerunResult)");
});

check("4.4", "Connector: rerunTask itself does NOT call dispatchTaskToAgent (dispatch is route responsibility)", () => {
  const rerunFn = connector.slice(
    connector.indexOf("export async function rerunTask("),
    connector.indexOf("export async function killTask("),
  );
  assertNotIncludes(
    rerunFn,
    "dispatchTaskToAgent",
    "rerunTask connector function should not call dispatchTaskToAgent — that belongs in the route layer",
  );
});

// ---------------------------------------------------------------------------
// Case 5: Failure path — dispatch failure → task.status = failed, truthful semantics
// ---------------------------------------------------------------------------

console.log("\nCase 5: Failure path — CLI failure → task.status = failed, truthful semantics");

check("5.1", "Connector: dispatch catch block sets status = failed and last_error", () => {
  const dispatchFn = connector.slice(
    connector.indexOf("export async function dispatchTaskToAgent("),
    connector.indexOf("export async function pauseAgent("),
  );
  assertIncludes(dispatchFn, `status = 'failed'`);
  assertIncludes(dispatchFn, `last_error = ?`);
  assertIncludes(dispatchFn, "dispatch_task_failed");
});

check("5.2", "Connector: dispatch failure result has status: 'failed' const", () => {
  const dispatchFn = connector.slice(
    connector.indexOf("export async function dispatchTaskToAgent("),
    connector.indexOf("export async function pauseAgent("),
  );
  assertIncludes(dispatchFn, `status: "failed" as const`);
});

check("5.3", "Connector: dispatch failure result does NOT store a result value", () => {
  const dispatchFn = connector.slice(
    connector.indexOf("export async function dispatchTaskToAgent("),
    connector.indexOf("export async function pauseAgent("),
  );
  // The failure DB update must set result = NULL, not a value
  assertIncludes(dispatchFn, "result = NULL");
});

check("5.4", "Connector: blocked path (CLI unavailable) returns status = blocked, not completed", () => {
  const dispatchFn = connector.slice(
    connector.indexOf("export async function dispatchTaskToAgent("),
    connector.indexOf("export async function pauseAgent("),
  );
  assertIncludes(dispatchFn, `status: "blocked" as const`);
  assertNotIncludes(
    dispatchFn.slice(0, dispatchFn.indexOf(`status: "blocked" as const`) + 50),
    `status: "completed"`,
    "blocked path must not return completed status",
  );
});

check("5.5", "Connector: blocked path writes a warning event, not an info event", () => {
  const dispatchFn = connector.slice(
    connector.indexOf("export async function dispatchTaskToAgent("),
    connector.indexOf("export async function pauseAgent("),
  );
  assertIncludes(dispatchFn, `"warning", "dispatch_task_blocked"`);
});

check("5.6", "Connector: success path does NOT set last_error (cleared to NULL)", () => {
  const dispatchFn = connector.slice(
    connector.indexOf("export async function dispatchTaskToAgent("),
    connector.indexOf("export async function pauseAgent("),
  );
  // Success DB update clears last_error
  assertIncludes(dispatchFn, "last_error = NULL");
});

// ---------------------------------------------------------------------------
// Case 6: Result display in UI
// ---------------------------------------------------------------------------

console.log("\nCase 6: Result stored and rendered in task detail panel");

check("6.1", "workflow-pipeline.tsx: imports TaskExecution type", () => {
  assertIncludes(pipeline, "TaskExecution");
});

check("6.2", "workflow-pipeline.tsx: accepts executions prop", () => {
  assertIncludes(pipeline, "executions: TaskExecution[]");
  assertIncludes(pipeline, "executions,");
});

check("6.3", "workflow-pipeline.tsx: renders Execution History section", () => {
  assertIncludes(pipeline, `t("task.executions")`);
  assertIncludes(pipeline, `t("task.noExecutions")`);
});

check("6.4", "workflow-pipeline.tsx: renders per-attempt output in <pre> block", () => {
  assertIncludes(pipeline, "exec.output");
  assertIncludes(pipeline, "<pre");
});

check("6.5", "workflow-pipeline.tsx: shows attempt number and agent for each execution", () => {
  assertIncludes(pipeline, `t("task.executionAttempt"`);
  assertIncludes(pipeline, "exec.agent_id");
});

check("6.6", "workflow-pipeline.tsx: shows assigned agent and run count in task summary", () => {
  assertIncludes(pipeline, `t("task.assignedAgent")`);
  assertIncludes(pipeline, `t("task.runCount"`);
});

check("6.7", "tasks page: imports and calls getTaskExecutions", () => {
  const page = read("app/(dashboard)/tasks/page.tsx");
  assertIncludes(page, "getTaskExecutions");
  assertIncludes(page, "executions");
});

check("6.8", "tasks page: passes executions to WorkflowPipeline", () => {
  const page = read("app/(dashboard)/tasks/page.tsx");
  assertIncludes(page, "executions={executions}");
});

check("6.9", "i18n en.ts: has all task execution keys", () => {
  assertIncludes(enI18n, `"task.executions"`);
  assertIncludes(enI18n, `"task.noExecutions"`);
  assertIncludes(enI18n, `"task.executionAttempt"`);
  assertIncludes(enI18n, `"task.executionStatus.done"`);
  assertIncludes(enI18n, `"task.executionStatus.failed"`);
  assertIncludes(enI18n, `"task.executionStatus.blocked"`);
  assertIncludes(enI18n, `"task.assignedAgent"`);
  assertIncludes(enI18n, `"task.runCount"`);
});

check("6.10", "i18n zh-Hant.ts: has all task execution keys", () => {
  assertIncludes(zhI18n, `"task.executions"`);
  assertIncludes(zhI18n, `"task.noExecutions"`);
  assertIncludes(zhI18n, `"task.executionAttempt"`);
  assertIncludes(zhI18n, `"task.executionStatus.done"`);
  assertIncludes(zhI18n, `"task.executionStatus.failed"`);
  assertIncludes(zhI18n, `"task.executionStatus.blocked"`);
  assertIncludes(zhI18n, `"task.assignedAgent"`);
  assertIncludes(zhI18n, `"task.runCount"`);
});

// ---------------------------------------------------------------------------
// Case 7: Execution durability — task_execution table and writeTaskExecution
// ---------------------------------------------------------------------------

console.log("\nCase 7: Execution durability — task_execution table and per-attempt writes");

check("7.1", "DB: task_execution table created in ensurePhase16Schema", () => {
  const phase16 = db.slice(
    db.indexOf("function ensurePhase16Schema"),
    db.indexOf("function seedTable"),
  );
  assertIncludes(phase16, "CREATE TABLE IF NOT EXISTS task_execution");
  assertIncludes(phase16, "task_id TEXT NOT NULL");
  assertIncludes(phase16, "agent_id TEXT NOT NULL");
  assertIncludes(phase16, "attempt INTEGER NOT NULL");
  assertIncludes(phase16, "status TEXT NOT NULL");
  assertIncludes(phase16, "output TEXT");
  assertIncludes(phase16, "error TEXT");
  assertIncludes(phase16, "dispatched_at TEXT NOT NULL");
  assertIncludes(phase16, "completed_at TEXT");
});

check("7.2", "DB: task_execution has an index on (task_id, dispatched_at DESC)", () => {
  assertIncludes(db, "idx_task_execution_task_id_dispatched_at");
  assertIncludes(db, "ON task_execution(task_id, dispatched_at DESC)");
});

check("7.3", "Types: TaskExecution and TaskExecutionStatus are exported", () => {
  assertIncludes(types, "export type TaskExecutionStatus");
  assertIncludes(types, "export type TaskExecution = {");
  assertIncludes(types, "attempt: number");
  assertIncludes(types, "dispatched_at: string");
  assertIncludes(types, "completed_at: string | null");
});

check("7.4", "Connector: getTaskExecutions is exported and queries task_execution by task_id", () => {
  assertIncludes(connector, "export function getTaskExecutions(");
  assertIncludes(connector, "SELECT * FROM task_execution WHERE task_id = ?");
  assertIncludes(connector, "ORDER BY dispatched_at DESC");
});

check("7.5", "Connector: writeTaskExecution inserts into task_execution table", () => {
  assertIncludes(connector, "INSERT INTO task_execution");
  assertIncludes(connector, "function writeTaskExecution(");
});

check("7.6", "Connector: dispatchTaskToAgent counts existing executions for attempt number", () => {
  const dispatchFn = connector.slice(
    connector.indexOf("export async function dispatchTaskToAgent("),
    connector.indexOf("export async function pauseAgent("),
  );
  assertIncludes(dispatchFn, "countTaskExecutions(taskId)");
  assertIncludes(dispatchFn, "attempt");
});

check("7.7", "Connector: dispatchTaskToAgent writes execution row for all three outcomes (done/failed/blocked)", () => {
  const dispatchFn = connector.slice(
    connector.indexOf("export async function dispatchTaskToAgent("),
    connector.indexOf("// --- Async execution v2 ---"),
  );
  // blocked path
  assertIncludes(dispatchFn, `status: "blocked"`);
  // failed path
  assertIncludes(dispatchFn, `status: "failed"`);
  // done path
  assertIncludes(dispatchFn, `status: "done"`);
  // All three should call writeTaskExecution
  const count = (dispatchFn.match(/writeTaskExecution\(/g) ?? []).length;
  assert(count === 3, `Expected 3 writeTaskExecution calls (one per outcome), found ${count}`);
});

check("7.8", "Connector: dispatch events include attempt number in message", () => {
  const dispatchFn = connector.slice(
    connector.indexOf("export async function dispatchTaskToAgent("),
    connector.indexOf("export async function pauseAgent("),
  );
  assertIncludes(dispatchFn, "attempt ${attempt}");
});

// ---------------------------------------------------------------------------
// Case 8: Async execution v2 — queued/running status model
// ---------------------------------------------------------------------------

console.log("\nCase 8: Async execution v2 — queued/running status model");

check("8.1", "Types: TaskStatus includes queued and running", () => {
  assertIncludes(types, `"queued"`);
  assertIncludes(types, `"running"`);
  const taskStatusSection = types.slice(
    types.indexOf("export type TaskStatus ="),
    types.indexOf("export type RiskLevel"),
  );
  assertIncludes(taskStatusSection, "queued");
  assertIncludes(taskStatusSection, "running");
});

check("8.2", "Types: TaskExecutionStatus includes queued and running", () => {
  const execStatusLine = types.slice(
    types.indexOf("export type TaskExecutionStatus"),
    types.indexOf("export type TaskExecution = {"),
  );
  assertIncludes(execStatusLine, `"queued"`);
  assertIncludes(execStatusLine, `"running"`);
});

check("8.3", "Connector: dispatchTaskQueued is exported and returns fast (sets status=queued)", () => {
  assertIncludes(connector, "export async function dispatchTaskQueued(");
  const queuedFn = connector.slice(
    connector.indexOf("export async function dispatchTaskQueued("),
    connector.indexOf("export async function backgroundExecuteTask("),
  );
  assertIncludes(queuedFn, `status = 'queued'`);
  assertIncludes(queuedFn, `status: "queued" as const`);
  assertIncludes(queuedFn, "dispatch_task_queued");
  // Must NOT contain runOpenClawAsync — that belongs in backgroundExecuteTask
  assertNotIncludes(queuedFn, "runOpenClawAsync", "dispatchTaskQueued must not call runOpenClawAsync — it should only queue");
});

check("8.4", "Connector: backgroundExecuteTask is exported and handles running→done/failed", () => {
  assertIncludes(connector, "export async function backgroundExecuteTask(");
  const bgFn = connector.slice(
    connector.indexOf("export async function backgroundExecuteTask("),
    connector.indexOf("export async function pauseAgent("),
  );
  assertIncludes(bgFn, `status = 'running'`);
  assertIncludes(bgFn, `status = 'done'`);
  assertIncludes(bgFn, `status = 'failed'`);
  assertIncludes(bgFn, "runOpenClawAsync");
  assertIncludes(bgFn, "dispatch_task_running");
  assertIncludes(bgFn, "dispatch_task_done");
  assertIncludes(bgFn, "dispatch_task_failed");
});

check("8.5", "Connector: backgroundExecuteTask guards against missing queued row (idempotency)", () => {
  const bgFn = connector.slice(
    connector.indexOf("export async function backgroundExecuteTask("),
    connector.indexOf("export async function pauseAgent("),
  );
  assertIncludes(bgFn, "status = 'queued'");
  // Must guard: if no row, bail
  assertIncludes(bgFn, "if (!execRow)");
  // Must guard: if task.status !== queued, bail
  assertIncludes(bgFn, `task.status !== "queued"`);
});

check("8.6", "Connector: backgroundExecuteTask updates task_execution row (not inserts)", () => {
  const bgFn = connector.slice(
    connector.indexOf("export async function backgroundExecuteTask("),
    connector.indexOf("export async function pauseAgent("),
  );
  // Should UPDATE the existing execution row, not insert a new one
  assertIncludes(bgFn, "UPDATE task_execution SET status = 'running'");
  assertIncludes(bgFn, "UPDATE task_execution SET status = 'done'");
  assertIncludes(bgFn, "UPDATE task_execution SET status = 'failed'");
  assertNotIncludes(bgFn, "INSERT INTO task_execution", "backgroundExecuteTask must UPDATE not INSERT execution rows");
});

check("8.7", "Connector: runOpenClawAsync uses promisify + execFile (non-blocking)", () => {
  assertIncludes(connector, "import { execFileSync, execFile } from \"node:child_process\"");
  assertIncludes(connector, "import { promisify } from \"node:util\"");
  assertIncludes(connector, "const execFileAsync = promisify(execFile)");
  assertIncludes(connector, "async function runOpenClawAsync(");
  assertIncludes(connector, "await execFileAsync(OPENCLAW_BIN");
});

check("8.8", "API routes: import after from next/server", () => {
  assertIncludes(tasksRoute, `import { after } from "next/server"`);
  assertIncludes(approvalsRoute, `import { after } from "next/server"`);
});

check("8.9", "API routes: after() fires backgroundExecuteTask only when not blocked", () => {
  // Tasks route: blocked check before after()
  const tasksDispatchSection = tasksRoute.slice(
    tasksRoute.indexOf(`body.action === "dispatch"`),
    tasksRoute.indexOf(`body.action === "kill"`),
  );
  assertIncludes(tasksDispatchSection, `"blocked"`);
  assertIncludes(tasksDispatchSection, "after(");
  // after must appear after blocked check
  const blockedIdx = tasksDispatchSection.indexOf(`"blocked"`);
  const afterIdx = tasksDispatchSection.indexOf("after(");
  assert(blockedIdx < afterIdx, "blocked check must guard after() call in dispatch");
});

check("8.10", "Kanban board: queued and running columns defined", () => {
  const kanban = read("components/tasks/task-kanban-board.tsx");
  assertIncludes(kanban, `["queued", "enum.taskStatus.queued"]`);
  assertIncludes(kanban, `["running", "enum.taskStatus.running"]`);
});

check("8.11", "i18n en.ts: queued and running labels for both taskStatus and executionStatus", () => {
  assertIncludes(enI18n, `"enum.taskStatus.queued": `);
  assertIncludes(enI18n, `"enum.taskStatus.running": `);
  assertIncludes(enI18n, `"task.executionStatus.queued": `);
  assertIncludes(enI18n, `"task.executionStatus.running": `);
});

check("8.12", "i18n zh-Hant.ts: queued and running labels for both taskStatus and executionStatus", () => {
  assertIncludes(zhI18n, `"enum.taskStatus.queued": `);
  assertIncludes(zhI18n, `"enum.taskStatus.running": `);
  assertIncludes(zhI18n, `"task.executionStatus.queued": `);
  assertIncludes(zhI18n, `"task.executionStatus.running": `);
});

check("8.13", "workflow-pipeline.tsx: executionStatusTone handles running and queued", () => {
  assertIncludes(pipeline, `status === "running"`);
  assertIncludes(pipeline, `status === "queued"`);
});

// ---------------------------------------------------------------------------
// Case 9: Transaction hardening — queued state + execution row are atomic
// ---------------------------------------------------------------------------

console.log("\nCase 9: Transaction hardening — queued state + execution row atomicity");

check("9.1", "Connector: dispatchTaskQueued wraps task UPDATE + writeTaskExecution in a transaction", () => {
  const queuedFn = connector.slice(
    connector.indexOf("export async function dispatchTaskQueued("),
    connector.indexOf("export async function backgroundExecuteTask("),
  );
  // Must use database().transaction(...)()
  assertIncludes(queuedFn, "database().transaction(");
  // The UPDATE and the writeTaskExecution call must both be inside the transaction block
  const txStart = queuedFn.indexOf("database().transaction(");
  const txEnd = queuedFn.indexOf(")();", txStart);
  assert(txEnd > txStart, "transaction block must be closed with ()()");
  const txBody = queuedFn.slice(txStart, txEnd);
  assertIncludes(txBody, "UPDATE task SET status = 'queued'");
  assertIncludes(txBody, "writeTaskExecution(");
});

check("9.2", "Connector: writeEvent for dispatch_task_queued is OUTSIDE the transaction (non-critical write)", () => {
  const queuedFn = connector.slice(
    connector.indexOf("export async function dispatchTaskQueued("),
    connector.indexOf("export async function backgroundExecuteTask("),
  );
  const txStart = queuedFn.indexOf("database().transaction(");
  const txClose = queuedFn.indexOf(")();", txStart) + 4; // position after ()()
  const afterTx = queuedFn.slice(txClose);
  // writeEvent should appear after the transaction closes, not inside it
  assertIncludes(afterTx, "dispatch_task_queued");
  // Confirm it is NOT inside the transaction body
  const txBody = queuedFn.slice(txStart, txClose);
  assertNotIncludes(txBody, "dispatch_task_queued", "writeEvent must be outside the transaction — it is non-critical and must not roll back the task state");
});

check("9.3", "Connector: blocked path does NOT use a transaction (execution row + completed_at are self-consistent)", () => {
  const queuedFn = connector.slice(
    connector.indexOf("export async function dispatchTaskQueued("),
    connector.indexOf("export async function backgroundExecuteTask("),
  );
  // The blocked path writes a single completed execution row (no task status change)
  // so no transaction is needed — verify we have exactly one database().transaction( call
  const txCount = (queuedFn.match(/database\(\)\.transaction\(/g) ?? []).length;
  assert(txCount === 1, `Expected exactly 1 transaction in dispatchTaskQueued (the queued path), found ${txCount}`);
});

check("9.4", "Connector: backgroundExecuteTask !execRow guard makes stuck-queued-no-row case safe", () => {
  const bgFn = connector.slice(
    connector.indexOf("export async function backgroundExecuteTask("),
    connector.indexOf("export async function pauseAgent("),
  );
  // The guard that bails when no queued execution row exists
  assertIncludes(bgFn, "if (!execRow) return;");
  // This guard must appear before any DB mutation (the status = 'running' update)
  const guardIdx = bgFn.indexOf("if (!execRow) return;");
  const runningIdx = bgFn.indexOf("status = 'running'");
  assert(guardIdx < runningIdx, "!execRow guard must appear before the 'running' status update");
});

// ---------------------------------------------------------------------------
// Case 10: Workflow hardening — audit noise cleanup + recovery path
// ---------------------------------------------------------------------------

console.log("\nCase 10: Workflow hardening — audit noise cleanup + recovery path");

check("10.1", "Connector: approveRequest skips in_progress write when task has an assigned agent", () => {
  const approveFn = connector.slice(
    connector.indexOf("export async function approveRequest("),
    connector.indexOf("export async function rejectRequest("),
  );
  // Must have the assigned_agent guard before updateTaskAndLog
  assertIncludes(approveFn, "linkedTask?.assigned_agent");
  assertIncludes(approveFn, "updateTaskAndLog");
  const agentCheckIdx = approveFn.indexOf("linkedTask?.assigned_agent");
  const updateIdx = approveFn.indexOf("updateTaskAndLog");
  assert(agentCheckIdx < updateIdx, "assigned_agent guard must appear before updateTaskAndLog call");
  // updateTaskAndLog must be inside the !assigned_agent branch
  assertIncludes(approveFn, "if (!linkedTask?.assigned_agent)");
});

check("10.2", "Connector: approveRequest still calls updateTaskAndLog when no agent assigned", () => {
  // The updateTaskAndLog for in_progress must still exist — gated, not removed
  const approveFn = connector.slice(
    connector.indexOf("export async function approveRequest("),
    connector.indexOf("export async function rejectRequest("),
  );
  assertIncludes(approveFn, `updateTaskAndLog(approval.task_id, "in_progress"`);
});

check("10.3", "Connector: recoverTask is exported", () => {
  assertIncludes(connector, "export async function recoverTask(");
});

check("10.4", "Connector: recoverTask guards against non-stuck tasks", () => {
  const recoverFn = connector.slice(
    connector.indexOf("export async function recoverTask("),
    connector.indexOf("export async function getApprovals("),
  );
  assertIncludes(recoverFn, `task.status !== "queued" && task.status !== "running"`);
  assertIncludes(recoverFn, "Recovery only applies to queued or running tasks.");
});

check("10.5", "Connector: recoverTask closes open execution rows (UPDATE not INSERT)", () => {
  const recoverFn = connector.slice(
    connector.indexOf("export async function recoverTask("),
    connector.indexOf("export async function getApprovals("),
  );
  assertIncludes(recoverFn, "UPDATE task_execution SET status = 'failed'");
  assertIncludes(recoverFn, "(status = 'queued' OR status = 'running')");
  assertNotIncludes(recoverFn, "INSERT INTO task_execution", "recoverTask must UPDATE not INSERT execution rows");
});

check("10.6", "Connector: recoverTask sets task.status = failed and last_error", () => {
  const recoverFn = connector.slice(
    connector.indexOf("export async function recoverTask("),
    connector.indexOf("export async function getApprovals("),
  );
  assertIncludes(recoverFn, "UPDATE task SET status = 'failed'");
  assertIncludes(recoverFn, "last_error = ?");
  assertIncludes(recoverFn, "result = NULL");
  assertIncludes(recoverFn, "recover_task");
  assertIncludes(recoverFn, "recovered from stuck");
});

check("10.7", "Registry: recover_task entry exists with correct risk, confirmation, and tone", () => {
  const recoveryEntry = registry.slice(
    registry.indexOf(`key: "recover_task"`),
    registry.indexOf(`key: "dispatch_task"`),
  );
  assertIncludes(recoveryEntry, `risk: "medium"`);
  assertIncludes(recoveryEntry, `requiresConfirmation: true`);
  assertIncludes(recoveryEntry, `tone: "danger"`);
});

check("10.8", "Registry: recover_task is in AUDITED_ACTION_KEYS", () => {
  const keysSection = registry.slice(
    registry.indexOf("const AUDITED_ACTION_KEYS"),
    registry.indexOf("] as const"),
  );
  assertIncludes(keysSection, `"recover_task"`);
});

check("10.9", "Tasks route: recover action calls recoverTask", () => {
  assertIncludes(tasksRoute, `body.action === "recover"`);
  const recoverSection = tasksRoute.slice(
    tasksRoute.indexOf(`body.action === "recover"`),
    tasksRoute.indexOf("return jsonError"),
  );
  assertIncludes(recoverSection, "recoverTask(id");
});

check("10.10", "task-actions.tsx: Recover button only renders for queued or running, has confirm and danger tone", () => {
  const guardSection = taskActions.slice(
    taskActions.indexOf(`currentStatus === "queued"`),
    taskActions.indexOf(`actions.kill`),
  );
  assertIncludes(guardSection, `currentStatus === "queued" || currentStatus === "running"`);
  assertIncludes(guardSection, `action: "recover"`);
  assertIncludes(guardSection, `actions.recoverTask`);
  assertIncludes(guardSection, `tone="danger"`);
  assertIncludes(guardSection, `task.recoverConfirm`);
  // Kill button must be outside the guard
  const recoverGuardEnd = taskActions.indexOf(`actions.recoverTask`);
  const killButtonIdx = taskActions.lastIndexOf(`actions.kill`);
  assert(killButtonIdx > recoverGuardEnd, "kill button must be outside the queued/running guard");
});

check("10.11", "i18n en.ts: recoverTask label and description present", () => {
  assertIncludes(enI18n, `"actions.recoverTask"`);
  assertIncludes(enI18n, `"actionDesc.recover_task"`);
});

check("10.12", "i18n zh-Hant.ts: recoverTask label and description present", () => {
  assertIncludes(zhI18n, `"actions.recoverTask"`);
  assertIncludes(zhI18n, `"actionDesc.recover_task"`);
});

// ---------------------------------------------------------------------------
// Case 11: Result normalization v2.1 — structured summary + operator readability
// ---------------------------------------------------------------------------

console.log("\nCase 11: Result normalization v2.1 — structured summary + operator readability");

const executionParser = read("lib/parsers/execution.ts");

check("11.1", "Parser: normalizeExecutionOutput is exported from lib/parsers/execution.ts", () => {
  assertIncludes(executionParser, "export function normalizeExecutionOutput(");
  assertIncludes(executionParser, "export type ExecutionOutcome");
  assertIncludes(executionParser, "export type ExecutionNormalized");
});

check("11.2", "Parser: JSON extraction tries message, summary, result, content, text fields", () => {
  assertIncludes(executionParser, `"summary", "message", "result", "content", "text"`);
});

check("11.3", "Parser: outcome maps done → completed, failed → failed, blocked → blocked", () => {
  assertIncludes(executionParser, `case "done": return "completed"`);
  assertIncludes(executionParser, `case "failed": return "failed"`);
  assertIncludes(executionParser, `case "blocked": return "blocked"`);
  assertIncludes(executionParser, `case "queued": return "queued"`);
  assertIncludes(executionParser, `case "running": return "running"`);
});

check("11.4", "Parser: error takes priority over output for summary on failed/blocked", () => {
  const errorPrioritySection = executionParser.slice(
    executionParser.indexOf("normalizeExecutionOutput("),
    executionParser.indexOf("function statusToOutcome"),
  );
  assertIncludes(errorPrioritySection, "error && error.trim()");
  // Error check must come before output check
  const errorIdx = errorPrioritySection.indexOf("error && error.trim()");
  const outputIdx = errorPrioritySection.indexOf("if (!output");
  assert(errorIdx < outputIdx, "error priority check must come before output null check");
});

check("11.5", "Parser: truncates to MAX_SUMMARY characters with ellipsis", () => {
  assertIncludes(executionParser, "MAX_SUMMARY");
  assertIncludes(executionParser, `"…"`);
});

check("11.6", "DB: summary and outcome columns added via ensureTaskExecutionV21Schema", () => {
  assertIncludes(db, "function ensureTaskExecutionV21Schema(");
  assertIncludes(db, `ADD COLUMN summary TEXT`);
  assertIncludes(db, `ADD COLUMN outcome TEXT`);
});

check("11.7", "DB: ensureTaskExecutionV21Schema called from getDb() before brainstorm schema", () => {
  const getDbSection = db.slice(db.indexOf("export function getDb("));
  assertIncludes(getDbSection, "ensureTaskExecutionV21Schema(db)");
  const v21Idx = getDbSection.indexOf("ensureTaskExecutionV21Schema(db)");
  const brainstormIdx = getDbSection.indexOf("ensureBrainstormSchema(db)");
  assert(v21Idx < brainstormIdx, "v21 schema must be called before brainstorm schema");
});

check("11.8", "Types: TaskExecution includes summary and outcome fields", () => {
  const execType = types.slice(
    types.indexOf("export type TaskExecution = {"),
    types.indexOf("};", types.indexOf("export type TaskExecution = {")),
  );
  assertIncludes(execType, "summary: string | null");
  assertIncludes(execType, "outcome: string | null");
});

check("11.9", "Connector: normalizeExecutionOutput imported from parsers/execution", () => {
  assertIncludes(connector, `from "@/lib/parsers/execution"`);
  assertIncludes(connector, "normalizeExecutionOutput");
});

check("11.10", "Connector: writeTaskExecution stores summary and outcome in INSERT", () => {
  const writeSection = connector.slice(
    connector.indexOf("function writeTaskExecution("),
    connector.indexOf("export function getTaskExecutions("),
  );
  assertIncludes(writeSection, "normalizeExecutionOutput(exec.output, exec.error, exec.status)");
  assertIncludes(writeSection, "summary, outcome, dispatched_at, completed_at");
});

check("11.11", "Connector: backgroundExecuteTask stores summary+outcome on done path", () => {
  const bgSection = connector.slice(
    connector.indexOf("export async function backgroundExecuteTask("),
    connector.indexOf("export async function pauseAgent("),
  );
  assertIncludes(bgSection, "normalizeExecutionOutput(output, null, \"done\")");
  assertIncludes(bgSection, "doneSummary, doneOutcome");
  assertIncludes(bgSection, "summary = ?, outcome = ?");
});

check("11.12", "Connector: backgroundExecuteTask stores summary+outcome on failed path", () => {
  const bgSection = connector.slice(
    connector.indexOf("export async function backgroundExecuteTask("),
    connector.indexOf("export async function pauseAgent("),
  );
  assertIncludes(bgSection, `normalizeExecutionOutput(null, errMsg, "failed")`);
  assertIncludes(bgSection, "errSummary, errOutcome");
});

check("11.13", "UI: workflow-pipeline shows summary section with label", () => {
  assertIncludes(pipeline, `t("task.label.summary")`);
  assertIncludes(pipeline, "exec.summary");
});

check("11.14", "UI: workflow-pipeline uses details/summary for raw output (collapsible)", () => {
  assertIncludes(pipeline, "<details");
  assertIncludes(pipeline, `t("task.label.rawOutput")`);
  assertIncludes(pipeline, "<summary");
});

check("11.15", "UI: workflow-pipeline distinguishes latest attempt visually from prior", () => {
  assertIncludes(pipeline, `t("task.label.latestAttempt")`);
  assertIncludes(pipeline, "isLatest");
  assertIncludes(pipeline, `border-white/12`);  // latest has stronger border
});

check("11.16", "UI: blocked status renders as danger tone (not warning)", () => {
  const toneSection = pipeline.slice(
    pipeline.indexOf("function executionStatusTone("),
    pipeline.indexOf("function executionStatusLabel("),
  );
  assertIncludes(toneSection, `if (status === "blocked") return "danger"`);
});

check("11.17", "i18n en.ts: outcome keys for completed, failed, blocked present", () => {
  assertIncludes(enI18n, `"task.outcome.completed"`);
  assertIncludes(enI18n, `"task.outcome.failed"`);
  assertIncludes(enI18n, `"task.outcome.blocked"`);
  assertIncludes(enI18n, `"task.label.summary"`);
  assertIncludes(enI18n, `"task.label.rawOutput"`);
  assertIncludes(enI18n, `"task.label.latestAttempt"`);
  assertIncludes(enI18n, `"task.label.noSummary"`);
});

check("11.18", "i18n zh-Hant.ts: outcome keys present with Chinese text", () => {
  assertIncludes(zhI18n, `"task.outcome.completed"`);
  assertIncludes(zhI18n, `"task.outcome.blocked"`);
  assertIncludes(zhI18n, `"task.label.summary"`);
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
  console.log(`  All task dispatch smoke checks passed.`);
}
