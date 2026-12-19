import {
    getNotificationsPermissionStatus,
    isNotificationsPreferenceEnabled,
} from './permissions.service.ts';

export type NotificationAudience = 'passenger' | 'driver';

export interface SystemNotificationPayload {
    title: string;
    body: string;
    tag: string;
    url: string;
    vibratePattern?: number[];
    requireInteraction?: boolean;
}

export function shouldDispatchSystemNotification(params: {
    visibilityState?: string;
    forceEvenWhenVisible?: boolean;
    preferenceEnabled: boolean;
    permissionStatus: string;
}): boolean {
    if (!params.preferenceEnabled || params.permissionStatus !== 'granted') {
        return false;
    }
    if (params.forceEvenWhenVisible) {
        return true;
    }
    return params.visibilityState !== 'visible';
}

export function buildTripNotificationPayload(params: {
    audience: NotificationAudience;
    status: string;
    tripId?: string | null;
    subtitle?: string;
}): SystemNotificationPayload | null {
    const tripKey = params.tripId || 'active';
    const url = params.audience === 'driver' ? '/driver/dashboard' : '/home';

    if (params.audience === 'driver') {
        if (params.status === 'INCOMING_OFFER') {
            return {
                title: 'Novo pedido de viagem eLift',
                body: params.subtitle || 'Toque para ver o percurso e aceitar.',
                tag: `elift-offer-${tripKey}`,
                url,
                vibratePattern: [180, 70, 180, 70, 220],
                requireInteraction: true,
            };
        }
        if (params.status === 'CANCELLED') {
            return {
                title: 'Viagem cancelada',
                body: params.subtitle || 'A solicitação foi cancelada.',
                tag: `elift-trip-${tripKey}-cancelled`,
                url,
                vibratePattern: [120],
            };
        }
        return null;
    }

    switch (params.status) {
        case 'ACCEPTED':
            return {
                title: 'Motorista a caminho!',
                body: params.subtitle || 'O seu motorista aceitou a viagem.',
                tag: `elift-trip-${tripKey}-accepted`,
                url,
                vibratePattern: [120, 60, 120],
            };
        case 'ARRIVED':
            return {
                title: 'O seu motorista chegou!',
                body: params.subtitle || 'Encontre o veículo no ponto de recolha.',
                tag: `elift-trip-${tripKey}-arrived`,
                url,
                vibratePattern: [180, 80, 180],
                requireInteraction: true,
            };
        case 'IN_PROGRESS':
            return {
                title: 'Viagem iniciada',
                body: params.subtitle || 'Boa viagem! Acompanhe o trajecto em tempo real.',
                tag: `elift-trip-${tripKey}-in-progress`,
                url,
            };
        case 'COMPLETED':
            return {
                title: 'Chegou ao destino!',
                body: params.subtitle || 'Confira o resumo e avalie a sua viagem.',
                tag: `elift-trip-${tripKey}-completed`,
                url,
                vibratePattern: [100, 50, 100],
            };
        case 'CANCELLED':
            return {
                title: 'Viagem cancelada',
                body: params.subtitle || 'A corrida foi encerrada antes do embarque.',
                tag: `elift-trip-${tripKey}-cancelled`,
                url,
            };
        default:
            return null;
    }
}

export function triggerHapticFeedback(pattern: number | number[] = 35): void {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
        return;
    }
    try {
        navigator.vibrate(pattern);
    } catch {
        // Ignore browsers blocking vibration without recent user activation
    }
}

export async function showSystemNotification(payload: SystemNotificationPayload): Promise<boolean> {
    if (typeof window === 'undefined') return false;

    const options = {
        body: payload.body,
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        tag: payload.tag,
        renotify: true,
        requireInteraction: Boolean(payload.requireInteraction),
        vibrate: payload.vibratePattern,
        data: { url: payload.url },
    };

    try {
        if ('serviceWorker' in navigator) {
            const registration = await Promise.race([
                navigator.serviceWorker.ready,
                new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200)),
            ]);

            if (registration && typeof registration.showNotification === 'function') {
                await registration.showNotification(payload.title, options);
                return true;
            }
        }

        if ('Notification' in window && window.Notification.permission === 'granted') {
            new window.Notification(payload.title, options);
            return true;
        }
    } catch {
        // Ignore notification errors in restricted webviews
    }

    return false;
}

export async function notifyTripEvent(params: {
    audience: NotificationAudience;
    status: string;
    tripId?: string | null;
    subtitle?: string;
    forceEvenWhenVisible?: boolean;
}): Promise<void> {
    const payload = buildTripNotificationPayload(params);
    if (!payload) return;

    const preferenceEnabled = isNotificationsPreferenceEnabled();
    const permissionStatus = getNotificationsPermissionStatus();
    const visibilityState = typeof document !== 'undefined' ? document.visibilityState : 'visible';

    if (preferenceEnabled && payload.vibratePattern) {
        triggerHapticFeedback(payload.vibratePattern);
    }

    if (
        shouldDispatchSystemNotification({
            visibilityState,
            forceEvenWhenVisible: params.forceEvenWhenVisible,
            preferenceEnabled,
            permissionStatus,
        })
    ) {
        await showSystemNotification(payload);
    }
}

export async function notifyChatEvent(params: {
    audience: NotificationAudience;
    tripId?: string | null;
    senderLabel: string;
    text: string;
    isChatOpen: boolean;
}): Promise<void> {
    const preferenceEnabled = isNotificationsPreferenceEnabled();
    const permissionStatus = getNotificationsPermissionStatus();
    const visibilityState = typeof document !== 'undefined' ? document.visibilityState : 'visible';

    if (preferenceEnabled && (!params.isChatOpen || visibilityState !== 'visible')) {
        triggerHapticFeedback([90, 40, 90]);
    }

    if (
        shouldDispatchSystemNotification({
            visibilityState,
            forceEvenWhenVisible: !params.isChatOpen && visibilityState !== 'visible',
            preferenceEnabled,
            permissionStatus,
        })
    ) {
        await showSystemNotification({
            title: `Mensagem de ${params.senderLabel}`,
            body: params.text,
            tag: `elift-chat-${params.tripId || 'active'}`,
            url: params.audience === 'driver' ? '/driver/dashboard' : '/home',
            vibratePattern: [90, 40, 90],
        });
    }
}
