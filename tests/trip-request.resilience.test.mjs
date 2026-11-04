import assert from 'node:assert/strict';
import test from 'node:test';
import { createOrRecoverActiveTrip } from '../src/services/trip-request.resilience.ts';

test('reuses an existing active trip without issuing another insert', async () => {
    const active = { id: 'trip-existing', status: 'REQUESTING' };
    let createCalls = 0;
    const result = await createOrRecoverActiveTrip(
        async () => active,
        async () => { createCalls += 1; return { id: 'trip-new', status: 'REQUESTING' }; }
    );

    assert.deepEqual(result, { trip: active, recovered: true });
    assert.equal(createCalls, 0);
});

test('recovers an insert that committed before its response was lost', async () => {
    const committed = { id: 'trip-committed', status: 'REQUESTING' };
    let reads = 0;
    const result = await createOrRecoverActiveTrip(
        async () => (++reads === 1 ? null : committed),
        async () => { throw new Error('network response lost'); }
    );

    assert.deepEqual(result, { trip: committed, recovered: true });
});

test('preserves the insert error when no active row can be reconciled', async () => {
    const creationError = new Error('permission denied');
    await assert.rejects(
        createOrRecoverActiveTrip(async () => null, async () => { throw creationError; }),
        (error) => error === creationError
    );
});

test('does not create when the active trip preflight fails', async () => {
    let createCalls = 0;
    await assert.rejects(
        createOrRecoverActiveTrip(
            async () => { throw new Error('database unavailable'); },
            async () => { createCalls += 1; return { id: 'should-not-create' }; }
        ),
        /database unavailable/
    );
    assert.equal(createCalls, 0);
});
