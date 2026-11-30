import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const PLACEHOLDER_URL = 'http://localhost:54321';
const PLACEHOLDER_KEY = 'missing-anon-key';

const rawUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const rawKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

let reported = false;
/**
 * Logs a loud, one-time error when the Supabase env vars are missing.
 * Returns true if it logged. Quiet under Jest (`quiet`).
 */
export function reportMissingConfig(
  url: string,
  key: string,
  quiet: boolean = !!process.env.JEST_WORKER_ID,
): boolean {
  if (quiet || reported || (url && key)) return false;
  reported = true;
  console.error(
    '[supabase] EXPO_PUBLIC_SUPABASE_URL and/or EXPO_PUBLIC_SUPABASE_ANON_KEY are not set. ' +
      'Falling back to placeholder values; every request will fail until they are configured.',
  );
  return true;
}
reportMissingConfig(rawUrl, rawKey);

// Both fall back to a placeholder so the client and `api.ts` always agree on the target.
export const SUPABASE_URL = rawUrl || PLACEHOLDER_URL;
export const SUPABASE_ANON_KEY = rawKey || PLACEHOLDER_KEY;

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

let pending: Promise<string> | null = null;

/**
 * Returns the access token of the current session, signing in anonymously
 * only when there is genuinely no session and no error. A getSession error
 * (e.g. a failed refresh) throws instead of silently minting a new identity.
 * Idempotent; concurrent callers share one in-flight promise.
 */
export function ensureSession(): Promise<string> {
  if (!pending) {
    pending = (async () => {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (data.session) return data.session.access_token;
      const { data: signed, error } = await supabase.auth.signInAnonymously();
      if (error || !signed.session) throw error ?? new Error('anonymous sign-in failed');
      return signed.session.access_token;
    })().finally(() => {
      pending = null;
    });
  }
  return pending;
}
