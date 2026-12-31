import { Award, CheckCircle2, Flame, Star, TrendingUp, Trophy, Zap } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Progress } from '../../../components/ui/progress';
import {
    ELIFT_COMMISSION_MODE,
    ELIFT_COMMISSION_TIERS,
} from '../../../lib/elift-intelligence';
import { ELIFT_SERVICES, normalizeEliftServiceType } from '../../../services/fleet-core';
import {
    computeDriverLevel,
    computeSteppedDailyCommission,
    type DriverGoalConfig,
} from '../../../services/gamification-core';

interface GamificationWidgetProps {
    totalTrips: number;
    tripsToday?: number;
    earningsToday?: number;
    rating: number | null;
    acceptanceRate?: number | null;
    serviceType?: string | null;
    isFleetDriver?: boolean;
    isFounderPartner?: boolean;
    founderNumber?: number | null;
    goalConfig?: DriverGoalConfig | null;
    dailyBonusClaimed?: boolean;
    claimingDaily?: boolean;
    onClaimDailyBonus?: () => void;
}

export default function GamificationWidget({
    totalTrips = 0,
    tripsToday = 0,
    earningsToday = 0,
    rating = null,
    acceptanceRate = null,
    serviceType = 'drive',
    isFleetDriver = false,
    isFounderPartner = false,
    founderNumber = null,
    goalConfig = null,
    dailyBonusClaimed = false,
    claimingDaily = false,
    onClaimDailyBonus,
}: GamificationWidgetProps) {
    const levelInfo = computeDriverLevel(totalTrips);
    const serviceKey = normalizeEliftServiceType(serviceType);
    const serviceLabel = ELIFT_SERVICES[serviceKey].label;

    const commTier = ELIFT_COMMISSION_TIERS[ELIFT_COMMISSION_MODE];
    const baseRatePct = Math.round((isFleetDriver ? commTier.fleetRate : commTier.baseRate) * 100);
    const minFloorPct = Math.round(commTier.minRate * 100);

    const stepped = computeSteppedDailyCommission({
        tripsToday,
        baseRatePct,
        minFloorPct,
        serviceType: serviceKey,
        config: goalConfig,
    });

    const dailyTarget = goalConfig?.daily_trip_target ?? stepped.milestones[0]?.tripsRequired ?? 12;
    const dailyBonusMzn = goalConfig?.daily_bonus_mzn ?? 0;
    const goalProgressPct = Math.min(100, Math.round((tripsToday / Math.max(1, dailyTarget)) * 100));

    const badgeTone =
        levelInfo.level === 'Diamante' || levelInfo.level === 'Ouro'
            ? 'text-emerald-700 bg-[#10d772]/15 border-[#10d772]/40'
            : levelInfo.level === 'Prata'
              ? 'text-slate-700 bg-slate-100 border-slate-200'
              : 'text-amber-700 bg-amber-50 border-amber-200/70';

    const isHighPriority = rating !== null && rating >= 4.8 && totalTrips >= 5;

    return (
        <div className="space-y-4">
            {/* Stepped -3% Daily Goal Card ("Ganhas mais quanto mais trabalhas") */}
            <div className="bg-[#101b0d] text-white rounded-3xl p-4 sm:p-5 shadow-lg space-y-4 relative overflow-hidden">
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-[#10d772]">
                            <Flame size={12} /> Ganhas mais quanto mais trabalhas
                        </span>
                        <h3 className="font-black text-base sm:text-lg leading-tight mt-0.5">
                            Meta de Hoje · {serviceLabel}
                        </h3>
                        <p className="text-xs text-gray-300 mt-0.5">
                            {stepped.nextMilestoneTrips !== null
                                ? `Faltam ${stepped.tripsToNextMilestone} ${stepped.tripsToNextMilestone === 1 ? 'viagem' : 'viagens'} para a comissão baixar para ${stepped.nextRatePct}%`
                                : `Patamar máximo atingido hoje (${stepped.effectiveRatePct}% comissão)!`}
                        </p>
                    </div>
                    <div className="text-right shrink-0">
                        <span className="block text-[10px] uppercase font-bold text-gray-400">Comissão actual</span>
                        <span className="text-2xl font-black text-[#10d772] tabular-nums leading-none">
                            {stepped.effectiveRatePct}%
                        </span>
                    </div>
                </div>

                {/* Progress Bar toward Meta 1 */}
                <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-bold">
                        <span className="text-white tabular-nums">
                            {tripsToday} / {dailyTarget} {serviceKey === 'carga' ? 'fretes' : 'viagens'}
                        </span>
                        <span className="text-[#10d772] tabular-nums">{goalProgressPct}%</span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                            className="h-full rounded-full bg-[#10d772] transition-all duration-300"
                            style={{ width: `${goalProgressPct}%` }}
                        />
                    </div>
                </div>

                {/* 3 Stepped -3% Milestones */}
                <div className="grid grid-cols-3 gap-2">
                    {stepped.milestones.map((m) => (
                        <div
                            key={m.tier}
                            className={`rounded-2xl p-2.5 text-center border ${
                                m.reached
                                    ? 'bg-[#10d772]/20 border-[#10d772]/50 text-[#10d772]'
                                    : 'bg-white/5 border-white/10 text-gray-300'
                            }`}
                        >
                            <p className="text-[10px] font-extrabold uppercase tracking-wider">
                                {m.reached ? '✓ ' : ''}Meta {m.tier}
                            </p>
                            <p className="text-xs font-black text-white mt-0.5 tabular-nums">
                                {m.tripsRequired}+ {serviceKey === 'carga' ? 'fretes' : 'viagens'}
                            </p>
                            <p className="text-[11px] font-extrabold text-[#10d772] tabular-nums">
                                {m.ratePct}% comiss.
                            </p>
                        </div>
                    ))}
                </div>

                {/* Optional Daily Wallet Bonus Claim */}
                {dailyBonusMzn > 0 && (
                    <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                        <span className="text-xs text-gray-200 font-semibold">
                            Bónus Meta 1: <strong className="text-[#10d772]">+{dailyBonusMzn} MT</strong> na carteira
                        </span>
                        {dailyBonusClaimed ? (
                            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#10d772]/20 text-[#10d772] text-[11px] font-extrabold">
                                <CheckCircle2 size={12} /> Reclamado
                            </span>
                        ) : stepped.hitDailyGoal && onClaimDailyBonus ? (
                            <Button
                                type="button"
                                size="sm"
                                disabled={claimingDaily}
                                onClick={onClaimDailyBonus}
                                className="h-8 rounded-full bg-[#10d772] hover:bg-[#0ec367] text-[#101b0d] font-black text-xs px-3.5"
                            >
                                {claimingDaily ? 'A registar…' : `Reclamar +${dailyBonusMzn} MT`}
                            </Button>
                        ) : (
                            <span className="text-[11px] font-bold text-gray-400">
                                Ao bater {dailyTarget}
                            </span>
                        )}
                    </div>
                )}
            </div>

            {/* Level, Founder Partner & Performance Card */}
            <div className="bg-white rounded-3xl p-4 shadow-sm border border-gray-200/80 space-y-4">
                {isFounderPartner && (
                    <div className="rounded-2xl bg-[#10d772]/15 border border-[#10d772]/40 px-3.5 py-2 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-black text-[#101b0d]">
                            <Award size={15} className="text-[#0a9e52]" />
                            Parceiro Fundador eLift {founderNumber ? `#${founderNumber}` : ''}
                        </span>
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0a9e52]">
                            Taxa Piloto 13%
                        </span>
                    </div>
                )}

                <div className="flex justify-between items-start gap-3">
                    <div className="flex items-center gap-3">
                        <div className={`w-11 h-11 rounded-2xl border flex items-center justify-center ${badgeTone}`}>
                            <Trophy size={21} />
                        </div>
                        <div>
                            <div className="text-[10px] uppercase font-extrabold text-gray-400 tracking-wider">
                                Nível da Conta
                            </div>
                            <div className="font-black text-lg text-[#101b0d] leading-tight">
                                {levelInfo.level}
                            </div>
                        </div>
                    </div>

                    <div className="text-right">
                        <div className="flex items-center justify-end gap-1 text-[#101b0d] font-extrabold text-base">
                            {rating !== null ? rating.toFixed(2) : 'Novo'}
                            <Star fill={rating !== null ? '#eab308' : 'none'} className="text-amber-500" size={16} />
                        </div>
                        {isHighPriority && (
                            <div className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#0a9e52] bg-[#10d772]/15 px-2 py-0.5 rounded-full mt-1">
                                <Zap size={10} fill="currentColor" /> Prioridade Alta
                            </div>
                        )}
                    </div>
                </div>

                <div>
                    <div className="flex justify-between text-xs font-bold mb-1.5 text-gray-500">
                        <span>{totalTrips} {totalTrips === 1 ? 'viagem concluída' : 'viagens concluídas'}</span>
                        <span>{levelInfo.nextLevel ? `Próx.: ${levelInfo.nextLevel} (${levelInfo.target})` : 'Nível Máximo'}</span>
                    </div>
                    <Progress value={levelInfo.progressPct} className="h-2 bg-gray-100" />
                    <p className="text-[11px] text-gray-500 mt-1.5">{levelInfo.benefitHint}</p>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1">
                    <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/60 p-2.5 text-center">
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400">Hoje</p>
                        <p className="text-sm font-black text-[#101b0d] mt-0.5">
                            {tripsToday} {tripsToday === 1 ? 'corrida' : 'corridas'}
                        </p>
                    </div>
                    <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/60 p-2.5 text-center">
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400">Faturado</p>
                        <p className="text-sm font-black text-[#0a9e52] mt-0.5">
                            {earningsToday.toLocaleString('pt-MZ')} MT
                        </p>
                    </div>
                    <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/60 p-2.5 text-center">
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 flex items-center justify-center gap-0.5">
                            <TrendingUp size={10} /> Aceite
                        </p>
                        <p className="text-sm font-black text-[#101b0d] mt-0.5">
                            {acceptanceRate !== null ? `${acceptanceRate}%` : '—'}
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}
