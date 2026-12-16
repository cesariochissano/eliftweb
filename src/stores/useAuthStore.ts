import { create } from 'zustand';
import { supabase } from '../lib/supabase';
import { getDefaultRouteForRole, needsRoleSelection, type UserRole } from './auth-role';

export { getDefaultRouteForRole, needsRoleSelection, type UserRole };

export interface AuthUser {
    id: string;
    email?: string;
    phone?: string;
    user_metadata?: Record<string, unknown>;
}

export interface AuthProfile {
    id: string;
    first_name?: string | null;
    last_name?: string | null;
    phone?: string | null;
    email?: string | null;
    avatar_url?: string | null;
    role?: UserRole | null;
    role_selected?: boolean | null;
    fleet_id?: string | null;
    rating?: number | null;
    [key: string]: unknown;
}

interface AuthState {
    user: AuthUser | null;
    profile: AuthProfile | null;
    profileError: string | null;
    loading: boolean;
    initialized: boolean;

    // Actions
    fetchProfile: (userId: string) => Promise<AuthProfile | null>;
    setProfile: (profile: AuthProfile | null) => void;
    setUser: (user: AuthUser | null) => void;
    setLoading: (loading: boolean) => void;
    logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
    user: null,
    profile: null,
    profileError: null,
    loading: true,
    initialized: false,

    fetchProfile: async (userId: string) => {
        const { data: profile, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', userId)
            .maybeSingle();

        if (error) {
            set({ profile: null, profileError: error.message, loading: false, initialized: true });
            return null;
        }

        set({ profile: profile ?? null, profileError: null, loading: false, initialized: true });
        return profile ?? null;
    },

    setProfile: (profile) => set({ profile, profileError: null, loading: false, initialized: true }),

    setUser: (user) => {
        set({ user, profileError: null });
        if (user) {
            void get().fetchProfile(user.id);
        } else {
            set({ profile: null, profileError: null, loading: false, initialized: true });
        }
    },

    setLoading: (loading) => set({ loading }),

    logout: async () => {
        await supabase.auth.signOut();
        set({ user: null, profile: null, profileError: null, loading: false });
    }
}));
