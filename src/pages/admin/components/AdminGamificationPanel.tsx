import { useCallback, useEffect, useState } from 'react';
import {
    Award,
    CheckCircle2,
    Flame,
    Medal,
    MessageCircle,
    PauseCircle,
    PlayCircle,
    Plus,
    RefreshCw,
    Save,
    Target,
    Trash2,
} from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { InlineFeedbackBanner } from '../../../components/ui/confirm-dialog';
import { buildWhatsAppSimpleUrl } from '../../../services/driver-onboarding-core';
import { ELIFT_SERVICES } from '../../../services/fleet-core';
import {
    type ChallengePeriodType,
    type ChallengeRewardType,
    type DriverGoalConfig,
    type GoalServiceType,
} from '../../../services/gamification-core';
import {
    GamificationService,
    type DriverChallengeClaimRecord,
    type DriverChallengeRecord,
    type MonthlyLeaderboardRow,
} from '../../../services/gamification.service';
import { sendNotificationPush } from '../../../services/push-subscription.service';

const SERVICE_KEYS: GoalServiceType[] = ['drive', 'bike', 'txopela', 'carga'];

interface AdminGamificationPanelProps {
    view: 'goals' | 'ranking';
}

export function AdminGamificationPanel({ view }: AdminGamificationPanelProps) {
    const [configs, setConfigs] = useState<Record<GoalServiceType, DriverGoalConfig> | null>(null);
    const [challenges, setChallenges] = useState<DriverChallengeRecord[]>([]);
    const [claims, setClaims] = useState<DriverChallengeClaimRecord[]>([]);
    const [leaderboard, setLeaderboard] = useState<MonthlyLeaderboardRow[]>([]);
    const [rankServiceFilter, setRankServiceFilter] = useState<string>('ALL');
    const [loading, setLoading] = useState(true);
    const [savingKey, setSavingKey] = useState<string | null>(null);
    const [showNewChallenge, setShowNewChallenge] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    // New challenge form
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [periodType, setPeriodType] = useState<ChallengePeriodType>('WEEKLY');
    const [targetTrips, setTargetTrips] = useState('15');
    const [serviceType, setServiceType] = useState<string>('');
    const [rewardType, setRewardType] = useState<ChallengeRewardType>('WALLET_BONUS');
    const [rewardValue, setRewardValue] = useState('100');
    const [rewardLabel, setRewardLabel] = useState('+100 MT na carteira');
    const [endsAt, setEndsAt] = useState('');

    const loadAll = useCallback(async () => {
        setLoading(true);
        try {
            const [cfgMap, chList, claimList, lb] = await Promise.all([
                GamificationService.listGoalConfigs(),
                GamificationService.listChallenges(false),
                GamificationService.listAllClaimsForAdmin(),
                GamificationService.getMonthlyLeaderboard(rankServiceFilter === 'ALL' ? null : rankServiceFilter),
            ]);
            setConfigs(cfgMap);
            setChallenges(chList);
            setClaims(claimList);
            setLeaderboard(lb);
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao carregar dados de gamificação.',
            });
        } finally {
            setLoading(false);
        }
    }, [rankServiceFilter]);

    useEffect(() => {
        void loadAll();
    }, [loadAll]);

    const updateConfigField = <K extends keyof DriverGoalConfig>(
        svc: GoalServiceType,
        field: K,
        value: DriverGoalConfig[K]
    ) => {
        setConfigs((prev) => {
            if (!prev) return prev;
            return {
                ...prev,
                [svc]: { ...prev[svc], [field]: value },
            };
        });
    };

    const handleSaveGoal = async (svc: GoalServiceType) => {
        if (!configs) return;
        setSavingKey(`goal-${svc}`);
        setFeedback(null);
        try {
            await GamificationService.updateGoalConfig(configs[svc]);
            setFeedback({
                type: 'ok',
                text: `Meta e escada -3% de ${ELIFT_SERVICES[svc].label} guardadas com sucesso!`,
            });
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao guardar configuração.',
            });
        } finally {
            setSavingKey(null);
        }
    };

    const handleCreateChallenge = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim() || !rewardLabel.trim()) return;
        setSavingKey('create-ch');
        setFeedback(null);
        try {
            await GamificationService.createChallenge({
                title,
                description,
                period_type: periodType,
                target_trips: Number(targetTrips) || 10,
                service_type: serviceType || null,
                reward_type: rewardType,
                reward_value: Number(rewardValue) || 0,
                reward_label: rewardLabel,
                ends_at: endsAt ? new Date(`${endsAt}T23:59:59`).toISOString() : null,
            });
            setTitle('');
            setDescription('');
            setEndsAt('');
            setShowNewChallenge(false);
            setFeedback({ type: 'ok', text: 'Missão criada e visível para os motoristas!' });
            await loadAll();
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao criar missão.',
            });
        } finally {
            setSavingKey(null);
        }
    };

    const handleFulfillClaim = async (claim: DriverChallengeClaimRecord) => {
        setSavingKey(`claim-${claim.id}`);
        setFeedback(null);
        try {
            const res = await GamificationService.fulfillClaim(claim.id);
            if (res.ok) {
                if (res.notification_id) {
                    void sendNotificationPush({ notificationId: res.notification_id, kind: 'PROMO' });
                }
                setFeedback({
                    type: 'ok',
                    text: `Prémio de ${claim.driver_name || 'Motorista'} marcado como entregue e notificado!`,
                });
                await loadAll();
            }
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao confirmar entrega.',
            });
        } finally {
            setSavingKey(null);
        }
    };

    if (view === 'ranking') {
        return (
            <div className="space-y-5">
                <InlineFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                        {[
                            { id: 'ALL', label: 'Geral' },
                            { id: 'drive', label: 'Lift Drive' },
                            { id: 'bike', label: 'Lift Bike' },
                            { id: 'txopela', label: 'Lift Txopela' },
                            { id: 'carga', label: 'Lift Carga' },
                        ].map((f) => (
                            <button
                                key={f.id}
                                type="button"
                                onClick={() => setRankServiceFilter(f.id)}
                                className={`px-3.5 py-2 rounded-full text-xs font-extrabold whitespace-nowrap transition-all ${
                                    rankServiceFilter === f.id
                                        ? 'bg-[#101b0d] text-white'
                                        : 'bg-white border border-gray-200/80 text-gray-600'
                                }`}
                            >
                                {f.label}
                            </button>
                        ))}
                    </div>

                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void loadAll()}
                        className="h-9 rounded-full border-gray-200 bg-white font-bold text-xs px-3.5"
                    >
                        <RefreshCw size={13} className={`mr-1.5 ${loading ? 'animate-spin' : ''}`} />
                        Actualizar
                    </Button>
                </div>

                {loading ? (
                    <div className="bg-white rounded-3xl p-10 text-center text-sm text-gray-400 border border-gray-200/80">
                        A calcular ranking mensal…
                    </div>
                ) : leaderboard.length === 0 ? (
                    <div className="bg-white rounded-3xl p-10 text-center border border-dashed border-gray-200 space-y-2">
                        <Medal size={30} className="mx-auto text-gray-300" />
                        <p className="font-extrabold text-sm text-[#101b0d]">
                            Sem motoristas aprovados nesta categoria ainda.
                        </p>
                    </div>
                ) : (
                    <div className="space-y-2.5">
                        {leaderboard.map((row) => {
                            const waUrl = buildWhatsAppSimpleUrl(
                                row.phone,
                                `Olá ${row.first_name}! Parabéns pelo ${row.rank_position}º lugar no Ranking Mensal eLift (${row.trips_count} viagens). Falamos para entregar o teu prémio!`
                            );
                            return (
                                <div
                                    key={row.driver_id}
                                    className="bg-white rounded-3xl p-4 border border-gray-200/80 shadow-sm flex items-center justify-between gap-3"
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <span
                                            className={`w-9 h-9 rounded-2xl font-black text-sm flex items-center justify-center shrink-0 ${
                                                row.rank_position <= 3
                                                    ? 'bg-[#101b0d] text-[#10d772]'
                                                    : 'bg-gray-100 text-gray-600'
                                            }`}
                                        >
                                            {row.rank_position}º
                                        </span>
                                        <div className="min-w-0">
                                            <p className="font-extrabold text-sm text-[#101b0d] truncate flex items-center gap-1.5">
                                                {row.first_name} {row.last_name}
                                                {row.is_founder_partner && (
                                                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#10d772]/15 text-[#0a9e52] text-[10px] font-black">
                                                        <Award size={10} /> #{row.founder_number}
                                                    </span>
                                                )}
                                            </p>
                                            <p className="text-xs text-gray-500">
                                                Lift {row.service_type} · {row.phone || 'Sem telemóvel'} · ★{' '}
                                                {row.rating !== null ? Number(row.rating).toFixed(1) : 'Novo'}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <span className="px-3 py-1 rounded-full bg-[#f7f8f6] text-[#101b0d] font-black text-xs tabular-nums">
                                            {row.trips_count} viagens
                                        </span>
                                        {waUrl && (
                                            <a
                                                href={waUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 h-9 px-3 rounded-full bg-[#10d772]/15 hover:bg-[#10d772]/25 text-[#0a9e52] text-xs font-extrabold"
                                            >
                                                <MessageCircle size={13} /> Premiar
                                            </a>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <InlineFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            {/* 1. Category Stepped -3% Goal Configs */}
            <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <div>
                        <h2 className="text-base font-black text-[#101b0d] flex items-center gap-1.5">
                            <Flame size={17} className="text-[#0a9e52]" /> Metas Diárias &amp; Escada -3% por Categoria
                        </h2>
                        <p className="text-xs text-gray-500">
                            “Ganhas mais quanto mais trabalhas” — edite as metas, passo de viagens e bónus justos por modalidade.
                        </p>
                    </div>
                </div>

                {loading || !configs ? (
                    <div className="bg-white rounded-3xl p-8 text-center text-sm text-gray-400 border border-gray-200/80">
                        A carregar configurações…
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {SERVICE_KEYS.map((svc) => {
                            const cfg = configs[svc];
                            return (
                                <div
                                    key={svc}
                                    className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm space-y-4"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="px-3 py-1 rounded-full bg-[#101b0d] text-[#10d772] text-xs font-black">
                                            {ELIFT_SERVICES[svc].label}
                                        </span>
                                        <label className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-600 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={cfg.is_active}
                                                onChange={(e) => updateConfigField(svc, 'is_active', e.target.checked)}
                                                className="accent-[#101b0d]"
                                            />
                                            Activa
                                        </label>
                                    </div>

                                    <div className="grid grid-cols-2 gap-3 text-xs">
                                        <div>
                                            <label className="font-bold text-gray-600 block mb-1">Meta 1 (viagens/dia)</label>
                                            <input
                                                type="number"
                                                min={1}
                                                value={cfg.daily_trip_target}
                                                onChange={(e) =>
                                                    updateConfigField(svc, 'daily_trip_target', Number(e.target.value))
                                                }
                                                className="w-full h-10 rounded-xl bg-[#f7f8f6] border border-gray-200 px-3 font-black"
                                            />
                                        </div>
                                        <div>
                                            <label className="font-bold text-gray-600 block mb-1">Passo (+viagens/degrau)</label>
                                            <input
                                                type="number"
                                                min={1}
                                                value={cfg.tier_step_trips}
                                                onChange={(e) =>
                                                    updateConfigField(svc, 'tier_step_trips', Number(e.target.value))
                                                }
                                                className="w-full h-10 rounded-xl bg-[#f7f8f6] border border-gray-200 px-3 font-black"
                                            />
                                        </div>
                                        <div>
                                            <label className="font-bold text-gray-600 block mb-1">Desconto por degrau (%)</label>
                                            <input
                                                type="number"
                                                min={0}
                                                max={10}
                                                value={cfg.tier_discount_pct}
                                                onChange={(e) =>
                                                    updateConfigField(svc, 'tier_discount_pct', Number(e.target.value))
                                                }
                                                className="w-full h-10 rounded-xl bg-[#f7f8f6] border border-gray-200 px-3 font-black"
                                            />
                                        </div>
                                        <div>
                                            <label className="font-bold text-gray-600 block mb-1">Bónus Meta 1 (MT)</label>
                                            <input
                                                type="number"
                                                min={0}
                                                value={cfg.daily_bonus_mzn}
                                                onChange={(e) =>
                                                    updateConfigField(svc, 'daily_bonus_mzn', Number(e.target.value))
                                                }
                                                className="w-full h-10 rounded-xl bg-[#f7f8f6] border border-gray-200 px-3 font-black"
                                            />
                                        </div>
                                        <div>
                                            <label className="font-bold text-gray-600 block mb-1">Sequência (dias/semana)</label>
                                            <input
                                                type="number"
                                                min={1}
                                                max={7}
                                                value={cfg.weekly_streak_days_target}
                                                onChange={(e) =>
                                                    updateConfigField(svc, 'weekly_streak_days_target', Number(e.target.value))
                                                }
                                                className="w-full h-10 rounded-xl bg-[#f7f8f6] border border-gray-200 px-3 font-black"
                                            />
                                        </div>
                                        <div>
                                            <label className="font-bold text-gray-600 block mb-1">Bónus Semanal (MT)</label>
                                            <input
                                                type="number"
                                                min={0}
                                                value={cfg.weekly_streak_bonus_mzn}
                                                onChange={(e) =>
                                                    updateConfigField(svc, 'weekly_streak_bonus_mzn', Number(e.target.value))
                                                }
                                                className="w-full h-10 rounded-xl bg-[#f7f8f6] border border-gray-200 px-3 font-black"
                                            />
                                        </div>
                                    </div>

                                    <div className="flex justify-end">
                                        <Button
                                            type="button"
                                            size="sm"
                                            disabled={savingKey === `goal-${svc}`}
                                            onClick={() => void handleSaveGoal(svc)}
                                            className="h-9 rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold text-xs px-4"
                                        >
                                            <Save size={13} className="mr-1.5 text-[#10d772]" />
                                            {savingKey === `goal-${svc}` ? 'A guardar…' : 'Guardar'}
                                        </Button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </section>

            {/* 2. Extra Missions (Hora de Ponta / Fim-de-Semana) */}
            <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-black text-[#101b0d] flex items-center gap-1.5">
                        <Target size={17} className="text-[#0a9e52]" /> Missões Extras (Hora de Ponta / Eventos)
                    </h2>
                    <Button
                        type="button"
                        size="sm"
                        onClick={() => setShowNewChallenge((v) => !v)}
                        className="h-9 rounded-full bg-[#101b0d] text-white font-extrabold text-xs px-3.5"
                    >
                        <Plus size={14} className="mr-1 text-[#10d772]" />
                        {showNewChallenge ? 'Fechar' : 'Nova Missão'}
                    </Button>
                </div>

                {showNewChallenge && (
                    <form
                        onSubmit={handleCreateChallenge}
                        className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm space-y-3.5"
                    >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                            <div>
                                <label className="font-bold text-[#101b0d] block mb-1">Título *</label>
                                <input
                                    type="text"
                                    required
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    placeholder="Ex: Missão Fim-de-Semana"
                                    className="w-full h-10 rounded-xl bg-[#f7f8f6] border border-gray-200 px-3 font-bold"
                                />
                            </div>
                            <div>
                                <label className="font-bold text-[#101b0d] block mb-1">Prémio visível *</label>
                                <input
                                    type="text"
                                    required
                                    value={rewardLabel}
                                    onChange={(e) => setRewardLabel(e.target.value)}
                                    placeholder="Ex: +100 MT na carteira"
                                    className="w-full h-10 rounded-xl bg-[#f7f8f6] border border-gray-200 px-3 font-bold"
                                />
                            </div>
                            <div>
                                <label className="font-bold text-[#101b0d] block mb-1">Período</label>
                                <select
                                    value={periodType}
                                    onChange={(e) => setPeriodType(e.target.value as ChallengePeriodType)}
                                    className="w-full h-10 rounded-xl bg-[#f7f8f6] border border-gray-200 px-3 font-bold"
                                >
                                    <option value="DAILY">Diário</option>
                                    <option value="WEEKLY">Semanal</option>
                                    <option value="EVENT">Evento Especial</option>
                                </select>
                            </div>
                            <div>
                                <label className="font-bold text-[#101b0d] block mb-1">Meta (viagens) *</label>
                                <input
                                    type="number"
                                    min={1}
                                    required
                                    value={targetTrips}
                                    onChange={(e) => setTargetTrips(e.target.value)}
                                    className="w-full h-10 rounded-xl bg-[#f7f8f6] border border-gray-200 px-3 font-black"
                                />
                            </div>
                            <div>
                                <label className="font-bold text-[#101b0d] block mb-1">Categoria</label>
                                <select
                                    value={serviceType}
                                    onChange={(e) => setServiceType(e.target.value)}
                                    className="w-full h-10 rounded-xl bg-[#f7f8f6] border border-gray-200 px-3 font-bold"
                                >
                                    <option value="">Todas as categorias</option>
                                    <option value="drive">Lift Drive</option>
                                    <option value="bike">Lift Bike</option>
                                    <option value="txopela">Lift Txopela</option>
                                    <option value="carga">Lift Carga</option>
                                </select>
                            </div>
                            <div>
                                <label className="font-bold text-[#101b0d] block mb-1">Tipo &amp; Valor (MT)</label>
                                <div className="flex gap-2">
                                    <select
                                        value={rewardType}
                                        onChange={(e) => setRewardType(e.target.value as ChallengeRewardType)}
                                        className="flex-1 h-10 rounded-xl bg-[#f7f8f6] border border-gray-200 px-2.5 font-bold"
                                    >
                                        <option value="WALLET_BONUS">Bónus MT</option>
                                        <option value="COMMISSION_DISCOUNT">Desc. Comissão</option>
                                        <option value="PRIZE">Prémio Físico</option>
                                    </select>
                                    <input
                                        type="number"
                                        min={0}
                                        value={rewardValue}
                                        onChange={(e) => setRewardValue(e.target.value)}
                                        className="w-24 h-10 rounded-xl bg-[#f7f8f6] border border-gray-200 px-2.5 font-black"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="font-bold text-[#101b0d] block mb-1">Descrição (opcional)</label>
                                <input
                                    type="text"
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                    placeholder="Ex: Válido entre sexta 17h e domingo 23h"
                                    className="w-full h-10 rounded-xl bg-[#f7f8f6] border border-gray-200 px-3"
                                />
                            </div>
                            <div>
                                <label className="font-bold text-[#101b0d] block mb-1">Termina em (opcional)</label>
                                <input
                                    type="date"
                                    value={endsAt}
                                    onChange={(e) => setEndsAt(e.target.value)}
                                    className="w-full h-10 rounded-xl bg-[#f7f8f6] border border-gray-200 px-3 font-bold"
                                />
                            </div>
                        </div>

                        <div className="flex justify-end">
                            <Button
                                type="submit"
                                disabled={savingKey === 'create-ch'}
                                className="h-10 rounded-full bg-[#101b0d] text-white font-extrabold text-xs px-5"
                            >
                                {savingKey === 'create-ch' ? 'A criar…' : 'Publicar Missão'}
                            </Button>
                        </div>
                    </form>
                )}

                {challenges.length === 0 ? (
                    <div className="bg-white rounded-3xl p-6 text-center text-xs text-gray-500 border border-dashed border-gray-200">
                        Nenhuma missão extra criada ainda. As metas diárias com escada -3% acima já estão activas automaticamente!
                    </div>
                ) : (
                    <div className="space-y-2.5">
                        {challenges.map((ch) => (
                            <div
                                key={ch.id}
                                className="bg-white rounded-3xl p-4 border border-gray-200/80 shadow-sm flex items-center justify-between gap-3"
                            >
                                <div className="min-w-0">
                                    <p className="font-extrabold text-sm text-[#101b0d] truncate">{ch.title}</p>
                                    <p className="text-xs text-gray-500">
                                        {ch.target_trips} viagens · {ch.reward_label} ·{' '}
                                        {ch.service_type ? `Lift ${ch.service_type}` : 'Todas categorias'}
                                    </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            void GamificationService.toggleChallengeActive(ch.id, !ch.is_active).then(loadAll)
                                        }
                                        className="w-9 h-9 rounded-full bg-[#f7f8f6] hover:bg-gray-200 flex items-center justify-center text-[#101b0d]"
                                        aria-label={ch.is_active ? 'Pausar missão' : 'Activar missão'}
                                    >
                                        {ch.is_active ? <PauseCircle size={16} /> : <PlayCircle size={16} className="text-[#0a9e52]" />}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            void GamificationService.deleteChallenge(ch.id).then(loadAll)
                                        }
                                        className="w-9 h-9 rounded-full bg-red-50 hover:bg-red-100 flex items-center justify-center text-red-600"
                                        aria-label="Eliminar missão"
                                    >
                                        <Trash2 size={15} />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            {/* 3. Claimed Driver Rewards Queue */}
            <section className="space-y-3">
                <h2 className="text-base font-black text-[#101b0d] flex items-center gap-1.5">
                    <CheckCircle2 size={17} className="text-[#0a9e52]" /> Prémios Reclamados ({claims.length})
                </h2>
                {claims.length === 0 ? (
                    <div className="bg-white rounded-3xl p-6 text-center text-xs text-gray-500 border border-dashed border-gray-200">
                        Quando motoristas baterem a meta e clicarem em “Reclamar”, os pedidos validados aparecerão aqui.
                    </div>
                ) : (
                    <div className="space-y-2.5">
                        {claims.map((c) => (
                            <div
                                key={c.id}
                                className="bg-white rounded-3xl p-4 border border-gray-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                                <div className="min-w-0">
                                    <p className="font-extrabold text-sm text-[#101b0d]">
                                        {c.driver_name} · <span className="text-[#0a9e52]">{c.reward_label}</span>
                                    </p>
                                    <p className="text-xs text-gray-500">
                                        {c.completed_trips} viagens reais · Período {c.period_key} ·{' '}
                                        {new Date(c.claimed_at).toLocaleString('pt-MZ')}
                                    </p>
                                </div>
                                {c.status === 'FULFILLED' ? (
                                    <span className="px-3 py-1 rounded-full bg-[#10d772]/15 text-[#0a9e52] text-xs font-extrabold self-start sm:self-auto">
                                        ✓ Entregue
                                    </span>
                                ) : (
                                    <Button
                                        type="button"
                                        size="sm"
                                        disabled={savingKey === `claim-${c.id}`}
                                        onClick={() => void handleFulfillClaim(c)}
                                        className="h-9 rounded-full bg-[#101b0d] text-white font-extrabold text-xs px-4 self-start sm:self-auto"
                                    >
                                        {savingKey === `claim-${c.id}` ? 'A confirmar…' : 'Marcar como Entregue'}
                                    </Button>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </section>
        </div>
    );
}
