import fs from "node:fs";
import path from "node:path";
import sanitizeHtml from "sanitize-html";
import { marked } from "marked";

export type IndexedFile = {
  id: string;
  path: string;
  title: string;
  modifiedAt: string;
  size: number;
  wordCount: number;
  kind: string;
  fileType: string;
  tags: string[];
};

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }

  const entries = fs.readdirSync(dir, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(fullPath) : [fullPath];
  });
}

function countWords(text: string) {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

function extractTitle(text: string, fallback: string) {
  const heading = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.startsWith("#") || /^[A-Z][\w\s:/-]{6,}$/.test(line));

  return heading?.replace(/^#+\s*/, "") || fallback;
}

function extractTags(text: string) {
  const match = text.match(/tags?:\s*(.+)$/im);
  if (!match) {
    return [];
  }

  return match[1]
    .split(/[;,]/)
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function normalizeRelative(baseDir: string, absolutePath: string) {
  return path.relative(baseDir, absolutePath).replaceAll(path.sep, "/");
}

export function readIndexedFiles(baseDir: string, kindResolver?: (relativePath: string) => string) {
  return walk(baseDir).map((absolutePath) => {
    const stat = fs.statSync(absolutePath);
    const content = fs.readFileSync(absolutePath, "utf8");
    const relativePath = normalizeRelative(baseDir, absolutePath);
    const fileType = path.extname(absolutePath).replace(".", "") || "txt";

    return {
      id: relativePath,
      path: relativePath,
      title: extractTitle(content, path.basename(absolutePath)),
      modifiedAt: stat.mtime.toISOString(),
      size: stat.size,
      wordCount: countWords(content),
      kind: kindResolver ? kindResolver(relativePath) : fileType,
      fileType,
      tags: extractTags(content),
    } satisfies IndexedFile;
  });
}

export function readSafeFile(baseDir: string, relativePath: string) {
  const safePath = path.normalize(relativePath).replace(/^(\.\.(\/|\\|$))+/, "");
  const absolutePath = path.join(baseDir, safePath);
  const resolvedBase = path.resolve(baseDir);
  const resolvedFile = path.resolve(absolutePath);

  if (!resolvedFile.startsWith(resolvedBase)) {
    throw new Error("Invalid file path");
  }

  if (!fs.existsSync(resolvedFile)) {
    throw new Error("File not found");
  }

  return fs.readFileSync(resolvedFile, "utf8");
}

export async function renderPreview(relativePath: string, content: string) {
  const extension = path.extname(relativePath).toLowerCase();

  if (extension === ".md" || extension === ".markdown") {
    const rawHtml = await marked.parse(content);
    return sanitizeHtml(rawHtml, {
      allowedTags: sanitizeHtml.defaults.allowedTags.concat(["h1", "h2", "img"]),
      allowedAttributes: {
        a: ["href", "target", "rel"],
        img: ["src", "alt"],
      },
    });
  }

  if (extension === ".json") {
    return `<pre>${sanitizeHtml(JSON.stringify(JSON.parse(content), null, 2))}</pre>`;
  }

  return `<pre>${sanitizeHtml(content)}</pre>`;
}
