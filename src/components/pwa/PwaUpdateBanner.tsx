import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { RefreshCw, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

const SW_UPDATE_INTERVAL_MS = 30 * 60 * 1000;

/** Non-blocking banner shown when a new Service Worker version is ready to activate. */
export default function PwaUpdateBanner() {
  const [isUpdating, setIsUpdating] = useState(false);
  const updateTimerRef = useRef<number | null>(null);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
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
    return () => {
      if (updateTimerRef.current !== null) {
        window.clearInterval(updateTimerRef.current);
        updateTimerRef.current = null;
      }
    };
  }, []);

  const handleApplyUpdate = async () => {
    if (isUpdating) return;
    setIsUpdating(true);
    try {
      await updateServiceWorker(true);
    } catch {
      setIsUpdating(false);
    }
  };

  return (
    <AnimatePresence>
      {needRefresh && (
        <motion.div
          initial={{ opacity: 0, y: -24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -24 }}
          role="status"
          aria-live="polite"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[9998] w-[calc(100%-24px)] max-w-md pt-safe pointer-events-auto"
        >
          <div className="rounded-2xl bg-white/95 backdrop-blur-md border border-gray-200 shadow-xl px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#10d772]/15 text-[#0b9e53] flex items-center justify-center shrink-0">
                <RefreshCw size={15} className={isUpdating ? 'animate-spin' : ''} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#101b0d] truncate">
                  Nova versão do eLift disponível
                </p>
                <p className="text-[11px] text-gray-500 truncate">
                  Atualize para aplicar as últimas melhorias.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleApplyUpdate}
                disabled={isUpdating}
                className="px-3 py-1.5 rounded-xl bg-[#101b0d] text-white text-xs font-bold hover:bg-[#1b2d16] active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer"
              >
                {isUpdating ? 'A atualizar...' : 'Atualizar'}
              </button>
              <button
                type="button"
                onClick={() => setNeedRefresh(false)}
                aria-label="Dispensar aviso de atualização"
                className="w-7 h-7 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
