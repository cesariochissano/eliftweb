import { useEffect, useMemo } from 'react';
import { initPwaInstallListeners, usePwaStore } from '../stores/usePwaStore';
import { isInAppBrowser } from '../services/driver-onboarding-core';

/** Hook reading global PWA installability state captured since initial bootstrap. */
export function usePwaInstall() {
    const deferredPrompt = usePwaStore((state) => state.deferredPrompt);
    const isInstalled = usePwaStore((state) => state.isInstalled);
    const isIos = usePwaStore((state) => state.isIos);
    const installOutcome = usePwaStore((state) => state.installOutcome);
    const dismissedAtMs = usePwaStore((state) => state.dismissedAtMs);
    const promptInstall = usePwaStore((state) => state.promptInstall);
    const dismissBanner = usePwaStore((state) => state.dismissBanner);

    useEffect(() => {
        initPwaInstallListeners();
    }, []);

    const inAppBrowser = useMemo(() => {
        if (typeof navigator === 'undefined') return false;
        return isInAppBrowser(navigator.userAgent);
    }, []);

    const canInstall = Boolean(deferredPrompt) && !isInstalled && !inAppBrowser;
    const isIosPromptEligible = isIos && !isInstalled && !inAppBrowser;

    return {
        canInstall,
        isInstalled,
        isIos: isIosPromptEligible,
        isInAppBrowser: inAppBrowser && !isInstalled,
        installOutcome,
        canShowBanner: (canInstall || isIosPromptEligible || (inAppBrowser && !isInstalled)) && dismissedAtMs === null,
        promptInstall,
        dismissBanner,
    };
}
