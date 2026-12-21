import { create } from 'zustand';
import { supabase } from '../lib/supabase';
import { getDefaultRouteForRole, needsRoleSelection, type UserRole } from './auth-role';
import { useDriverStore } from './useDriverStore';
import { useTripStore } from './useTripStore';
import { syncDevicePushSubscription, unsubscribeCurrentDevicePush } from '../services/push-subscription.service';
import {
    AdminAccessService,
    buildFallbackAdminAccessFromRole,
    type AdminAccessState,
} from '../services/admin-access.service';
import {
    ELIFT_AUTH_STORAGE_KEY,
    executeScopedSignOut,
    resolveProfileOnFetchError,
    shouldClearStoresForUserChange,
    type ExecuteScopedSignOutResult,
    type SignOutScope,
} from './auth-session-core';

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

interface SetUserOptions {
    skipProfileFetch?: boolean;
}

interface AuthState {
    user: AuthUser | null;
    profile: AuthProfile | null;
    adminAccess: AdminAccessState | null;
    profileError: string | null;
    loading: boolean;
    initialized: boolean;

    // Actions
    fetchProfile: (userId: string) => Promise<AuthProfile | null>;
    setProfile: (profile: AuthProfile | null) => void;
    setUser: (user: AuthUser | null, options?: SetUserOptions) => void;
    setLoading: (loading: boolean) => void;
    clearClientAuthState: () => Promise<void>;
    logout: (scope?: SignOutScope) => Promise<ExecuteScopedSignOutResult>;
    revokeOtherSessions: () => Promise<ExecuteScopedSignOutResult>;
}

async function clearDomainStoresLocally(): Promise<void> {
    try {
        await useTripStore.getState().clearSessionState();
    } catch {
        // Ignore teardown failures during offline logout
    }

    useDriverStore.setState({
        isOnline: false,
        isLocationTracking: false,
        incomingRequests: [],
    });

    if (typeof window !== 'undefined') {
        try {
            window.localStorage.removeItem('trip-storage');
            window.sessionStorage.removeItem('driver-session-storage');
        } catch {
            // Ignore restricted storage contexts
        }
    }
}

export const useAuthStore = create<AuthState>((set, get) => ({
    user: null,
    profile: null,
    adminAccess: null,
    profileError: null,
    loading: true,
    initialized: false,

    fetchProfile: async (userId: string) => {
        await AdminAccessService.claimPendingInviteIfAny();

        const { data: profile, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', userId)
            .maybeSingle();

        const activeUserId = get().user?.id;
        if (activeUserId && activeUserId !== userId) {
            return null;
        }

        if (error) {
            const preservedProfile = resolveProfileOnFetchError(activeUserId, get().profile, userId);
            if (preservedProfile) {
                set({ profile: preservedProfile, profileError: null, loading: false, initialized: true });
                return preservedProfile;
            }
            set({ profile: null, adminAccess: null, profileError: error.message, loading: false, initialized: true });
            return null;
        }

        let nextAdminAccess: AdminAccessState | null = null;
        if (profile && (profile.role === 'SUPER_ADMIN' || profile.role === 'SERVICE_ADMIN')) {
            nextAdminAccess = await AdminAccessService.getMyAccess(profile.role);
        }

        set({
            profile: profile ?? null,
            adminAccess: nextAdminAccess,
            profileError: null,
            loading: false,
            initialized: true,
        });
        if (profile) {
            void syncDevicePushSubscription();
        }
        return profile ?? null;
    },

    setProfile: (profile) =>
        set((state) => ({
            profile,
            adminAccess:
                profile && (profile.role === 'SUPER_ADMIN' || profile.role === 'SERVICE_ADMIN')
                    ? state.adminAccess ?? buildFallbackAdminAccessFromRole(profile.role)
                    : null,
            profileError: null,
            loading: false,
            initialized: true,
        })),

    setUser: (user, options) => {
        const previousUserId = get().user?.id ?? useTripStore.getState().userId ?? null;
        const userChanged = shouldClearStoresForUserChange(previousUserId, user?.id ?? null);

        if (!user) {
            if (userChanged) {
                void clearDomainStoresLocally();
            }
            set({ user: null, profile: null, adminAccess: null, profileError: null, loading: false, initialized: true });
            return;
        }

        if (userChanged) {
            void clearDomainStoresLocally();
        }

        const existingProfile = userChanged ? null : get().profile;
        const hasSameLoadedProfile = Boolean(existingProfile && existingProfile.id === user.id);

        if (options?.skipProfileFetch && hasSameLoadedProfile) {
            set({
                user,
                profile: existingProfile,
                profileError: null,
                loading: false,
                initialized: true,
            });
            return;
        }

        // Wait for fetchProfile before letting route guards decide /auth/complete-profile
        set({
            user,
            profile: existingProfile,
            profileError: null,
            loading: !hasSameLoadedProfile,
            initialized: hasSameLoadedProfile ? true : false,
        });

        void get().fetchProfile(user.id);
    },

    setLoading: (loading) => set({ loading }),

    clearClientAuthState: async () => {
        await clearDomainStoresLocally();
        set({ user: null, profile: null, adminAccess: null, profileError: null, loading: false, initialized: true });
    },

    logout: async (scope: SignOutScope = 'local') => {
        if (scope !== 'others') {
            await Promise.race([
                unsubscribeCurrentDevicePush(),
                new Promise<void>((resolve) => setTimeout(resolve, 1200)),
            ]);
        }
        const storage = typeof window !== 'undefined' ? window.localStorage : undefined;
        return executeScopedSignOut({
            signOutFn: (signOutOptions) => supabase.auth.signOut(signOutOptions),
            scope,
            storage,
            storageKey: ELIFT_AUTH_STORAGE_KEY,
            onLocalCleanup: async () => {
                await get().clearClientAuthState();
            },
        });
    },

    revokeOtherSessions: async () => {
        return get().logout('others');
    },
}));
