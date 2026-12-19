import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { NetworkOnly, StaleWhileRevalidate } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';

interface SwWindowClient {
    url: string;
    focus: () => Promise<SwWindowClient>;
    navigate?: (url: string) => Promise<SwWindowClient | null>;
}

interface SwNotificationLike {
    data?: { url?: string };
    close: () => void;
}

interface SwExtendableEvent {
    waitUntil: (promise: Promise<unknown>) => void;
}

interface SwMessageEvent {
    data?: { type?: string };
}

interface SwNotificationClickEvent extends SwExtendableEvent {
    notification: SwNotificationLike;
}

interface SwPushEvent extends SwExtendableEvent {
    data?: {
        json?: () => unknown;
        text?: () => string;
    };
}

interface SwGlobalScope {
    __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
    location: { origin: string };
    skipWaiting: () => Promise<void>;
    clients: {
        matchAll: (options: { type: 'window'; includeUncontrolled?: boolean }) => Promise<SwWindowClient[]>;
        openWindow: (url: string) => Promise<SwWindowClient | null>;
    };
    registration: {
        showNotification: (
            title: string,
            options?: {
                body?: string;
                icon?: string;
                badge?: string;
                tag?: string;
                renotify?: boolean;
                vibrate?: number[];
                data?: { url?: string };
            }
        ) => Promise<void>;
    };
    addEventListener(type: 'message', listener: (event: SwMessageEvent) => void): void;
    addEventListener(type: 'notificationclick', listener: (event: SwNotificationClickEvent) => void): void;
    addEventListener(type: 'push', listener: (event: SwPushEvent) => void): void;
}

declare const self: SwGlobalScope;

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

registerRoute(
    new NavigationRoute(createHandlerBoundToURL('/index.html'), {
        denylist: [/^\/api\//],
    })
);

registerRoute(
    ({ url }) => url.hostname.endsWith('.supabase.co'),
    new NetworkOnly()
);

registerRoute(
    ({ url }) =>
        url.hostname === 'router.project-osrm.org'
        || url.hostname === 'nominatim.openstreetmap.org'
        || url.hostname === 'photon.komoot.io',
    new NetworkOnly()
);

registerRoute(
    ({ url }) => url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com',
    new StaleWhileRevalidate({
        cacheName: 'elift-google-fonts',
        plugins: [
            new ExpirationPlugin({
                maxEntries: 16,
                maxAgeSeconds: 60 * 60 * 24 * 30,
            }),
        ],
    })
);

self.addEventListener('message', (event) => {
    if (event.data?.type === 'SKIP_WAITING') {
        void self.skipWaiting();
    }
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const targetPath = event.notification.data?.url || '/home';
    const targetUrl = new URL(targetPath, self.location.origin).toString();

    event.waitUntil(
        (async () => {
            const clientList = await self.clients.matchAll({
                type: 'window',
                includeUncontrolled: true,
            });

            for (const client of clientList) {
                if ('focus' in client) {
                    const focused = await client.focus();
                    if (focused && typeof focused.navigate === 'function' && !focused.url.includes(targetPath)) {
                        await focused.navigate(targetUrl).catch(() => null);
                    }
                    return;
                }
            }

            await self.clients.openWindow(targetUrl);
        })()
    );
});

self.addEventListener('push', (event) => {
    let title = 'eLift';
    let body = 'Actualização da sua viagem eLift.';
    let tag = 'elift-push';
    let url = '/home';

    try {
        const parsed = event.data?.json?.() as { title?: string; body?: string; tag?: string; url?: string } | undefined;
        if (parsed) {
            if (typeof parsed.title === 'string' && parsed.title.trim()) title = parsed.title.trim();
            if (typeof parsed.body === 'string' && parsed.body.trim()) body = parsed.body.trim();
            if (typeof parsed.tag === 'string' && parsed.tag.trim()) tag = parsed.tag.trim();
            if (typeof parsed.url === 'string' && parsed.url.trim()) url = parsed.url.trim();
        }
    } catch {
        const fallbackText = event.data?.text?.();
        if (fallbackText && fallbackText.trim()) body = fallbackText.trim();
    }

    event.waitUntil(
        self.registration.showNotification(title, {
            body,
            icon: '/icons/icon-192.png',
            badge: '/icons/icon-192.png',
            tag,
            renotify: true,
            vibrate: [140, 60, 140],
            data: { url },
        })
    );
});
