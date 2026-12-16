export type UserRole = 'PASSENGER' | 'DRIVER' | 'FLEET_MANAGER' | 'SERVICE_ADMIN' | 'SUPER_ADMIN';

export interface RoleCheckProfile {
    role?: string | null;
    role_selected?: boolean | null;
}

export function getDefaultRouteForRole(role?: string | null): string {
    switch (role) {
        case 'DRIVER':
            return '/driver/dashboard';
        case 'FLEET_MANAGER':
            return '/fleet/dashboard';
        case 'SERVICE_ADMIN':
            return '/admin';
        case 'SUPER_ADMIN':
        case 'PASSENGER':
        default:
            return '/home';
    }
}

export function needsRoleSelection(profile?: RoleCheckProfile | null): boolean {
    if (!profile) return true;
    const role = typeof profile.role === 'string' ? profile.role.trim() : '';
    if (!role) return true;
    if (profile.role_selected === false) return true;
    return false;
}
