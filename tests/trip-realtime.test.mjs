import test from 'node:test';
import assert from 'node:assert/strict';
import { isTerminalTripStatus } from '../src/services/trip-realtime.ts';

test('completed and cancelled trips are terminal realtime states', () => {
    assert.equal(isTerminalTripStatus('COMPLETED'), true);
    assert.equal(isTerminalTripStatus('CANCELLED'), true);
});

test('active and unknown statuses are not terminal', () => {
    assert.equal(isTerminalTripStatus('REQUESTING'), false);
    assert.equal(isTerminalTripStatus('ACCEPTED'), false);
    assert.equal(isTerminalTripStatus(undefined), false);
});
