import test from 'node:test';
import assert from 'node:assert/strict';
import { EliftIntelligence } from '../src/lib/elift-intelligence.ts';

test('applies percentage and fixed-amount promo discounts consistently with floor at zero', () => {
    assert.equal(EliftIntelligence.applyPromoDiscount(255, { type: 'PERCENT', value: 15 }), 217);
    assert.equal(EliftIntelligence.applyPromoDiscount(200, { type: 'FIXED_AMOUNT', value: 50 }), 150);
    assert.equal(EliftIntelligence.applyPromoDiscount(40, { type: 'FIXED_AMOUNT', value: 100 }), 0);
    assert.equal(EliftIntelligence.applyPromoDiscount(249.6, null), 250);
});

test('deriveTripSecurityPin honors persisted 4-digit pin and computes deterministic fallback', () => {
    assert.equal(EliftIntelligence.deriveTripSecurityPin('trip-abc-123', '8546'), '8546');

    const pinA = EliftIntelligence.deriveTripSecurityPin('7d9e4d12-2f00-4c9a-91d2-1234567890ab', null);
    const pinB = EliftIntelligence.deriveTripSecurityPin('7d9e4d12-2f00-4c9a-91d2-1234567890ab', undefined);
    const pinOther = EliftIntelligence.deriveTripSecurityPin('different-trip-id', undefined);

    assert.match(pinA, /^\d{4}$/);
    assert.equal(pinA, pinB);
    assert.notEqual(pinA, pinOther);
});
