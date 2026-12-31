export type GoalServiceType = 'drive' | 'bike' | 'txopela' | 'carga';
export type ChallengePeriodType = 'DAILY' | 'WEEKLY' | 'EVENT';
export type ChallengeRewardType = 'COMMISSION_DISCOUNT' | 'WALLET_BONUS' | 'BADGE' | 'PRIZE';

export interface DriverGoalConfig {
    service_type: GoalServiceType;
    daily_trip_target: number;
    tier_step_trips: number;
    tier_discount_pct: number;
    max_discount_tiers: number;
    min_commission_pct: number;
    daily_bonus_mzn: number;
    weekly_streak_days_target: number;
    weekly_streak_bonus_mzn: number;
    monthly_prizes: string[];
    is_active: boolean;
}

export const DEFAULT_DRIVER_GOAL_CONFIGS: Record<GoalServiceType, DriverGoalConfig> = {
    drive: {
        service_type: 'drive',
        daily_trip_target: 12,
        tier_step_trips: 4,
        tier_discount_pct: 3,
        max_discount_tiers: 3,
        min_commission_pct: 4,
        daily_bonus_mzn: 50,
        weekly_streak_days_target: 4,
        weekly_streak_bonus_mzn: 200,
        monthly_prizes: ['Vale Combustível / Revisão', 'Pacote Dados + Lavagens', 'Crédito de Comissão'],
        is_active: true,
    },
    bike: {
        service_type: 'bike',
        daily_trip_target: 14,
        tier_step_trips: 4,
        tier_discount_pct: 3,
        max_discount_tiers: 3,
        min_commission_pct: 4,
        daily_bonus_mzn: 40,
        weekly_streak_days_target: 4,
        weekly_streak_bonus_mzn: 150,
        monthly_prizes: ['Vale Combustível / Revisão', 'Pacote Dados + Lavagens', 'Crédito de Comissão'],
        is_active: true,
    },
    txopela: {
        service_type: 'txopela',
        daily_trip_target: 10,
        tier_step_trips: 4,
        tier_discount_pct: 3,
        max_discount_tiers: 3,
        min_commission_pct: 4,
        daily_bonus_mzn: 40,
        weekly_streak_days_target: 4,
        weekly_streak_bonus_mzn: 150,
        monthly_prizes: ['Vale Combustível / Revisão', 'Pacote Dados + Lavagens', 'Crédito de Comissão'],
        is_active: true,
    },
    carga: {
        service_type: 'carga',
        daily_trip_target: 10,
        tier_step_trips: 3,
        tier_discount_pct: 3,
        max_discount_tiers: 3,
        min_commission_pct: 4,
        daily_bonus_mzn: 150,
        weekly_streak_days_target: 4,
        weekly_streak_bonus_mzn: 400,
        monthly_prizes: ['Vale Combustível / Revisão', 'Pacote Dados + Lavagens', 'Crédito de Comissão'],
        is_active: true,
    },
};

export function normalizeGoalServiceType(raw?: string | null): GoalServiceType {
    const clean = (raw ?? '').trim().toLowerCase();
    if (clean === 'bike' || clean === 'moto') return 'bike';
    if (clean === 'txopela' || clean === 'tuktuk') return 'txopela';
    if (clean === 'carga' || clean === 'truck' || clean === 'van') return 'carga';
    return 'drive';
}

export interface SteppedCommissionResult {
    tierReached: number;
    maxTiers: number;
    discountPct: number;
    effectiveRatePct: number;
    baseRatePct: number;
    minFloorPct: number;
    nextMilestoneTrips: number | null;
    tripsToNextMilestone: number;
    nextRatePct: number | null;
    hitDailyGoal: boolean;
    milestones: Array<{
        tier: number;
        tripsRequired: number;
        ratePct: number;
        reached: boolean;
    }>;
}

/**
 * Computes the stepped -3% commission discount ladder after a driver hits their daily category goal:
 * - While tripsToday < daily_trip_target: base rate applies (e.g. 13% pilot / 15% official).
 * - At tripsToday >= daily_trip_target (Meta 1): -3% (tier 1) applies to subsequent trips.
 * - Every +tier_step_trips above Meta 1 unlocks another -3% tier up to max_discount_tiers,
 *   clamped to the sustainable platform floor (4% pilot / 6% official).
 */
export function computeSteppedDailyCommission(params: {
    tripsToday: number;
    baseRatePct: number;
    minFloorPct: number;
    config?: Partial<DriverGoalConfig> | null;
    serviceType?: string | null;
}): SteppedCommissionResult {
    const serviceKey = normalizeGoalServiceType(params.serviceType ?? params.config?.service_type);
    const defaults = DEFAULT_DRIVER_GOAL_CONFIGS[serviceKey];
    const target = Math.max(1, Number(params.config?.daily_trip_target ?? defaults.daily_trip_target));
    const step = Math.max(1, Number(params.config?.tier_step_trips ?? defaults.tier_step_trips));
    const stepDiscount = Math.max(0, Number(params.config?.tier_discount_pct ?? defaults.tier_discount_pct));
    const maxTiers = Math.max(0, Number(params.config?.max_discount_tiers ?? defaults.max_discount_tiers));
    const configActive = params.config?.is_active ?? true;

    const trips = Math.max(0, Math.floor(Number.isFinite(params.tripsToday) ? params.tripsToday : 0));
    const baseRatePct = Math.max(0, params.baseRatePct);
    const minFloorPct = Math.max(0, Math.min(baseRatePct, params.minFloorPct));

    const hitDailyGoal = configActive && trips >= target;
    let tierReached = 0;
    if (hitDailyGoal && maxTiers > 0) {
        tierReached = Math.min(maxTiers, 1 + Math.floor((trips - target) / step));
    }

    const rawRate = baseRatePct - tierReached * stepDiscount;
    const effectiveRatePct = Math.max(minFloorPct, Math.round(rawRate));
    const discountPct = Math.max(0, baseRatePct - effectiveRatePct);

    const milestones: SteppedCommissionResult['milestones'] = [];
    for (let t = 1; t <= maxTiers; t += 1) {
        const reqTrips = target + (t - 1) * step;
        const ratePct = Math.max(minFloorPct, Math.round(baseRatePct - t * stepDiscount));
        milestones.push({
            tier: t,
            tripsRequired: reqTrips,
            ratePct,
            reached: configActive && trips >= reqTrips,
        });
    }

    const nextMilestone = milestones.find((m) => !m.reached) ?? null;

    return {
        tierReached,
        maxTiers,
        discountPct,
        effectiveRatePct,
        baseRatePct,
        minFloorPct,
        nextMilestoneTrips: nextMilestone ? nextMilestone.tripsRequired : null,
        tripsToNextMilestone: nextMilestone ? Math.max(0, nextMilestone.tripsRequired - trips) : 0,
        nextRatePct: nextMilestone ? nextMilestone.ratePct : null,
        hitDailyGoal,
        milestones,
    };
}

export interface DriverLevelInfo {
    level: 'Bronze' | 'Prata' | 'Ouro' | 'Diamante';
    nextLevel: 'Prata' | 'Ouro' | 'Diamante' | null;
    target: number;
    progressPct: number;
    benefitHint: string;
}

export function computeDriverLevel(totalTrips: number): DriverLevelInfo {
    const trips = Math.max(0, Math.floor(totalTrips || 0));
    if (trips >= 500) {
        return {
            level: 'Diamante',
            nextLevel: null,
            target: 500,
            progressPct: 100,
            benefitHint: 'Nível máximo · prioridade topo e elegibilidade máxima nos prémios mensais',
        };
    }
    if (trips >= 150) {
        return {
            level: 'Ouro',
            nextLevel: 'Diamante',
            target: 500,
            progressPct: Math.min(100, Math.round(((trips - 150) / 350) * 100)),
            benefitHint: 'Destaque Ouro · prioridade em ofertas e parcerias locais',
        };
    }
    if (trips >= 50) {
        return {
            level: 'Prata',
            nextLevel: 'Ouro',
            target: 150,
            progressPct: Math.min(100, Math.round(((trips - 50) / 100) * 100)),
            benefitHint: 'Nível Prata · desbloqueia elegibilidade reforçada no Ranking Mensal',
        };
    }
    return {
        level: 'Bronze',
        nextLevel: 'Prata',
        target: 50,
        progressPct: Math.min(100, Math.round((trips / 50) * 100)),
        benefitHint: 'Complete 50 viagens para subir a Prata',
    };
}

export interface WeeklyStreakDay {
    dateKey: string;
    label: string;
    trips: number;
    hitGoal: boolean;
    isToday: boolean;
}

export interface WeeklyStreakProgress {
    days: WeeklyStreakDay[];
    daysHit: number;
    targetDays: number;
    isCompleted: boolean;
    weekKey: string;
}

const WEEKDAY_SHORT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

export function formatMaputoDateKey(date: Date): string {
    const maputoMs = date.getTime() + 2 * 60 * 60 * 1000;
    const d = new Date(maputoMs);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

export function getMaputoWeekBounds(now: Date = new Date()): { mondayKey: string; dayKeys: string[]; todayKey: string } {
    const maputoMs = now.getTime() + 2 * 60 * 60 * 1000;
    const d = new Date(maputoMs);
    const dow = (d.getUTCDay() + 6) % 7; // Monday = 0, Sunday = 6
    const mondayUtc = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow);
    const dayKeys: string[] = [];
    for (let i = 0; i < 7; i += 1) {
        const dt = new Date(mondayUtc + i * 86_400_000);
        const y = dt.getUTCFullYear();
        const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
        const dd = String(dt.getUTCDate()).padStart(2, '0');
        dayKeys.push(`${y}-${m}-${dd}`);
    }
    return {
        mondayKey: dayKeys[0],
        dayKeys,
        todayKey: formatMaputoDateKey(now),
    };
}

export function computeWeeklyStreakProgress(params: {
    completedTripDates: Array<string | Date>;
    dailyTarget: number;
    streakDaysTarget: number;
    now?: Date;
}): WeeklyStreakProgress {
    const { mondayKey, dayKeys, todayKey } = getMaputoWeekBounds(params.now);
    const countsByDay = new Map<string, number>();

    for (const raw of params.completedTripDates) {
        const dt = raw instanceof Date ? raw : new Date(raw);
        if (Number.isNaN(dt.getTime())) continue;
        const key = formatMaputoDateKey(dt);
        countsByDay.set(key, (countsByDay.get(key) ?? 0) + 1);
    }

    const safeDailyTarget = Math.max(1, params.dailyTarget);
    const safeStreakTarget = Math.max(1, Math.min(7, params.streakDaysTarget));

    const days: WeeklyStreakDay[] = dayKeys.map((dateKey, idx) => {
        const trips = countsByDay.get(dateKey) ?? 0;
        return {
            dateKey,
            label: WEEKDAY_SHORT[idx],
            trips,
            hitGoal: trips >= safeDailyTarget,
            isToday: dateKey === todayKey,
        };
    });

    const daysHit = days.filter((d) => d.hitGoal).length;

    return {
        days,
        daysHit,
        targetDays: safeStreakTarget,
        isCompleted: daysHit >= safeStreakTarget,
        weekKey: mondayKey,
    };
}

export interface PassengerLoyaltyProgress {
    completedTrips: number;
    cycleSize: number;
    currentInCycle: number;
    remainingForNextReward: number;
    rewardsUnlockedCount: number;
    progressPct: number;
}

export function computePassengerLoyaltyProgress(
    completedTrips: number,
    cycleSize = 5
): PassengerLoyaltyProgress {
    const total = Math.max(0, Math.floor(completedTrips || 0));
    const size = Math.max(1, Math.floor(cycleSize));
    const rewardsUnlockedCount = Math.floor(total / size);
    const currentInCycle = total % size;
    const remainingForNextReward = size - currentInCycle;
    const progressPct = Math.round((currentInCycle / size) * 100);

    return {
        completedTrips: total,
        cycleSize: size,
        currentInCycle,
        remainingForNextReward,
        rewardsUnlockedCount,
        progressPct,
    };
}

export function buildReferralWhatsAppShareUrl(
    code: string,
    firstName: string | null | undefined,
    role: 'driver' | 'passenger'
): string {
    const cleanCode = code.trim().toUpperCase();
    const sender = (firstName ?? '').trim();
    const intro = sender ? `Olá! Sou ${sender}. ` : 'Olá! ';
    const body =
        role === 'driver'
            ? `${intro}Já estou na eLift — a nova app de mobilidade em Moçambique com preços justos e tarifas mínimas! Usa o meu código ${cleanCode} ao te registares em https://elift.app`
            : `${intro}Experimenta viajar com a eLift (preço transparente sem negociação!). Usa o meu código de convite ${cleanCode} em https://elift.app`;
    return `https://wa.me/?text=${encodeURIComponent(body)}`;
}
