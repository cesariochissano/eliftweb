import { supabase } from '../lib/supabase';
import {
    detectMobilePlatform,
    getNotificationsPermissionStatus,
    isNotificationsPreferenceEnabled,
} from './permissions.service';
import {
    arrayBufferToBase64Url,
    serializePushSubscription,
    urlBase64ToUint8Array,
} from './push-subscription-core';

export { arrayBufferToBase64Url, serializePushSubscription, urlBase64ToUint8Array };

export function getVapidPublicKey(): string {
    const envRecord = (import.meta as { env?: Record<string, string | undefined> }).env;
    return typeof envRecord?.VITE_VAPID_PUBLIC_KEY === 'string'
        ? envRecord.VITE_VAPID_PUBLIC_KEY.trim()
        : '';
}

async function getReadySwRegistration(): Promise<ServiceWorkerRegistration | null> {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
        return null;
    }
    try {
        return await Promise.race([
            navigator.serviceWorker.ready,
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
        ]);
    } catch {
        return null;
    }
}

export async function hasActiveDevicePushSubscription(): Promise<boolean> {
    if (
        typeof window === 'undefined'
        || !('PushManager' in window)
        || getNotificationsPermissionStatus() !== 'granted'
    ) {
        return false;
    }
    try {
        const registration = await getReadySwRegistration();
        const subscription = await registration?.pushManager?.getSubscription?.();
        return Boolean(subscription?.endpoint);
    } catch {
        return false;
    }
}

export async function syncDevicePushSubscription(): Promise<boolean> {
    if (
        typeof window === 'undefined'
        || !('PushManager' in window)
        || getNotificationsPermissionStatus() !== 'granted'
        || !isNotificationsPreferenceEnabled()
    ) {
        return false;
    }

    const vapidKey = getVapidPublicKey();
    if (!vapidKey) return false;

    try {
        const authResp = await supabase.auth?.getUser?.();
        const userId = authResp?.data?.user?.id;
        if (!userId) return false;

        const registration = await getReadySwRegistration();
        if (!registration || !registration.pushManager) return false;

        let subscription = await registration.pushManager.getSubscription();
        if (!subscription) {
            subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(vapidKey),
            });
        }

        const record = serializePushSubscription(subscription, {
            userId,
            platform: detectMobilePlatform(),
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
        });
        if (!record) return false;

        const { error } = await supabase
            .from('push_subscriptions')
            .upsert(record, { onConflict: 'endpoint' });

        return !error;
    } catch {
        return false;
    }
}

/**
 * Unregisters only the current device endpoint from Supabase on local signOut,
 * leaving push notifications active on other devices signed into the same account.
 */
export async function unsubscribeCurrentDevicePush(): Promise<void> {
    if (typeof window === 'undefined' || !('PushManager' in window)) return;
    try {
        const registration = await getReadySwRegistration();
        const subscription = await registration?.pushManager?.getSubscription?.();
        if (!subscription?.endpoint) return;

        const authResp = await supabase.auth?.getUser?.();
        const userId = authResp?.data?.user?.id;
        if (userId) {
            await supabase
                .from('push_subscriptions')
                .delete()
                .eq('user_id', userId)
                .eq('endpoint', subscription.endpoint);
        }

        await subscription.unsubscribe().catch(() => false);
    } catch {
        // Ignore offline errors during local signOut
    }
}

export async function sendTripPushNotification(params: {
    tripId: string;
    kind: 'OFFER' | 'STATUS' | 'CHAT' | 'SOS';
    title: string;
    body: string;
    url?: string;
    tag?: string;
}): Promise<void> {
    if (!params.tripId || typeof supabase.functions?.invoke !== 'function') return;
    try {
        await supabase.functions.invoke('send-push', { body: params });
    } catch {
        // Silent background notification best-effort
    }
}

export async function sendNotificationPush(params: {
    notificationId?: string;
    targetUserId?: string;
    kind?: 'DOCUMENTS' | 'SYSTEM' | 'SUPPORT' | 'FLEET' | 'PROMO';
    title?: string;
    body?: string;
    url?: string;
}): Promise<{ sent: number; skipped?: string }> {
    if (typeof supabase.functions?.invoke !== 'function') {
        return { sent: 0, skipped: 'functions_unavailable' };
    }
    try {
        const { data, error } = await supabase.functions.invoke('send-push', { body: params });
        if (error || !data || typeof data !== 'object') {
            return { sent: 0, skipped: 'invoke_error' };
        }
        const rec = data as { sent?: number; skipped?: string };
        return {
            sent: typeof rec.sent === 'number' ? rec.sent : 0,
            skipped: typeof rec.skipped === 'string' ? rec.skipped : undefined,
        };
    } catch {
        return { sent: 0, skipped: 'invoke_error' };
    }
}

export async function sendSelfTestPushNotification(): Promise<{
    ok: boolean;
    message: string;
}> {
    const synced = await syncDevicePushSubscription();
    if (!synced) {
        const vapidKey = getVapidPublicKey();
        if (!vapidKey) {
            return {
                ok: false,
                message: 'Chave pública Web Push (VITE_VAPID_PUBLIC_KEY) ainda não configurada neste ambiente.',
            };
        }
        return {
            ok: false,
            message: 'Não foi possível registar este dispositivo para Web Push. Confirme que o app está instalado no Chrome/Safari e que as notificações estão permitidas.',
        };
    }

    if (typeof supabase.functions?.invoke !== 'function') {
        return { ok: false, message: 'Serviço de push indisponível.' };
    }

    try {
        const { data, error } = await supabase.functions.invoke('send-push', {
            body: { selfTest: true },
        });
        if (error) {
            return { ok: false, message: 'Erro ao contactar o servidor de notificações.' };
        }
        const rec = (data && typeof data === 'object' ? data : {}) as {
            sent?: number;
            skipped?: string;
        };
        if (rec.skipped === 'vapid_secrets_missing') {
            return {
                ok: false,
                message: 'Chaves VAPID do servidor (Supabase Edge Function) ainda não configuradas.',
            };
        }
        if ((rec.sent ?? 0) > 0) {
            return {
                ok: true,
                message: 'Notificação de teste enviada para o teu telemóvel!',
            };
        }
        return {
            ok: false,
            message: 'Subscrição gravada, mas o serviço de push do navegador não confirmou entrega agora.',
        };
    } catch {
        return { ok: false, message: 'Falha ao enviar notificação de teste.' };
    }
}
