import * as SecureStore from 'expo-secure-store';

/**
 * Storage adapter for Supabase Auth using Expo SecureStore.
 *
 * Android Keystore enforces a ~2048-byte limit per key-value entry.
 * To guard against large session payloads or token metadata exceeding this threshold,
 * values longer than CHUNK_SIZE are chunked across multiple indexed keys.
 */

const CHUNK_SIZE = 1800;
const CHUNK_COUNT_SUFFIX = '_chunk_count';
const CHUNK_INDEX_PREFIX = '_chunk_';

export const SecureStoreAdapter = {
  async getItem(key: string): Promise<string | null> {
    try {
      // Check if value was stored in chunks
      const chunkCountStr = await SecureStore.getItemAsync(`${key}${CHUNK_COUNT_SUFFIX}`);
      if (chunkCountStr) {
        const count = parseInt(chunkCountStr, 10);
        if (!isNaN(count) && count > 0) {
          const chunks: string[] = [];
          for (let i = 0; i < count; i++) {
            const chunk = await SecureStore.getItemAsync(`${key}${CHUNK_INDEX_PREFIX}${i}`);
            if (chunk === null) {
              return null;
            }
            chunks.push(chunk);
          }
          return chunks.join('');
        }
      }

      // Fall back to direct single-key retrieval
      return await SecureStore.getItemAsync(key);
    } catch (error) {
      console.warn(`[SecureStoreAdapter] Failed to get item for key "${key}":`, error);
      return null;
    }
  },

  async setItem(key: string, value: string): Promise<void> {
    try {
      if (value.length <= CHUNK_SIZE) {
        // Clean up any previously stored chunks for this key
        await this.cleanUpChunks(key);
        await SecureStore.setItemAsync(key, value);
      } else {
        // Remove old direct value
        await SecureStore.deleteItemAsync(key).catch(() => {});

        const chunkCount = Math.ceil(value.length / CHUNK_SIZE);
        for (let i = 0; i < chunkCount; i++) {
          const chunk = value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
          await SecureStore.setItemAsync(`${key}${CHUNK_INDEX_PREFIX}${i}`, chunk);
        }
        await SecureStore.setItemAsync(`${key}${CHUNK_COUNT_SUFFIX}`, String(chunkCount));
      }
    } catch (error) {
      console.warn(`[SecureStoreAdapter] Failed to set item for key "${key}":`, error);
    }
  },

  async removeItem(key: string): Promise<void> {
    try {
      await this.cleanUpChunks(key);
      await SecureStore.deleteItemAsync(key).catch(() => {});
    } catch (error) {
      console.warn(`[SecureStoreAdapter] Failed to remove item for key "${key}":`, error);
    }
  },

  async cleanUpChunks(key: string): Promise<void> {
    const chunkCountStr = await SecureStore.getItemAsync(`${key}${CHUNK_COUNT_SUFFIX}`);
    if (chunkCountStr) {
      const count = parseInt(chunkCountStr, 10);
      if (!isNaN(count) && count > 0) {
        for (let i = 0; i < count; i++) {
          await SecureStore.deleteItemAsync(`${key}${CHUNK_INDEX_PREFIX}${i}`).catch(() => {});
        }
      }
      await SecureStore.deleteItemAsync(`${key}${CHUNK_COUNT_SUFFIX}`).catch(() => {});
    }
  },
};
