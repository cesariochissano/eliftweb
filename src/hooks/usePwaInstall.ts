import { useEffect } from 'react';
import { initPwaInstallListeners, usePwaStore } from '../stores/usePwaStore';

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

    const canInstall = Boolean(deferredPrompt) && !isInstalled;
    const isIosPromptEligible = isIos && !isInstalled;

    return {
        canInstall,
        isInstalled,
        isIos: isIosPromptEligible,
        installOutcome,
        canShowBanner: (canInstall || isIosPromptEligible) && dismissedAtMs === null,
        promptInstall,
        dismissBanner,
    };
}
