import { create } from 'zustand';
import { PWA_DISMISS_STORAGE_KEY, isPwaDismissActive } from '../services/pwa-install-core';

export interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PwaInstallState {
    deferredPrompt: BeforeInstallPromptEvent | null;
    isInstalled: boolean;
    isIos: boolean;
    installOutcome: 'accepted' | 'dismissed' | null;
    dismissedAtMs: number | null;
    setDeferredPrompt: (event: BeforeInstallPromptEvent | null) => void;
    markInstalled: () => void;
    setInstallOutcome: (outcome: 'accepted' | 'dismissed' | null) => void;
    dismissBanner: () => void;
    promptInstall: () => Promise<boolean>;
}

function checkIsStandalone(): boolean {
    if (typeof window === 'undefined') return false;
    const matchStandalone =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(display-mode: standalone)').matches;
    const iosStandalone = Boolean(
        (window.navigator as Navigator & { standalone?: boolean }).standalone
    );
    return matchStandalone || iosStandalone;
}

function checkIsIos(): boolean {
    if (typeof navigator === 'undefined') return false;
    return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function readDismissTimestamp(): number | null {
    if (typeof window === 'undefined') return null;
    try {
        const raw = window.localStorage.getItem(PWA_DISMISS_STORAGE_KEY);
        if (!raw) return null;
        const parsed = Number(raw);
        if (!Number.isFinite(parsed) || !isPwaDismissActive(parsed, Date.now())) {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

export const usePwaStore = create<PwaInstallState>((set, get) => ({
    deferredPrompt: null,
    isInstalled: checkIsStandalone(),
    isIos: checkIsIos(),
    installOutcome: null,
    dismissedAtMs: readDismissTimestamp(),
    setDeferredPrompt: (event) => set({ deferredPrompt: event }),
    markInstalled: () =>
        set({
            isInstalled: true,
            deferredPrompt: null,
            installOutcome: 'accepted',
        }),
    setInstallOutcome: (outcome) => set({ installOutcome: outcome }),
    dismissBanner: () => {
        const now = Date.now();
        try {
            window.localStorage.setItem(PWA_DISMISS_STORAGE_KEY, String(now));
        } catch {
            // Ignore storage quota or private mode failures.
        }
        set({ dismissedAtMs: now });
    },
    promptInstall: async () => {
        const currentPrompt = get().deferredPrompt;
        if (!currentPrompt) return false;
        await currentPrompt.prompt();
        const choice = await currentPrompt.userChoice;
        set({ installOutcome: choice.outcome });
        if (choice.outcome === 'accepted') {
            set({
                deferredPrompt: null,
                isInstalled: true,
            });
            return true;
        }
        return false;
    },
}));

let listenersRegistered = false;

/** Registers global browser PWA install listeners once at app startup so early events are never missed. */
export function initPwaInstallListeners(): void {
    if (typeof window === 'undefined' || listenersRegistered) return;
    listenersRegistered = true;

    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        usePwaStore.getState().setDeferredPrompt(event as BeforeInstallPromptEvent);
    });

    window.addEventListener('appinstalled', () => {
        usePwaStore.getState().markInstalled();
    });

    if (typeof window.matchMedia === 'function') {
        const media = window.matchMedia('(display-mode: standalone)');
        const onDisplayModeChange = (event: MediaQueryListEvent) => {
            if (event.matches) {
                usePwaStore.getState().markInstalled();
            }
        };
        if (typeof media.addEventListener === 'function') {
            media.addEventListener('change', onDisplayModeChange);
        }
    }
}
