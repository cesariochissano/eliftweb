import assert from 'node:assert/strict';
import test from 'node:test';
import { reconcileDriverRequestIds } from '../src/services/driver-request-reconciliation.ts';

test('removes requests no longer available and adds newly available requests', () => {
    assert.deepEqual(
        reconcileDriverRequestIds(['stale', 'still-open'], ['still-open', 'new']),
        { removeIds: ['stale'], addIds: ['new'] }
    );
});

test('does not re-add requests explicitly ignored by this driver', () => {
    assert.deepEqual(
        reconcileDriverRequestIds(['current'], ['current', 'ignored', 'new'], new Set(['ignored'])),
        { removeIds: [], addIds: ['new'] }
    );
});

test('removes every displayed request when none remain available', () => {
    assert.deepEqual(
        reconcileDriverRequestIds(['accepted-elsewhere', 'cancelled'], []),
        { removeIds: ['accepted-elsewhere', 'cancelled'], addIds: [] }
    );
});
