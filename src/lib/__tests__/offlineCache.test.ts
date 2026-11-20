import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  getCachedData,
  setCachedData,
  clearAllUserCaches,
  isNetworkError,
  setStorageBackendForTesting,
  resetInMemoryStoreForTesting,
  CACHE_PREFIX,
  type StorageBackend,
} from '../offlineCache.ts';

describe('Offline Cache - Cache Operations', () => {
  beforeEach(async () => {
    setStorageBackendForTesting(null);
    resetInMemoryStoreForTesting();
    await clearAllUserCaches();
  });

  it('stores and retrieves cached data with timestamp', async () => {
    const payload = {
      projects: [{ id: 'proj-1', name: 'Alpha Project' }],
      syncedCount: 5,
    };

    await setCachedData('dashboard_user1', payload);

    const cached = await getCachedData<typeof payload>('dashboard_user1');
    assert.ok(cached !== null, 'Expected cached payload to be retrieved');
    assert.deepStrictEqual(cached.data, payload);
    assert.ok(typeof cached.cachedAt === 'string', 'Expected cachedAt timestamp');
    assert.ok(!isNaN(Date.parse(cached.cachedAt)), 'Expected valid ISO timestamp');
  });

  it('returns null for non-existent cache keys', async () => {
    const result = await getCachedData('non_existent_key_xyz');
    assert.strictEqual(result, null);
  });

  it('handles corrupted JSON payloads gracefully without throwing', async () => {
    const customStore = new Map<string, string>();
    customStore.set(`${CACHE_PREFIX}corrupted_key`, '{ invalid JSON string ...');

    const mockBackend: StorageBackend = {
      async getItem(key: string) {
        return customStore.get(key) ?? null;
      },
      async setItem(key: string, value: string) {
        customStore.set(key, value);
      },
      async removeItem(key: string) {
        customStore.delete(key);
      },
      async getAllKeys() {
        return Array.from(customStore.keys());
      },
      async multiRemove(keys: string[]) {
        for (const k of keys) customStore.delete(k);
      },
    };

    setStorageBackendForTesting(mockBackend);

    const result = await getCachedData('corrupted_key');
    assert.strictEqual(result, null);
  });

  it('clearAllUserCaches deletes all cache keys prefixed with CACHE_PREFIX', async () => {
    const store = new Map<string, string>();
    store.set(`${CACHE_PREFIX}dashboard_user1`, JSON.stringify({ data: 'user1', cachedAt: 'now' }));
    store.set(`${CACHE_PREFIX}group_detail_user1_g1`, JSON.stringify({ data: 'group1', cachedAt: 'now' }));
    store.set('unrelated_auth_token', 'secret');

    const mockBackend: StorageBackend = {
      async getItem(key: string) {
        return store.get(key) ?? null;
      },
      async setItem(key: string, value: string) {
        store.set(key, value);
      },
      async removeItem(key: string) {
        store.delete(key);
      },
      async getAllKeys() {
        return Array.from(store.keys());
      },
      async multiRemove(keys: string[]) {
        for (const k of keys) store.delete(k);
      },
    };

    setStorageBackendForTesting(mockBackend);

    await clearAllUserCaches();

    assert.strictEqual(store.has(`${CACHE_PREFIX}dashboard_user1`), false);
    assert.strictEqual(store.has(`${CACHE_PREFIX}group_detail_user1_g1`), false);
    assert.strictEqual(store.has('unrelated_auth_token'), true);
  });
});

describe('Offline Cache - Network Error Detection (isNetworkError)', () => {
  it('identifies standard React Native and fetch network errors', () => {
    assert.strictEqual(isNetworkError(new Error('Network request failed')), true);
    assert.strictEqual(isNetworkError(new Error('Failed to fetch')), true);
    assert.strictEqual(isNetworkError(new TypeError('Failed to fetch')), true);
    assert.strictEqual(isNetworkError(new Error('network error occurred')), true);
  });

  it('identifies DNS, socket, and connection resets', () => {
    assert.strictEqual(isNetworkError(new Error('getaddrinfo ENOTFOUND api.supabase.co')), true);
    assert.strictEqual(isNetworkError(new Error('connect ECONNREFUSED 127.0.0.1:5432')), true);
    assert.strictEqual(isNetworkError(new Error('read ECONNRESET')), true);
  });

  it('identifies timeouts and abort errors', () => {
    assert.strictEqual(isNetworkError(new Error('Connection timed out after 8000ms')), true);
    assert.strictEqual(isNetworkError(new Error('AbortError: The operation was aborted')), true);
    assert.strictEqual(isNetworkError(new Error('Network request timed out')), true);
    assert.strictEqual(isNetworkError({ message: 'Request timeout' }), true);
    assert.strictEqual(isNetworkError(new Error('read ETIMEDOUT')), true);

    const abortErr = new Error('The operation was aborted');
    abortErr.name = 'AbortError';
    assert.strictEqual(isNetworkError(abortErr), true);

    if (typeof DOMException !== 'undefined') {
      assert.strictEqual(isNetworkError(new DOMException('The user aborted a request.', 'AbortError')), true);
    }
    assert.strictEqual(isNetworkError({ name: 'AbortError', message: 'aborted' }), true);
  });

  it('identifies offline messages in details or custom objects', () => {
    assert.strictEqual(isNetworkError({ message: 'Device is offline' }), true);
    assert.strictEqual(isNetworkError({ details: 'Connection issue while contacting server' }), true);
  });

  it('returns false for business logic, authentication, and validation errors', () => {
    assert.strictEqual(isNetworkError(new Error('UNAUTHENTICATED')), false);
    assert.strictEqual(isNetworkError(new Error('TERMS_NOT_ACCEPTED')), false);
    assert.strictEqual(isNetworkError(new Error('PROJECT_NOT_FOUND')), false);
    assert.strictEqual(isNetworkError(new Error('CANNOT_DIRECTLY_UPDATE_ROLE')), false);
    assert.strictEqual(isNetworkError(null), false);
    assert.strictEqual(isNetworkError(undefined), false);
    assert.strictEqual(isNetworkError(''), false);
  });
});
