import { useEffect, useRef } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useTripStore } from '../../stores/useTripStore';
import { isSafeToApplyPwaUpdate } from '../../services/pwa-update-core';

const SW_UPDATE_INTERVAL_MS = 30 * 60 * 1000;

/**
 * Silent Service Worker updater: checks for updates in the background and applies
 * them only when the app returns from background while no trip is active, avoiding
 * intrusive or clipped update banners during active flows.
 */
export default function PwaUpdateBanner() {
  const updateTimerRef = useRef<number | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);

  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      registrationRef.current = registration;
      if (updateTimerRef.current !== null) {
        window.clearInterval(updateTimerRef.current);
      }
      updateTimerRef.current = window.setInterval(() => {
        if (!navigator.onLine) return;
        void registration.update().catch(() => {});
      }, SW_UPDATE_INTERVAL_MS);
    },
    onRegisterError(error) {
      console.warn('Falha ao registar Service Worker PWA:', error);
    },
  });

  useEffect(() => {
    const checkOnFocus = () => {
      if (navigator.onLine) {
        void registrationRef.current?.update().catch(() => {});
      }
    };
    window.addEventListener('focus', checkOnFocus);

    return () => {
      window.removeEventListener('focus', checkOnFocus);
      if (updateTimerRef.current !== null) {
        window.clearInterval(updateTimerRef.current);
        updateTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!needRefresh) return;

    const tryApplySilently = () => {
      const { status, offlineQueue } = useTripStore.getState();
      const canApply = isSafeToApplyPwaUpdate({
        visibilityState: typeof document !== 'undefined' ? document.visibilityState : 'visible',
        tripStatus: status,
        offlineQueueLength: offlineQueue.length,
        activeElementTag: typeof document !== 'undefined' ? document.activeElement?.tagName : null,
      });

      if (canApply) {
        void updateServiceWorker(true);
      }
    };

    tryApplySilently();
    document.addEventListener('visibilitychange', tryApplySilently);
    window.addEventListener('focus', tryApplySilently);
    return () => {
      document.removeEventListener('visibilitychange', tryApplySilently);
      window.removeEventListener('focus', tryApplySilently);
    };
  }, [needRefresh, updateServiceWorker]);

  return null;
}
