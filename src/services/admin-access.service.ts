import { supabase } from '../lib/supabase';
import { formatSupabaseError } from './trip-dispatch-core';
import {
    buildFallbackAdminAccessFromRole,
    normalizeAdminPermissions,
    type AdminAccessPreset,
    type AdminAccessState,
    type AdminTier,
} from './admin-rbac-core';

export {
    ALL_ADMIN_MODULES,
    ADMIN_MODULE_META,
    ADMIN_PRESET_META,
    buildFallbackAdminAccessFromRole,
    normalizeAdminPermissions,
    resolveFirstAllowedAdminRoute,
    resolveHasAdminPermission,
    validateAdminInviteInput,
    type AdminAccessPreset,
    type AdminAccessState,
    type AdminModulePermission,
    type AdminTier,
} from './admin-rbac-core';

export interface AdminMemberRecord {
    user_id: string;
    tier: AdminTier;
    access_preset: AdminAccessPreset;
    permissions: string[];
    is_active: boolean;
    granted_by: string | null;
    notes: string | null;
    created_at: string;
    updated_at: string;
    profile?: {
        first_name: string | null;
        last_name: string | null;
        email: string | null;
        phone: string | null;
        avatar_url: string | null;
    } | null;
}

export interface AdminInviteRecord {
    id: string;
    email: string | null;
    phone: string | null;
    full_name: string | null;
    tier: AdminTier;
    access_preset: AdminAccessPreset;
    permissions: string[];
    notes: string | null;
    status: 'PENDING' | 'ACCEPTED' | 'REVOKED';
    created_at: string;
    expires_at: string;
}

export interface AdminAuditLogRecord {
    id: string;
    actor_id: string | null;
    action: string;
    target_user_id: string | null;
    details: Record<string, unknown>;
    created_at: string;
    actorName?: string;
    targetName?: string;
}

export interface AdminCandidateMatch {
    id: string;
    first_name: string | null;
    last_name: string | null;
    email: string | null;
    phone: string | null;
    avatar_url: string | null;
    role: string | null;
    current_tier: AdminTier | null;
    current_preset: AdminAccessPreset | null;
    is_admin_active: boolean | null;
}

function normalizeRpcAccess(raw: unknown): AdminAccessState {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const tier = obj.tier === 'SUPER_ADMIN' || obj.tier === 'MANAGER' ? obj.tier : null;
    const isActive = obj.is_active === true;
    const isAdmin = obj.is_admin === true && isActive && tier !== null;
    const permissions = Array.isArray(obj.permissions)
        ? obj.permissions.filter((p): p is string => typeof p === 'string')
        : [];
    const presetRaw = typeof obj.access_preset === 'string' ? obj.access_preset : null;
    const accessPreset =
        presetRaw === 'FULL_ACCESS'
        || presetRaw === 'OPERATIONS'
        || presetRaw === 'VERIFIER'
        || presetRaw === 'SUPPORT_SAFETY'
        || presetRaw === 'FINANCE_PROMO'
        || presetRaw === 'CUSTOM'
            ? presetRaw
            : null;

    return {
        isAdmin,
        tier,
        accessPreset,
        permissions,
        isActive,
    };
}

export const AdminAccessService = {
    async claimPendingInviteIfAny(): Promise<boolean> {
        try {
            const { data, error } = await supabase.rpc('claim_pending_admin_invite');
            if (error || !data || typeof data !== 'object') return false;
            return (data as { claimed?: boolean }).claimed === true;
        } catch {
            return false;
        }
    },

    async getMyAccess(fallbackRole?: string | null): Promise<AdminAccessState> {
        try {
            const { data, error } = await supabase.rpc('get_my_admin_access');
            if (
                error
                || !data
                || Array.isArray(data)
                || typeof data !== 'object'
                || typeof (data as Record<string, unknown>).is_active !== 'boolean'
            ) {
                return buildFallbackAdminAccessFromRole(fallbackRole);
            }
            return normalizeRpcAccess(data);
        } catch {
            return buildFallbackAdminAccessFromRole(fallbackRole);
        }
    },

    async listMembers(): Promise<AdminMemberRecord[]> {
        const { data, error } = await supabase
            .from('admin_members')
            .select(
                `
                user_id,
                tier,
                access_preset,
                permissions,
                is_active,
                granted_by,
                notes,
                created_at,
                updated_at,
                profile:user_id (
                    first_name,
                    last_name,
                    email,
                    phone,
                    avatar_url
                )
            `
            )
            .order('tier', { ascending: false })
            .order('created_at', { ascending: true });

        if (error) {
            throw new Error(formatSupabaseError(error, 'Erro ao carregar equipa administrativa.'));
        }

        return ((data ?? []) as Array<Record<string, unknown>>).map((row) => {
            const prof = Array.isArray(row.profile)
                ? (row.profile[0] as AdminMemberRecord['profile'])
                : (row.profile as AdminMemberRecord['profile']);
            return {
                user_id: String(row.user_id),
                tier: row.tier === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'MANAGER',
                access_preset: (row.access_preset as AdminAccessPreset) || 'CUSTOM',
                permissions: Array.isArray(row.permissions) ? (row.permissions as string[]) : [],
                is_active: row.is_active !== false,
                granted_by: typeof row.granted_by === 'string' ? row.granted_by : null,
                notes: typeof row.notes === 'string' ? row.notes : null,
                created_at: String(row.created_at),
                updated_at: String(row.updated_at),
                profile: prof ?? null,
            };
        });
    },

    async listInvites(): Promise<AdminInviteRecord[]> {
        const { data, error } = await supabase
            .from('admin_invites')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(40);

        if (error) {
            throw new Error(formatSupabaseError(error, 'Erro ao carregar convites.'));
        }
        return (data ?? []) as AdminInviteRecord[];
    },

    async listAuditLogs(): Promise<AdminAuditLogRecord[]> {
        const { data, error } = await supabase
            .from('admin_audit_logs')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(40);

        if (error) {
            throw new Error(formatSupabaseError(error, 'Erro ao carregar auditoria.'));
        }

        const logs = (data ?? []) as AdminAuditLogRecord[];
        const userIds = Array.from(
            new Set(logs.flatMap((l) => [l.actor_id, l.target_user_id]).filter((id): id is string => Boolean(id)))
        );

        const nameMap = new Map<string, string>();
        if (userIds.length > 0) {
            const { data: profiles } = await supabase
                .from('profiles')
                .select('id, first_name, last_name, email')
                .in('id', userIds);
            for (const p of (profiles ?? []) as Array<{
                id: string;
                first_name: string | null;
                last_name: string | null;
                email: string | null;
            }>) {
                const full = [p.first_name, p.last_name].filter(Boolean).join(' ').trim();
                nameMap.set(p.id, full || p.email || p.id.slice(0, 8));
            }
        }

        return logs.map((l) => ({
            ...l,
            actorName: l.actor_id ? nameMap.get(l.actor_id) ?? l.actor_id.slice(0, 8) : 'Sistema',
            targetName: l.target_user_id ? nameMap.get(l.target_user_id) ?? l.target_user_id.slice(0, 8) : undefined,
        }));
    },

    async searchCandidates(query: string): Promise<AdminCandidateMatch[]> {
        const trimmed = query.trim();
        if (trimmed.length < 3) return [];
        const { data, error } = await supabase.rpc('admin_search_user_candidate', {
            p_query: trimmed,
        });
        if (error) {
            throw new Error(formatSupabaseError(error, 'Erro ao pesquisar utilizadores.'));
        }
        return Array.isArray(data) ? (data as AdminCandidateMatch[]) : [];
    },

    async grantOrUpdateMember(params: {
        targetUserId: string;
        tier: AdminTier;
        preset: AdminAccessPreset;
        permissions: string[];
        notes?: string;
    }): Promise<void> {
        const cleanPerms = normalizeAdminPermissions(params.permissions, params.tier);
        const { error } = await supabase.rpc('admin_grant_or_update_member', {
            p_target_user_id: params.targetUserId,
            p_tier: params.tier,
            p_preset: params.preset,
            p_permissions: cleanPerms,
            p_notes: params.notes?.trim() || null,
        });
        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível guardar os acessos do gestor.'));
        }
    },

    async setMemberActive(targetUserId: string, isActive: boolean): Promise<void> {
        const { error } = await supabase.rpc('admin_set_member_active', {
            p_target_user_id: targetUserId,
            p_is_active: isActive,
        });
        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível actualizar o estado do gestor.'));
        }
    },

    async revokeMember(targetUserId: string): Promise<void> {
        const { error } = await supabase.rpc('admin_revoke_member', {
            p_target_user_id: targetUserId,
        });
        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível revogar o acesso deste gestor.'));
        }
    },

    async createInvite(params: {
        email?: string;
        phone?: string;
        fullName?: string;
        tier: AdminTier;
        preset: AdminAccessPreset;
        permissions: string[];
        notes?: string;
    }): Promise<void> {
        const cleanPerms = normalizeAdminPermissions(params.permissions, params.tier);
        const cleanPhoneDigits = (params.phone ?? '').replace(/\D/g, '');
        const normalizedPhone = cleanPhoneDigits
            ? cleanPhoneDigits.startsWith('258')
                ? `+${cleanPhoneDigits}`
                : `+258${cleanPhoneDigits}`
            : null;

        const { error } = await supabase.rpc('admin_create_invite', {
            p_email: params.email?.trim().toLowerCase() || null,
            p_phone: normalizedPhone,
            p_full_name: params.fullName?.trim() || null,
            p_tier: params.tier,
            p_preset: params.preset,
            p_permissions: cleanPerms,
            p_notes: params.notes?.trim() || null,
        });
        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível registar o convite.'));
        }
    },

    async revokeInvite(inviteId: string): Promise<void> {
        const { error } = await supabase.rpc('admin_revoke_invite', {
            p_invite_id: inviteId,
        });
        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível cancelar o convite.'));
        }
    },
};
