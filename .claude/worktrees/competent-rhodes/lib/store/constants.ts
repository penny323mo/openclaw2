import path from "node:path";
import os from "node:os";

export const ROOT_DIR = process.cwd();
export const HOME_DIR = os.homedir();
export const DATA_DIR = path.join(ROOT_DIR, "data");
export const MEMORY_DIR = path.join(DATA_DIR, "memory");
export const DOCS_DIR = path.join(DATA_DIR, "docs");
export const LOGS_DIR = path.join(ROOT_DIR, "logs");
export const DB_PATH = path.join(DATA_DIR, "openclaw.sqlite");
export const OPENCLAW_DIR = path.join(HOME_DIR, ".openclaw");
export const OPENCLAW_LOGS_DIR = path.join(OPENCLAW_DIR, "logs");
export const OPENCLAW_CONFIG_PATH = path.join(OPENCLAW_DIR, "openclaw.json");
export const OPENCLAW_APPROVALS_PATH = path.join(OPENCLAW_DIR, "exec-approvals.json");
export const OPENCLAW_CRON_PATH = path.join(OPENCLAW_DIR, "cron", "jobs.json");
