import { createClient } from '@supabase/supabase-js';

const envRecord = (import.meta as { env?: Record<string, string | undefined> }).env;
const supabaseUrl = envRecord?.VITE_SUPABASE_URL;
const supabaseAnonKey = envRecord?.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
    console.error('CRITICAL: Missing Supabase environment variables! Check your .env file.');
}

// Create client only if variables exist
const realSupabase = (supabaseUrl && supabaseAnonKey)
    ? createClient(supabaseUrl, supabaseAnonKey)
    : null;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const supabase = realSupabase || ({} as any);
