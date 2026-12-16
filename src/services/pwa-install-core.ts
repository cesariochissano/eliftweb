export const PWA_DISMISS_STORAGE_KEY = 'elift_pwa_banner_dismissed_at';
export const PWA_DISMISS_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;

export interface PwaBannerEligibilityInput {
    isInstalled: boolean;
    canInstall: boolean;
    isIos: boolean;
    dismissedAtMs: number | null;
    nowMs: number;
}

/** Validates stored dismiss timestamp and checks if the 3-day cooldown has elapsed. */
export function isPwaDismissActive(dismissedAtMs: number | null, nowMs: number): boolean {
    if (dismissedAtMs === null || !Number.isFinite(dismissedAtMs) || dismissedAtMs <= 0) {
        return false;
    }
    return nowMs - dismissedAtMs < PWA_DISMISS_COOLDOWN_MS;
}

/** Determines whether the automatic in-app PWA install prompt banner should appear. */
export function shouldShowAutoInstallBanner({
    isInstalled,
    canInstall,
    isIos,
    dismissedAtMs,
    nowMs,
}: PwaBannerEligibilityInput): boolean {
    if (isInstalled) return false;
    if (!canInstall && !isIos) return false;
    return !isPwaDismissActive(dismissedAtMs, nowMs);
}
