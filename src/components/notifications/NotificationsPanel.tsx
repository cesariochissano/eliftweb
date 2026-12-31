import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Bell,
    BellRing,
    Car,
    CheckCheck,
    FileCheck,
    MessageSquare,
    ShieldAlert,
    Sparkles,
    Trash2,
    Truck,
} from 'lucide-react';
import { Button } from '../ui/button';
import { InlineFeedbackBanner } from '../ui/confirm-dialog';
import { supabase } from '../../lib/supabase';
import {
    NotificationsCenterService,
    type AppNotificationCategory,
    type AppNotificationItem,
} from '../../services/notifications-center.service';
import {
    getNotificationsPermissionStatus,
    getPermissionRecoveryInstructions,
    requestNotificationPermission,
    setNotificationsPreferenceEnabled,
    type PermissionUiStatus,
} from '../../services/permissions.service';
import { syncDevicePushSubscription } from '../../services/push-subscription.service';
import { useAuthStore } from '../../stores/useAuthStore';

const CATEGORY_ICON: Record<AppNotificationCategory, typeof Bell> = {
    SYSTEM: Bell,
    TRIP: Car,
    SUPPORT: MessageSquare,
    FLEET: Truck,
    DOCUMENTS: FileCheck,
    SAFETY: ShieldAlert,
    PROMO: Sparkles,
};

interface NotificationsPanelProps {
    embedded?: boolean;
}

export function NotificationsPanel({ embedded = false }: NotificationsPanelProps) {
    const navigate = useNavigate();
    const userId = useAuthStore((s) => s.user?.id);
    const [items, setItems] = useState<AppNotificationItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [activatingPush, setActivatingPush] = useState(false);
    const [notifPermission, setNotifPermission] = useState<PermissionUiStatus>(() => getNotificationsPermissionStatus());
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    const loadNotifications = useCallback(async () => {
        try {
            const list = await NotificationsCenterService.listMine(60);
            setItems(list);
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao carregar notificações.',
            });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadNotifications();
        if (!userId) return;

        const channel = supabase
            .channel(`notifications-${userId}`)
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
                () => {
                    void loadNotifications();
                }
            )
            .subscribe();

        return () => {
            void supabase.removeChannel(channel);
        };
    }, [userId, loadNotifications]);

    const unreadCount = items.filter((n) => !n.is_read).length;

    const handleMarkAllRead = async () => {
        if (busy || unreadCount === 0) return;
        setBusy(true);
        try {
            await NotificationsCenterService.markAllAsRead();
            setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
            setFeedback({ type: 'ok', text: 'Todas as notificações marcadas como lidas.' });
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao actualizar notificações.',
            });
        } finally {
            setBusy(false);
        }
    };

    const handleOpenNotification = async (item: AppNotificationItem) => {
        if (!item.is_read) {
            setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)));
            void NotificationsCenterService.markAsRead(item.id).catch(() => undefined);
        }
        if (item.action_url) {
            navigate(item.action_url);
        }
    };

    const handleDelete = async (id: string) => {
        setItems((prev) => prev.filter((n) => n.id !== id));
        try {
            await NotificationsCenterService.deleteOne(id);
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao remover notificação.',
            });
            void loadNotifications();
        }
    };

    const handleActivatePhoneAlerts = async () => {
        if (activatingPush) return;
        setActivatingPush(true);
        setFeedback(null);
        const status = await requestNotificationPermission();
        setNotifPermission(status);
        if (status === 'granted') {
            setNotificationsPreferenceEnabled(true);
            const synced = await syncDevicePushSubscription();
            setFeedback({
                type: 'ok',
                text: synced
                    ? 'Alertas no telemóvel activados com sucesso!'
                    : 'Permissão concedida! Para alertas com o app fechado, abra sempre a eLift instalada.',
            });
        } else if (status === 'denied') {
            setFeedback({
                type: 'error',
                text: getPermissionRecoveryInstructions('notifications'),
            });
        }
        setActivatingPush(false);
    };

    return (
        <div className={embedded ? 'space-y-4' : 'space-y-5'}>
            {!embedded && (notifPermission === 'prompt' || notifPermission === 'denied') && (
                <div className="rounded-3xl bg-[#101b0d] text-white p-4 shadow-md flex items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-2xl bg-[#10d772]/20 text-[#10d772] flex items-center justify-center shrink-0">
                            <BellRing size={18} />
                        </div>
                        <div className="min-w-0">
                            <p className="text-xs font-black text-white">
                                {notifPermission === 'denied'
                                    ? 'Alertas bloqueados no telemóvel'
                                    : 'Activar alertas no telemóvel'}
                            </p>
                            <p className="text-[11px] text-gray-300 mt-0.5 leading-snug">
                                {notifPermission === 'denied'
                                    ? getPermissionRecoveryInstructions('notifications')
                                    : 'Receba notificações mesmo quando o app estiver fechado.'}
                            </p>
                        </div>
                    </div>
                    {notifPermission === 'prompt' && (
                        <Button
                            type="button"
                            size="sm"
                            disabled={activatingPush}
                            onClick={() => void handleActivatePhoneAlerts()}
                            className="rounded-full bg-[#10d772] hover:bg-[#0ec367] text-[#101b0d] font-extrabold text-xs px-3.5 shrink-0"
                        >
                            {activatingPush ? '...' : 'Permitir'}
                        </Button>
                    )}
                </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-gray-500">
                    {unreadCount > 0 ? `${unreadCount} por ler` : 'Tudo em dia'}
                </span>
                {unreadCount > 0 && (
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleMarkAllRead()}
                        className="h-9 rounded-full border-gray-200 bg-white font-extrabold text-xs px-3.5"
                    >
                        <CheckCheck size={14} className="mr-1.5 text-[#0a9e52]" /> Marcar todas como lidas
                    </Button>
                )}
            </div>

            <InlineFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            {loading ? (
                <div className="space-y-3">
                    <div className="h-20 rounded-3xl bg-white animate-pulse border border-gray-200/70" />
                    <div className="h-20 rounded-3xl bg-white animate-pulse border border-gray-200/70" />
                </div>
            ) : items.length === 0 ? (
                <div className="bg-white rounded-3xl border border-dashed border-gray-200 p-10 text-center space-y-2">
                    <Bell size={28} className="mx-auto text-gray-300" />
                    <p className="font-extrabold text-sm text-[#101b0d]">Sem notificações ainda</p>
                    <p className="text-xs text-gray-500">
                        Alertas de suporte, validação de documentos, frota e segurança aparecerão aqui.
                    </p>
                </div>
            ) : (
                <div className="space-y-2.5">
                    {items.map((item) => {
                        const Icon = CATEGORY_ICON[item.category] ?? Bell;
                        const isSafety = item.category === 'SAFETY';
                        return (
                            <div
                                key={item.id}
                                className={`bg-white rounded-3xl p-4 border shadow-sm transition-all flex items-start gap-3 ${
                                    item.is_read ? 'border-gray-200/70 opacity-85' : 'border-[#10d772]/60'
                                }`}
                            >
                                <button
                                    type="button"
                                    onClick={() => void handleOpenNotification(item)}
                                    className="flex-1 flex items-start gap-3 text-left min-w-0"
                                >
                                    <div
                                        className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                                            isSafety
                                                ? 'bg-red-100 text-red-600'
                                                : item.is_read
                                                  ? 'bg-[#f7f8f6] text-gray-500'
                                                  : 'bg-[#101b0d] text-[#10d772]'
                                        }`}
                                    >
                                        <Icon size={18} />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2">
                                            <p className="font-extrabold text-sm text-[#101b0d] truncate">
                                                {item.title}
                                            </p>
                                            {!item.is_read && (
                                                <span className="w-2 h-2 rounded-full bg-[#10d772] shrink-0" />
                                            )}
                                        </div>
                                        <p className="text-xs text-gray-600 mt-0.5 leading-relaxed">
                                            {item.body}
                                        </p>
                                        <p className="text-[10px] font-bold text-gray-400 mt-1">
                                            {new Date(item.created_at).toLocaleString('pt-MZ')}
                                        </p>
                                    </div>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => void handleDelete(item.id)}
                                    aria-label="Eliminar notificação"
                                    className="w-8 h-8 rounded-full hover:bg-red-50 text-gray-400 hover:text-red-600 flex items-center justify-center shrink-0"
                                >
                                    <Trash2 size={14} />
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
