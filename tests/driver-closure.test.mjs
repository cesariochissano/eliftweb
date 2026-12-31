import test from 'node:test';
import assert from 'node:assert/strict';
import { computeDriverMetricsFromTrips } from '../src/services/driver-metrics.ts';
import {
    computeNavigationProgress,
    parseOsrmRouteResponse,
} from '../src/services/navigation-routing.service.ts';
import { EliftIntelligence } from '../src/lib/elift-intelligence.ts';

test('computes real driver earnings, completed trips, and acceptance rate without mocks', () => {
    const now = new Date('2026-12-16T10:30:00.000Z');
    const metrics = computeDriverMetricsFromTrips({
        trips: [
            { status: 'COMPLETED', price: 'MT250.00', created_at: '2026-12-16T08:15:00.000Z' },
            { status: 'COMPLETED', price: 320, created_at: '2026-12-16T09:40:00.000Z' },
            { status: 'COMPLETED', price: 450, created_at: '2026-12-12T14:00:00.000Z' },
            { status: 'CANCELLED', price: 180, created_at: '2026-12-16T07:00:00.000Z' },
        ],
        storedTotalTrips: 12,
        storedRating: null,
        rejectedCount: 1,
        now,
    });

    assert.equal(metrics.tripsToday, 2);
    assert.equal(metrics.earningsToday, 570);
    assert.equal(metrics.weekEarnings, 1020);
    assert.equal(metrics.totalTrips, 12);
    assert.equal(metrics.rating, null);
    assert.equal(metrics.acceptanceRate, 80);
});

test('parses OSRM route steps into Portuguese maneuvers and detects off-route state', () => {
    const route = parseOsrmRouteResponse(
        {
            distance: 1400,
            duration: 240,
            geometry: {
                coordinates: [
                    [32.5732, -25.9692],
                    [32.578, -25.967],
                    [32.583, -25.964],
                ],
            },
            legs: [
                {
                    steps: [
                        {
                            distance: 650,
                            duration: 110,
                            name: 'Av. 24 de Julho',
                            maneuver: { type: 'depart', location: [32.5732, -25.9692] },
                        },
                        {
                            distance: 500,
                            duration: 85,
                            name: 'Av. Julius Nyerere',
                            maneuver: { type: 'turn', modifier: 'right', location: [32.578, -25.967] },
                        },
                        {
                            distance: 0,
                            duration: 0,
                            name: '',
                            maneuver: { type: 'arrive', location: [32.583, -25.964] },
                        },
                    ],
                },
            ],
        },
        'destino'
    );

    assert.equal(route.steps.length, 3);
    assert.equal(route.steps[0].instruction, 'Siga por Av. 24 de Julho');
    assert.equal(route.steps[1].instruction, 'Vire à direita em Av. Julius Nyerere');
    assert.equal(route.steps[2].instruction, 'Chegou ao destino final');

    const onRoute = computeNavigationProgress(route, { lat: -25.9692, lng: 32.5732 }, 'destino');
    assert.equal(onRoute.isOffRoute, false);
    assert.ok(onRoute.remainingMinutes >= 1);

    const offRoute = computeNavigationProgress(route, { lat: -25.92, lng: 32.65 }, 'destino');
    assert.equal(offRoute.isOffRoute, true);
});

test('EliftIntelligence answers driver queries with live account stats rather than hardcoded 5000 MZN goal', () => {
    const summary = EliftIntelligence.processAssistantMessage('Resumo de hoje', {
        userRole: 'driver',
        tripStatus: 'IDLE',
        stats: {
            todayEarnings: 1450,
            weekEarnings: 5200,
            todayTrips: 5,
            totalTrips: 42,
            walletBalance: 300,
            rating: 4.9,
            acceptanceRate: 95,
            documentStatus: 'APPROVED',
        },
    });

    assert.match(summary.text, /5 viagens concluídas/);
    assert.match(summary.text, /1.*450 MT/);

    const incompleteInsight = EliftIntelligence.getDriverProactiveInsight({
        documentStatus: 'INCOMPLETE',
        openRequestsCount: 2,
    });
    assert.equal(incompleteInsight.tone, 'warning');
});

test('EliftIntelligence enforces official minimum fares and 13% pilot / 15% standard dynamic commissions', () => {
    // Very short distance trips respect official carousel minimum floors
    assert.ok(EliftIntelligence.calculatePrice({ distanceKm: 0.2, durationMin: 1, basePrice: 0, serviceType: 'drive' }) >= 120);
    assert.ok(EliftIntelligence.calculatePrice({ distanceKm: 0.2, durationMin: 1, basePrice: 0, serviceType: 'txopela' }) >= 90);
    assert.ok(EliftIntelligence.calculatePrice({ distanceKm: 0.2, durationMin: 1, basePrice: 0, serviceType: 'bike' }) >= 80);
    assert.ok(EliftIntelligence.calculatePrice({ distanceKm: 0.2, durationMin: 1, basePrice: 0, serviceType: 'carga' }) >= 500);

    // Default active mode is PILOT (13% independent, 12% fleet)
    const pilotBase = EliftIntelligence.calculateCommissionRate({
        driverRating: 4.9,
        tripsToday: 3,
        isFleetDriver: false,
        cancelRate: 0,
    });
    assert.equal(pilotBase.mode, 'PILOT');
    assert.equal(pilotBase.ratePct, 13);
    assert.equal(
        EliftIntelligence.calculateCommission({ tripPrice: 1000, driverRating: 4.9, tripsToday: 3, isFleetDriver: false, cancelRate: 0 }),
        130
    );

    // Stepped -3% ladder for Lift Drive (daily goal = 12, step = +4): 13% -> 10% -> 7% -> 4%
    assert.equal(
        EliftIntelligence.calculateCommissionRate({ driverRating: 4.9, tripsToday: 11, isFleetDriver: false, cancelRate: 0, serviceType: 'drive' }).ratePct,
        13
    );
    assert.equal(
        EliftIntelligence.calculateCommissionRate({ driverRating: 4.9, tripsToday: 12, isFleetDriver: false, cancelRate: 0, serviceType: 'drive' }).ratePct,
        10
    );
    assert.equal(
        EliftIntelligence.calculateCommissionRate({ driverRating: 4.9, tripsToday: 16, isFleetDriver: false, cancelRate: 0, serviceType: 'drive' }).ratePct,
        7
    );
    assert.equal(
        EliftIntelligence.calculateCommissionRate({ driverRating: 4.9, tripsToday: 20, isFleetDriver: false, cancelRate: 0, serviceType: 'drive' }).ratePct,
        4
    );

    // Fleet driver in PILOT mode starts at 12%
    assert.equal(
        EliftIntelligence.calculateCommissionRate({ driverRating: 4.9, tripsToday: 2, isFleetDriver: true, cancelRate: 0 }).ratePct,
        12
    );

    // STANDARD official mode is 15% independent / 14% fleet, stepping -3% after goal (15 -> 12 -> 9 -> 6)
    assert.equal(
        EliftIntelligence.calculateCommissionRate({ driverRating: 4.9, tripsToday: 2, isFleetDriver: false, cancelRate: 0, mode: 'STANDARD' }).ratePct,
        15
    );
    assert.equal(
        EliftIntelligence.calculateCommissionRate({ driverRating: 4.9, tripsToday: 12, isFleetDriver: false, cancelRate: 0, serviceType: 'drive', mode: 'STANDARD' }).ratePct,
        12
    );
    assert.equal(
        EliftIntelligence.calculateCommissionRate({ driverRating: 4.9, tripsToday: 2, isFleetDriver: true, cancelRate: 0, mode: 'STANDARD' }).ratePct,
        14
    );
});
