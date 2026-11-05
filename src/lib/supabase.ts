import 'react-native-url-polyfill/auto';
import * as Crypto from 'expo-crypto';
import { createClient } from '@supabase/supabase-js';
import { SecureStoreAdapter } from './secure-storage';

import { Database } from '../types/database.types';

// =============================================================================
// WebCrypto Polyfill for Supabase Auth PKCE (React Native / Hermes)
// Supabase Auth checks:
//   typeof crypto !== 'undefined' &&
//   typeof crypto.subtle !== 'undefined' &&
//   typeof TextEncoder !== 'undefined'
// and calls:
//   crypto.getRandomValues(array)
//   crypto.subtle.digest('SHA-256', encodedData)
// =============================================================================

if (typeof globalThis.crypto === 'undefined') {
  // @ts-expect-error polyfill global crypto
  globalThis.crypto = {};
}

if (!globalThis.crypto.getRandomValues) {
  globalThis.crypto.getRandomValues = <T extends ArrayBufferView | null>(array: T): T => {
    if (array) {
      Crypto.getRandomValues(array as unknown as Parameters<typeof Crypto.getRandomValues>[0]);
    }
    return array;
  };
}

if (!globalThis.crypto.subtle) {
  // @ts-expect-error polyfill crypto.subtle
  globalThis.crypto.subtle = {};
}

if (!globalThis.crypto.subtle.digest) {
  globalThis.crypto.subtle.digest = async (
    algorithm: AlgorithmIdentifier | { name: string },
    data: BufferSource
  ): Promise<ArrayBuffer> => {
    const algoName = typeof algorithm === 'string' ? algorithm : algorithm?.name;
    const normalized = (algoName || '').toUpperCase().replace(/[-_]/g, '');

    if (normalized === 'SHA256') {
      return await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, data);
    }
    if (normalized === 'SHA384') {
      return await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA384, data);
    }
    if (normalized === 'SHA512') {
      return await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA512, data);
    }
    if (normalized === 'SHA1') {
      return await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA1, data);
    }

    throw new Error(`[WebCrypto Polyfill] Unsupported digest algorithm: ${algoName}`);
  };
}

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://oqaizlactjqvihnrnwzf.supabase.co';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_pmNkdvhxPKIS08qBvEtZVA_PwET3Y1y';

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    '[Supabase] Warning: EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY is missing. ' +
      'Ensure .env is configured with your Supabase credentials.'
  );
}

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    flowType: 'pkce',
    storage: SecureStoreAdapter,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
