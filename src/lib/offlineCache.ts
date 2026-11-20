import AsyncStorage from '@react-native-async-storage/async-storage';

export const CACHE_PREFIX = '@app_steps_cache:';

export interface CachedPayload<T> {
  data: T;
  cachedAt: string;
}

export interface StorageBackend {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  getAllKeys(): Promise<readonly string[] | string[]>;
  multiRemove(keys: string[]): Promise<void>;
}

const memoryStore = new Map<string, string>();
const inMemoryStorage: StorageBackend = {
  async getItem(key: string) {
    return memoryStore.get(key) ?? null;
  },
  async setItem(key: string, value: string) {
    memoryStore.set(key, value);
  },
  async removeItem(key: string) {
    memoryStore.delete(key);
  },
  async getAllKeys() {
    return Array.from(memoryStore.keys());
  },
  async multiRemove(keys: string[]) {
    for (const k of keys) {
      memoryStore.delete(k);
    }
  },
};

let customStorage: StorageBackend | null = null;

export function setStorageBackendForTesting(backend: StorageBackend | null): void {
  customStorage = backend;
}

export function resetInMemoryStoreForTesting(): void {
  memoryStore.clear();
}

function getStorage(): StorageBackend {
  if (customStorage) return customStorage;
  // Fall back to in-memory storage in pure Node test environments
  if (typeof window === 'undefined' && typeof (globalThis as Record<string, unknown>).nativeCallSyncHook === 'undefined') {
    return inMemoryStorage;
  }
  return AsyncStorage;
}

function toFullKey(key: string): string {
  return key.startsWith(CACHE_PREFIX) ? key : `${CACHE_PREFIX}${key}`;
}

/**
 * Retrieve cached JSON data by user-scoped key.
 * Returns { data, cachedAt } or null if absent or corrupted.
 */
export async function getCachedData<T>(key: string): Promise<CachedPayload<T> | null> {
  try {
    const storage = getStorage();
    const fullKey = toFullKey(key);
    const raw = await storage.getItem(fullKey);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<CachedPayload<T>>;
    if (!parsed || typeof parsed !== 'object' || !('data' in parsed)) {
      return null;
    }

    return {
      data: parsed.data as T,
      cachedAt: typeof parsed.cachedAt === 'string' ? parsed.cachedAt : new Date().toISOString(),
    };
  } catch (err) {
    console.warn(`[offlineCache] Failed to read cached data for "${key}":`, err);
    return null;
  }
}

/**
 * Persist arbitrary data into the offline cache with a timestamp.
 */
export async function setCachedData<T>(key: string, data: T): Promise<void> {
  try {
    const storage = getStorage();
    const fullKey = toFullKey(key);
    const payload: CachedPayload<T> = {
      data,
      cachedAt: new Date().toISOString(),
    };
    await storage.setItem(fullKey, JSON.stringify(payload));
  } catch (err) {
    console.warn(`[offlineCache] Failed to write cache for "${key}":`, err);
  }
}

/**
 * Purge all user cache entries (called on sign-out and account deletion to prevent leakage).
 */
export async function clearAllUserCaches(): Promise<void> {
  try {
    const storage = getStorage();
    const allKeys = await storage.getAllKeys();
    const cacheKeys = (allKeys as string[]).filter((k) => k.startsWith(CACHE_PREFIX));
    if (cacheKeys.length > 0) {
      await storage.multiRemove(cacheKeys);
    }
    resetInMemoryStoreForTesting();
  } catch (err) {
    console.warn('[offlineCache] Failed to clear user caches:', err);
  }
}

/**
 * Accurately detect offline/network errors across React Native, Web, and Node.js.
 */
export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && 'onLine' in navigator && navigator.onLine === false) {
    return true;
  }
  if (!error) return false;

  let msg = '';
  let name = '';
  if (typeof error === 'string') {
    msg = error;
  } else if (typeof error === 'object' && error !== null) {
    const errObj = error as { message?: unknown; details?: unknown; code?: unknown; name?: unknown };
    name = String(errObj.name ?? '');
    msg = [
      String(errObj.message ?? ''),
      String(errObj.details ?? ''),
      String(errObj.code ?? ''),
      name,
    ].join(' ');
  }

  if (name === 'AbortError' || (error instanceof Error && error.name === 'AbortError')) {
    return true;
  }

  const lower = msg.toLowerCase();
  return (
    lower.includes('network request failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('network error') ||
    lower.includes('network connection') ||
    lower.includes('connection issue') ||
    lower.includes('offline') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('etimedout') ||
    lower.includes('abort') ||
    lower.includes('aborterror') ||
    lower.includes('enotfound') ||
    lower.includes('econnrefused') ||
    lower.includes('econnreset') ||
    lower.includes('socket hang up') ||
    (error instanceof TypeError && (lower.includes('fetch') || lower.includes('network')))
  );
}
