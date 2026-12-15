import { create } from 'zustand';
import { supabase } from '../lib/supabase';

export type UserRole = 'PASSENGER' | 'DRIVER' | 'FLEET_MANAGER' | 'SERVICE_ADMIN' | 'SUPER_ADMIN';

export function getDefaultRouteForRole(role?: string | null): string {
    switch (role) {
        case 'DRIVER':
            return '/driver/dashboard';
        case 'FLEET_MANAGER':
            return '/fleet/dashboard';
        case 'SERVICE_ADMIN':
            return '/admin';
        case 'SUPER_ADMIN':
        case 'PASSENGER':
        default:
            return '/home';
    }
}

interface AuthState {
    user: any | null;
    profile: any | null;
    profileError: string | null;
    loading: boolean;
    initialized: boolean;

    // Actions
    fetchProfile: (userId: string) => Promise<any | null>;
    setProfile: (profile: any | null) => void;
    setUser: (user: any) => void;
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
