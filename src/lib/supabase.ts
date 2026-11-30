import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const supabase = createClient(
  SUPABASE_URL || 'http://localhost:54321',
  SUPABASE_ANON_KEY || 'missing-anon-key',
  {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  },
);

let pending: Promise<string> | null = null;

/**
 * Returns the access token of the current session, signing in anonymously
 * on first launch. Idempotent; concurrent callers share one sign-in.
 */
export function ensureSession(): Promise<string> {
  if (!pending) {
    pending = (async () => {
      const { data } = await supabase.auth.getSession();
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
