import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Check,
    Copy,
    Flame,
    Medal,
    PauseCircle,
    PlayCircle,
    Plus,
    RefreshCw,
    Sparkles,
    Ticket,
    Trash2,
} from 'lucide-react';
import { Button } from '../../components/ui/button';
import { ConfirmDialog, InlineFeedbackBanner } from '../../components/ui/confirm-dialog';
import { AdminGamificationPanel } from './components/AdminGamificationPanel';
import {
    AdminPromotionsService,
    computePromoLifecycleState,
    generatePromoCode,
    normalizePromoCode,
    type PromoCodeRecord,
    type PromoDiscountType,
    type PromoLifecycleStatus,
} from '../../services/admin-promotions.service';

const STATUS_BADGE: Record<PromoLifecycleStatus, { label: string; className: string }> = {
    ACTIVE: { label: 'Activo', className: 'bg-[#10d772]/15 text-[#0a9e52]' },
    SCHEDULED: { label: 'Agendado', className: 'bg-blue-100 text-blue-700' },
    EXPIRED: { label: 'Expirado', className: 'bg-amber-100 text-amber-800' },
    EXHAUSTED: { label: 'Esgotado', className: 'bg-gray-200 text-gray-700' },
    PAUSED: { label: 'Pausado', className: 'bg-red-100 text-red-700' },
};

export default function AdminPromotions() {
    const [activeTab, setActiveTab] = useState<'promos' | 'goals' | 'ranking'>('promos');
    const [promos, setPromos] = useState<PromoCodeRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [actingId, setActingId] = useState<string | null>(null);
    const [showCreateForm, setShowCreateForm] = useState(false);
    const [filter, setFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
    const [copiedCode, setCopiedCode] = useState<string | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<PromoCodeRecord | null>(null);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    // Form state
    const [code, setCode] = useState(() => generatePromoCode('ELIFT'));
    const [description, setDescription] = useState('');
    const [discountType, setDiscountType] = useState<PromoDiscountType>('PERCENT');
    const [value, setValue] = useState('15');
    const [maxUsesGlobal, setMaxUsesGlobal] = useState('');
    const [maxUsesPerUser, setMaxUsesPerUser] = useState('1');
    const [expiresAt, setExpiresAt] = useState('');

    const loadPromotions = useCallback(async () => {
        setLoading(true);
        try {
            const list = await AdminPromotionsService.listPromotions();
            setPromos(list);
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao carregar promoções.',
            });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadPromotions();
    }, [loadPromotions]);

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitting(true);
        setFeedback(null);
        try {
            await AdminPromotionsService.createPromotion({
                code,
                description,
                type: discountType,
                value: Number(value),
                maxUsesGlobal: maxUsesGlobal.trim() ? Number(maxUsesGlobal) : null,
                maxUsesPerUser: maxUsesPerUser.trim() ? Number(maxUsesPerUser) : 1,
                expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:59`).toISOString() : null,
                isActive: true,
            });
            setFeedback({ type: 'ok', text: `Código ${normalizePromoCode(code)} criado e activado.` });
            setShowCreateForm(false);
            setCode(generatePromoCode('ELIFT'));
            setDescription('');
            setMaxUsesGlobal('');
            setExpiresAt('');
            await loadPromotions();
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Não foi possível criar o código.',
            });
        } finally {
            setSubmitting(false);
        }
    };

    const handleToggle = async (promo: PromoCodeRecord) => {
        setActingId(promo.id);
        setFeedback(null);
        try {
            await AdminPromotionsService.toggleActive(promo.id, !promo.is_active);
            setFeedback({
                type: 'ok',
                text: !promo.is_active ? `Código ${promo.code} reactivado.` : `Código ${promo.code} pausado.`,
            });
            await loadPromotions();
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao actualizar estado.',
            });
        } finally {
            setActingId(null);
        }
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget) return;
        setActingId(deleteTarget.id);
        setFeedback(null);
        try {
            await AdminPromotionsService.deletePromotion(deleteTarget.id);
            setFeedback({ type: 'ok', text: `Código ${deleteTarget.code} removido.` });
            setDeleteTarget(null);
            await loadPromotions();
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Não foi possível remover (código já usado pode precisar ser pausado).',
            });
        } finally {
            setActingId(null);
        }
    };

    const handleCopy = async (codeText: string) => {
        try {
            await navigator.clipboard.writeText(codeText);
            setCopiedCode(codeText);
            window.setTimeout(() => setCopiedCode((prev) => (prev === codeText ? null : prev)), 1500);
        } catch {
            // Clipboard unavailable
        }
    };

    const stats = useMemo(() => {
        let active = 0;
        let totalUses = 0;
        for (const p of promos) {
            totalUses += p.usageCount ?? 0;
            if (computePromoLifecycleState(p) === 'ACTIVE') active += 1;
        }
        return { total: promos.length, active, totalUses };
    }, [promos]);

    const filteredPromos = useMemo(() => {
        return promos.filter((p) => {
            const state = computePromoLifecycleState(p);
            if (filter === 'ACTIVE') return state === 'ACTIVE' || state === 'SCHEDULED';
            if (filter === 'INACTIVE') return state === 'PAUSED' || state === 'EXPIRED' || state === 'EXHAUSTED';
            return true;
        });
    }, [promos, filter]);

    return (
        <div className="space-y-6">
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl sm:text-3xl font-black text-[#101b0d] tracking-tight flex items-center gap-2">
                        <Ticket className="text-[#0a9e52]" size={24} /> Promoções, Metas &amp; Ranking
                    </h1>
                    <p className="text-sm text-gray-500 mt-0.5">
                        Códigos promocionais para passageiros, escada -3% por meta e ranking mensal de motoristas.
                    </p>
                </div>

                {activeTab === 'promos' && (
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void loadPromotions()}
                            className="h-10 rounded-full border-gray-200 bg-white font-bold px-3.5"
                        >
                            <RefreshCw size={14} className={loading ? 'animate-spin mr-1.5' : 'mr-1.5'} />
                            Actualizar
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            onClick={() => setShowCreateForm((v) => !v)}
                            className="h-10 rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold text-xs px-4"
                        >
                            <Plus size={15} className="mr-1 text-[#10d772]" />
                            {showCreateForm ? 'Fechar formulário' : 'Novo código'}
                        </Button>
                    </div>
                )}
            </header>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                {(
                    [
                        { id: 'promos', label: 'Códigos Promocionais', icon: Ticket },
                        { id: 'goals', label: 'Metas & Escada -3%', icon: Flame },
                        { id: 'ranking', label: 'Ranking do Mês', icon: Medal },
                    ] as const
                ).map((tab) => {
                    const Icon = tab.icon;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveTab(tab.id)}
                            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-extrabold whitespace-nowrap transition-all ${
                                activeTab === tab.id
                                    ? 'bg-[#101b0d] text-white shadow-sm'
                                    : 'bg-white border border-gray-200/80 text-gray-600'
                            }`}
                        >
                            <Icon size={13} className={activeTab === tab.id ? 'text-[#10d772]' : ''} />
                            {tab.label}
                        </button>
                    );
                })}
            </div>

            {activeTab !== 'promos' ? (
                <AdminGamificationPanel view={activeTab} />
            ) : (
                <>

            <InlineFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            {/* KPI Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-[#101b0d] text-white p-5 rounded-3xl shadow-lg">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400">Campanhas Activas</div>
                    <div className="text-3xl font-black text-[#10d772] mt-1 tabular-nums">{stats.active}</div>
                    <p className="text-xs text-gray-300 mt-1">De {stats.total} códigos configurados</p>
                </div>
                <div className="bg-white p-5 rounded-3xl border border-gray-200/80 shadow-sm">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-gray-500">Utilizações Registadas</div>
                    <div className="text-3xl font-black text-[#101b0d] mt-1 tabular-nums">{stats.totalUses}</div>
                    <p className="text-xs text-gray-500 mt-1">Registos confirmados em user_promo_usage</p>
                </div>
                <div className="bg-white p-5 rounded-3xl border border-gray-200/80 shadow-sm">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-gray-500">Fluxo Automático</div>
                    <p className="text-sm font-extrabold text-[#101b0d] mt-1.5">Aplicação instantânea na corrida</p>
                    <p className="text-xs text-gray-500 mt-1">O passageiro valida em Conta → Código Promocional.</p>
                </div>
            </div>

            {showCreateForm && (
                <form onSubmit={handleCreate} className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm space-y-4">
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="text-base font-extrabold text-[#101b0d]">Criar Código Promocional</h2>
                        <button
                            type="button"
                            onClick={() => setCode(generatePromoCode('ELIFT'))}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#10d772]/15 text-[#0a9e52] text-xs font-extrabold hover:bg-[#10d772]/25"
                        >
                            <Sparkles size={13} /> Gerar automático
                        </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                        <div>
                            <label className="block text-xs font-bold text-[#101b0d] mb-1">Código *</label>
                            <input
                                type="text"
                                required
                                value={code}
                                onChange={(e) => setCode(normalizePromoCode(e.target.value))}
                                placeholder="Ex: MAPUTO20"
                                className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3.5 text-sm font-black uppercase tracking-wider outline-none focus:border-[#10d772]"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-[#101b0d] mb-1">Tipo de Desconto</label>
                            <select
                                value={discountType}
                                onChange={(e) => setDiscountType(e.target.value as PromoDiscountType)}
                                className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3.5 text-sm font-bold outline-none focus:border-[#10d772]"
                            >
                                <option value="PERCENT">Percentagem (%)</option>
                                <option value="FIXED_AMOUNT">Valor Fixo (MT)</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-[#101b0d] mb-1">
                                {discountType === 'PERCENT' ? 'Desconto (%) *' : 'Desconto (MT) *'}
                            </label>
                            <input
                                type="number"
                                min={1}
                                max={discountType === 'PERCENT' ? 100 : undefined}
                                step="any"
                                required
                                value={value}
                                onChange={(e) => setValue(e.target.value)}
                                className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3.5 text-sm font-bold outline-none focus:border-[#10d772]"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-[#101b0d] mb-1">Limite por Utilizador</label>
                            <input
                                type="number"
                                min={1}
                                value={maxUsesPerUser}
                                onChange={(e) => setMaxUsesPerUser(e.target.value)}
                                className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3.5 text-sm font-bold outline-none focus:border-[#10d772]"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-[#101b0d] mb-1">Limite Global (Opcional)</label>
                            <input
                                type="number"
                                min={1}
                                value={maxUsesGlobal}
                                onChange={(e) => setMaxUsesGlobal(e.target.value)}
                                placeholder="Ilimitado"
                                className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3.5 text-sm font-bold outline-none focus:border-[#10d772]"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-[#101b0d] mb-1">Válido Até (Opcional)</label>
                            <input
                                type="date"
                                value={expiresAt}
                                onChange={(e) => setExpiresAt(e.target.value)}
                                className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3.5 text-sm font-bold outline-none focus:border-[#10d772]"
                            />
                        </div>
                        <div className="sm:col-span-2 lg:col-span-3">
                            <label className="block text-xs font-bold text-[#101b0d] mb-1">Descrição Interna / Campanha</label>
                            <input
                                type="text"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder="Ex: Campanha de lançamento em Maputo e Matola"
                                className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3.5 text-sm outline-none focus:border-[#10d772]"
                            />
                        </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                        <Button type="button" variant="outline" onClick={() => setShowCreateForm(false)} className="h-11 rounded-full px-5 font-bold">
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={submitting} className="h-11 rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold px-6">
                            {submitting ? 'A guardar...' : 'Criar Código'}
                        </Button>
                    </div>
                </form>
            )}

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                {(
                    [
                        { id: 'ALL', label: `Todos (${promos.length})` },
                        { id: 'ACTIVE', label: 'Activos / Agendados' },
                        { id: 'INACTIVE', label: 'Pausados / Expirados' },
                    ] as const
                ).map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        onClick={() => setFilter(tab.id)}
                        className={`px-4 py-2 rounded-full text-xs font-extrabold whitespace-nowrap transition-all ${
                            filter === tab.id ? 'bg-[#101b0d] text-white' : 'bg-white border border-gray-200/80 text-gray-600'
                        }`}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            <div className="bg-white rounded-3xl border border-gray-200/80 shadow-sm overflow-hidden">
                {loading ? (
                    <div className="p-10 text-center text-sm font-semibold text-gray-400">A carregar promoções…</div>
                ) : filteredPromos.length === 0 ? (
                    <div className="p-12 text-center space-y-2">
                        <Ticket size={32} className="mx-auto text-gray-300" />
                        <p className="font-extrabold text-[#101b0d]">Nenhum código encontrado</p>
                        <p className="text-xs text-gray-500">Crie o primeiro código promocional clicando em &ldquo;Novo código&rdquo;.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="bg-[#f7f8f6] border-b border-gray-100 text-[10px] font-extrabold text-gray-500 uppercase tracking-wider">
                                <tr>
                                    <th className="p-4">Código</th>
                                    <th className="p-4">Benefício</th>
                                    <th className="p-4">Usos</th>
                                    <th className="p-4">Validade</th>
                                    <th className="p-4">Estado</th>
                                    <th className="p-4 text-right">Acções</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {filteredPromos.map((p) => {
                                    const state = computePromoLifecycleState(p);
                                    const meta = STATUS_BADGE[state];
                                    const busy = actingId === p.id;
                                    return (
                                        <tr key={p.id} className="hover:bg-[#f7f8f6]/60">
                                            <td className="p-4">
                                                <div className="flex items-center gap-2">
                                                    <span className="font-mono font-black text-sm text-[#101b0d] bg-[#f7f8f6] border border-gray-200 px-2.5 py-1 rounded-xl">
                                                        {p.code}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => void handleCopy(p.code)}
                                                        aria-label={`Copiar ${p.code}`}
                                                        className="p-1.5 rounded-full text-gray-400 hover:text-[#101b0d] hover:bg-gray-100"
                                                    >
                                                        {copiedCode === p.code ? <Check size={14} className="text-[#0a9e52]" /> : <Copy size={14} />}
                                                    </button>
                                                </div>
                                                {p.description && (
                                                    <p className="text-[11px] text-gray-500 mt-1">{p.description}</p>
                                                )}
                                            </td>
                                            <td className="p-4 font-black text-[#101b0d] tabular-nums">
                                                {p.type === 'PERCENT' ? `-${p.value}%` : `-${p.value} MT`}
                                            </td>
                                            <td className="p-4 text-xs font-bold text-gray-600 tabular-nums">
                                                {p.usageCount ?? 0}
                                                {p.max_uses_global ? ` / ${p.max_uses_global}` : ' / ∞'}
                                                <span className="block text-[10px] font-medium text-gray-400">
                                                    Máx. {p.max_uses_per_user ?? 1}/pessoa
                                                </span>
                                            </td>
                                            <td className="p-4 text-xs text-gray-500">
                                                {p.expires_at ? new Date(p.expires_at).toLocaleDateString('pt-MZ') : 'Sem expiração'}
                                            </td>
                                            <td className="p-4">
                                                <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase ${meta.className}`}>
                                                    {meta.label}
                                                </span>
                                            </td>
                                            <td className="p-4 text-right">
                                                <div className="inline-flex items-center gap-1.5">
                                                    <button
                                                        type="button"
                                                        disabled={busy}
                                                        onClick={() => void handleToggle(p)}
                                                        title={p.is_active ? 'Pausar código' : 'Reactivar código'}
                                                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-gray-200 text-xs font-bold text-[#101b0d] hover:bg-gray-100 disabled:opacity-50"
                                                    >
                                                        {p.is_active ? (
                                                            <>
                                                                <PauseCircle size={13} /> Pausar
                                                            </>
                                                        ) : (
                                                            <>
                                                                <PlayCircle size={13} className="text-[#0a9e52]" /> Activar
                                                            </>
                                                        )}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={busy}
                                                        onClick={() => setDeleteTarget(p)}
                                                        aria-label={`Eliminar ${p.code}`}
                                                        className="p-2 rounded-full border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            <ConfirmDialog
                open={Boolean(deleteTarget)}
                title="Eliminar código promocional"
                description={
                    deleteTarget
                        ? `Tem a certeza que deseja eliminar ${deleteTarget.code}? Se já tiver utilizações registadas em viagens, considere apenas pausar o código.`
                        : ''
                }
                confirmLabel="Eliminar"
                tone="danger"
                loading={Boolean(deleteTarget && actingId === deleteTarget.id)}
                onConfirm={() => void handleConfirmDelete()}
                onCancel={() => setDeleteTarget(null)}
            />
                </>
            )}
        </div>
    );
}
