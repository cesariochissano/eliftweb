import test from 'node:test';
import assert from 'node:assert/strict';
import { EliftIntelligence } from '../src/lib/elift-intelligence.ts';

test('daytime trips strictly allow 2 hours after completion for ratings', () => {
    // 14:00 Maputo (UTC+2) = 12:00 UTC
    const completedIso = '2026-12-18T12:00:00.000Z';
    const { deadline, isOvernightExtended } = EliftIntelligence.computeTripRatingDeadline(completedIso);

    assert.equal(isOvernightExtended, false);
    assert.equal(deadline.toISOString(), '2026-12-18T14:00:00.000Z');

    assert.equal(
        EliftIntelligence.isTripRatingWindowOpen(completedIso, Date.parse('2026-12-18T13:59:59.000Z')),
        true
    );
    assert.equal(
        EliftIntelligence.isTripRatingWindowOpen(completedIso, Date.parse('2026-12-18T14:00:01.000Z')),
        false
    );
});

test('nocturnal trips (03:00 Maputo) silently stay open until 09:00 Maputo', () => {
    // 03:00 Maputo (UTC+2) = 01:00 UTC -> deadline extends to 09:00 Maputo = 07:00 UTC (+6h)
    const dawnIso = '2026-12-18T01:00:00.000Z';
    const { deadline, isOvernightExtended } = EliftIntelligence.computeTripRatingDeadline(dawnIso);

    assert.equal(isOvernightExtended, true);
    assert.equal(deadline.toISOString(), '2026-12-18T07:00:00.000Z');

    // Open at 08:55 Maputo (06:55 UTC), closed at 09:01 Maputo (07:01 UTC)
    assert.equal(
        EliftIntelligence.isTripRatingWindowOpen(dawnIso, Date.parse('2026-12-18T06:55:00.000Z')),
        true
    );
    assert.equal(
        EliftIntelligence.isTripRatingWindowOpen(dawnIso, Date.parse('2026-12-18T07:01:00.000Z')),
        false
    );
});

test('late-evening trips (23:30 Maputo) silently extend until next-morning 09:00 Maputo', () => {
    // 23:30 Maputo = 21:30 UTC -> 09:00 Maputo next day = 07:00 UTC next day
    const nightIso = '2026-12-18T21:30:00.000Z';
    const { deadline, isOvernightExtended } = EliftIntelligence.computeTripRatingDeadline(nightIso);

    assert.equal(isOvernightExtended, true);
    assert.equal(deadline.toISOString(), '2026-12-19T07:00:00.000Z');
});

test('formatUserRatingDisplay shows Novo below 3 ratings and formats score above threshold', () => {
    assert.deepEqual(EliftIntelligence.formatUserRatingDisplay(null, 0), {
        label: 'Novo',
        isNew: true,
        numericValue: null,
    });
    assert.deepEqual(EliftIntelligence.formatUserRatingDisplay(5, 2), {
        label: 'Novo',
        isNew: true,
        numericValue: null,
    });
    assert.deepEqual(EliftIntelligence.formatUserRatingDisplay(4.86, 3), {
        label: '4.9',
        isNew: false,
        numericValue: 4.86,
    });
});

test('deriveTripSecurityPin prefers persisted 4-digit PIN and stays deterministic', () => {
    assert.equal(EliftIntelligence.deriveTripSecurityPin('trip-1', '4821'), '4821');
    const a = EliftIntelligence.deriveTripSecurityPin('trip-abc-123');
    const b = EliftIntelligence.deriveTripSecurityPin('trip-abc-123');
    assert.match(a, /^\d{4}$/);
    assert.equal(a, b);
});

test('getEditorialGreeting adapts cleanly across morning, afternoon, and night', () => {
    assert.equal(EliftIntelligence.getEditorialGreeting(new Date(2026, 11, 18, 8, 15)), 'Bom dia');
    assert.equal(EliftIntelligence.getEditorialGreeting(new Date(2026, 11, 18, 14, 30)), 'Boa tarde');
    assert.equal(EliftIntelligence.getEditorialGreeting(new Date(2026, 11, 18, 22, 0)), 'Boa noite');
});

test('resolveDailyDestinationPrompt shows hoje on first visit today and agora afterwards', () => {
    const morning = new Date(2026, 11, 18, 8, 15);
    const first = EliftIntelligence.resolveDailyDestinationPrompt(null, morning);
    assert.equal(first.prompt, 'Para onde quer ir hoje?');
    assert.equal(first.isFirstVisitToday, true);

    const later = EliftIntelligence.resolveDailyDestinationPrompt(first.todayKey, new Date(2026, 11, 18, 16, 45));
    assert.equal(later.prompt, 'Para onde quer ir agora?');
    assert.equal(later.isFirstVisitToday, false);

    const nextDay = EliftIntelligence.resolveDailyDestinationPrompt(first.todayKey, new Date(2026, 11, 19, 7, 10));
    assert.equal(nextDay.prompt, 'Para onde quer ir hoje?');
    assert.equal(nextDay.isFirstVisitToday, true);
});
