import * as WebBrowser from 'expo-web-browser';
import { makeRedirectUri } from 'expo-auth-session';
import { supabase } from './supabase';

WebBrowser.maybeCompleteAuthSession();

export interface OAuthResult {
  success: boolean;
  cancelled?: boolean;
  error?: string | null;
}

function parseUrlParams(urlStr: string): Record<string, string> {
  const params: Record<string, string> = {};

  const queryIndex = urlStr.indexOf('?');
  const hashIndex = urlStr.indexOf('#');

  let queryString = '';
  let hashString = '';

  if (queryIndex !== -1) {
    queryString = hashIndex !== -1 && hashIndex > queryIndex
      ? urlStr.slice(queryIndex + 1, hashIndex)
      : urlStr.slice(queryIndex + 1);
  }

  if (hashIndex !== -1) {
    hashString = urlStr.slice(hashIndex + 1);
  }

  const pairs = [
    ...queryString.split('&'),
    ...hashString.split('&'),
  ];

  for (const pair of pairs) {
    if (!pair) continue;
    const [key, value] = pair.split('=');
    if (key) {
      try {
        params[decodeURIComponent(key)] = decodeURIComponent(value || '');
      } catch {
        params[key] = value || '';
      }
    }
  }

  return params;
}

/**
 * Initiates an OAuth sign-in flow for mobile (Expo / React Native)
 * using WebBrowser and deep link redirects.
 */
export async function signInWithOAuth(provider: 'github' | 'google'): Promise<OAuthResult> {
  try {
    const redirectTo = makeRedirectUri({
      scheme: 'appsteps',
    });

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo,
        skipBrowserRedirect: true,
      },
    });

    if (error) {
      return { success: false, error: error.message };
    }

    if (!data?.url) {
      return { success: false, error: 'Failed to retrieve authentication URL.' };
    }

    const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);

    if (res.type === 'cancel' || res.type === 'dismiss') {
      return { success: false, cancelled: true };
    }

    if (res.type !== 'success' || !res.url) {
      return { success: false, error: 'Authentication was not completed.' };
    }

    const params = parseUrlParams(res.url);

    if (params.error) {
      return {
        success: false,
        error: params.error_description || params.error || 'OAuth authentication failed.',
      };
    }

    // 1. PKCE Authorization Code flow
    if (params.code) {
      const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(params.code);
      if (exchangeError) {
        return { success: false, error: exchangeError.message };
      }
      return { success: true };
    }

    // 2. Implicit token flow
    if (params.access_token && params.refresh_token) {
      const { error: sessionError } = await supabase.auth.setSession({
        access_token: params.access_token,
        refresh_token: params.refresh_token,
      });
      if (sessionError) {
        return { success: false, error: sessionError.message };
      }
      return { success: true };
    }

    return {
      success: false,
      error: 'No authentication credentials returned from the identity provider.',
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'An unexpected OAuth error occurred.';
    return { success: false, error: message };
  }
}
