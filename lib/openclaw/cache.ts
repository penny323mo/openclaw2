import "server-only";
import { getDb } from "@/lib/db";
import type { CacheDiagnostics, CacheOrigin } from "@/lib/types/openclaw";

type CacheEnvelope<T> = {
  value: T;
  updatedAt: string;
  staleAt: string;
  expiresAt: string;
};

type StoredCacheRow = {
  cache_key: string;
  payload_json: string;
  updated_at: string;
  stale_at: string;
  expires_at: string;
};

type CacheWindow = {
  staleAfterMs: number;
  expireAfterMs: number;
};

const memoryCache = new Map<string, CacheEnvelope<unknown>>();
const refreshQueue = new Map<string, Promise<unknown>>();

function nowMs() {
  return Date.now();
}

function toIso(value: number) {
  return new Date(value).toISOString();
}

function readStoredEnvelope<T>(key: string): CacheEnvelope<T> | null {
  const row = getDb()
    .prepare("SELECT cache_key, payload_json, updated_at, stale_at, expires_at FROM connector_snapshot WHERE cache_key = ?")
    .get(key) as StoredCacheRow | undefined;

  if (!row) {
    return null;
  }

  if (new Date(row.expires_at).getTime() <= nowMs()) {
    getDb().prepare("DELETE FROM connector_snapshot WHERE cache_key = ?").run(key);
    return null;
  }

  try {
    return {
      value: JSON.parse(row.payload_json) as T,
      updatedAt: row.updated_at,
      staleAt: row.stale_at,
      expiresAt: row.expires_at,
    };
  } catch {
    getDb().prepare("DELETE FROM connector_snapshot WHERE cache_key = ?").run(key);
    return null;
  }
}

function writeEnvelope<T>(key: string, value: T, window: CacheWindow) {
  const updatedAtMs = nowMs();
  const envelope: CacheEnvelope<T> = {
    value,
    updatedAt: toIso(updatedAtMs),
    staleAt: toIso(updatedAtMs + window.staleAfterMs),
    expiresAt: toIso(updatedAtMs + window.expireAfterMs),
  };

  memoryCache.set(key, envelope as CacheEnvelope<unknown>);
  getDb()
    .prepare(
      `
        INSERT INTO connector_snapshot (cache_key, payload_json, updated_at, stale_at, expires_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(cache_key) DO UPDATE SET
          payload_json = excluded.payload_json,
          updated_at = excluded.updated_at,
          stale_at = excluded.stale_at,
          expires_at = excluded.expires_at
      `,
    )
    .run(key, JSON.stringify(value), envelope.updatedAt, envelope.staleAt, envelope.expiresAt);

  return envelope;
}

function getUsableEnvelope<T>(key: string): { envelope: CacheEnvelope<T>; origin: Exclude<CacheOrigin, "live"> } | null {
  const inMemory = memoryCache.get(key) as CacheEnvelope<T> | undefined;
  if (inMemory && new Date(inMemory.expiresAt).getTime() > nowMs()) {
    return { envelope: inMemory, origin: "memory" };
  }
  if (inMemory) {
    memoryCache.delete(key);
  }

  const stored = readStoredEnvelope<T>(key);
  if (stored) {
    memoryCache.set(key, stored as CacheEnvelope<unknown>);
    return { envelope: stored, origin: "sqlite" };
  }
  return null;
}

async function refreshValue<T>(key: string, window: CacheWindow, compute: () => Promise<T>) {
  const pending = refreshQueue.get(key) as Promise<CacheEnvelope<T>> | undefined;
  if (pending) {
    return pending;
  }

  const task = (async () => writeEnvelope(key, await compute(), window))().finally(() => {
    refreshQueue.delete(key);
  }) as Promise<CacheEnvelope<T>>;

  refreshQueue.set(key, task);
  return task;
}

function scheduleRefresh<T>(key: string, window: CacheWindow, compute: () => Promise<T>) {
  if (refreshQueue.has(key)) {
    return;
  }
  void refreshValue(key, window, compute).catch(() => {
    // Keep serving the last good snapshot when background refresh fails.
  });
}

function buildDiagnostics<T>(input: {
  key: string;
  envelope: CacheEnvelope<T>;
  origin: CacheOrigin;
  cacheState: CacheDiagnostics["cacheState"];
  deliveryState: CacheDiagnostics["deliveryState"];
}) {
  const ageMs = nowMs() - new Date(input.envelope.updatedAt).getTime();
  return {
    cacheKey: input.key,
    cacheState: input.cacheState,
    origin: input.origin,
    deliveryState: input.deliveryState,
    backgroundRefresh: refreshQueue.has(input.key),
    refreshable: true,
    lastSnapshotAt: input.envelope.updatedAt,
    lastSuccessfulRefreshAt: input.envelope.updatedAt,
    staleAt: input.envelope.staleAt,
    expiresAt: input.envelope.expiresAt,
    ageMs: Number.isFinite(ageMs) ? Math.max(ageMs, 0) : null,
  } satisfies CacheDiagnostics;
}

export async function getCachedValueWithDiagnostics<T>(key: string, window: CacheWindow, compute: () => Promise<T>) {
  const cached = getUsableEnvelope<T>(key);
  if (cached) {
    const stale = new Date(cached.envelope.staleAt).getTime() <= nowMs();
    if (stale) {
      scheduleRefresh(key, window, compute);
    }
    return {
      value: cached.envelope.value,
      diagnostics: buildDiagnostics({
        key,
        envelope: cached.envelope,
        origin: cached.origin,
        cacheState: "hit",
        deliveryState: stale ? "stale-while-revalidate" : "cached",
      }),
    };
  }

  const refreshed = await refreshValue(key, window, compute);
  return {
    value: refreshed.value,
    diagnostics: buildDiagnostics({
      key,
      envelope: refreshed,
      origin: "live",
      cacheState: "miss",
      deliveryState: "live",
    }),
  };
}

export async function getCachedValue<T>(key: string, window: CacheWindow, compute: () => Promise<T>) {
  return (await getCachedValueWithDiagnostics(key, window, compute)).value;
}

export function getCachedValueSyncWithDiagnostics<T>(key: string, window: CacheWindow, compute: () => T) {
  const cached = getUsableEnvelope<T>(key);
  if (cached) {
    const stale = new Date(cached.envelope.staleAt).getTime() <= nowMs();
    if (stale) {
      scheduleRefresh(key, window, async () => compute());
    }
    return {
      value: cached.envelope.value,
      diagnostics: buildDiagnostics({
        key,
        envelope: cached.envelope,
        origin: cached.origin,
        cacheState: "hit",
        deliveryState: stale ? "stale-while-revalidate" : "cached",
      }),
    };
  }

  const refreshed = writeEnvelope(key, compute(), window);
  return {
    value: refreshed.value,
    diagnostics: buildDiagnostics({
      key,
      envelope: refreshed,
      origin: "live",
      cacheState: "miss",
      deliveryState: "live",
    }),
  };
}

export function getCachedValueSync<T>(key: string, window: CacheWindow, compute: () => T) {
  return getCachedValueSyncWithDiagnostics(key, window, compute).value;
}

export async function refreshCachedValue<T>(key: string, window: CacheWindow, compute: () => Promise<T>) {
  const refreshed = await refreshValue(key, window, compute);
  return {
    value: refreshed.value,
    diagnostics: buildDiagnostics({
      key,
      envelope: refreshed,
      origin: "live",
      cacheState: "miss",
      deliveryState: "live",
    }),
  };
}

export function peekCacheDiagnostics(key: string) {
  const cached = getUsableEnvelope<unknown>(key);
  if (!cached) {
    return null;
  }

  const stale = new Date(cached.envelope.staleAt).getTime() <= nowMs();
  return buildDiagnostics({
    key,
    envelope: cached.envelope,
    origin: cached.origin,
    cacheState: "hit",
    deliveryState: stale ? "stale-while-revalidate" : "cached",
  });
}

export function invalidateCachedKeys(prefixes: string[]) {
  if (prefixes.length === 0) {
    return;
  }

  for (const key of memoryCache.keys()) {
    if (prefixes.some((prefix) => key.startsWith(prefix))) {
      memoryCache.delete(key);
    }
  }

  const deleteByPrefix = getDb().prepare("DELETE FROM connector_snapshot WHERE cache_key LIKE ?");
  const transaction = getDb().transaction((items: string[]) => {
    items.forEach((prefix) => {
      deleteByPrefix.run(`${prefix}%`);
    });
  });
  transaction(prefixes);
}
