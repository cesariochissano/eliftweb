import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    AlertTriangle,
    Award,
    CalendarDays,
    CheckCircle2,
    Flame,
    Info,
    Medal,
    Target,
    TrendingUp,
    Wallet,
} from 'lucide-react';
import { Button } from '../ui/button';
import { supabase } from '../../lib/supabase';
import { parseTripMoney } from '../../services/trip-request.validation';
import { ELIFT_SERVICES, normalizeEliftServiceType } from '../../services/fleet-core';
import {
    computeWeeklyStreakProgress,
    formatMaputoDateKey,
    type DriverGoalConfig,
} from '../../services/gamification-core';
import {
    GamificationService,
    type DriverChallengeClaimRecord,
    type DriverChallengeRecord,
    type MonthlyLeaderboardRow,
} from '../../services/gamification.service';
import { useAuthStore } from '../../stores/useAuthStore';
import { useDriverStore } from '../../stores/useDriverStore';
import GamificationWidget from '../../pages/driver/components/GamificationWidget';
import { ReferralCard } from '../gamification/ReferralCard';

interface CompletedTripRow {
    id: string;
    price: number | string | null;
    origin_address?: string | null;
    destination_address?: string | null;
    service_type?: string | null;
    created_at: string;
    completed_at?: string | null;
}

export function DriverEarningsPanel() {
    const userId = useAuthStore((s) => s.user?.id);
    const { metrics, accountInfo, fetchMetrics } = useDriverStore();
    const [loading, setLoading] = useState(true);
    const [walletBalance, setWalletBalance] = useState<number | null>(null);
    const [walletError, setWalletError] = useState(false);
    const [stats, setStats] = useState({ today: 0, week: 0, tripsToday: 0 });
    const [allCompletedTrips, setAllCompletedTrips] = useState<CompletedTripRow[]>([]);
    const [showPaymentNotice, setShowPaymentNotice] = useState(false);

    const [goalConfig, setGoalConfig] = useState<DriverGoalConfig | null>(null);
    const [challenges, setChallenges] = useState<DriverChallengeRecord[]>([]);
    const [claims, setClaims] = useState<DriverChallengeClaimRecord[]>([]);
    const [leaderboard, setLeaderboard] = useState<MonthlyLeaderboardRow[]>([]);
    const [claimingKey, setClaimingKey] = useState<string | null>(null);
    const [rewardFeedback, setRewardFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    const serviceKey = normalizeEliftServiceType(accountInfo.serviceType);
    const serviceLabel = ELIFT_SERVICES[serviceKey].label;

    const loadAll = useCallback(async () => {
        try {
            const {
                data: { user },
            } = await supabase.auth.getUser();
            if (!user) return;

            void fetchMetrics();

            const [walletResult, tripsResult, cfg, activeChallenges, myClaims, topRows] = await Promise.all([
                supabase.from('driver_wallets').select('balance').eq('driver_id', user.id).maybeSingle(),
                supabase
                    .from('trips')
                    .select('id, price, origin_address, destination_address, service_type, created_at, completed_at')
                    .eq('driver_id', user.id)
                    .eq('status', 'COMPLETED')
                    .order('created_at', { ascending: false }),
                GamificationService.getGoalConfigForService(serviceKey),
                GamificationService.listChallenges(true).catch(() => []),
                GamificationService.listMyClaims().catch(() => []),
                GamificationService.getMonthlyLeaderboard(serviceKey).catch(() => []),
            ]);

            if (walletResult.error) {
                setWalletError(true);
            } else {
                setWalletBalance(typeof walletResult.data?.balance === 'number' ? walletResult.data.balance : 0);
            }

            if (tripsResult.error) throw tripsResult.error;
            const trips = (tripsResult.data ?? []) as CompletedTripRow[];
            const todayKey = formatMaputoDateKey(new Date());
            const weekStart = new Date();
            weekStart.setDate(weekStart.getDate() - 6);
            weekStart.setHours(0, 0, 0, 0);

            let today = 0;
            let week = 0;
            let tripsToday = 0;
            for (const trip of trips) {
                const price = parseTripMoney(trip.price);
                const safePrice = Number.isFinite(price) && price > 0 ? price : 0;
                const date = new Date(trip.completed_at || trip.created_at);
                if (!Number.isNaN(date.getTime())) {
                    if (formatMaputoDateKey(date) === todayKey) {
                        today += safePrice;
                        tripsToday += 1;
                    }
                    if (date >= weekStart) week += safePrice;
                }
            }

            setStats({ today: Math.round(today), week: Math.round(week), tripsToday });
            setAllCompletedTrips(trips);
            setGoalConfig(cfg);
            setChallenges(
                activeChallenges.filter(
                    (c) => !c.service_type || normalizeEliftServiceType(c.service_type) === serviceKey
                )
            );
            setClaims(myClaims);
            setLeaderboard(topRows);
        } catch (error) {
            console.error('Falha ao carregar ganhos do motorista:', error);
        } finally {
            setLoading(false);
        }
    }, [fetchMetrics, serviceKey]);

    useEffect(() => {
        void loadAll();
    }, [loadAll]);

    const todayKey = useMemo(() => formatMaputoDateKey(new Date()), []);

    const weeklyStreak = useMemo(
        () =>
            computeWeeklyStreakProgress({
                completedTripDates: allCompletedTrips.map((t) => t.completed_at || t.created_at),
                dailyTarget: goalConfig?.daily_trip_target ?? 12,
                streakDaysTarget: goalConfig?.weekly_streak_days_target ?? 4,
            }),
        [allCompletedTrips, goalConfig]
    );

    const dailyBonusClaimed = useMemo(
        () => claims.some((c) => c.claim_kind === 'DAILY_GOAL' && c.period_key === todayKey),
        [claims, todayKey]
    );

    const weeklyStreakClaimed = useMemo(
        () => claims.some((c) => c.claim_kind === 'WEEKLY_STREAK' && c.period_key === weeklyStreak.weekKey),
        [claims, weeklyStreak.weekKey]
    );

    const handleClaimDaily = async () => {
        setClaimingKey('daily');
        setRewardFeedback(null);
        try {
            const res = await GamificationService.claimDailyGoalReward();
            if (res.claimed) {
                setRewardFeedback({
                    type: 'ok',
                    text: `Prémio reclamado: ${res.reward_label || 'Meta Diária'}! A equipa eLift será notificada.`,
                });
                await loadAll();
            } else {
                setRewardFeedback({
                    type: 'error',
                    text:
                        res.reason === 'already_claimed'
                            ? 'O bónus de hoje já foi reclamado.'
                            : 'Complete a meta de hoje antes de reclamar.',
                });
            }
        } catch (err) {
            setRewardFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao reclamar bónus diário.',
            });
        } finally {
            setClaimingKey(null);
        }
    };

    const handleClaimWeekly = async () => {
        setClaimingKey('weekly');
        setRewardFeedback(null);
        try {
            const res = await GamificationService.claimWeeklyStreakReward();
            if (res.claimed) {
                setRewardFeedback({
                    type: 'ok',
                    text: `Sequência semanal reclamada: ${res.reward_label || 'Bónus Semanal'}!`,
                });
                await loadAll();
            } else {
                setRewardFeedback({
                    type: 'error',
                    text:
                        res.reason === 'already_claimed'
                            ? 'O bónus desta semana já foi reclamado.'
                            : 'Complete os dias necessários na semana antes de reclamar.',
                });
            }
        } catch (err) {
            setRewardFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao reclamar bónus semanal.',
            });
        } finally {
            setClaimingKey(null);
        }
    };

    const handleClaimChallenge = async (challengeId: string) => {
        setClaimingKey(challengeId);
        setRewardFeedback(null);
        try {
            const res = await GamificationService.claimChallenge(challengeId);
            if (res.claimed) {
                setRewardFeedback({
                    type: 'ok',
                    text: `Missão concluída e prémio reclamado (${res.reward_label || 'Prémio'})!`,
                });
                await loadAll();
            } else {
                setRewardFeedback({
                    type: 'error',
                    text:
                        res.reason === 'already_claimed'
                            ? 'Esta missão já foi reclamada neste período.'
                            : 'Ainda faltam viagens para concluir esta missão.',
                });
            }
        } catch (err) {
            setRewardFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao reclamar missão.',
            });
        } finally {
            setClaimingKey(null);
        }
    };

    const isNegative = (walletBalance ?? 0) < 0;
    const recentTrips = allCompletedTrips.slice(0, 12);
    const myRank = leaderboard.find((r) => r.driver_id === userId) ?? null;
    const topThree = leaderboard.slice(0, 3);

    return (
        <div className="space-y-5">
            {/* Wallet Balance Card */}
            <section
                className={`rounded-3xl p-5 shadow-md border relative overflow-hidden ${
                    isNegative
                        ? 'bg-red-50 border-red-200 text-red-950'
                        : 'bg-[#101b0d] border-[#101b0d] text-white'
                }`}
            >
                <div className="absolute top-0 right-0 p-6 opacity-10">
                    <Wallet size={96} />
                </div>
                <div className="relative z-10">
                    <div className="flex items-center gap-2 mb-1.5">
                        <span
                            className={`font-extrabold text-[11px] uppercase tracking-wider ${
                                isNegative ? 'text-red-700' : 'text-gray-300'
                            }`}
                        >
                            Saldo da Carteira Motorista
                        </span>
                        <Info size={13} className={isNegative ? 'text-red-500' : 'text-gray-400'} />
                    </div>
                    <div className="text-3xl sm:text-4xl font-black mb-4 flex items-baseline gap-1.5">
                        {walletBalance === null
                            ? '—'
                            : walletBalance.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}
                        <span className="text-base font-bold opacity-70">MT</span>
                    </div>
                    {walletError && (
                        <p role="alert" className="mb-3 text-xs font-semibold text-amber-200">
                            Não foi possível consultar o saldo neste momento.
                        </p>
                    )}
                    {isNegative && (
                        <div className="bg-red-100 rounded-xl p-3 mb-4 flex items-start gap-2.5 text-red-900">
                            <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                            <p className="text-xs font-medium leading-relaxed">
                                Saldo negativo. A liquidação electrónica será activada com confirmação no servidor.
                            </p>
                        </div>
                    )}
                    <div className="flex gap-2.5">
                        <Button
                            className="flex-1 bg-[#10d772] text-[#101b0d] hover:bg-[#0ec266] font-extrabold border-0 rounded-2xl h-11"
                            onClick={() => setShowPaymentNotice(true)}
                        >
                            {isNegative ? 'Liquidar Saldo' : 'Adicionar Fundos'}
                        </Button>
                        <Button
                            variant="outline"
                            className={`flex-1 font-bold rounded-2xl h-11 ${
                                isNegative
                                    ? 'border-red-300 text-red-700'
                                    : 'border-white/25 text-white bg-white/5 hover:bg-white/10 hover:text-white'
                            }`}
                            disabled
                        >
                            Levantar
                        </Button>
                    </div>
                </div>
            </section>

            {/* Real Earnings Today & Week */}
            <section className="grid grid-cols-2 gap-3">
                <div className="bg-white p-4 rounded-3xl border border-gray-200/80 shadow-sm">
                    <div className="text-[11px] text-gray-400 font-extrabold uppercase tracking-wider">Ganho Hoje</div>
                    <div className="text-2xl font-black text-[#101b0d] mt-1">{stats.today.toLocaleString('pt-MZ')} MT</div>
                    <div className="text-xs text-[#0a9e52] font-bold mt-1 flex items-center gap-1">
                        <TrendingUp size={13} /> {stats.tripsToday} {stats.tripsToday === 1 ? 'viagem' : 'viagens'}
                    </div>
                </div>
                <div className="bg-white p-4 rounded-3xl border border-gray-200/80 shadow-sm">
                    <div className="text-[11px] text-gray-400 font-extrabold uppercase tracking-wider">Últimos 7 dias</div>
                    <div className="text-2xl font-black text-[#101b0d] mt-1">{stats.week.toLocaleString('pt-MZ')} MT</div>
                    <div className="text-xs text-gray-500 font-medium mt-1">
                        Total conta: {metrics.totalTrips} corridas
                    </div>
                </div>
            </section>

            {rewardFeedback && (
                <div
                    role="status"
                    className={`rounded-2xl px-4 py-3 text-xs font-bold border ${
                        rewardFeedback.type === 'ok'
                            ? 'bg-green-50 border-green-200 text-green-800'
                            : 'bg-red-50 border-red-200 text-red-700'
                    }`}
                >
                    {rewardFeedback.text}
                </div>
            )}

            {/* Stepped -3% Daily Goal + Founder Partner + Level Widget */}
            <GamificationWidget
                totalTrips={metrics.totalTrips}
                tripsToday={stats.tripsToday}
                earningsToday={stats.today}
                rating={metrics.rating}
                acceptanceRate={metrics.acceptanceRate}
                serviceType={serviceKey}
                isFleetDriver={Boolean(accountInfo.fleetId)}
                isFounderPartner={Boolean(accountInfo.isFounderPartner)}
                founderNumber={accountInfo.founderNumber ?? null}
                goalConfig={goalConfig}
                dailyBonusClaimed={dailyBonusClaimed}
                claimingDaily={claimingKey === 'daily'}
                onClaimDailyBonus={() => void handleClaimDaily()}
            />

            {/* Weekly Streak Card */}
            <section className="bg-white rounded-3xl p-4 sm:p-5 border border-gray-200/80 shadow-sm space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                            <CalendarDays size={19} />
                        </div>
                        <div>
                            <h3 className="font-extrabold text-sm text-[#101b0d]">Sequência Semanal</h3>
                            <p className="text-xs text-gray-500">
                                Bate a meta diária em {weeklyStreak.targetDays} dias da semana →{' '}
                                <strong className="text-[#0a9e52]">
                                    +{goalConfig?.weekly_streak_bonus_mzn ?? 200} MT
                                </strong>
                            </p>
                        </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[#101b0d] text-[#10d772] text-[11px] font-black tabular-nums shrink-0">
                        {weeklyStreak.daysHit}/{weeklyStreak.targetDays}
                    </span>
                </div>

                <div className="grid grid-cols-7 gap-1.5">
                    {weeklyStreak.days.map((day) => (
                        <div
                            key={day.dateKey}
                            className={`rounded-2xl py-2 px-1 text-center border ${
                                day.hitGoal
                                    ? 'bg-[#10d772]/20 border-[#10d772] text-[#0a9e52]'
                                    : day.isToday
                                      ? 'bg-[#101b0d] border-[#101b0d] text-white'
                                      : 'bg-[#f7f8f6] border-gray-200/70 text-gray-500'
                            }`}
                        >
                            <span className="block text-[10px] font-extrabold">{day.label}</span>
                            <span className="block text-xs font-black mt-0.5 tabular-nums">
                                {day.hitGoal ? '✓' : day.trips}
                            </span>
                        </div>
                    ))}
                </div>

                {weeklyStreak.isCompleted && (
                    <div className="flex justify-end">
                        {weeklyStreakClaimed ? (
                            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#10d772]/15 text-[#0a9e52] text-xs font-extrabold">
                                <CheckCircle2 size={13} /> Bónus semanal reclamado
                            </span>
                        ) : (
                            <Button
                                type="button"
                                size="sm"
                                disabled={claimingKey === 'weekly'}
                                onClick={() => void handleClaimWeekly()}
                                className="h-9 rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold text-xs px-4"
                            >
                                <Flame size={13} className="mr-1 text-[#10d772]" />
                                {claimingKey === 'weekly'
                                    ? 'A registar…'
                                    : `Reclamar +${goalConfig?.weekly_streak_bonus_mzn ?? 200} MT`}
                            </Button>
                        )}
                    </div>
                )}
            </section>

            {/* Extra Admin Challenges (when configured) */}
            {challenges.length > 0 && (
                <section className="space-y-2.5">
                    <h2 className="font-extrabold text-[#101b0d] text-sm px-1 flex items-center gap-1.5">
                        <Target size={16} className="text-[#0a9e52]" /> Missões Activas
                    </h2>
                    <div className="space-y-2.5">
                        {challenges.map((ch) => {
                            const windowTrips =
                                ch.period_type === 'DAILY'
                                    ? stats.tripsToday
                                    : ch.period_type === 'WEEKLY'
                                      ? weeklyStreak.days.reduce((sum, d) => sum + d.trips, 0)
                                      : allCompletedTrips.filter(
                                            (t) => new Date(t.completed_at || t.created_at) >= new Date(ch.starts_at)
                                        ).length;
                            const pct = Math.min(100, Math.round((windowTrips / Math.max(1, ch.target_trips)) * 100));
                            const alreadyClaimed = claims.some(
                                (c) => c.claim_kind === 'CHALLENGE' && c.challenge_id === ch.id
                            );
                            return (
                                <div
                                    key={ch.id}
                                    className="bg-white rounded-3xl p-4 border border-gray-200/80 shadow-sm space-y-2.5"
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <p className="font-extrabold text-sm text-[#101b0d]">{ch.title}</p>
                                            {ch.description && (
                                                <p className="text-xs text-gray-500 mt-0.5">{ch.description}</p>
                                            )}
                                        </div>
                                        <span className="px-2.5 py-0.5 rounded-full bg-[#10d772]/15 text-[#0a9e52] text-[10px] font-extrabold shrink-0">
                                            {ch.reward_label}
                                        </span>
                                    </div>
                                    <div className="space-y-1">
                                        <div className="flex justify-between text-xs font-bold text-gray-600">
                                            <span>
                                                {Math.min(windowTrips, ch.target_trips)} / {ch.target_trips} viagens
                                            </span>
                                            <span>{pct}%</span>
                                        </div>
                                        <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                                            <div
                                                className="h-full bg-[#10d772] rounded-full transition-all"
                                                style={{ width: `${pct}%` }}
                                            />
                                        </div>
                                    </div>
                                    {windowTrips >= ch.target_trips && (
                                        <div className="flex justify-end">
                                            {alreadyClaimed ? (
                                                <span className="text-[11px] font-extrabold text-[#0a9e52]">
                                                    ✓ Reclamada
                                                </span>
                                            ) : (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    disabled={claimingKey === ch.id}
                                                    onClick={() => void handleClaimChallenge(ch.id)}
                                                    className="h-8 rounded-full bg-[#101b0d] text-white font-extrabold text-xs px-3.5"
                                                >
                                                    {claimingKey === ch.id ? 'A registar…' : 'Reclamar Prémio'}
                                                </Button>
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </section>
            )}

            {/* Monthly Ranking Top 3 */}
            <section className="bg-white rounded-3xl p-4 sm:p-5 border border-gray-200/80 shadow-sm space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-2xl bg-[#101b0d] text-[#10d772] flex items-center justify-center shrink-0">
                            <Medal size={19} />
                        </div>
                        <div>
                            <h3 className="font-extrabold text-sm text-[#101b0d]">Ranking do Mês · {serviceLabel}</h3>
                            <p className="text-xs text-gray-500">
                                Top 3 motoristas com mais viagens concluídas recebem prémios mensais
                            </p>
                        </div>
                    </div>
                    {myRank && (
                        <span className="px-2.5 py-1 rounded-full bg-[#10d772]/15 text-[#0a9e52] text-[11px] font-black shrink-0">
                            #{myRank.rank_position}
                        </span>
                    )}
                </div>

                {topThree.length === 0 ? (
                    <p className="text-xs text-gray-500 bg-[#f7f8f6] rounded-2xl p-3">
                        Ranking em actualização com as viagens concluídas deste mês.
                    </p>
                ) : (
                    <div className="space-y-2">
                        {topThree.map((row) => {
                            const isMe = row.driver_id === userId;
                            const prize = goalConfig?.monthly_prizes[row.rank_position - 1];
                            return (
                                <div
                                    key={row.driver_id}
                                    className={`rounded-2xl p-3 border flex items-center justify-between gap-2 ${
                                        isMe
                                            ? 'bg-[#10d772]/10 border-[#10d772]/40'
                                            : 'bg-[#f7f8f6] border-gray-200/60'
                                    }`}
                                >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <span className="w-7 h-7 rounded-full bg-[#101b0d] text-[#10d772] text-xs font-black flex items-center justify-center shrink-0">
                                            {row.rank_position}º
                                        </span>
                                        <div className="min-w-0">
                                            <p className="text-xs font-extrabold text-[#101b0d] truncate flex items-center gap-1">
                                                {row.first_name} {row.last_name ? row.last_name.charAt(0) + '.' : ''}
                                                {isMe && <span className="text-[#0a9e52]">(Tu)</span>}
                                                {row.is_founder_partner && (
                                                    <Award size={12} className="text-[#0a9e52] shrink-0" />
                                                )}
                                            </p>
                                            {prize && (
                                                <p className="text-[10px] font-semibold text-gray-500 truncate">
                                                    Prémio: {prize}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                    <span className="text-xs font-black text-[#101b0d] tabular-nums shrink-0">
                                        {row.trips_count} {row.trips_count === 1 ? 'viagem' : 'viagens'}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                )}
            </section>

            {/* Referral Card */}
            <ReferralCard role="driver" />

            {/* Completed Trips History */}
            <section className="space-y-3">
                <h2 className="font-extrabold text-[#101b0d] text-base px-1">Viagens concluídas recentes</h2>
                {loading ? (
                    <div className="flex justify-center py-6">
                        <div className="animate-spin w-7 h-7 border-4 border-[#10d772] border-t-transparent rounded-full" />
                    </div>
                ) : recentTrips.length === 0 ? (
                    <div className="rounded-3xl bg-white border border-gray-200/80 p-6 text-center text-sm text-gray-500 font-medium">
                        Ainda não concluiu viagens nesta conta.
                    </div>
                ) : (
                    <div className="space-y-2.5">
                        {recentTrips.map((trip) => {
                            const amount = parseTripMoney(trip.price);
                            const safeAmount = Number.isFinite(amount) && amount > 0 ? amount : 0;
                            const routeTitle = trip.destination_address
                                ? trip.destination_address.split(',')[0]
                                : 'Viagem concluída';
                            return (
                                <article
                                    key={trip.id}
                                    className="flex items-center justify-between gap-3 rounded-2xl bg-white border border-gray-200/75 p-3.5 shadow-sm"
                                >
                                    <div className="min-w-0">
                                        <p className="font-bold text-sm text-[#101b0d] truncate">{routeTitle}</p>
                                        <p className="text-[11px] text-gray-500 truncate mt-0.5">
                                            {trip.origin_address ? `${trip.origin_address.split(',')[0]} · ` : ''}
                                            {new Date(trip.created_at).toLocaleString('pt-MZ')}
                                        </p>
                                    </div>
                                    <span className="font-black text-sm text-[#0a9e52] shrink-0">
                                        {safeAmount.toLocaleString('pt-MZ')} MT
                                    </span>
                                </article>
                            );
                        })}
                    </div>
                )}
            </section>

            {showPaymentNotice && (
                <div className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
                    <section
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="driver-payment-title"
                        className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-gray-200"
                    >
                        <div className="mb-3 flex items-center gap-3 text-amber-700">
                            <AlertTriangle aria-hidden="true" />
                            <h2 id="driver-payment-title" className="text-lg font-extrabold text-[#101b0d]">
                                Movimentos electrónicos em breve
                            </h2>
                        </div>
                        <p className="mb-5 text-sm leading-relaxed text-gray-600">
                            Carregamentos e levantamentos serão activados apenas após validação segura no servidor. As viagens actuais funcionam em Dinheiro directo.
                        </p>
                        <Button
                            className="w-full bg-[#101b0d] text-white rounded-2xl h-11 font-bold"
                            onClick={() => setShowPaymentNotice(false)}
                        >
                            Entendido
                        </Button>
                    </section>
                </div>
            )}
        </div>
    );
}
