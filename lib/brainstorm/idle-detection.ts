/**
 * Simple idle detection — compares a new idea string against recent history.
 * Returns true if the idea is considered idle (duplicate or too similar).
 */

const LOOKBACK = 5;

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
}

/** Jaccard similarity on word sets. Returns 0–1. */
function wordOverlap(a: string, b: string): number {
  const setA = new Set(normalize(a).split(" "));
  const setB = new Set(normalize(b).split(" "));
  if (setA.size === 0 && setB.size === 0) return 1;
  let intersection = 0;
  for (const w of setA) {
    if (setB.has(w)) intersection++;
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 1 : intersection / union;
}

const SIMILARITY_THRESHOLD = 0.7;

export function isIdle(newIdea: string, recentIdeas: string[]): boolean {
  if (!newIdea.trim()) return true;
  const recent = recentIdeas.slice(-LOOKBACK);
  for (const prev of recent) {
    if (wordOverlap(newIdea, prev) >= SIMILARITY_THRESHOLD) {
      return true;
    }
  }
  return false;
}
