import test from 'node:test';
import assert from 'node:assert/strict';
import {
    classifyPrecisionTier,
    formatApproximateRadiusLabel,
    isApproximatePosition,
    shouldAcceptPositionUpdate,
    shouldRefreshReverseGeocode,
} from '../src/hooks/geolocation-core.ts';
import {
    detectMobilePlatform,
    getPermissionRecoveryInstructions,
} from '../src/services/permissions.service.ts';
import {
    buildTripNotificationPayload,
    shouldDispatchSystemNotification,
} from '../src/services/notifications.service.ts';
import {
    arrayBufferToBase64Url,
    serializePushSubscription,
    urlBase64ToUint8Array,
} from '../src/services/push-subscription-core.ts';

function haversineKm(lat1, lng1, lat2, lng2) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lng2 - lng1);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2)
        + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 6371 * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

test('classifyPrecisionTier and formatApproximateRadiusLabel distinguish exact GPS from coarse network fixes', () => {
    assert.equal(classifyPrecisionTier(14), 'exact');
    assert.equal(classifyPrecisionTier(100), 'exact');
    assert.equal(classifyPrecisionTier(280), 'approximate');
    assert.equal(classifyPrecisionTier(null), 'unknown');

    assert.equal(isApproximatePosition(18), false);
    assert.equal(isApproximatePosition(420), true);

    assert.equal(formatApproximateRadiusLabel(25), null);
    assert.equal(formatApproximateRadiusLabel(340), '~340 m');
    assert.equal(formatApproximateRadiusLabel(1850), '~1.9 km');
});

test('shouldAcceptPositionUpdate overrides initial approximate fix when exact GPS arrives and rejects coarse jitter', () => {
    const now = Date.now();
    const initialCoarse = {
        latitude: -25.9692,
        longitude: 32.5732,
        accuracy: 450,
        speed: null,
        timestamp: now,
        loading: false,
        error: null,
    };

    // Exact GPS lock even within 5 meters of the coarse reading MUST override it immediately
    assert.equal(
        shouldAcceptPositionUpdate(initialCoarse, {
            latitude: -25.96923,
            longitude: 32.57322,
            accuracy: 12,
            speed: 0,
            timestamp: now + 1500,
        }),
        true
    );

    // Recent exact fix must NOT be overwritten by a noisy coarse cell tower jump
    const recentExact = {
        latitude: -25.96923,
        longitude: 32.57322,
        accuracy: 11,
        speed: 0,
        timestamp: now + 1500,
        loading: false,
        error: null,
    };
    assert.equal(
        shouldAcceptPositionUpdate(recentExact, {
            latitude: -25.972,
            longitude: 32.575,
            accuracy: 600,
            speed: null,
            timestamp: now + 5000,
        }),
        false
    );
});

test('shouldRefreshReverseGeocode triggers on GPS refinement from coarse to exact even inside 80m', () => {
    const coarsePrev = { lat: -25.9692, lng: 32.5732, accuracy: 380 };
    assert.equal(
        shouldRefreshReverseGeocode(
            coarsePrev,
            { lat: -25.96924, lng: 32.57324, accuracy: 14 },
            haversineKm
        ),
        true
    );

    // Exact stationary GPS within 10m should not spam reverse geocode APIs
    const exactPrev = { lat: -25.96924, lng: 32.57324, accuracy: 14 };
    assert.equal(
        shouldRefreshReverseGeocode(
            exactPrev,
            { lat: -25.96928, lng: 32.57327, accuracy: 12 },
            haversineKm
        ),
        false
    );
});

test('platform permission recovery guides tailor instructions for Android, iOS, and desktop', () => {
    assert.equal(detectMobilePlatform('Mozilla/5.0 (Linux; Android 14; SM-S918B)'), 'android');
    assert.equal(detectMobilePlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), 'ios');
    assert.equal(detectMobilePlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'desktop');

    assert.match(getPermissionRecoveryInstructions('geolocation', 'android'), /Localização exacta/i);
    assert.match(getPermissionRecoveryInstructions('geolocation', 'ios'), /Localização Exacta/i);
    assert.match(getPermissionRecoveryInstructions('notifications', 'android'), /Notificações/i);
});

test('notification dispatcher gates background OS alerts cleanly and builds passenger/driver payloads', () => {
    assert.equal(
        shouldDispatchSystemNotification({
            visibilityState: 'hidden',
            preferenceEnabled: true,
            permissionStatus: 'granted',
        }),
        true
    );
    assert.equal(
        shouldDispatchSystemNotification({
            visibilityState: 'visible',
            preferenceEnabled: true,
            permissionStatus: 'granted',
        }),
        false
    );
    assert.equal(
        shouldDispatchSystemNotification({
            visibilityState: 'hidden',
            preferenceEnabled: false,
            permissionStatus: 'granted',
        }),
        false
    );

    const arrivalPayload = buildTripNotificationPayload({
        audience: 'passenger',
        status: 'ARRIVED',
        tripId: 'trip-42',
    });
    assert.equal(arrivalPayload?.url, '/home');
    assert.equal(arrivalPayload?.tag, 'elift-trip-trip-42-arrived');

    const driverOffer = buildTripNotificationPayload({
        audience: 'driver',
        status: 'INCOMING_OFFER',
        tripId: 'trip-99',
        subtitle: 'Av. Julius Nyerere · 250 MZN',
    });
    assert.equal(driverOffer?.url, '/driver/dashboard');
    assert.equal(driverOffer?.requireInteraction, true);
});

test('push subscription serializer and VAPID base64url decoder convert browser keys cleanly', () => {
    const samplePubKey = 'BIRns5F97EXAgtwiOmlTwJB7NFa_k3lqU8_B6-7A3YxJIDZlm_VIyMfy0IzfDidBU-OA8UURIrSQhBWih2AW6a0';
    const decoded = urlBase64ToUint8Array(samplePubKey);
    assert.equal(decoded.length, 65);
    assert.equal(decoded[0], 0x04);
    assert.equal(arrayBufferToBase64Url(decoded.buffer), samplePubKey);

    const p256Bytes = new Uint8Array(65).fill(7).buffer;
    const authBytes = new Uint8Array(16).fill(9).buffer;
    const serialized = serializePushSubscription(
        {
            endpoint: 'https://fcm.googleapis.com/fcm/send/sub-123',
            getKey: (k) => (k === 'p256dh' ? p256Bytes : authBytes),
        },
        { userId: 'user-42', platform: 'android', userAgent: 'Chrome/159 Mobile', nowIso: '2026-12-19T10:00:00.000Z' }
    );

    assert.deepEqual(serialized, {
        user_id: 'user-42',
        endpoint: 'https://fcm.googleapis.com/fcm/send/sub-123',
        p256dh: arrayBufferToBase64Url(p256Bytes),
        auth: arrayBufferToBase64Url(authBytes),
        platform: 'android',
        user_agent: 'Chrome/159 Mobile',
        updated_at: '2026-12-19T10:00:00.000Z',
    });
    assert.equal(serializePushSubscription(null, { userId: 'user-42' }), null);
});
