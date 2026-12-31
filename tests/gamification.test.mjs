import assert from 'node:assert/strict';
import test from 'node:test';

import {
    buildReferralWhatsAppShareUrl,
    computeDriverLevel,
    computePassengerLoyaltyProgress,
    computeSteppedDailyCommission,
    computeWeeklyStreakProgress,
} from '../src/services/gamification-core.ts';

test('computeSteppedDailyCommission applies -3% ladder per category accurately', () => {
    // Lift Drive: 12 -> 10%, 16 -> 7%, 20 -> 4% (floor 4% pilot)
    const driveBefore = computeSteppedDailyCommission({ tripsToday: 11, baseRatePct: 13, minFloorPct: 4, serviceType: 'drive' });
    assert.equal(driveBefore.effectiveRatePct, 13);
    assert.equal(driveBefore.hitDailyGoal, false);
    assert.equal(driveBefore.tripsToNextMilestone, 1);

    const driveTier1 = computeSteppedDailyCommission({ tripsToday: 12, baseRatePct: 13, minFloorPct: 4, serviceType: 'drive' });
    assert.equal(driveTier1.effectiveRatePct, 10);
    assert.equal(driveTier1.tierReached, 1);
    assert.equal(driveTier1.nextMilestoneTrips, 16);

    const driveTier2 = computeSteppedDailyCommission({ tripsToday: 16, baseRatePct: 13, minFloorPct: 4, serviceType: 'drive' });
    assert.equal(driveTier2.effectiveRatePct, 7);
    assert.equal(driveTier2.tierReached, 2);

    const driveTier3 = computeSteppedDailyCommission({ tripsToday: 25, baseRatePct: 13, minFloorPct: 4, serviceType: 'drive' });
    assert.equal(driveTier3.effectiveRatePct, 4);
    assert.equal(driveTier3.tierReached, 3);
    assert.equal(driveTier3.nextMilestoneTrips, null);

    // Lift Bike: meta 14 -> 10%, 18 -> 7%, 22 -> 4%
    assert.equal(
        computeSteppedDailyCommission({ tripsToday: 13, baseRatePct: 13, minFloorPct: 4, serviceType: 'bike' }).effectiveRatePct,
        13
    );
    assert.equal(
        computeSteppedDailyCommission({ tripsToday: 14, baseRatePct: 13, minFloorPct: 4, serviceType: 'bike' }).effectiveRatePct,
        10
    );

    // Lift Txopela: meta 10 -> 10%
    assert.equal(
        computeSteppedDailyCommission({ tripsToday: 10, baseRatePct: 13, minFloorPct: 4, serviceType: 'txopela' }).effectiveRatePct,
        10
    );

    // Lift Carga: meta 10 -> 10%, step +3 (13 -> 7%, 16 -> 4%)
    assert.equal(
        computeSteppedDailyCommission({ tripsToday: 13, baseRatePct: 13, minFloorPct: 4, serviceType: 'carga' }).effectiveRatePct,
        7
    );
    assert.equal(
        computeSteppedDailyCommission({ tripsToday: 16, baseRatePct: 13, minFloorPct: 4, serviceType: 'carga' }).effectiveRatePct,
        4
    );
});

test('computeWeeklyStreakProgress counts days meeting daily target within current Maputo week', () => {
    const now = new Date('2026-12-31T14:00:00.000Z'); // Thursday in Maputo
    const trips = [
        // Monday (2026-12-28): 10 trips -> hits target 10
        ...Array.from({ length: 10 }, () => '2026-12-28T10:00:00.000Z'),
        // Tuesday (2026-12-29): 4 trips -> does NOT hit target
        ...Array.from({ length: 4 }, () => '2026-12-29T10:00:00.000Z'),
        // Wednesday (2026-12-30): 12 trips -> hits target
        ...Array.from({ length: 12 }, () => '2026-12-30T10:00:00.000Z'),
        // Thursday (2026-12-31): 10 trips -> hits target
        ...Array.from({ length: 10 }, () => '2026-12-31T10:00:00.000Z'),
    ];

    const res = computeWeeklyStreakProgress({
        completedTripDates: trips,
        dailyTarget: 10,
        streakDaysTarget: 3,
        now,
    });

    assert.equal(res.weekKey, '2026-12-28');
    assert.equal(res.days.length, 7);
    assert.equal(res.daysHit, 3);
    assert.equal(res.isCompleted, true);
});

test('computeDriverLevel, computePassengerLoyaltyProgress and referral share URL behave cleanly', () => {
    assert.equal(computeDriverLevel(0).level, 'Bronze');
    assert.equal(computeDriverLevel(55).level, 'Prata');
    assert.equal(computeDriverLevel(200).level, 'Ouro');
    assert.equal(computeDriverLevel(500).level, 'Diamante');

    const loyalty = computePassengerLoyaltyProgress(7, 5);
    assert.equal(loyalty.rewardsUnlockedCount, 1);
    assert.equal(loyalty.currentInCycle, 2);
    assert.equal(loyalty.remainingForNextReward, 3);
    assert.equal(loyalty.progressPct, 40);

    const wa = buildReferralWhatsAppShareUrl('ELIFT-AB12', 'Yuri', 'driver');
    assert.ok(wa.startsWith('https://wa.me/?text='));
    assert.ok(decodeURIComponent(wa).includes('ELIFT-AB12'));
    assert.ok(decodeURIComponent(wa).includes('Yuri'));
});
