import test from 'node:test';
import assert from 'node:assert/strict';
import { EliftIntelligence } from '../src/lib/elift-intelligence.ts';

test('applies percentage and fixed-amount promo discounts consistently with floor at zero', () => {
    assert.equal(EliftIntelligence.applyPromoDiscount(255, { type: 'PERCENT', value: 15 }), 217);
    assert.equal(EliftIntelligence.applyPromoDiscount(200, { type: 'FIXED_AMOUNT', value: 50 }), 150);
    assert.equal(EliftIntelligence.applyPromoDiscount(40, { type: 'FIXED_AMOUNT', value: 100 }), 0);
    assert.equal(EliftIntelligence.applyPromoDiscount(249.6, null), 250);
});
