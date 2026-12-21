import { useCallback, useEffect, useState } from 'react';
import {
    Check,
    Clock,
    Mail,
    PauseCircle,
    Phone,
    PlayCircle,
    Plus,
    RefreshCw,
    Search,
    ShieldAlert,
    ShieldCheck,
    Trash2,
    UserCheck,
    UserPlus,
    Users,
    X,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '../../components/ui/avatar';
import { Button } from '../../components/ui/button';
import { ConfirmDialog, InlineFeedbackBanner } from '../../components/ui/confirm-dialog';
import { useAuthStore } from '../../stores/useAuthStore';
import {
    ADMIN_MODULE_META,
    ADMIN_PRESET_META,
    ALL_ADMIN_MODULES,
    AdminAccessService,
    normalizeAdminPermissions,
    validateAdminInviteInput,
    type AdminAccessPreset,
    type AdminAuditLogRecord,
    type AdminCandidateMatch,
    type AdminInviteRecord,
    type AdminMemberRecord,
    type AdminModulePermission,
    type AdminTier,
} from '../../services/admin-access.service';

type TeamTab = 'MEMBERS' | 'INVITES' | 'AUDIT';

const ACTION_LABEL: Record<string, string> = {
    GRANT_ADMIN_ACCESS: 'Concedeu acesso Admin',
    UPDATE_ADMIN_ACCESS: 'Actualizou permissões',
    SUSPEND_ADMIN: 'Suspendeu gestor',
    REACTIVATE_ADMIN: 'Reactivou gestor',
    REVOKE_ADMIN_ACCESS: 'Revogou acesso Admin',
    CREATE_ADMIN_INVITE: 'Criou convite Admin',
    REVOKE_ADMIN_INVITE: 'Cancelou convite',
    CLAIM_ADMIN_INVITE: 'Aceitou convite ao entrar',
    APPROVE_VERIFICATION: 'Aprovou verificação',
    REJECT_VERIFICATION: 'Rejeitou verificação',
};

export default function AdminTeam() {
    const { user } = useAuthStore();
    const [tab, setTab] = useState<TeamTab>('MEMBERS');
    const [members, setMembers] = useState<AdminMemberRecord[]>([]);
    const [invites, setInvites] = useState<AdminInviteRecord[]>([]);
    const [auditLogs, setAuditLogs] = useState<AdminAuditLogRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    // Add / Edit Drawer state
    const [modalOpen, setModalOpen] = useState(false);
    const [editingMember, setEditingMember] = useState<AdminMemberRecord | null>(null);
    const [mode, setMode] = useState<'EXISTING' | 'INVITE'>('EXISTING');
    const [searchQuery, setSearchQuery] = useState('');
    const [searching, setSearching] = useState(false);
    const [candidates, setCandidates] = useState<AdminCandidateMatch[]>([]);
    const [selectedCandidate, setSelectedCandidate] = useState<AdminCandidateMatch | null>(null);

    const [inviteEmail, setInviteEmail] = useState('');
    const [invitePhone, setInvitePhone] = useState('');
    const [inviteFullName, setInviteFullName] = useState('');
    const [tier, setTier] = useState<AdminTier>('MANAGER');
    const [preset, setPreset] = useState<AdminAccessPreset>('VERIFIER');
    const [permissions, setPermissions] = useState<AdminModulePermission[]>([
        ...ADMIN_PRESET_META.VERIFIER.permissions,
    ]);
    const [notes, setNotes] = useState('');
    const [savingForm, setSavingForm] = useState(false);

    const [revokeTarget, setRevokeTarget] = useState<AdminMemberRecord | null>(null);
    const [revokeInviteTarget, setRevokeInviteTarget] = useState<AdminInviteRecord | null>(null);

    const loadAll = useCallback(async () => {
        setLoading(true);
        try {
            const [m, i, a] = await Promise.all([
                AdminAccessService.listMembers(),
                AdminAccessService.listInvites(),
                AdminAccessService.listAuditLogs(),
            ]);
            setMembers(m);
            setInvites(i);
            setAuditLogs(a);
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao carregar hierarquia admin.',
            });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadAll();
    }, [loadAll]);

    useEffect(() => {
        if (!modalOpen || mode !== 'EXISTING' || editingMember) return;
        const clean = searchQuery.trim();
        if (clean.length < 3) {
            setCandidates([]);
            return;
        }
        const timer = window.setTimeout(async () => {
            setSearching(true);
            try {
                const res = await AdminAccessService.searchCandidates(clean);
                setCandidates(res);
            } catch (err) {
                setCandidates([]);
                setFeedback({
                    type: 'error',
                    text: err instanceof Error ? err.message : 'Erro ao pesquisar utilizadores.',
                });
            } finally {
                setSearching(false);
            }
        }, 280);
        return () => window.clearTimeout(timer);
    }, [modalOpen, mode, editingMember, searchQuery]);

    const applyPreset = (nextPreset: AdminAccessPreset) => {
        setPreset(nextPreset);
        const meta = ADMIN_PRESET_META[nextPreset];
        setTier(meta.tier);
        setPermissions([...meta.permissions]);
    };

    const toggleModulePermission = (mod: AdminModulePermission) => {
        setPreset('CUSTOM');
        setTier('MANAGER');
        setPermissions((prev) =>
            prev.includes(mod) ? prev.filter((item) => item !== mod) : [...prev, mod]
        );
    };

    const openCreateModal = () => {
        setEditingMember(null);
        setMode('EXISTING');
        setSearchQuery('');
        setCandidates([]);
        setSelectedCandidate(null);
        setInviteEmail('');
        setInvitePhone('');
        setInviteFullName('');
        applyPreset('VERIFIER');
        setNotes('');
        setModalOpen(true);
    };

    const openEditMemberModal = (member: AdminMemberRecord) => {
        setEditingMember(member);
        setMode('EXISTING');
        setSelectedCandidate({
            id: member.user_id,
            first_name: member.profile?.first_name ?? null,
            last_name: member.profile?.last_name ?? null,
            email: member.profile?.email ?? null,
            phone: member.profile?.phone ?? null,
            avatar_url: member.profile?.avatar_url ?? null,
            role: member.tier,
            current_tier: member.tier,
            current_preset: member.access_preset,
            is_admin_active: member.is_active,
        });
        setTier(member.tier);
        setPreset(member.access_preset);
        setPermissions(
            member.tier === 'SUPER_ADMIN'
                ? [...ALL_ADMIN_MODULES]
                : (member.permissions.filter((p): p is AdminModulePermission =>
                      ALL_ADMIN_MODULES.includes(p as AdminModulePermission)
                  ))
        );
        setNotes(member.notes || '');
        setModalOpen(true);
    };

    const handleSaveMemberOrInvite = async (e: React.FormEvent) => {
        e.preventDefault();
        setFeedback(null);

        if (!editingMember && mode === 'INVITE') {
            const err = validateAdminInviteInput({
                email: inviteEmail,
                phone: invitePhone,
                tier,
                permissions,
            });
            if (err) {
                setFeedback({ type: 'error', text: err });
                return;
            }
            setSavingForm(true);
            try {
                await AdminAccessService.createInvite({
                    email: inviteEmail,
                    phone: invitePhone,
                    fullName: inviteFullName,
                    tier,
                    preset,
                    permissions,
                    notes,
                });
                setModalOpen(false);
                setFeedback({
                    type: 'ok',
                    text: 'Convite registado! Assim que a pessoa entrar na app com esse contacto, receberá os acessos automaticamente.',
                });
                await loadAll();
            } catch (errCreate) {
                setFeedback({
                    type: 'error',
                    text: errCreate instanceof Error ? errCreate.message : 'Erro ao criar convite.',
                });
            } finally {
                setSavingForm(false);
            }
            return;
        }

        const targetId = editingMember?.user_id || selectedCandidate?.id;
        if (!targetId) {
            setFeedback({ type: 'error', text: 'Seleccione primeiro o utilizador ou mude para Convite.' });
            return;
        }
        const normalized = normalizeAdminPermissions(permissions, tier);
        if (tier !== 'SUPER_ADMIN' && normalized.length === 0) {
            setFeedback({ type: 'error', text: 'Seleccione pelo menos um módulo para este gestor.' });
            return;
        }

        setSavingForm(true);
        try {
            await AdminAccessService.grantOrUpdateMember({
                targetUserId: targetId,
                tier,
                preset,
                permissions: normalized,
                notes,
            });
            setModalOpen(false);
            setFeedback({
                type: 'ok',
                text: editingMember ? 'Permissões actualizadas com sucesso.' : 'Gestor adicionado à equipa Admin.',
            });
            await loadAll();
        } catch (errGrant) {
            setFeedback({
                type: 'error',
                text: errGrant instanceof Error ? errGrant.message : 'Erro ao guardar permissões.',
            });
        } finally {
            setSavingForm(false);
        }
    };

    const handleToggleActive = async (member: AdminMemberRecord) => {
        setBusyId(member.user_id);
        setFeedback(null);
        try {
            await AdminAccessService.setMemberActive(member.user_id, !member.is_active);
            setFeedback({
                type: 'ok',
                text: member.is_active ? 'Acesso do gestor suspenso.' : 'Acesso do gestor reactivado.',
            });
            await loadAll();
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao actualizar estado.',
            });
        } finally {
            setBusyId(null);
        }
    };

    const handleConfirmRevoke = async () => {
        if (!revokeTarget) return;
        setBusyId(revokeTarget.user_id);
        try {
            await AdminAccessService.revokeMember(revokeTarget.user_id);
            setRevokeTarget(null);
            setFeedback({ type: 'ok', text: 'Acesso administrativo revogado com segurança.' });
            await loadAll();
        } catch (err) {
            setRevokeTarget(null);
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao revogar acesso.',
            });
        } finally {
            setBusyId(null);
        }
    };

    const handleConfirmRevokeInvite = async () => {
        if (!revokeInviteTarget) return;
        setBusyId(revokeInviteTarget.id);
        try {
            await AdminAccessService.revokeInvite(revokeInviteTarget.id);
            setRevokeInviteTarget(null);
            setFeedback({ type: 'ok', text: 'Convite cancelado.' });
            await loadAll();
        } catch (err) {
            setRevokeInviteTarget(null);
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao cancelar convite.',
            });
        } finally {
            setBusyId(null);
        }
    };

    const activeSuperCount = members.filter((m) => m.tier === 'SUPER_ADMIN' && m.is_active).length;
    const pendingInvitesCount = invites.filter((i) => i.status === 'PENDING').length;

    return (
        <div className="space-y-6">
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-black text-[#101b0d] tracking-tight">Equipa Admin &amp; Hierarquia</h1>
                    <p className="text-sm text-gray-500">
                        Você mantém acesso total (Super Admin) e controla exactamente o que cada gestor pode operar.
                    </p>
                </div>
                <div className="flex items-center gap-2 self-start sm:self-auto">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void loadAll()}
                        disabled={loading}
                        className="h-10 rounded-full bg-white font-bold text-xs px-4"
                    >
                        <RefreshCw size={14} className={`mr-1.5 ${loading ? 'animate-spin' : ''}`} />
                        Actualizar
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        onClick={openCreateModal}
                        className="h-10 rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold text-xs px-5 gap-1.5"
                    >
                        <Plus size={15} className="text-[#10d772]" />
                        Adicionar Gestor
                    </Button>
                </div>
            </header>

            <InlineFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            {/* Summary KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                <div className="bg-[#101b0d] text-white p-4 sm:p-5 rounded-3xl shadow-md">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Super Admins</p>
                    <p className="text-2xl font-black text-[#10d772] tabular-nums mt-1">{activeSuperCount}</p>
                    <p className="text-[11px] text-gray-300 mt-0.5">Acesso total</p>
                </div>
                <div className="bg-white p-4 sm:p-5 rounded-3xl border border-gray-200/80 shadow-sm">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Gestores</p>
                    <p className="text-2xl font-black text-[#101b0d] tabular-nums mt-1">
                        {members.filter((m) => m.tier === 'MANAGER').length}
                    </p>
                    <p className="text-[11px] text-gray-500 mt-0.5">Escopos atribuídos</p>
                </div>
                <div className="bg-white p-4 sm:p-5 rounded-3xl border border-gray-200/80 shadow-sm">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Convites</p>
                    <p className="text-2xl font-black text-[#101b0d] tabular-nums mt-1">{pendingInvitesCount}</p>
                    <p className="text-[11px] text-gray-500 mt-0.5">A aguardar entrada</p>
                </div>
            </div>

            {/* Tabs */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                {(
                    [
                        { id: 'MEMBERS', label: `Equipa (${members.length})` },
                        { id: 'INVITES', label: `Convites (${invites.length})` },
                        { id: 'AUDIT', label: 'Auditoria' },
                    ] as const
                ).map((item) => (
                    <button
                        key={item.id}
                        type="button"
                        onClick={() => setTab(item.id)}
                        className={`px-4 py-2 rounded-full text-xs font-extrabold whitespace-nowrap transition-all ${
                            tab === item.id
                                ? 'bg-[#101b0d] text-white'
                                : 'bg-white border border-gray-200/80 text-gray-600'
                        }`}
                    >
                        {item.label}
                    </button>
                ))}
            </div>

            {loading ? (
                <div className="bg-white rounded-3xl p-10 text-center text-sm text-gray-400 border border-gray-200/80">
                    A carregar controlo de acessos…
                </div>
            ) : tab === 'MEMBERS' ? (
                <div className="space-y-3">
                    {members.map((m) => {
                        const name = [m.profile?.first_name, m.profile?.last_name].filter(Boolean).join(' ').trim() || 'Administrador';
                        const isSelf = m.user_id === user?.id;
                        const isSuper = m.tier === 'SUPER_ADMIN';
                        const presetMeta = ADMIN_PRESET_META[m.access_preset] ?? ADMIN_PRESET_META.CUSTOM;
                        const busy = busyId === m.user_id;

                        return (
                            <div
                                key={m.user_id}
                                className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                            >
                                <div className="flex items-start gap-3.5 min-w-0">
                                    <Avatar className="h-12 w-12 border border-gray-200 shrink-0">
                                        <AvatarImage src={m.profile?.avatar_url || ''} />
                                        <AvatarFallback className="bg-[#101b0d] text-[#10d772] text-sm font-black">
                                            {name.charAt(0).toUpperCase()}
                                        </AvatarFallback>
                                    </Avatar>
                                    <div className="min-w-0 space-y-1.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h3 className="font-black text-base text-[#101b0d] truncate">{name}</h3>
                                            {isSelf && (
                                                <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 text-[10px] font-extrabold uppercase">
                                                    Você
                                                </span>
                                            )}
                                            <span
                                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                                                    isSuper
                                                        ? 'bg-[#101b0d] text-[#10d772]'
                                                        : 'bg-[#10d772]/15 text-[#0a9e52]'
                                                }`}
                                            >
                                                {isSuper ? <ShieldCheck size={11} /> : <UserCheck size={11} />}
                                                {presetMeta.label}
                                            </span>
                                            {!m.is_active && (
                                                <span className="px-2.5 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-extrabold uppercase">
                                                    Suspenso
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-xs text-gray-500">
                                            {m.profile?.email || 'Sem e-mail'} · {m.profile?.phone || 'Sem telemóvel'}
                                        </p>

                                        {!isSuper && (
                                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                                                {m.permissions.map((perm) => {
                                                    const mod = ADMIN_MODULE_META[perm as AdminModulePermission];
                                                    return (
                                                        <span
                                                            key={perm}
                                                            className="px-2.5 py-0.5 rounded-full bg-[#f7f8f6] border border-gray-200/80 text-[10px] font-bold text-[#101b0d]"
                                                        >
                                                            {mod ? mod.label : perm}
                                                        </span>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {!isSelf && (
                                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            disabled={busy}
                                            onClick={() => openEditMemberModal(m)}
                                            className="rounded-full text-xs font-bold"
                                        >
                                            Editar Acessos
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            disabled={busy}
                                            onClick={() => void handleToggleActive(m)}
                                            className="rounded-full text-xs font-bold"
                                        >
                                            {m.is_active ? (
                                                <>
                                                    <PauseCircle size={13} className="mr-1" /> Suspender
                                                </>
                                            ) : (
                                                <>
                                                    <PlayCircle size={13} className="mr-1 text-[#0a9e52]" /> Activar
                                                </>
                                            )}
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            disabled={busy}
                                            aria-label={`Revogar acesso de ${name}`}
                                            onClick={() => setRevokeTarget(m)}
                                            className="rounded-full border-red-200 text-red-600 hover:bg-red-50 text-xs font-bold"
                                        >
                                            <Trash2 size={13} className="mr-1" /> Revogar
                                        </Button>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            ) : tab === 'INVITES' ? (
                invites.length === 0 ? (
                    <div className="bg-white rounded-3xl p-10 text-center border border-dashed border-gray-200 space-y-2">
                        <UserPlus size={28} className="mx-auto text-gray-300" />
                        <p className="font-extrabold text-sm text-[#101b0d]">Sem convites registados</p>
                        <p className="text-xs text-gray-500">
                            Pode convidar um novo gestor antes mesmo de ele criar conta na app.
                        </p>
                    </div>
                ) : (
                    <div className="space-y-3">
                        {invites.map((inv) => {
                            const meta = ADMIN_PRESET_META[inv.access_preset] ?? ADMIN_PRESET_META.CUSTOM;
                            return (
                                <div
                                    key={inv.id}
                                    className="bg-white rounded-3xl p-4 sm:p-5 border border-gray-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                >
                                    <div className="space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-extrabold text-sm text-[#101b0d]">
                                                {inv.full_name || inv.email || inv.phone}
                                            </span>
                                            <span className="px-2.5 py-0.5 rounded-full bg-[#101b0d] text-[#10d772] text-[10px] font-extrabold">
                                                {meta.shortLabel}
                                            </span>
                                            <span
                                                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                                                    inv.status === 'ACCEPTED'
                                                        ? 'bg-[#10d772]/15 text-[#0a9e52]'
                                                        : inv.status === 'REVOKED'
                                                          ? 'bg-red-100 text-red-700'
                                                          : 'bg-amber-100 text-amber-800'
                                                }`}
                                            >
                                                {inv.status === 'ACCEPTED' ? 'Aceite' : inv.status === 'REVOKED' ? 'Cancelado' : 'Pendente'}
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
                                            {inv.email && (
                                                <span className="inline-flex items-center gap-1">
                                                    <Mail size={12} /> {inv.email}
                                                </span>
                                            )}
                                            {inv.phone && (
                                                <span className="inline-flex items-center gap-1">
                                                    <Phone size={12} /> {inv.phone}
                                                </span>
                                            )}
                                            <span className="inline-flex items-center gap-1">
                                                <Clock size={12} /> Expira em {new Date(inv.expires_at).toLocaleDateString('pt-MZ')}
                                            </span>
                                        </div>
                                    </div>
                                    {inv.status === 'PENDING' && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={() => setRevokeInviteTarget(inv)}
                                            className="rounded-full border-red-200 text-red-600 hover:bg-red-50 text-xs font-bold self-start sm:self-center"
                                        >
                                            Cancelar Convite
                                        </Button>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )
            ) : (
                <div className="bg-white rounded-3xl border border-gray-200/80 shadow-sm divide-y divide-gray-100 overflow-hidden">
                    {auditLogs.length === 0 ? (
                        <div className="p-10 text-center text-sm text-gray-400">Sem registos de auditoria ainda.</div>
                    ) : (
                        auditLogs.map((log) => (
                            <div key={log.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                                <div className="min-w-0">
                                    <p className="font-extrabold text-[#101b0d]">
                                        {log.actorName} ·{' '}
                                        <span className="text-[#0a9e52]">
                                            {ACTION_LABEL[log.action] || log.action}
                                        </span>
                                        {log.targetName ? ` (${log.targetName})` : ''}
                                    </p>
                                    <p className="text-gray-500 mt-0.5 truncate text-[11px]">
                                        {log.details && typeof log.details === 'object'
                                            ? Object.entries(log.details as Record<string, unknown>)
                                                  .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
                                                  .map(([k, v]) =>
                                                      `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`
                                                  )
                                                  .join(' · ') || '—'
                                            : '—'}
                                    </p>
                                </div>
                                <span className="text-gray-400 shrink-0 tabular-nums">
                                    {new Date(log.created_at).toLocaleString('pt-MZ', {
                                        day: '2-digit',
                                        month: '2-digit',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                    })}
                                </span>
                            </div>
                        ))
                    )}
                </div>
            )}

            {/* Add / Edit Manager Modal */}
            {modalOpen && (
                <div role="dialog" aria-modal="true" aria-labelledby="admin-team-modal-title" className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center p-0 sm:p-4">
                    <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" onClick={() => !savingForm && setModalOpen(false)} />

                    <form
                        onSubmit={handleSaveMemberOrInvite}
                        className="relative w-full max-w-2xl max-h-[92dvh] bg-white rounded-t-[2rem] sm:rounded-[2rem] shadow-2xl overflow-hidden flex flex-col border border-gray-200"
                    >
                        <header className="shrink-0 bg-[#101b0d] text-white px-5 py-4 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                                <Users size={19} className="text-[#10d772]" />
                                <h2 id="admin-team-modal-title" className="text-base font-black">
                                    {editingMember ? 'Editar Tipo de Acesso' : 'Adicionar Gestor ao Painel Admin'}
                                </h2>
                            </div>
                            <button
                                type="button"
                                onClick={() => setModalOpen(false)}
                                disabled={savingForm}
                                aria-label="Fechar janela"
                                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
                            >
                                <X size={18} />
                            </button>
                        </header>

                        <div className="flex-1 overflow-y-auto p-5 space-y-5">
                            {!editingMember && (
                                <div className="space-y-3">
                                    <div className="flex gap-2 p-1 rounded-full bg-[#f7f8f6] border border-gray-200/80">
                                        <button
                                            type="button"
                                            onClick={() => setMode('EXISTING')}
                                            className={`flex-1 py-2 rounded-full text-xs font-extrabold transition-all ${
                                                mode === 'EXISTING' ? 'bg-[#101b0d] text-white' : 'text-gray-600'
                                            }`}
                                        >
                                            Utilizador com conta eLift
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setMode('INVITE')}
                                            className={`flex-1 py-2 rounded-full text-xs font-extrabold transition-all ${
                                                mode === 'INVITE' ? 'bg-[#101b0d] text-white' : 'text-gray-600'
                                            }`}
                                        >
                                            Convidar por E-mail / Nº
                                        </button>
                                    </div>

                                    {mode === 'EXISTING' ? (
                                        <div className="space-y-2.5">
                                            <div className="relative">
                                                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                                                <input
                                                    type="text"
                                                    value={searchQuery}
                                                    onChange={(e) => {
                                                        setSearchQuery(e.target.value);
                                                        setSelectedCandidate(null);
                                                    }}
                                                    placeholder="Pesquisar por e-mail, nome ou telemóvel (+258...)"
                                                    className="w-full h-11 pl-10 pr-4 rounded-2xl bg-[#f7f8f6] border border-gray-200 text-sm font-semibold outline-none focus:border-[#10d772]"
                                                />
                                            </div>

                                            {searching && <p className="text-xs text-gray-400 px-1">A procurar contas...</p>}

                                            {!searching && searchQuery.trim().length >= 3 && candidates.length === 0 && (
                                                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 flex items-center justify-between gap-2 text-xs text-amber-900">
                                                    <span>Nenhuma conta encontrada. Deseja criar um convite pré-autorizado?</span>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setMode('INVITE');
                                                            if (searchQuery.includes('@')) setInviteEmail(searchQuery.trim());
                                                            else setInvitePhone(searchQuery.trim());
                                                        }}
                                                        className="font-extrabold underline shrink-0"
                                                    >
                                                        Convidar →
                                                    </button>
                                                </div>
                                            )}

                                            {candidates.length > 0 && (
                                                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                                                    {candidates.map((c) => {
                                                        const active = selectedCandidate?.id === c.id;
                                                        const label = [c.first_name, c.last_name].filter(Boolean).join(' ').trim() || 'Utilizador';
                                                        return (
                                                            <button
                                                                key={c.id}
                                                                type="button"
                                                                onClick={() => setSelectedCandidate(c)}
                                                                className={`w-full p-3 rounded-2xl border text-left flex items-center justify-between gap-2 transition-all ${
                                                                    active
                                                                        ? 'bg-[#10d772]/15 border-[#10d772]'
                                                                        : 'bg-white border-gray-200 hover:border-[#10d772]/50'
                                                                }`}
                                                            >
                                                                <div className="min-w-0">
                                                                    <p className="font-extrabold text-xs text-[#101b0d] truncate">{label}</p>
                                                                    <p className="text-[11px] text-gray-500 truncate">
                                                                        {c.email || '—'} · {c.phone || '—'}
                                                                    </p>
                                                                </div>
                                                                {active && <Check size={16} className="text-[#0a9e52] shrink-0" />}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div className="sm:col-span-2">
                                                <label className="block text-xs font-bold text-[#101b0d] mb-1">Nome do Gestor</label>
                                                <input
                                                    type="text"
                                                    value={inviteFullName}
                                                    onChange={(e) => setInviteFullName(e.target.value)}
                                                    placeholder="Ex: Marta Sitoe"
                                                    className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3.5 text-sm font-semibold outline-none focus:border-[#10d772]"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-[#101b0d] mb-1">E-mail (Google / Email)</label>
                                                <input
                                                    type="email"
                                                    value={inviteEmail}
                                                    onChange={(e) => setInviteEmail(e.target.value)}
                                                    placeholder="gestor@elift.co.mz"
                                                    className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3.5 text-sm font-semibold outline-none focus:border-[#10d772]"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-[#101b0d] mb-1">Telemóvel (OTP Moçambique)</label>
                                                <input
                                                    type="tel"
                                                    value={invitePhone}
                                                    onChange={(e) => setInvitePhone(e.target.value)}
                                                    placeholder="+258 84 123 4567"
                                                    className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3.5 text-sm font-semibold outline-none focus:border-[#10d772]"
                                                />
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Step 2: Choose Access Preset */}
                            <div className="space-y-2.5">
                                <h3 className="text-xs font-extrabold uppercase tracking-wider text-gray-500">
                                    1. Escolher Tipo de Acesso
                                </h3>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    {(Object.keys(ADMIN_PRESET_META) as AdminAccessPreset[]).map((key) => {
                                        const meta = ADMIN_PRESET_META[key];
                                        const selected = preset === key;
                                        return (
                                            <button
                                                key={key}
                                                type="button"
                                                onClick={() => applyPreset(key)}
                                                className={`p-3.5 rounded-2xl border text-left transition-all ${
                                                    selected
                                                        ? key === 'FULL_ACCESS'
                                                            ? 'bg-[#101b0d] text-white border-[#101b0d]'
                                                            : 'bg-[#10d772]/15 border-[#10d772] text-[#101b0d]'
                                                        : 'bg-white border-gray-200 hover:border-[#10d772]/50'
                                                }`}
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="font-extrabold text-xs">{meta.label}</span>
                                                    {selected && <Check size={14} className="text-[#10d772] shrink-0" />}
                                                </div>
                                                <p className={`text-[11px] mt-1 leading-snug ${selected && key === 'FULL_ACCESS' ? 'text-gray-300' : 'text-gray-500'}`}>
                                                    {meta.description}
                                                </p>
                                            </button>
                                        );
                                    })}
                                </div>

                                {tier === 'SUPER_ADMIN' && (
                                    <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 flex items-start gap-2.5 text-xs text-amber-900">
                                        <ShieldAlert size={16} className="shrink-0 mt-0.5 text-amber-700" />
                                        <span>
                                            <strong>Atenção:</strong> Super Admins têm acesso total, incluindo finanças globais e gestão de outros gestores.
                                        </span>
                                    </div>
                                )}
                            </div>

                            {/* Step 3: Granular module permissions */}
                            {tier !== 'SUPER_ADMIN' && (
                                <div className="space-y-2.5">
                                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-gray-500">
                                        2. Módulos Permitidos ({permissions.length})
                                    </h3>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        {ALL_ADMIN_MODULES.map((mod) => {
                                            const info = ADMIN_MODULE_META[mod];
                                            const checked = permissions.includes(mod);
                                            return (
                                                <button
                                                    key={mod}
                                                    type="button"
                                                    onClick={() => toggleModulePermission(mod)}
                                                    className={`p-3 rounded-2xl border text-left flex items-start gap-2.5 transition-all ${
                                                        checked
                                                            ? 'bg-[#f7f8f6] border-[#10d772]'
                                                            : 'bg-white border-gray-200 opacity-75'
                                                    }`}
                                                >
                                                    <span
                                                        className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 mt-0.5 ${
                                                            checked ? 'bg-[#101b0d] text-[#10d772]' : 'border border-gray-300 bg-white'
                                                        }`}
                                                    >
                                                        {checked && <Check size={12} />}
                                                    </span>
                                                    <span className="min-w-0">
                                                        <span className="block text-xs font-extrabold text-[#101b0d]">{info.label}</span>
                                                        <span className="block text-[11px] text-gray-500 leading-snug">{info.description}</span>
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            <div>
                                <label className="block text-xs font-bold text-[#101b0d] mb-1">Nota interna (Opcional)</label>
                                <input
                                    type="text"
                                    value={notes}
                                    onChange={(e) => setNotes(e.target.value)}
                                    placeholder="Ex: Equipa de operações Maputo Centro"
                                    className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3.5 text-sm outline-none focus:border-[#10d772]"
                                />
                            </div>
                        </div>

                        <footer className="shrink-0 p-4 border-t border-gray-200/80 bg-[#f7f8f6] flex justify-end gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                disabled={savingForm}
                                onClick={() => setModalOpen(false)}
                                className="rounded-full h-11 px-5 font-bold"
                            >
                                Cancelar
                            </Button>
                            <Button
                                type="submit"
                                disabled={savingForm}
                                className="rounded-full h-11 px-6 bg-[#101b0d] hover:bg-black text-white font-extrabold"
                            >
                                {savingForm
                                    ? 'A guardar...'
                                    : editingMember
                                      ? 'Guardar Permissões'
                                      : mode === 'INVITE'
                                        ? 'Criar Convite'
                                        : 'Confirmar Gestor'}
                            </Button>
                        </footer>
                    </form>
                </div>
            )}

            <ConfirmDialog
                open={Boolean(revokeTarget)}
                title="Revogar acesso administrativo"
                description={`Tem a certeza que deseja remover o acesso de ${revokeTarget?.profile?.first_name || 'este gestor'} ao Painel Admin?`}
                confirmLabel="Revogar Acesso"
                tone="danger"
                loading={Boolean(revokeTarget && busyId === revokeTarget.user_id)}
                onConfirm={() => void handleConfirmRevoke()}
                onCancel={() => setRevokeTarget(null)}
            />

            <ConfirmDialog
                open={Boolean(revokeInviteTarget)}
                title="Cancelar convite Admin"
                description={`Cancelar o convite pendente para ${revokeInviteTarget?.email || revokeInviteTarget?.phone || 'este contacto'}?`}
                confirmLabel="Cancelar Convite"
                tone="danger"
                loading={Boolean(revokeInviteTarget && busyId === revokeInviteTarget.id)}
                onConfirm={() => void handleConfirmRevokeInvite()}
                onCancel={() => setRevokeInviteTarget(null)}
            />
        </div>
    );
}
