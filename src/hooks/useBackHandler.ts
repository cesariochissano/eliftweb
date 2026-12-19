import { useEffect, useRef } from 'react';

const SENTINEL_KEY = '__eliftOverlaySentinel';

/**
 * Intercepts hardware/gesture back presses on Android/mobile when a modal, chat drawer,
 * or search overlay is open without trapping normal route navigation when overlays are closed.
 */
export const useBackHandler = (onBack: () => boolean, isOverlayActive?: boolean) => {
    const onBackRef = useRef(onBack);

    useEffect(() => {
        onBackRef.current = onBack;
    }, [onBack]);

    const sentinelPushedRef = useRef(false);
    const ignoreNextPopRef = useRef(false);

    useEffect(() => {
        if (typeof window === 'undefined' || isOverlayActive === undefined) return;

        if (isOverlayActive && !sentinelPushedRef.current) {
            sentinelPushedRef.current = true;
            window.history.pushState({ ...(window.history.state || {}), [SENTINEL_KEY]: true }, '', window.location.href);
            return;
        }

        if (!isOverlayActive && sentinelPushedRef.current) {
            sentinelPushedRef.current = false;
            if (window.history.state && window.history.state[SENTINEL_KEY]) {
                ignoreNextPopRef.current = true;
                window.history.back();
            }
        }
    }, [isOverlayActive]);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const handlePopState = () => {
            if (ignoreNextPopRef.current) {
                ignoreNextPopRef.current = false;
                return;
            }

            const hadSentinel = sentinelPushedRef.current;
            sentinelPushedRef.current = false;

            const handled = onBackRef.current();
            if (handled && !hadSentinel && isOverlayActive === undefined) {
                window.history.pushState(null, '', window.location.href);
            }
        };

        window.addEventListener('popstate', handlePopState);
        return () => window.removeEventListener('popstate', handlePopState);
    }, [isOverlayActive]);
};
