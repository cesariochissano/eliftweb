import test from 'node:test';
import assert from 'node:assert/strict';
import {
    PWA_DISMISS_COOLDOWN_MS,
    isPwaDismissActive,
    shouldShowAutoInstallBanner,
} from '../src/services/pwa-install-core.ts';

test('suppresses PWA auto install banner when app is already installed or prompt unavailable', () => {
    const now = 1_700_000_000_000;

    assert.equal(
        shouldShowAutoInstallBanner({
            isInstalled: true,
            canInstall: true,
            isIos: false,
            dismissedAtMs: null,
            nowMs: now,
        }),
        false
    );

    assert.equal(
        shouldShowAutoInstallBanner({
            isInstalled: false,
            canInstall: false,
            isIos: false,
            dismissedAtMs: null,
            nowMs: now,
        }),
        false
    );
});

test('shows PWA install banner for Android prompt or iOS Safari and respects 3-day dismiss cooldown', () => {
    const now = 1_700_000_000_000;

    assert.equal(
        shouldShowAutoInstallBanner({
            isInstalled: false,
            canInstall: true,
            isIos: false,
            dismissedAtMs: null,
            nowMs: now,
        }),
        true
    );

    assert.equal(
        shouldShowAutoInstallBanner({
            isInstalled: false,
            canInstall: false,
            isIos: true,
            dismissedAtMs: null,
            nowMs: now,
        }),
        true
    );

    assert.equal(isPwaDismissActive(now - 60_000, now), true);
    assert.equal(
        shouldShowAutoInstallBanner({
            isInstalled: false,
            canInstall: true,
            isIos: false,
            dismissedAtMs: now - 60_000,
            nowMs: now,
        }),
        false
    );

    assert.equal(isPwaDismissActive(now - PWA_DISMISS_COOLDOWN_MS - 1, now), false);
    assert.equal(
        shouldShowAutoInstallBanner({
            isInstalled: false,
            canInstall: true,
            isIos: false,
            dismissedAtMs: now - PWA_DISMISS_COOLDOWN_MS - 1,
            nowMs: now,
        }),
        true
    );
});
