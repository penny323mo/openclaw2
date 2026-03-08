import { getDb, refreshIndexes } from "../lib/db/index.ts";

getDb();
refreshIndexes();
console.log("OpenClaw Ops Console database initialized.");
