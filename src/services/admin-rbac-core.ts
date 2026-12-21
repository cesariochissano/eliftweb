export type AdminTier = 'SUPER_ADMIN' | 'MANAGER';

export type AdminModulePermission =
    | 'dashboard'
    | 'safety_sos'
    | 'verifications'
    | 'maps'
    | 'support'
    | 'fleets'
    | 'financials'
    | 'promotions'
    | 'notifications';

export type AdminAccessPreset =
    | 'FULL_ACCESS'
    | 'OPERATIONS'
    | 'VERIFIER'
    | 'SUPPORT_SAFETY'
    | 'FINANCE_PROMO'
    | 'CUSTOM';

export interface AdminAccessState {
    isAdmin: boolean;
    tier: AdminTier | null;
    accessPreset: AdminAccessPreset | null;
    permissions: string[];
    isActive: boolean;
}

export const ALL_ADMIN_MODULES: AdminModulePermission[] = [
    'dashboard',
    'safety_sos',
    'verifications',
    'maps',
    'support',
    'fleets',
    'financials',
    'promotions',
    'notifications',
];

export const ADMIN_MODULE_META: Record<
    AdminModulePermission,
    { label: string; description: string; path: string }
> = {
    dashboard: {
        label: 'Visão Global',
        description: 'Resumo operacional e indicadores gerais da plataforma',
        path: '/admin',
    },
    safety_sos: {
        label: 'Central SOS',
        description: 'Monitorizar alertas de emergência e contactar utilizadores',
        path: '/admin/safety-alerts',
    },
    verifications: {
        label: 'Verificações & Docs',
        description: 'Analisar, aprovar ou rejeitar documentos e motoristas',
        path: '/admin/verifications',
    },
    maps: {
        label: 'Mapa & Locais',
        description: 'Aprovar contribuições de locais e gerir catálogo público',
        path: '/admin/map-contributions',
    },
    support: {
        label: 'Suporte & Tickets',
        description: 'Responder e encerrar tickets e relatos de viagem',
        path: '/admin/tickets',
    },
    fleets: {
        label: 'Gestão de Frotas',
        description: 'Inspeccionar, activar ou suspender frotas parceiras',
        path: '/admin/fleets',
    },
    financials: {
        label: 'Financeiro Global',
        description: 'Receitas, comissões, carteiras negativas e exportação',
        path: '/admin/financials',
    },
    promotions: {
        label: 'Promoções & Códigos',
        description: 'Criar, pausar e eliminar códigos promocionais',
        path: '/admin/promotions',
    },
    notifications: {
        label: 'Notificações',
        description: 'Consultar alertas internos administrativos',
        path: '/admin/notifications',
    },
};

export const ADMIN_PRESET_META: Record<
    AdminAccessPreset,
    {
        label: string;
        shortLabel: string;
        description: string;
        tier: AdminTier;
        permissions: AdminModulePermission[];
    }
> = {
    FULL_ACCESS: {
        label: 'Acesso Total (Super Admin)',
        shortLabel: 'Acesso Total',
        description: 'Controlo completo incluindo finanças, frotas e gestão de outros gestores',
        tier: 'SUPER_ADMIN',
        permissions: [...ALL_ADMIN_MODULES],
    },
    OPERATIONS: {
        label: 'Gestor de Operações & Frotas',
        shortLabel: 'Operações',
        description: 'Verificações de motoristas, frotas, SOS e mapas (sem acesso financeiro)',
        tier: 'MANAGER',
        permissions: ['dashboard', 'verifications', 'fleets', 'safety_sos', 'maps', 'notifications'],
    },
    VERIFIER: {
        label: 'Gestor de Verificação & Mapas',
        shortLabel: 'Verificação',
        description: 'Focado em aprovar Carta, BI, viaturas e contribuições de mapa',
        tier: 'MANAGER',
        permissions: ['dashboard', 'verifications', 'maps', 'notifications'],
    },
    SUPPORT_SAFETY: {
        label: 'Gestor de Suporte & SOS',
        shortLabel: 'Suporte & SOS',
        description: 'Atendimento de incidentes SOS e tickets de suporte',
        tier: 'MANAGER',
        permissions: ['dashboard', 'safety_sos', 'support', 'notifications'],
    },
    FINANCE_PROMO: {
        label: 'Gestor Financeiro & Campanhas',
        shortLabel: 'Financeiro',
        description: 'Receitas, liquidações, carteiras e códigos promocionais',
        tier: 'MANAGER',
        permissions: ['dashboard', 'financials', 'promotions', 'notifications'],
    },
    CUSTOM: {
        label: 'Acesso Personalizado',
        shortLabel: 'Personalizado',
        description: 'Escolha exactamente os módulos que este gestor pode gerir',
        tier: 'MANAGER',
        permissions: ['dashboard', 'notifications'],
    },
};

export function normalizeAdminPermissions(
    permissions: string[] | null | undefined,
    tier: AdminTier
): string[] {
    if (tier === 'SUPER_ADMIN') return ['*'];
    const allowed = new Set<string>(ALL_ADMIN_MODULES);
    const unique = new Set<string>();
    for (const item of permissions ?? []) {
        if (allowed.has(item)) unique.add(item);
    }
    return Array.from(unique);
}

export function resolveHasAdminPermission(
    access: AdminAccessState | null | undefined,
    permission: AdminModulePermission | 'team'
): boolean {
    if (!access || !access.isAdmin || !access.isActive) return false;
    if (access.tier === 'SUPER_ADMIN') return true;
    if (permission === 'team') return false;
    return access.permissions.includes('*') || access.permissions.includes(permission);
}

export function resolveFirstAllowedAdminRoute(access: AdminAccessState | null | undefined): string {
    if (!access || !access.isAdmin || !access.isActive) return '/home';
    if (access.tier === 'SUPER_ADMIN') return '/admin';
    for (const mod of ALL_ADMIN_MODULES) {
        if (resolveHasAdminPermission(access, mod)) {
            return ADMIN_MODULE_META[mod].path;
        }
    }
    return '/home';
}

export function buildFallbackAdminAccessFromRole(role?: string | null): AdminAccessState {
    if (role === 'SUPER_ADMIN') {
        return {
            isAdmin: true,
            tier: 'SUPER_ADMIN',
            accessPreset: 'FULL_ACCESS',
            permissions: ['*'],
            isActive: true,
        };
    }
    if (role === 'SERVICE_ADMIN') {
        // Fail-closed until get_my_admin_access confirms exact delegated modules
        return {
            isAdmin: true,
            tier: 'MANAGER',
            accessPreset: null,
            permissions: [],
            isActive: false,
        };
    }
    return {
        isAdmin: false,
        tier: null,
        accessPreset: null,
        permissions: [],
        isActive: false,
    };
}

export function validateAdminInviteInput(params: {
    email?: string;
    phone?: string;
    tier: AdminTier;
    permissions: string[];
}): string | null {
    const cleanEmail = (params.email ?? '').trim().toLowerCase();
    const cleanPhoneDigits = (params.phone ?? '').replace(/\D/g, '');

    if (!cleanEmail && !cleanPhoneDigits) {
        return 'Indique um e-mail ou número de telemóvel válido para o convite.';
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return 'Formato de e-mail inválido.';
    }
    if (cleanPhoneDigits && (cleanPhoneDigits.length < 9 || cleanPhoneDigits.length > 15)) {
        return 'Número de telemóvel inválido para convite.';
    }
    const normalized = normalizeAdminPermissions(params.permissions, params.tier);
    if (params.tier !== 'SUPER_ADMIN' && normalized.length === 0) {
        return 'Seleccione pelo menos um módulo de acesso para o gestor.';
    }
    return null;
}
