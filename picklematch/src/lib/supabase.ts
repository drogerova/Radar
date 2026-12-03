import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { demoFetch, startDemoDb } from './demoFetch';

// Shareable web demo: the whole backend runs in the browser (see demoFetch.ts).
export const DEMO_MODE = process.env.EXPO_PUBLIC_DEMO === '1';
if (DEMO_MODE) startDemoDb();

export const SUPABASE_URL = DEMO_MODE ? 'http://demo.picklematch.local' : process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321';
export const SUPABASE_ANON_KEY = DEMO_MODE ? 'demo' : process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

// Realtime is used for chat on a real Supabase project; the local dev gateway
// has no websocket endpoint, so there the app falls back to polling.
export const REALTIME_ENABLED =
  !DEMO_MODE && (process.env.EXPO_PUBLIC_SUPABASE_REALTIME ?? (/127\.0\.0\.1|localhost/.test(SUPABASE_URL) ? '0' : '1')) === '1';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  ...(DEMO_MODE ? { global: { fetch: demoFetch } } : {}),
  auth: {
    storage: Platform.OS === 'web' && typeof window === 'undefined' ? undefined : AsyncStorage,
    autoRefreshToken: !DEMO_MODE,
    persistSession: !DEMO_MODE,
    detectSessionInUrl: false,
  },
});
