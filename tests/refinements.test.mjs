import assert from 'node:assert/strict';
import test from 'node:test';
import {
    buildDirectionsRouteKey,
    clearRoutingCacheForTests,
    fetchRoadRoute,
    parseRawDirectionsRoute,
} from '../src/services/routing.service.ts';
import { resetMapboxCircuitForTests } from '../src/services/mapbox.service.ts';
import {
    computePromoLifecycleState,
    generatePromoCode,
    normalizePromoCode,
    validatePromoDraft,
} from '../src/services/promo-core.ts';
import {
    resolveHorizontalSwipeDelta,
    stepCarouselIndex,
} from '../src/lib/carousel-helpers.ts';

test('routing helpers build stable route keys and parse Mapbox/OSRM geometries accurately', () => {
    const start = { lat: -25.96921, lng: 32.57324 };
    const end = { lat: -25.91224, lng: 32.63471 };
    assert.equal(buildDirectionsRouteKey([start, end]), '-25.9692,32.5732->-25.9122,32.6347');

    const mapboxRoute = parseRawDirectionsRoute(
        {
            distance: 4321.4,
            duration: 540.6,
            geometry: {
                coordinates: [
                    [32.5732, -25.9692],
                    [32.5901, -25.9485],
                    [32.6347, -25.9122],
                ],
            },
        },
        'mapbox'
    );
    assert.ok(mapboxRoute);
    assert.equal(mapboxRoute.source, 'mapbox');
    assert.equal(mapboxRoute.distanceMeters, 4321);
    assert.equal(mapboxRoute.durationSeconds, 541);
    assert.equal(mapboxRoute.coordsLatLng.length, 3);
    assert.deepEqual(mapboxRoute.coordsLatLng[1], [-25.9485, 32.5901]);
    assert.deepEqual(mapboxRoute.coordsLngLat[1], [32.5901, -25.9485]);

    const osrmTooShort = parseRawDirectionsRoute(
        { distance: 100, duration: 30, geometry: { coordinates: [[32.57, -25.96]] } },
        'osrm'
    );
    assert.equal(osrmTooShort, null);
});

test('fetchRoadRoute deduplicates concurrent requests, caches hits, and falls back when directions fail', async () => {
    clearRoutingCacheForTests();
    resetMapboxCircuitForTests();

    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;

    globalThis.fetch = async (url) => {
        fetchCalls += 1;
        assert.match(String(url), /router\.project-osrm\.org\/route\/v1\/driving/);
        return {
            ok: true,
            status: 200,
            async json() {
                return {
                    code: 'Ok',
                    routes: [
                        {
                            distance: 6250,
                            duration: 780,
                            geometry: {
                                coordinates: [
                                    [32.5732, -25.9692],
                                    [32.585, -25.955],
                                    [32.601, -25.938],
                                    [32.6347, -25.9122],
                                ],
                            },
                        },
                    ],
                };
            },
        };
    };

    try {
        const start = { lat: -25.9692, lng: 32.5732 };
        const end = { lat: -25.9122, lng: 32.6347 };

        const [first, second] = await Promise.all([
            fetchRoadRoute({ start, end }),
            fetchRoadRoute({ start, end }),
        ]);

        assert.equal(fetchCalls, 1);
        assert.equal(first.source, 'osrm');
        assert.equal(second.source, 'osrm');
        assert.equal(first.coordsLatLng.length, 4);

        const thirdCached = await fetchRoadRoute({ start, end });
        assert.equal(fetchCalls, 1);
        assert.equal(thirdCached.distanceMeters, 6250);

        clearRoutingCacheForTests();
        globalThis.fetch = async () => ({ ok: false, status: 503, async json() { return {}; } });

        const fallback = await fetchRoadRoute({ start, end });
        assert.equal(fallback.source, 'fallback');
        assert.equal(fallback.coordsLatLng.length, 2);
        assert.ok(fallback.distanceMeters >= 500);
    } finally {
        globalThis.fetch = originalFetch;
        clearRoutingCacheForTests();
        resetMapboxCircuitForTests();
    }
});

test('promo-core normalizes, generates, validates drafts, and computes lifecycle states accurately', () => {
    assert.equal(normalizePromoCode('  elift 2026! '), 'ELIFT2026');
    const generated = generatePromoCode('maputo');
    assert.match(generated, /^MAPUTO-[A-Z0-9]{4}$/);

    assert.match(validatePromoDraft({ code: 'AB', type: 'PERCENT', value: 20 }), /entre 3 e 24/);
    assert.match(validatePromoDraft({ code: 'ELIFT10', type: 'PERCENT', value: 120 }), /exceder 100%/);
    assert.match(
        validatePromoDraft({ code: 'ELIFT10', type: 'FIXED_AMOUNT', value: 0 }),
        /positivo/
    );
    assert.match(
        validatePromoDraft({
            code: 'ELIFT10',
            type: 'FIXED_AMOUNT',
            value: 50,
            startsAt: '2026-12-25T10:00:00Z',
            expiresAt: '2026-12-24T10:00:00Z',
        }),
        /posterior ao início/
    );
    assert.equal(
        validatePromoDraft({
            code: 'ELIFT50',
            type: 'FIXED_AMOUNT',
            value: 50,
            maxUsesGlobal: 100,
            maxUsesPerUser: 1,
            startsAt: '2026-12-20T00:00:00Z',
            expiresAt: '2026-12-31T23:59:59Z',
        }),
        null
    );

    const nowMs = Date.parse('2026-12-20T12:00:00Z');
    assert.equal(
        computePromoLifecycleState(
            { is_active: false, starts_at: null, expires_at: null, max_uses_global: null, usageCount: 0 },
            nowMs
        ),
        'PAUSED'
    );
    assert.equal(
        computePromoLifecycleState(
            {
                is_active: true,
                starts_at: '2026-12-01T00:00:00Z',
                expires_at: '2026-12-19T00:00:00Z',
                max_uses_global: null,
                usageCount: 0,
            },
            nowMs
        ),
        'EXPIRED'
    );
    assert.equal(
        computePromoLifecycleState(
            {
                is_active: true,
                starts_at: null,
                expires_at: null,
                max_uses_global: 10,
                usageCount: 10,
            },
            nowMs
        ),
        'EXHAUSTED'
    );
    assert.equal(
        computePromoLifecycleState(
            {
                is_active: true,
                starts_at: '2026-12-21T00:00:00Z',
                expires_at: null,
                max_uses_global: 10,
                usageCount: 0,
            },
            nowMs
        ),
        'SCHEDULED'
    );
    assert.equal(
        computePromoLifecycleState(
            {
                is_active: true,
                starts_at: '2026-12-10T00:00:00Z',
                expires_at: '2026-12-30T00:00:00Z',
                max_uses_global: 10,
                usageCount: 3,
            },
            nowMs
        ),
        'ACTIVE'
    );
});

test('carousel helpers wrap slide indices cleanly and filter vertical scroll gestures', () => {
    assert.equal(stepCarouselIndex(0, 1, 3), 1);
    assert.equal(stepCarouselIndex(2, 1, 3), 0);
    assert.equal(stepCarouselIndex(0, -1, 3), 2);
    assert.equal(stepCarouselIndex(1, 1, 0), 0);

    // Swipe left -> advance (+1); swipe right -> previous (-1); vertical / tiny movement -> 0
    assert.equal(resolveHorizontalSwipeDelta(240, 100, 170, 108), 1);
    assert.equal(resolveHorizontalSwipeDelta(100, 100, 180, 110), -1);
    assert.equal(resolveHorizontalSwipeDelta(100, 100, 120, 102), 0);
    assert.equal(resolveHorizontalSwipeDelta(100, 100, 160, 190), 0);
});
