import { createClient } from '@supabase/supabase-js';
import { ELIFT_AUTH_STORAGE_KEY, migrateLegacySupabaseSession } from '../stores/auth-session-core';

const envRecord = (import.meta as { env?: Record<string, string | undefined> }).env;
const supabaseUrl = envRecord?.VITE_SUPABASE_URL;
const supabaseAnonKey = envRecord?.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
    console.error('CRITICAL: Missing Supabase environment variables! Check your .env file.');
}

if (typeof window !== 'undefined') {
    try {
        migrateLegacySupabaseSession(window.localStorage, ELIFT_AUTH_STORAGE_KEY);
    } catch {
        // Ignore restricted storage contexts
    }
}

// Create client only if variables exist
const realSupabase = (supabaseUrl && supabaseAnonKey)
    ? createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
            flowType: 'pkce',
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
            storageKey: ELIFT_AUTH_STORAGE_KEY,
        },
    })
    : null;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const supabase = realSupabase || ({} as any);
