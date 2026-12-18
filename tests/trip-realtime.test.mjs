import test from 'node:test';
import assert from 'node:assert/strict';
import { isTerminalTripStatus, shouldAcceptTripSyncUpdate } from '../src/services/trip-realtime.ts';

test('completed and cancelled trips are terminal realtime states', () => {
    assert.equal(isTerminalTripStatus('COMPLETED'), true);
    assert.equal(isTerminalTripStatus('CANCELLED'), true);
});

test('active and unknown statuses are not terminal', () => {
    assert.equal(isTerminalTripStatus('REQUESTING'), false);
    assert.equal(isTerminalTripStatus('ACCEPTED'), false);
    assert.equal(isTerminalTripStatus(undefined), false);
});

test('shouldAcceptTripSyncUpdate accepts lifecycle advancements even if versions drift', () => {
    assert.equal(shouldAcceptTripSyncUpdate('ARRIVED', 4, 'IN_PROGRESS', 2), true);
    assert.equal(shouldAcceptTripSyncUpdate('IN_PROGRESS', 5, 'COMPLETED', 3), true);
    assert.equal(shouldAcceptTripSyncUpdate('ACCEPTED', 2, 'CANCELLED', 1), true);
});

test('shouldAcceptTripSyncUpdate rejects stale same-stage or backward status updates', () => {
    assert.equal(shouldAcceptTripSyncUpdate('ACCEPTED', 4, 'ACCEPTED', 2), false);
    assert.equal(shouldAcceptTripSyncUpdate('IN_PROGRESS', 3, 'ARRIVED', 9), false);
    assert.equal(shouldAcceptTripSyncUpdate('IN_PROGRESS', 3, 'IN_PROGRESS', 3), true);
});
