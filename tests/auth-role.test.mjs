import test from 'node:test';
import assert from 'node:assert/strict';
import { getDefaultRouteForRole, needsRoleSelection } from '../src/stores/auth-role.ts';

test('routes undefined, null, or unconfirmed roles to /auth/role selection', () => {
    assert.equal(needsRoleSelection(null), true);
    assert.equal(needsRoleSelection(undefined), true);
    assert.equal(needsRoleSelection({ role: null, role_selected: false }), true);
    assert.equal(needsRoleSelection({ role: 'PASSENGER', role_selected: false }), true);
    assert.equal(needsRoleSelection({ role: '', role_selected: true }), true);
    assert.equal(needsRoleSelection({ role: 'DRIVER', role_selected: true }), false);
    assert.equal(needsRoleSelection({ role: 'DRIVER' }), false);
});

test('maps explicit roles to their isolated default routes', () => {
    assert.equal(getDefaultRouteForRole('DRIVER'), '/driver/dashboard');
    assert.equal(getDefaultRouteForRole('FLEET_MANAGER'), '/fleet/dashboard');
    assert.equal(getDefaultRouteForRole('SERVICE_ADMIN'), '/admin');
    assert.equal(getDefaultRouteForRole('PASSENGER'), '/home');
});
