import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ELIFT_AUTH_STORAGE_KEY,
    DEFAULT_LEGACY_SUPABASE_AUTH_KEY,
    clearLocalAuthStorage,
    executeScopedSignOut,
    getCleanHistoryPath,
    migrateLegacySupabaseSession,
    resolveProfileOnFetchError,
    shouldClearStoresForUserChange,
    stripAuthParamsFromUrl,
} from '../src/stores/auth-session-core.ts';
import { isSafeToApplyPwaUpdate } from '../src/services/pwa-update-core.ts';

function createMemoryStorage(initial = {}) {
    const map = new Map(Object.entries(initial));
    return {
        get length() {
            return map.size;
        },
        key(index) {
            return Array.from(map.keys())[index] ?? null;
        },
        getItem(key) {
            return map.has(key) ? map.get(key) : null;
        },
        setItem(key, value) {
            map.set(key, String(value));
        },
        removeItem(key) {
            map.delete(key);
        },
        dump() {
            return Object.fromEntries(map.entries());
        },
    };
}

test('migrateLegacySupabaseSession copies legacy session token once without overwriting active session', () => {
    const storage = createMemoryStorage({
        [DEFAULT_LEGACY_SUPABASE_AUTH_KEY]: '{"access_token":"old-session-jwt"}',
        [`${DEFAULT_LEGACY_SUPABASE_AUTH_KEY}-code-verifier`]: 'old-verifier',
        settings_notifications: 'true',
    });

    const migrated = migrateLegacySupabaseSession(storage);
    assert.equal(migrated, true);
    assert.equal(storage.getItem(ELIFT_AUTH_STORAGE_KEY), '{"access_token":"old-session-jwt"}');
    assert.equal(storage.getItem(DEFAULT_LEGACY_SUPABASE_AUTH_KEY), null);
    assert.equal(storage.getItem(`${DEFAULT_LEGACY_SUPABASE_AUTH_KEY}-code-verifier`), null);
    assert.equal(storage.getItem('settings_notifications'), 'true');

    // Second run must not overwrite newer session in ELIFT_AUTH_STORAGE_KEY
    storage.setItem(ELIFT_AUTH_STORAGE_KEY, '{"access_token":"fresh-session"}');
    storage.setItem(DEFAULT_LEGACY_SUPABASE_AUTH_KEY, '{"access_token":"stale"}');
    assert.equal(migrateLegacySupabaseSession(storage), false);
    assert.equal(storage.getItem(ELIFT_AUTH_STORAGE_KEY), '{"access_token":"fresh-session"}');
});

test('clearLocalAuthStorage clears primary and legacy auth keys but preserves unrelated preferences', () => {
    const storage = createMemoryStorage({
        [ELIFT_AUTH_STORAGE_KEY]: '{"access_token":"jwt"}',
        [`${ELIFT_AUTH_STORAGE_KEY}-code-verifier`]: 'pkce',
        'sb-iovbmppknhispxpzifby-auth-token': '{"access_token":"legacy"}',
        'sb-other-auth-token-code-verifier': 'verifier',
        settings_notifications: 'true',
        elift_device_id: 'dev-1',
    });

    clearLocalAuthStorage(storage);
    assert.deepEqual(storage.dump(), {
        settings_notifications: 'true',
        elift_device_id: 'dev-1',
    });
});

test('stripAuthParamsFromUrl removes PKCE codes, OTP params, and implicit token fragments cleanly', () => {
    assert.equal(
        stripAuthParamsFromUrl('https://elift.app/home?code=pkce-123&trip=abc'),
        'https://elift.app/home?trip=abc'
    );
    assert.equal(
        stripAuthParamsFromUrl('https://elift.app/home?token_hash=hash99&type=magiclink'),
        'https://elift.app/home'
    );
    assert.equal(
        stripAuthParamsFromUrl('https://elift.app/home#access_token=jwt1&refresh_token=ref1&token_type=bearer'),
        'https://elift.app/home'
    );
    // Normal route hash must not be touched
    assert.equal(
        stripAuthParamsFromUrl('https://elift.app/settings#security'),
        'https://elift.app/settings#security'
    );
    assert.equal(
        getCleanHistoryPath('https://elift.app/home?code=pkce-123'),
        '/home'
    );
    assert.equal(
        getCleanHistoryPath('https://elift.app/home'),
        null
    );
});

test('resolveProfileOnFetchError preserves active user profile during transient network drops', () => {
    const cachedProfile = { id: 'user-1', role: 'PASSENGER', role_selected: true };

    assert.deepEqual(
        resolveProfileOnFetchError('user-1', cachedProfile, 'user-1'),
        cachedProfile
    );
    assert.equal(
        resolveProfileOnFetchError('user-2', cachedProfile, 'user-2'),
        null
    );
    assert.equal(
        resolveProfileOnFetchError('user-2', cachedProfile, 'user-1'),
        null
    );
    assert.equal(
        resolveProfileOnFetchError('user-1', null, 'user-1'),
        null
    );
});

test('shouldClearStoresForUserChange resets caches on account switch or sign out', () => {
    assert.equal(shouldClearStoresForUserChange(null, 'user-1'), false);
    assert.equal(shouldClearStoresForUserChange('user-1', 'user-1'), false);
    assert.equal(shouldClearStoresForUserChange('user-1', 'user-2'), true);
    assert.equal(shouldClearStoresForUserChange('user-1', null), true);
});

test('executeScopedSignOut defaults to local scope, handles offline cleanup, and isolates scope="others"', async () => {
    const storage = createMemoryStorage({
        [ELIFT_AUTH_STORAGE_KEY]: '{"access_token":"current"}',
        settings_notifications: 'true',
    });
    const calls = [];
    let cleaned = 0;

    // 1. scope = "others" keeps local session intact
    const othersResult = await executeScopedSignOut({
        signOutFn: async (opts) => {
            calls.push(opts.scope);
            return { error: null };
        },
        scope: 'others',
        storage,
        onLocalCleanup: () => {
            cleaned += 1;
        },
    });
    assert.deepEqual(othersResult, { ok: true, scope: 'others' });
    assert.deepEqual(calls, ['others']);
    assert.equal(cleaned, 0);
    assert.equal(storage.getItem(ELIFT_AUTH_STORAGE_KEY), '{"access_token":"current"}');

    // 2. scope = "others" error preserves current session cleanly
    const failedOthers = await executeScopedSignOut({
        signOutFn: async () => ({ error: { message: 'Network unreachable' } }),
        scope: 'others',
        storage,
        onLocalCleanup: () => {
            cleaned += 1;
        },
    });
    assert.equal(failedOthers.ok, false);
    assert.equal(failedOthers.error, 'Network unreachable');
    assert.equal(cleaned, 0);

    // 3. Default scope ("local") clears local session even if remote call throws offline
    const localResult = await executeScopedSignOut({
        signOutFn: async (opts) => {
            calls.push(opts.scope);
            throw new Error('Offline');
        },
        storage,
        onLocalCleanup: () => {
            cleaned += 1;
        },
    });
    assert.equal(localResult.ok, true);
    assert.equal(localResult.scope, 'local');
    assert.deepEqual(calls, ['others', 'local']);
    assert.equal(cleaned, 1);
    assert.equal(storage.getItem(ELIFT_AUTH_STORAGE_KEY), null);
    assert.equal(storage.getItem('settings_notifications'), 'true');
});

test('isSafeToApplyPwaUpdate blocks updates during trips, queues, or typing and allows idle reloads', () => {
    assert.equal(
        isSafeToApplyPwaUpdate({ visibilityState: 'visible', tripStatus: 'IDLE', offlineQueueLength: 0 }),
        true
    );
    assert.equal(
        isSafeToApplyPwaUpdate({ visibilityState: 'hidden', tripStatus: 'IDLE', offlineQueueLength: 0 }),
        true
    );
    assert.equal(
        isSafeToApplyPwaUpdate({ visibilityState: 'visible', tripStatus: 'IN_PROGRESS', offlineQueueLength: 0 }),
        false
    );
    assert.equal(
        isSafeToApplyPwaUpdate({ visibilityState: 'visible', tripStatus: 'IDLE', offlineQueueLength: 1 }),
        false
    );
    assert.equal(
        isSafeToApplyPwaUpdate({
            visibilityState: 'visible',
            tripStatus: 'IDLE',
            offlineQueueLength: 0,
            activeElementTag: 'input',
        }),
        false
    );
});
