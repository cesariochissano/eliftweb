import test from 'node:test';
import assert from 'node:assert/strict';
import {
    DRIVER_HEARTBEAT_TTL_MS,
    buildNextOfferState,
    findAlternativeNearbyService,
    formatSupabaseError,
    isDriverHeartbeatFresh,
    rankAvailableDrivers,
    resolveSearchRadiusKm,
    shouldShowOfferToDriver,
} from '../src/services/trip-dispatch-core.ts';

const PICKUP = { lat: -25.9692, lng: 32.5732 };

test('ranks available drivers by proximity and excludes rejected or busy drivers', () => {
    const ranked = rankAvailableDrivers(
        [
            { id: 'far', lat: -25.92, lng: 32.59, rating: 5.0 },
            { id: 'busy-near', lat: -25.9693, lng: 32.5733, rating: 5.0 },
            { id: 'rejected-near', lat: -25.9691, lng: 32.5731, rating: 5.0 },
            { id: 'closest-available', lat: -25.97, lng: 32.574, rating: 4.9 },
            { id: 'invalid', lat: 0, lng: 0, rating: 5.0 },
        ],
        PICKUP.lat,
        PICKUP.lng,
        ['rejected-near'],
        ['busy-near']
    );

    assert.deepEqual(
        ranked.map((d) => d.id),
        ['closest-available', 'far']
    );
});

test('rotates sequential offer to next closest candidate when current driver rejects or times out', () => {
    const candidates = [
        { id: 'driver-1', lat: -25.9695, lng: 32.5734, rating: 5.0 },
        { id: 'driver-2', lat: -25.972, lng: 32.575, rating: 4.8 },
        { id: 'driver-3', lat: -25.985, lng: 32.58, rating: 4.9 },
    ];

    const step1 = buildNextOfferState({
        candidates,
        pickupLat: PICKUP.lat,
        pickupLng: PICKUP.lng,
        rejectingDriverId: 'driver-1',
        existingRejectedIds: [],
        nowMs: 1_700_000_000_000,
        offerDurationMs: 20_000,
    });

    assert.equal(step1.exhausted, false);
    assert.equal(step1.nextDriverId, 'driver-2');
    assert.deepEqual(step1.updatedRejectedIds, ['driver-1']);
    assert.equal(step1.offerExpiresAt, new Date(1_700_000_020_000).toISOString());

    const step2 = buildNextOfferState({
        candidates,
        pickupLat: PICKUP.lat,
        pickupLng: PICKUP.lng,
        rejectingDriverId: 'driver-2',
        existingRejectedIds: step1.updatedRejectedIds,
        nowMs: 1_700_000_025_000,
    });

    assert.equal(step2.exhausted, false);
    assert.equal(step2.nextDriverId, 'driver-3');
    assert.deepEqual(step2.updatedRejectedIds, ['driver-1', 'driver-2']);

    const exhausted = buildNextOfferState({
        candidates,
        pickupLat: PICKUP.lat,
        pickupLng: PICKUP.lng,
        rejectingDriverId: 'driver-3',
        existingRejectedIds: step2.updatedRejectedIds,
    });

    assert.equal(exhausted.exhausted, true);
    assert.equal(exhausted.nextDriverId, null);
    assert.equal(exhausted.offerExpiresAt, null);
    assert.deepEqual(exhausted.updatedRejectedIds, ['driver-1', 'driver-2', 'driver-3']);
});

test('driver visibility shows request only to offered candidate when sequential schema exists', () => {
    const sequentialTrip = {
        status: 'REQUESTING',
        offered_driver_id: 'driver-2',
        rejected_driver_ids: ['driver-1'],
    };

    assert.equal(shouldShowOfferToDriver(sequentialTrip, 'driver-1'), false);
    assert.equal(shouldShowOfferToDriver(sequentialTrip, 'driver-2'), true);
    assert.equal(shouldShowOfferToDriver(sequentialTrip, 'driver-3'), false);

    assert.equal(
        shouldShowOfferToDriver(
            { status: 'REQUESTING', offered_driver_id: null, rejected_driver_ids: ['driver-1'] },
            'driver-3'
        ),
        false
    );

    assert.equal(shouldShowOfferToDriver({ status: 'REQUESTING' }, 'driver-2'), true);
});

test('heartbeat freshness rejects null or stale drivers to prevent phantom dispatch hijack', () => {
    const nowMs = 1_700_000_100_000;
    const freshIso = new Date(nowMs - 20_000).toISOString();
    const staleIso = new Date(nowMs - DRIVER_HEARTBEAT_TTL_MS - 5_000).toISOString();

    assert.equal(isDriverHeartbeatFresh(freshIso, nowMs), true);
    assert.equal(isDriverHeartbeatFresh(staleIso, nowMs), false);
    assert.equal(isDriverHeartbeatFresh(null, nowMs), false);
    assert.equal(isDriverHeartbeatFresh(undefined, nowMs), false);
});

test('formats PostgREST RLS error objects clearly instead of swallowing message', () => {
    const rlsMessage = formatSupabaseError(
        { code: '42501', message: 'new row violates row-level security policy for table "trips"' },
        'Erro genérico'
    );
    assert.match(rlsMessage, /RLS/i);

    const plainPostgrest = formatSupabaseError(
        { message: 'JWT expired', details: 'token invalid' },
        'Erro genérico'
    );
    assert.equal(plainPostgrest, 'JWT expired (token invalid)');
});

test('expands search radius in waves by service category and elapsed wait time', () => {
    assert.equal(resolveSearchRadiusKm('txopela', 0), 3);
    assert.equal(resolveSearchRadiusKm('txopela', 25_000), 7);
    assert.equal(resolveSearchRadiusKm('txopela', 50_000), 12);

    assert.equal(resolveSearchRadiusKm('drive', 0), 4);
    assert.equal(resolveSearchRadiusKm('economy', 25_000), 8);
    assert.equal(resolveSearchRadiusKm('drive', 50_000), 15);

    assert.equal(resolveSearchRadiusKm('carga', 0), 6);
    assert.equal(resolveSearchRadiusKm('truck', 25_000), 12);
    assert.equal(resolveSearchRadiusKm('carga', 50_000), 25);
});

test('strict service matching and Haversine maxRadiusKm exclude out-of-range or wrong-category drivers', () => {
    const candidates = [
        { id: 'near-bike', lat: -25.97, lng: 32.574, serviceType: 'bike', rating: 5.0 },
        { id: 'far-drive', lat: -25.5, lng: 32.57, serviceType: 'drive', rating: 5.0 }, // ~52 km away
        { id: 'near-drive', lat: -25.98, lng: 32.58, serviceType: 'drive', rating: 4.8 }, // ~1.4 km away
    ];

    const ranked = rankAvailableDrivers(candidates, PICKUP.lat, PICKUP.lng, [], [], 'drive', {
        maxRadiusKm: 4,
        strictServiceMatch: true,
    });
    assert.deepEqual(ranked.map((d) => d.id), ['near-drive']);
    assert.ok(ranked[0].distanceKm > 0 && ranked[0].distanceKm < 4);

    const alternative = findAlternativeNearbyService({
        candidates,
        pickupLat: PICKUP.lat,
        pickupLng: PICKUP.lng,
        currentServiceType: 'carga',
        maxRadiusKm: 6,
    });
    assert.deepEqual(alternative, { serviceType: 'bike', count: 1 });
});
