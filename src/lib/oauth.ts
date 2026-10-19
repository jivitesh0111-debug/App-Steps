import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { makeRedirectUri } from 'expo-auth-session';
import { supabase } from './supabase';
import { getPendingOAuthConsent, clearPendingOAuthConsent } from './consent-storage';

WebBrowser.maybeCompleteAuthSession();

export interface OAuthResult {
  success: boolean;
  cancelled?: boolean;
  error?: string | null;
}

export function getOAuthRedirectUri(): string {
  const isExpoGo =
    Constants.appOwnership === 'expo' ||
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

  if (isExpoGo) {
    return Linking.createURL('auth/callback');
  }

  return makeRedirectUri({
    scheme: 'appsteps',
    path: 'auth/callback',
  });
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
    // Ensure any lingering Custom Tabs or browser session is cleanly cooled down / dismissed
    try {
      WebBrowser.dismissAuthSession();
      if (Platform.OS === 'android') {
        await WebBrowser.coolDownAsync();
      }
    } catch {
      // Ignore cleanup error if no browser session was active
    }

    const redirectTo = getOAuthRedirectUri();

    const options: {
      redirectTo: string;
      skipBrowserRedirect: boolean;
      queryParams?: { prompt: string };
    } = {
      redirectTo,
      skipBrowserRedirect: true,
    };

    if (provider === 'google') {
      options.queryParams = { prompt: 'select_account' };
    }

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options,
    });

    if (error) {
      return { success: false, error: error.message };
    }

    if (!data?.url) {
      return { success: false, error: 'Failed to retrieve authentication URL.' };
    }

    const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo, {
      showInRecents: false,
    });

    // Cleanly dismiss the browser session immediately upon redirect return
    try {
      WebBrowser.dismissAuthSession();
      if (Platform.OS === 'android') {
        await WebBrowser.coolDownAsync();
      }
    } catch {
      // Ignore cleanup error
    }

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

    const handleSessionEstablished = async () => {
      const pendingConsent = await getPendingOAuthConsent();
      if (pendingConsent) {
        try {
          await supabase.rpc('accept_terms', {
            p_terms_version: '1.0',
            p_privacy_version: '1.0',
          });
          await clearPendingOAuthConsent();
        } catch (rpcErr) {
          console.warn('[OAuth] Error recording pending consent:', rpcErr);
        }
      }
    };

    // PKCE Authorization Code flow (strict)
    if (params.code) {
      const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(params.code);
      if (exchangeError) {
        return { success: false, error: exchangeError.message };
      }
      await handleSessionEstablished();
      return { success: true };
    }

    return {
      success: false,
      error: 'No authorization code returned from the identity provider. Expected PKCE authorization flow.',
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'An unexpected OAuth error occurred.';
    return { success: false, error: message };
  } finally {
    try {
      WebBrowser.dismissAuthSession();
      if (Platform.OS === 'android') {
        await WebBrowser.coolDownAsync();
      }
    } catch {
      // Ignore
    }
  }
}
