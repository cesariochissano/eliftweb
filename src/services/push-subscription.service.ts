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
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
        ]);
    } catch {
        return null;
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
