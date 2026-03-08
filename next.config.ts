import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  outputFileTracingRoot: rootDir,
  serverExternalPackages: ["better-sqlite3"],
  turbopack: {
    root: rootDir,
  },
};

export default nextConfig;
