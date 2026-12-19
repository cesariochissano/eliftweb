export interface SerializedPushSubscription {
    user_id: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    platform: string;
    user_agent: string;
    updated_at: string;
}

export interface BrowserPushSubscriptionLike {
    endpoint: string;
    getKey: (name: 'p256dh' | 'auth') => ArrayBuffer | null;
}

export function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
    const clean = base64Url.trim();
    const padding = '='.repeat((4 - (clean.length % 4)) % 4);
    const base64 = (clean + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    const out = new Uint8Array(new ArrayBuffer(rawData.length));
    for (let i = 0; i < rawData.length; i += 1) {
        out[i] = rawData.charCodeAt(i);
    }
    return out;
}

export function arrayBufferToBase64Url(buffer: ArrayBuffer | null | undefined): string {
    if (!buffer) return '';
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function serializePushSubscription(
    subscription: BrowserPushSubscriptionLike | null | undefined,
    meta: { userId: string; platform?: string; userAgent?: string; nowIso?: string }
): SerializedPushSubscription | null {
    if (!subscription?.endpoint || !meta.userId) return null;
    const p256dh = arrayBufferToBase64Url(subscription.getKey('p256dh'));
    const auth = arrayBufferToBase64Url(subscription.getKey('auth'));
    if (!p256dh || !auth) return null;

    return {
        user_id: meta.userId,
        endpoint: subscription.endpoint,
        p256dh,
        auth,
        platform: meta.platform ?? 'desktop',
        user_agent: (meta.userAgent ?? '').slice(0, 240),
        updated_at: meta.nowIso ?? new Date().toISOString(),
    };
}
