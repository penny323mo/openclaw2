import "server-only";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { readIndexedFiles } from "@/lib/parsers/files";
import { DB_PATH, DOCS_DIR, LOGS_DIR, MEMORY_DIR } from "@/lib/store/constants";

let db: Database.Database | null = null;

type SeedAgent = [string, string, string, string, string, string, string, string, string];
type SeedTask = [string, string, string, string, string | null, string, number, string, number, number, string | null, string, string, string | null];
type SeedApproval = [string, string | null, string, string, string, string, string, string, string, string | null];
type SeedSchedule = [string, string, string, string, string, number, string | null, string | null, number, string | null];
type SeedEvent = [string, string, string, string | null, string, string, string, string | null, string | null];
type SeedIncident = [string, string, string, string, string, string | null, string | null, string | null, string | null, string | null, string, string | null, string];
type SeedAudit = [string, string, string, string, string, string, string];
type SeedProject = [string, string, string, string, number, number, string, string];
type SeedTeam = [string, string, string, string | null, string, string, string];

function isoHoursAgo(hours: number) {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

function ensureFilesystem() {
  [path.dirname(DB_PATH), MEMORY_DIR, DOCS_DIR, LOGS_DIR].forEach((directory) => {
    fs.mkdirSync(directory, { recursive: true });
  });
}

function createTables(database: Database.Database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS agent (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      model TEXT NOT NULL,
      machine TEXT NOT NULL,
      permissions TEXT NOT NULL,
      status TEXT NOT NULL,
      last_active TEXT NOT NULL,
      heartbeat_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS task (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      created_by TEXT NOT NULL,
      assigned_agent TEXT,
      status TEXT NOT NULL,
      priority INTEGER NOT NULL,
      risk_level TEXT NOT NULL,
      requires_approval INTEGER NOT NULL,
      retry_count INTEGER NOT NULL,
      last_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      project_id TEXT
    );
    CREATE TABLE IF NOT EXISTS approval (
      id TEXT PRIMARY KEY,
      task_id TEXT,
      agent TEXT NOT NULL,
      action_type TEXT NOT NULL,
      risk_level TEXT NOT NULL,
      reason TEXT NOT NULL,
      preview TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      decided_at TEXT
    );
    CREATE TABLE IF NOT EXISTS schedule (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      agent TEXT NOT NULL,
      schedule_type TEXT NOT NULL,
      schedule TEXT NOT NULL,
      enabled INTEGER NOT NULL,
      last_run TEXT,
      next_run TEXT,
      fail_count INTEGER NOT NULL,
      last_error TEXT
    );
    CREATE TABLE IF NOT EXISTS event_log (
      id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      source TEXT NOT NULL,
      agent TEXT,
      severity TEXT NOT NULL,
      event_type TEXT NOT NULL,
      message TEXT NOT NULL,
      task_id TEXT,
      incident_id TEXT
    );
    CREATE TABLE IF NOT EXISTS incident (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      type TEXT NOT NULL,
      severity TEXT NOT NULL,
      status TEXT NOT NULL,
      related_agent TEXT,
      related_task TEXT,
      owner TEXT,
      acknowledged_at TEXT,
      acknowledged_by TEXT,
      created_at TEXT NOT NULL,
      resolved_at TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS incident_workflow_event (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      actor TEXT,
      title TEXT NOT NULL,
      detail TEXT NOT NULL,
      owner TEXT,
      note_type TEXT,
      from_status TEXT,
      to_status TEXT,
      control_mode TEXT,
      source TEXT NOT NULL,
      severity TEXT,
      related_target_type TEXT,
      related_target_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_incident_workflow_event_incident_created_at
      ON incident_workflow_event(incident_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS audit_log (
      id TEXT PRIMARY KEY,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      target_label TEXT,
      result TEXT NOT NULL,
      status TEXT,
      control_mode TEXT,
      source_path TEXT,
      blocking_reason TEXT,
      details TEXT,
      timestamp TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS recovery_history (
      id TEXT PRIMARY KEY,
      runbook_id TEXT NOT NULL,
      action_id TEXT NOT NULL,
      actor TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      target_label TEXT,
      control_mode TEXT NOT NULL,
      result TEXT NOT NULL,
      status TEXT NOT NULL,
      source_path TEXT,
      timestamp TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS project (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      owner_agent TEXT NOT NULL,
      priority INTEGER NOT NULL,
      progress INTEGER NOT NULL,
      status TEXT NOT NULL,
      last_updated TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS memory_index (
      id TEXT PRIMARY KEY,
      path TEXT NOT NULL,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      modified_at TEXT NOT NULL,
      size INTEGER NOT NULL,
      word_count INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS doc_index (
      id TEXT PRIMARY KEY,
      path TEXT NOT NULL,
      file_type TEXT NOT NULL,
      title TEXT NOT NULL,
      tags TEXT NOT NULL,
      modified_at TEXT NOT NULL,
      size INTEGER NOT NULL,
      word_count INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS team_member (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      title TEXT NOT NULL,
      lead TEXT,
      location TEXT NOT NULL,
      status TEXT NOT NULL,
      focus TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS control_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      read_only INTEGER NOT NULL,
      safe_mode INTEGER NOT NULL,
      system_paused INTEGER NOT NULL,
      gateway_online INTEGER NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS connector_snapshot (
      cache_key TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      stale_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_connector_snapshot_expires_at ON connector_snapshot(expires_at);
    CREATE TABLE IF NOT EXISTS operator_preference (
      scope TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}

function columnExists(database: Database.Database, table: string, column: string) {
  const rows = database.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return rows.some((row) => row.name === column);
}

function ensurePhaseFourSchema(database: Database.Database) {
  const auditColumns: Array<[string, string]> = [
    ["target_label", "TEXT"],
    ["status", "TEXT"],
    ["control_mode", "TEXT"],
    ["source_path", "TEXT"],
    ["blocking_reason", "TEXT"],
    ["details", "TEXT"],
  ];

  auditColumns.forEach(([column, sqlType]) => {
    if (!columnExists(database, "audit_log", column)) {
      database.exec(`ALTER TABLE audit_log ADD COLUMN ${column} ${sqlType}`);
    }
  });

  database.exec(`
    CREATE TABLE IF NOT EXISTS recovery_history (
      id TEXT PRIMARY KEY,
      runbook_id TEXT NOT NULL,
      action_id TEXT NOT NULL,
      actor TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      target_label TEXT,
      control_mode TEXT NOT NULL,
      result TEXT NOT NULL,
      status TEXT NOT NULL,
      source_path TEXT,
      timestamp TEXT NOT NULL
    );
  `);

  database.exec(`
    CREATE TABLE IF NOT EXISTS connector_snapshot (
      cache_key TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      stale_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_connector_snapshot_expires_at ON connector_snapshot(expires_at);
  `);
}

function ensurePhaseSevenSchema(database: Database.Database) {
  const incidentColumns: Array<[string, string]> = [
    ["owner", "TEXT"],
    ["acknowledged_at", "TEXT"],
    ["acknowledged_by", "TEXT"],
    ["updated_at", "TEXT"],
  ];

  incidentColumns.forEach(([column, sqlType]) => {
    if (!columnExists(database, "incident", column)) {
      database.exec(`ALTER TABLE incident ADD COLUMN ${column} ${sqlType}`);
    }
  });

  database.exec(`
    CREATE INDEX IF NOT EXISTS idx_incident_status_updated_at ON incident(status, updated_at DESC);
    CREATE TABLE IF NOT EXISTS incident_workflow_event (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      actor TEXT,
      title TEXT NOT NULL,
      detail TEXT NOT NULL,
      owner TEXT,
      note_type TEXT,
      from_status TEXT,
      to_status TEXT,
      control_mode TEXT,
      source TEXT NOT NULL,
      severity TEXT,
      related_target_type TEXT,
      related_target_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_incident_workflow_event_incident_created_at
      ON incident_workflow_event(incident_id, created_at DESC);
  `);

  database.exec(`
    UPDATE incident
    SET status = 'investigating'
    WHERE status = 'monitoring'
  `);

  database.exec(`
    UPDATE incident
    SET updated_at = COALESCE(updated_at, resolved_at, acknowledged_at, created_at)
    WHERE updated_at IS NULL OR updated_at = ''
  `);
}

function ensurePhaseNineSchema(database: Database.Database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS operator_preference (
      scope TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}

function ensureBundleISchema(database: Database.Database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS action_dedup (
      idempotency_key TEXT PRIMARY KEY,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      audit_id TEXT NOT NULL,
      result_status TEXT NOT NULL,
      result_message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

function ensurePhase16Schema(database: Database.Database) {
  if (!columnExists(database, "task", "result")) {
    database.exec(`ALTER TABLE task ADD COLUMN result TEXT`);
  }
  database.exec(`
    CREATE TABLE IF NOT EXISTS task_execution (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      attempt INTEGER NOT NULL,
      status TEXT NOT NULL,
      output TEXT,
      error TEXT,
      dispatched_at TEXT NOT NULL,
      completed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_task_execution_task_id_dispatched_at
      ON task_execution(task_id, dispatched_at DESC);
  `);
}

function ensureTaskExecutionV21Schema(database: Database.Database) {
  if (!columnExists(database, "task_execution", "summary")) {
    database.exec(`ALTER TABLE task_execution ADD COLUMN summary TEXT`);
  }
  if (!columnExists(database, "task_execution", "outcome")) {
    database.exec(`ALTER TABLE task_execution ADD COLUMN outcome TEXT`);
  }
}

function ensureBrainstormSchema(database: Database.Database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS brainstorm_session (
      id TEXT PRIMARY KEY,
      topic TEXT NOT NULL,
      mode TEXT NOT NULL,
      agent_ids TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      max_rounds INTEGER NOT NULL DEFAULT 3,
      current_round INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      stopped_at TEXT,
      stop_reason TEXT
    );
    CREATE TABLE IF NOT EXISTS brainstorm_turn (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      round INTEGER NOT NULL,
      agent_id TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      phase TEXT,
      prompt TEXT NOT NULL,
      output TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      error TEXT,
      created_at TEXT NOT NULL,
      completed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_brainstorm_turn_session
      ON brainstorm_turn(session_id, round ASC);
  `);
}

function seedTable<T extends unknown[]>(database: Database.Database, table: string, columns: string, rows: T[]) {
  const count = database.prepare(`SELECT COUNT(*) as count FROM ${table}`).get() as { count: number };
  if (count.count > 0) {
    return;
  }

  const placeholders = columns
    .split(",")
    .map(() => "?")
    .join(", ");
  const insert = database.prepare(`INSERT INTO ${table} (${columns}) VALUES (${placeholders})`);
  const tx = database.transaction((items: T[]) => {
    items.forEach((row) => insert.run(...row));
  });
  tx(rows);
}

function seedDatabase(database: Database.Database) {
  const agents: SeedAgent[] = [
    ["agent-main", "Main Agent", "Coordinator", "gpt-5", "ops-mac-mini", "restart,pause,approve", "online", isoHoursAgo(0.1), isoHoursAgo(0.02)],
    ["agent-watch", "Watchtower", "Monitor", "gpt-4.1-mini", "ops-rack-1", "logs,incident,doctor", "online", isoHoursAgo(0.2), isoHoursAgo(0.04)],
    ["agent-build", "Build Marshal", "Builder", "gpt-5-codex", "ops-rack-2", "tasks,deploy,docs", "idle", isoHoursAgo(0.4), isoHoursAgo(0.15)],
    ["agent-recover", "Recovery Hand", "Incident Responder", "gpt-5", "ops-rack-3", "rerun,kill,gateway", "degraded", isoHoursAgo(1.3), isoHoursAgo(0.5)],
    ["agent-archive", "Archivist", "Memory", "gpt-4.1", "ops-nas-1", "memory,docs,index", "paused", isoHoursAgo(8), isoHoursAgo(4)],
  ];

  const tasks: SeedTask[] = [
    ["task-101", "Triage stalled approvals", "Review the accumulated high-risk approval queue and confirm operator intent.", "operator", "agent-main", "in_progress", 1, "medium", 0, 1, null, isoHoursAgo(8), isoHoursAgo(0.3), "project-ops"],
    ["task-102", "Reconcile doc index drift", "Compare document index to filesystem and repair stale pointers.", "watchtower", "agent-archive", "blocked", 2, "high", 1, 0, "index checksum mismatch", isoHoursAgo(16), isoHoursAgo(1.5), "project-ops"],
    ["task-103", "Prepare release rollback pack", "Assemble rollback commands and snapshots for the next deployment window.", "operator", "agent-build", "backlog", 2, "low", 0, 0, null, isoHoursAgo(30), isoHoursAgo(10), "project-release"],
    ["task-104", "Drain failed gateway workers", "Clear worker backlog after repeated gateway restart attempts.", "watchtower", "agent-recover", "waiting_approval", 1, "critical", 1, 2, "gateway restart blocked pending approval", isoHoursAgo(4), isoHoursAgo(0.9), "project-recovery"],
    ["task-105", "Validate nightly archive", "Ensure the overnight memory archive contains the expected delta set.", "operator", "agent-archive", "done", 3, "low", 0, 0, null, isoHoursAgo(40), isoHoursAgo(2.5), "project-ops"],
    ["task-106", "Replay stuck scheduler jobs", "Rerun jobs that missed their next window due to a timeout.", "watchtower", "agent-recover", "failed", 1, "high", 0, 3, "job runner timeout after 120s", isoHoursAgo(12), isoHoursAgo(1.1), "project-recovery"],
  ];

  const approvals: SeedApproval[] = [
    ["approval-201", "task-104", "Recovery Hand", "restart_gateway", "critical", "Gateway workers are stuck and restart is required to restore task flow.", "Restarting gateway will drop 2 active streaming sessions.", "pending", isoHoursAgo(1), null],
    ["approval-202", "task-102", "Archivist", "reindex_docs", "high", "Doc paths drifted after a filesystem move.", "Reindex will rewrite 14 stale doc references.", "pending", isoHoursAgo(3), null],
    ["approval-203", null, "Main Agent", "pause_all_agents", "medium", "Pause all agents before recovery rehearsal.", "This will move 4 agents to paused state.", "approved", isoHoursAgo(25), isoHoursAgo(24.5)],
  ];

  const schedules: SeedSchedule[] = [
    ["sched-301", "Heartbeat Sweep", "Watchtower", "interval", "Every 5 minutes", 1, isoHoursAgo(0.2), new Date(Date.now() + 5 * 60 * 1000).toISOString(), 0, null],
    ["sched-302", "Daily Archive", "Archivist", "cron", "0 2 * * *", 1, isoHoursAgo(12), new Date(Date.now() + 14 * 60 * 60 * 1000).toISOString(), 1, "partial archive warning"],
    ["sched-303", "Gateway Doctor", "Main Agent", "interval", "Every 30 minutes", 0, isoHoursAgo(2), new Date(Date.now() + 30 * 60 * 1000).toISOString(), 2, "doctor skipped while safe mode held"],
  ];

  const incidents: SeedIncident[] = [
    ["inc-401", "Gateway restart loop detected", "gateway", "critical", "open", "agent-recover", "task-104", "operator", null, null, isoHoursAgo(1.2), null, isoHoursAgo(1.2)],
    ["inc-402", "Scheduler timeout backlog", "cron_failure", "high", "investigating", "agent-recover", "task-106", "agent", isoHoursAgo(3.2), "operator", isoHoursAgo(3.5), null, isoHoursAgo(3.2)],
    ["inc-403", "Archive index mismatch", "stuck_task", "medium", "open", "agent-archive", "task-102", null, null, null, isoHoursAgo(5.2), null, isoHoursAgo(5.2)],
  ];

  const projects: SeedProject[] = [
    ["project-ops", "Operations Stabilization", "Clean up approval debt, documentation drift, and routine maintenance.", "Main Agent", 1, 68, "active", isoHoursAgo(0.4)],
    ["project-release", "Release Guardrails", "Assemble rollback and verification packs for the next shipping window.", "Build Marshal", 2, 42, "planning", isoHoursAgo(6)],
    ["project-recovery", "Incident Recovery Loop", "Formalize recovery actions for recurring gateway and scheduler failures.", "Recovery Hand", 1, 54, "active", isoHoursAgo(0.7)],
  ];

  const team: SeedTeam[] = [
    ["team-1", "Ari Quill", "Ops Director", null, "Mission Bridge", "online", "Global command, approvals, recovery readiness"],
    ["team-2", "Nox Vale", "Platform Lead", "team-1", "Systems Bay", "online", "Gateway stability and connector reliability"],
    ["team-3", "Mira Row", "Automation Analyst", "team-2", "Archive Deck", "focus", "Scheduler tuning and archive integrity"],
    ["team-4", "Jun Hale", "Runbook Steward", "team-1", "Mission Bridge", "away", "Incident docs, drills, and rollback packs"],
  ];

  const events: SeedEvent[] = [
    ["evt-501", isoHoursAgo(0.2), "gateway", "Main Agent", "warning", "approval_wait", "Gateway restart held while approval queue is pending.", "task-104", "inc-401"],
    ["evt-502", isoHoursAgo(0.4), "scheduler", "Recovery Hand", "error", "job_timeout", "Replay job exceeded timeout threshold and was halted.", "task-106", "inc-402"],
    ["evt-503", isoHoursAgo(0.6), "memory", "Archivist", "warning", "index_drift", "Archive index found 3 stale document paths.", "task-102", "inc-403"],
    ["evt-504", isoHoursAgo(1), "system", "Watchtower", "info", "heartbeat", "Heartbeat sweep completed with one degraded agent.", null, null],
    ["evt-505", isoHoursAgo(1.5), "task-runner", "Build Marshal", "info", "task_complete", "Nightly archive validation closed successfully.", "task-105", null],
  ];

  const audit: SeedAudit[] = [
    ["audit-601", "operator", "approve_request", "approval", "approval-203", "approved", isoHoursAgo(24.5)],
    ["audit-602", "operator", "rerun_task", "task", "task-106", "scheduled", isoHoursAgo(3.2)],
    ["audit-603", "operator", "view_incident", "incident", "inc-401", "observed", isoHoursAgo(0.8)],
  ];

  seedTable(database, "agent", "id,name,role,model,machine,permissions,status,last_active,heartbeat_at", agents);
  seedTable(database, "task", "id,title,description,created_by,assigned_agent,status,priority,risk_level,requires_approval,retry_count,last_error,created_at,updated_at,project_id", tasks);
  seedTable(database, "approval", "id,task_id,agent,action_type,risk_level,reason,preview,status,created_at,decided_at", approvals);
  seedTable(database, "schedule", "id,name,agent,schedule_type,schedule,enabled,last_run,next_run,fail_count,last_error", schedules);
  seedTable(database, "event_log", "id,timestamp,source,agent,severity,event_type,message,task_id,incident_id", events);
  seedTable(
    database,
    "incident",
    "id,title,type,severity,status,related_agent,related_task,owner,acknowledged_at,acknowledged_by,created_at,resolved_at,updated_at",
    incidents,
  );
  seedTable(database, "audit_log", "id,actor,action,target_type,target_id,result,timestamp", audit);
  seedTable(database, "project", "id,name,description,owner_agent,priority,progress,status,last_updated", projects);
  seedTable(database, "team_member", "id,name,title,lead,location,status,focus", team);

  const controlCount = database.prepare("SELECT COUNT(*) as count FROM control_state").get() as { count: number };
  if (controlCount.count === 0) {
    database
      .prepare(
        "INSERT INTO control_state (id, read_only, safe_mode, system_paused, gateway_online, updated_at) VALUES (1, 0, 1, 0, 1, ?)",
      )
      .run(new Date().toISOString());
  }
}

function cleanupPhaseOneSeedData(database: Database.Database) {
  const deletes: Array<[string, string[]]> = [
    ["agent", ["agent-main", "agent-watch", "agent-build", "agent-recover", "agent-archive"]],
    ["task", ["task-101", "task-102", "task-103", "task-104", "task-105", "task-106"]],
    ["approval", ["approval-201", "approval-202", "approval-203"]],
    ["schedule", ["sched-301", "sched-302", "sched-303"]],
    ["incident", ["inc-401", "inc-402", "inc-403"]],
    ["project", ["project-ops", "project-release", "project-recovery"]],
    ["team_member", ["team-1", "team-2", "team-3", "team-4"]],
    ["event_log", ["evt-501", "evt-502", "evt-503", "evt-504", "evt-505"]],
    ["audit_log", ["audit-601", "audit-602", "audit-603"]],
  ];

  const tx = database.transaction(() => {
    deletes.forEach(([table, ids]) => {
      const statement = database.prepare(`DELETE FROM ${table} WHERE id = ?`);
      ids.forEach((id) => statement.run(id));
    });
  });

  tx();
}

function syncIndexes(database: Database.Database) {
  const memoryFiles = readIndexedFiles(MEMORY_DIR, (relativePath) =>
    relativePath.startsWith("daily/") ? "daily-journal" : "long-term",
  );
  const docFiles = readIndexedFiles(DOCS_DIR, () => "document");
  const clearMemory = database.prepare("DELETE FROM memory_index");
  const clearDocs = database.prepare("DELETE FROM doc_index");
  const insertMemory = database.prepare(
    "INSERT INTO memory_index (id, path, kind, title, modified_at, size, word_count) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  const insertDocs = database.prepare(
    "INSERT INTO doc_index (id, path, file_type, title, tags, modified_at, size, word_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  );

  const tx = database.transaction(() => {
    clearMemory.run();
    memoryFiles.forEach((file) => {
      insertMemory.run(file.id, file.path, file.kind, file.title, file.modifiedAt, file.size, file.wordCount);
    });

    clearDocs.run();
    docFiles.forEach((file) => {
      insertDocs.run(file.id, file.path, file.fileType, file.title, file.tags.join(", "), file.modifiedAt, file.size, file.wordCount);
    });
  });

  tx();
}

export function getDb() {
  if (db) {
    return db;
  }

  ensureFilesystem();
  db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  createTables(db);
  ensurePhaseFourSchema(db);
  ensurePhaseSevenSchema(db);
  ensurePhaseNineSchema(db);
  ensureBundleISchema(db);
  ensurePhase16Schema(db);
  ensureTaskExecutionV21Schema(db);
  ensureBrainstormSchema(db);
  seedDatabase(db);
  cleanupPhaseOneSeedData(db);
  db.prepare("DELETE FROM connector_snapshot WHERE expires_at <= ?").run(new Date().toISOString());
  syncIndexes(db);
  return db;
}

export function refreshIndexes() {
  syncIndexes(getDb());
}
