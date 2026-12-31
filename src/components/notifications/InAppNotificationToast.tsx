import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, FileCheck, ShieldAlert, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuthStore } from '../../stores/useAuthStore';
import { NotificationsCenterService } from '../../services/notifications-center.service';
import { syncDevicePushSubscription } from '../../services/push-subscription.service';

interface IncomingToast {
    id: string;
    title: string;
    body: string;
    category: string;
    action_url: string | null;
}

/**
 * Global realtime listener for public.notifications inserts.
 * Displays an instant in-app alert toast across Passenger, Driver, Fleet and Admin views,
 * and silently keeps the device Web Push subscription synced on foreground resume.
 */
export function InAppNotificationToast() {
    const navigate = useNavigate();
    const userId = useAuthStore((s) => s.user?.id);
    const [activeToast, setActiveToast] = useState<IncomingToast | null>(null);
    const hideTimerRef = useRef<number | null>(null);

    useEffect(() => {
        if (!userId) return;

        void syncDevicePushSubscription();
        const handleVisibility = () => {
            if (document.visibilityState === 'visible') {
                void syncDevicePushSubscription();
            }
        };
        document.addEventListener('visibilitychange', handleVisibility);

        const channel = supabase
            .channel(`in-app-toast-${userId}`)
            .on(
                'postgres_changes',
                {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'notifications',
                    filter: `user_id=eq.${userId}`,
                },
                (payload: { new?: Record<string, unknown> }) => {
                    const row = payload.new;
                    if (!row || typeof row.id !== 'string') return;
                    const title = typeof row.title === 'string' && row.title.trim() ? row.title.trim() : 'Nova notificação eLift';
                    const body = typeof row.body === 'string' ? row.body.trim() : '';
                    const category = typeof row.category === 'string' ? row.category : 'SYSTEM';
                    const action_url = typeof row.action_url === 'string' ? row.action_url : '/notifications';

                    setActiveToast({ id: row.id, title, body, category, action_url });

                    if (hideTimerRef.current !== null) {
                        window.clearTimeout(hideTimerRef.current);
                    }
                    hideTimerRef.current = window.setTimeout(() => {
                        setActiveToast((curr) => (curr?.id === row.id ? null : curr));
                    }, 9000);
                }
            )
            .subscribe();

        return () => {
            document.removeEventListener('visibilitychange', handleVisibility);
            if (hideTimerRef.current !== null) {
                window.clearTimeout(hideTimerRef.current);
                hideTimerRef.current = null;
            }
            void supabase.removeChannel(channel);
        };
    }, [userId]);

    const handleOpen = () => {
        if (!activeToast) return;
        const target = activeToast.action_url || '/notifications';
        const notifId = activeToast.id;
        setActiveToast(null);
        void NotificationsCenterService.markAsRead(notifId).catch(() => undefined);
        navigate(target);
    };

    const Icon =
        activeToast?.category === 'SAFETY'
            ? ShieldAlert
            : activeToast?.category === 'DOCUMENTS'
              ? FileCheck
              : Bell;

    return (
        <div className="fixed top-[max(12px,env(safe-area-inset-top))] inset-x-0 z-[9995] px-3 flex justify-center pointer-events-none">
            <AnimatePresence>
                {activeToast && (
                    <motion.div
                        key={activeToast.id}
                        initial={{ opacity: 0, y: -24, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -16, scale: 0.96 }}
                        transition={{ duration: 0.2 }}
                        role="status"
                        aria-live="polite"
                        className="pointer-events-auto w-full max-w-md rounded-3xl bg-[#101b0d] text-white border border-[#10d772]/40 shadow-2xl p-3.5 flex items-start gap-3"
                    >
                        <div className="w-10 h-10 rounded-2xl bg-[#10d772]/20 text-[#10d772] flex items-center justify-center shrink-0">
                            <Icon size={18} />
                        </div>
                        <button
                            type="button"
                            onClick={handleOpen}
                            className="flex-1 min-w-0 text-left"
                        >
                            <p className="text-xs font-black text-white leading-tight truncate">
                                {activeToast.title}
                            </p>
                            {activeToast.body && (
                                <p className="text-[11px] text-gray-300 mt-0.5 leading-snug line-clamp-2">
                                    {activeToast.body}
                                </p>
                            )}
                            <span className="inline-block text-[11px] font-extrabold text-[#10d772] mt-1">
                                Toque para ver →
                            </span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveToast(null)}
                            aria-label="Fechar notificação"
                            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-gray-300 flex items-center justify-center shrink-0"
                        >
                            <X size={14} />
                        </button>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
