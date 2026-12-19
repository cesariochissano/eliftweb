import { useEffect, useRef } from 'react';

/**
 * Keeps the mobile screen awake during active trips or online driver shifts
 * using the standard Screen Wake Lock API when supported by the device/PWA.
 */
export function useWakeLock(enabled: boolean): void {
    const sentinelRef = useRef<WakeLockSentinel | null>(null);

    useEffect(() => {
        if (typeof navigator === 'undefined' || typeof document === 'undefined') return;
        const wakeLockApi = (navigator as { wakeLock?: WakeLock }).wakeLock;
        if (!wakeLockApi || typeof wakeLockApi.request !== 'function') return;

        let cancelled = false;

        const releaseLock = () => {
            const current = sentinelRef.current;
            sentinelRef.current = null;
            if (current && !current.released) {
                void current.release().catch(() => {});
            }
        };

        const acquireLock = async () => {
            if (!enabled || cancelled || document.visibilityState !== 'visible') return;
            if (sentinelRef.current && !sentinelRef.current.released) return;
            try {
                const sentinel = await wakeLockApi.request('screen');
                if (cancelled || !enabled) {
                    void sentinel.release().catch(() => {});
                    return;
                }
                sentinelRef.current = sentinel;
            } catch {
                // Ignored silently on battery saver or unsupported WebViews
            }
        };

        if (enabled) {
            void acquireLock();
        } else {
            releaseLock();
        }

        const handleVisibilityChange = () => {
            if (document.visibilityState === 'visible' && enabled) {
                void acquireLock();
            } else if (document.visibilityState === 'hidden') {
                releaseLock();
            }
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => {
            cancelled = true;
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            releaseLock();
        };
    }, [enabled]);
}
