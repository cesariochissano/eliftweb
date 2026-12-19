export const ELIFT_AUTH_STORAGE_KEY = 'elift-auth-session-v1';
export const DEFAULT_LEGACY_SUPABASE_AUTH_KEY = 'sb-iovbmppknhispxpzifby-auth-token';

const LEGACY_SUPABASE_TOKEN_REGEX = /^sb-[a-z0-9-]+-auth-token$/i;
const LEGACY_SUPABASE_ANY_REGEX = /^sb-[a-z0-9-]+-auth-token(?:-code-verifier)?$/i;

const AUTH_QUERY_KEYS = [
    'code',
    'token_hash',
    'error',
    'error_code',
    'error_description',
    'provider_token',
    'provider_refresh_token',
];

const AUTH_HASH_KEYS = [
    'access_token',
    'refresh_token',
    'expires_at',
    'expires_in',
    'token_type',
    'provider_token',
    'provider_refresh_token',
    'error',
    'error_code',
    'error_description',
    'type',
];

export type SignOutScope = 'local' | 'global' | 'others';

export interface StorageLike {
    getItem: (key: string) => string | null;
    setItem?: (key: string, value: string) => void;
    removeItem?: (key: string) => void;
    length?: number;
    key?: (index: number) => string | null;
}

/**
 * Safely migrates a legacy `sb-<ref>-auth-token` session into `targetKey` once
 * so existing signed-in devices stay authenticated when upgrading `storageKey`.
 */
export function migrateLegacySupabaseSession(
    storage: StorageLike | null | undefined,
    targetKey: string = ELIFT_AUTH_STORAGE_KEY,
    fallbackLegacyKey: string = DEFAULT_LEGACY_SUPABASE_AUTH_KEY
): boolean {
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
        return false;
    }

    try {
        const existingTarget = storage.getItem(targetKey);
        if (existingTarget && existingTarget.trim().length > 0) {
            return false;
        }

        const candidateKeys = new Set<string>([fallbackLegacyKey]);
        if (typeof storage.length === 'number' && typeof storage.key === 'function') {
            for (let i = 0; i < storage.length; i += 1) {
                const key = storage.key(i);
                if (key && LEGACY_SUPABASE_TOKEN_REGEX.test(key) && key !== targetKey) {
                    candidateKeys.add(key);
                }
            }
        }

        for (const legacyKey of candidateKeys) {
            const raw = storage.getItem(legacyKey);
            if (raw && raw.trim().length > 0) {
                storage.setItem(targetKey, raw);
                storage.removeItem?.(legacyKey);
                storage.removeItem?.(`${legacyKey}-code-verifier`);
                return true;
            }
        }
    } catch {
        return false;
    }

    return false;
}

/**
 * Removes primary and legacy Supabase auth keys from local storage without
 * affecting unrelated app preferences or offline queues.
 */
export function clearLocalAuthStorage(
    storage: StorageLike | null | undefined,
    primaryKey: string = ELIFT_AUTH_STORAGE_KEY,
    fallbackLegacyKey: string = DEFAULT_LEGACY_SUPABASE_AUTH_KEY
): string[] {
    if (!storage || typeof storage.removeItem !== 'function') {
        return [];
    }

    const keysToRemove = new Set<string>([
        primaryKey,
        `${primaryKey}-code-verifier`,
        fallbackLegacyKey,
        `${fallbackLegacyKey}-code-verifier`,
    ]);

    try {
        if (typeof storage.length === 'number' && typeof storage.key === 'function') {
            for (let i = 0; i < storage.length; i += 1) {
                const key = storage.key(i);
                if (
                    key &&
                    (key === primaryKey ||
                        key === `${primaryKey}-code-verifier` ||
                        LEGACY_SUPABASE_ANY_REGEX.test(key))
                ) {
                    keysToRemove.add(key);
                }
            }
        }

        const removed: string[] = [];
        for (const key of keysToRemove) {
            storage.removeItem(key);
            removed.push(key);
        }
        return removed;
    } catch {
        return [];
    }
}

/**
 * Strips temporary OAuth / PKCE query parameters and implicit token fragments
 * from an app URL so sharing a link never exposes session tokens or codes.
 */
export function stripAuthParamsFromUrl(href: string): string {
    if (!href) return href;

    try {
        const url = new URL(href);
        const hadCodeOrTokenHash = url.searchParams.has('code') || url.searchParams.has('token_hash');

        for (const key of AUTH_QUERY_KEYS) {
            url.searchParams.delete(key);
        }
        if (hadCodeOrTokenHash) {
            url.searchParams.delete('type');
        }

        if (url.hash && url.hash.length > 1) {
            const rawHash = url.hash.slice(1);
            const looksLikeAuthHash =
                rawHash.includes('access_token=') ||
                rawHash.includes('refresh_token=') ||
                rawHash.includes('error_description=') ||
                (rawHash.includes('token_type=') && rawHash.includes('expires_in='));

            if (looksLikeAuthHash) {
                const hashParams = new URLSearchParams(rawHash);
                for (const key of AUTH_HASH_KEYS) {
                    hashParams.delete(key);
                }
                const nextHash = hashParams.toString();
                url.hash = nextHash ? `#${nextHash}` : '';
            }
        }

        return url.toString();
    } catch {
        return href;
    }
}

export function getCleanHistoryPath(href: string): string | null {
    if (!href) return null;
    try {
        const original = new URL(href);
        const cleaned = new URL(stripAuthParamsFromUrl(href));
        const originalRel = `${original.pathname}${original.search}${original.hash}`;
        const cleanedRel = `${cleaned.pathname}${cleaned.search}${cleaned.hash}`;
        return originalRel !== cleanedRel ? cleanedRel : null;
    } catch {
        return null;
    }
}

/**
 * Preserves an already-loaded profile for the same user when a transient
 * network error occurs during token refresh, avoiding false profile errors.
 */
export function resolveProfileOnFetchError<T extends { id?: string | null }>(
    currentUserId: string | null | undefined,
    currentProfile: T | null,
    incomingUserId: string
): T | null {
    if (!currentProfile) return null;
    if (currentProfile.id === incomingUserId && (!currentUserId || currentUserId === incomingUserId)) {
        return currentProfile;
    }
    return null;
}

/**
 * Determines whether user-scoped client stores (trip, driver) must be reset
 * because the signed-in account changed or signed out.
 */
export function shouldClearStoresForUserChange(
    previousUserId?: string | null,
    nextUserId?: string | null
): boolean {
    const prev = previousUserId?.trim() || null;
    const next = nextUserId?.trim() || null;
    if (!prev) return false;
    return prev !== next;
}

export interface ExecuteScopedSignOutOptions {
    signOutFn: (options: { scope: SignOutScope }) => Promise<{ error?: { message?: string } | null } | void>;
    scope?: SignOutScope;
    storage?: StorageLike | null;
    storageKey?: string;
    onLocalCleanup?: () => Promise<void> | void;
}

export interface ExecuteScopedSignOutResult {
    ok: boolean;
    scope: SignOutScope;
    error?: string;
}

/**
 * Executes Supabase signOut with explicit scope guarantees:
 * - `'local'` (default): revokes/clears only this device and always cleans local state even offline.
 * - `'others'`: revokes all other devices while keeping this device signed in and untouched.
 */
export async function executeScopedSignOut({
    signOutFn,
    scope = 'local',
    storage,
    storageKey = ELIFT_AUTH_STORAGE_KEY,
    onLocalCleanup,
}: ExecuteScopedSignOutOptions): Promise<ExecuteScopedSignOutResult> {
    if (scope === 'others') {
        try {
            const response = await signOutFn({ scope: 'others' });
            const errorMessage = response && typeof response === 'object' ? response.error?.message : undefined;
            if (errorMessage) {
                return { ok: false, scope, error: errorMessage };
            }
            return { ok: true, scope };
        } catch (err) {
            return {
                ok: false,
                scope,
                error: err instanceof Error ? err.message : 'Erro ao terminar sessões noutros dispositivos.',
            };
        }
    }

    let remoteError: string | undefined;
    try {
        const response = await signOutFn({ scope });
        if (response && typeof response === 'object' && response.error?.message) {
            remoteError = response.error.message;
        }
    } catch (err) {
        remoteError = err instanceof Error ? err.message : undefined;
    }

    clearLocalAuthStorage(storage, storageKey);
    if (onLocalCleanup) {
        await onLocalCleanup();
    }

    return remoteError ? { ok: true, scope, error: remoteError } : { ok: true, scope };
}
