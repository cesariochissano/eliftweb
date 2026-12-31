import { supabase } from '../lib/supabase';
import { formatSupabaseError } from './trip-dispatch-core';
import {
    DEFAULT_DRIVER_GOAL_CONFIGS,
    normalizeGoalServiceType,
    type ChallengePeriodType,
    type ChallengeRewardType,
    type DriverGoalConfig,
    type GoalServiceType,
} from './gamification-core';

export interface DriverChallengeRecord {
    id: string;
    title: string;
    description: string | null;
    period_type: ChallengePeriodType;
    target_trips: number;
    service_type: string | null;
    reward_type: ChallengeRewardType;
    reward_value: number;
    reward_label: string;
    starts_at: string;
    ends_at: string | null;
    is_active: boolean;
    created_at: string;
}

export interface DriverChallengeClaimRecord {
    id: string;
    claim_kind: 'DAILY_GOAL' | 'WEEKLY_STREAK' | 'CHALLENGE';
    challenge_id: string | null;
    driver_id: string;
    service_type: string | null;
    period_key: string;
    completed_trips: number;
    reward_mzn: number;
    reward_label: string;
    status: 'CLAIMED' | 'FULFILLED';
    claimed_at: string;
    fulfilled_at: string | null;
    driver_name?: string;
    driver_phone?: string | null;
}

export interface MonthlyLeaderboardRow {
    rank_position: number;
    driver_id: string;
    first_name: string;
    last_name: string;
    phone: string | null;
    avatar_url: string | null;
    service_type: string;
    trips_count: number;
    rating: number | null;
    is_founder_partner: boolean;
    founder_number: number | null;
}

export interface ReferralStats {
    code: string;
    referredBy: string | null;
    totalInvited: number;
    qualifiedCount: number;
}

function parseGoalConfigRow(raw: Record<string, unknown>): DriverGoalConfig {
    const key = normalizeGoalServiceType(typeof raw.service_type === 'string' ? raw.service_type : 'drive');
    const fallback = DEFAULT_DRIVER_GOAL_CONFIGS[key];
    const prizes = Array.isArray(raw.monthly_prizes)
        ? raw.monthly_prizes.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        : fallback.monthly_prizes;

    return {
        service_type: key,
        daily_trip_target: Number(raw.daily_trip_target ?? fallback.daily_trip_target),
        tier_step_trips: Number(raw.tier_step_trips ?? fallback.tier_step_trips),
        tier_discount_pct: Number(raw.tier_discount_pct ?? fallback.tier_discount_pct),
        max_discount_tiers: Number(raw.max_discount_tiers ?? fallback.max_discount_tiers),
        min_commission_pct: Number(raw.min_commission_pct ?? fallback.min_commission_pct),
        daily_bonus_mzn: Number(raw.daily_bonus_mzn ?? fallback.daily_bonus_mzn),
        weekly_streak_days_target: Number(raw.weekly_streak_days_target ?? fallback.weekly_streak_days_target),
        weekly_streak_bonus_mzn: Number(raw.weekly_streak_bonus_mzn ?? fallback.weekly_streak_bonus_mzn),
        monthly_prizes: prizes.length > 0 ? prizes : fallback.monthly_prizes,
        is_active: raw.is_active !== false,
    };
}

export const GamificationService = {
    async listGoalConfigs(): Promise<Record<GoalServiceType, DriverGoalConfig>> {
        const result: Record<GoalServiceType, DriverGoalConfig> = {
            drive: { ...DEFAULT_DRIVER_GOAL_CONFIGS.drive },
            bike: { ...DEFAULT_DRIVER_GOAL_CONFIGS.bike },
            txopela: { ...DEFAULT_DRIVER_GOAL_CONFIGS.txopela },
            carga: { ...DEFAULT_DRIVER_GOAL_CONFIGS.carga },
        };
        const { data, error } = await supabase.from('driver_goal_configs').select('*');
        if (error || !Array.isArray(data)) return result;

        for (const row of data as Array<Record<string, unknown>>) {
            const parsed = parseGoalConfigRow(row);
            result[parsed.service_type] = parsed;
        }
        return result;
    },

    async getGoalConfigForService(serviceType?: string | null): Promise<DriverGoalConfig> {
        const key = normalizeGoalServiceType(serviceType);
        const { data, error } = await supabase
            .from('driver_goal_configs')
            .select('*')
            .eq('service_type', key)
            .maybeSingle();

        if (error || !data) {
            return { ...DEFAULT_DRIVER_GOAL_CONFIGS[key] };
        }
        return parseGoalConfigRow(data as Record<string, unknown>);
    },

    async updateGoalConfig(config: DriverGoalConfig): Promise<void> {
        const { error } = await supabase
            .from('driver_goal_configs')
            .upsert(
                {
                    service_type: config.service_type,
                    daily_trip_target: Math.max(1, Math.round(config.daily_trip_target)),
                    tier_step_trips: Math.max(1, Math.round(config.tier_step_trips)),
                    tier_discount_pct: Math.max(0, Math.min(10, Number(config.tier_discount_pct))),
                    max_discount_tiers: Math.max(0, Math.min(5, Math.round(config.max_discount_tiers))),
                    min_commission_pct: Math.max(0, Math.min(15, Number(config.min_commission_pct))),
                    daily_bonus_mzn: Math.max(0, Number(config.daily_bonus_mzn)),
                    weekly_streak_days_target: Math.max(1, Math.min(7, Math.round(config.weekly_streak_days_target))),
                    weekly_streak_bonus_mzn: Math.max(0, Number(config.weekly_streak_bonus_mzn)),
                    monthly_prizes: config.monthly_prizes,
                    is_active: config.is_active,
                    updated_at: new Date().toISOString(),
                },
                { onConflict: 'service_type' }
            );
        if (error) {
            throw new Error(formatSupabaseError(error, 'Erro ao guardar meta da categoria.'));
        }
    },

    async listChallenges(activeOnly = true): Promise<DriverChallengeRecord[]> {
        let query = supabase
            .from('driver_challenges')
            .select('*')
            .order('created_at', { ascending: false });
        if (activeOnly) query = query.eq('is_active', true);

        const { data, error } = await query;
        if (error) throw new Error(formatSupabaseError(error, 'Erro ao carregar missões.'));
        return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
            id: String(r.id),
            title: String(r.title ?? ''),
            description: typeof r.description === 'string' ? r.description : null,
            period_type: (r.period_type === 'DAILY' || r.period_type === 'WEEKLY' ? r.period_type : 'EVENT') as ChallengePeriodType,
            target_trips: Number(r.target_trips ?? 1),
            service_type: typeof r.service_type === 'string' && r.service_type ? r.service_type : null,
            reward_type: (r.reward_type === 'COMMISSION_DISCOUNT' || r.reward_type === 'WALLET_BONUS' || r.reward_type === 'BADGE'
                ? r.reward_type
                : 'PRIZE') as ChallengeRewardType,
            reward_value: Number(r.reward_value ?? 0),
            reward_label: String(r.reward_label ?? ''),
            starts_at: String(r.starts_at ?? r.created_at ?? ''),
            ends_at: typeof r.ends_at === 'string' ? r.ends_at : null,
            is_active: r.is_active !== false,
            created_at: String(r.created_at ?? ''),
        }));
    },

    async createChallenge(input: {
        title: string;
        description?: string;
        period_type: ChallengePeriodType;
        target_trips: number;
        service_type?: string | null;
        reward_type: ChallengeRewardType;
        reward_value: number;
        reward_label: string;
        ends_at?: string | null;
    }): Promise<void> {
        const {
            data: { user },
        } = await supabase.auth.getUser();
        const { error } = await supabase.from('driver_challenges').insert({
            title: input.title.trim(),
            description: input.description?.trim() || null,
            period_type: input.period_type,
            target_trips: Math.max(1, Math.round(input.target_trips)),
            service_type: input.service_type || null,
            reward_type: input.reward_type,
            reward_value: Math.max(0, Number(input.reward_value) || 0),
            reward_label: input.reward_label.trim(),
            ends_at: input.ends_at || null,
            is_active: true,
            created_by: user?.id ?? null,
        });
        if (error) throw new Error(formatSupabaseError(error, 'Erro ao criar missão.'));
    },

    async toggleChallengeActive(id: string, nextActive: boolean): Promise<void> {
        const { error } = await supabase.from('driver_challenges').update({ is_active: nextActive }).eq('id', id);
        if (error) throw new Error(formatSupabaseError(error, 'Erro ao actualizar missão.'));
    },

    async deleteChallenge(id: string): Promise<void> {
        const { error } = await supabase.from('driver_challenges').delete().eq('id', id);
        if (error) throw new Error(formatSupabaseError(error, 'Erro ao eliminar missão.'));
    },

    async listMyClaims(): Promise<DriverChallengeClaimRecord[]> {
        const {
            data: { user },
        } = await supabase.auth.getUser();
        if (!user) return [];
        const { data, error } = await supabase
            .from('driver_challenge_claims')
            .select('*')
            .eq('driver_id', user.id)
            .order('claimed_at', { ascending: false })
            .limit(40);
        if (error) return [];
        return (data ?? []) as DriverChallengeClaimRecord[];
    },

    async listAllClaimsForAdmin(): Promise<DriverChallengeClaimRecord[]> {
        const { data, error } = await supabase
            .from('driver_challenge_claims')
            .select('*')
            .order('claimed_at', { ascending: false })
            .limit(100);
        if (error) throw new Error(formatSupabaseError(error, 'Erro ao carregar prémios reclamados.'));
        const rows = (data ?? []) as DriverChallengeClaimRecord[];
        const driverIds = Array.from(new Set(rows.map((r) => r.driver_id).filter(Boolean)));
        const profMap = new Map<string, { name: string; phone: string | null }>();
        if (driverIds.length > 0) {
            const { data: profiles } = await supabase
                .from('profiles')
                .select('id, first_name, last_name, phone')
                .in('id', driverIds);
            for (const p of (profiles ?? []) as Array<{
                id: string;
                first_name: string | null;
                last_name: string | null;
                phone: string | null;
            }>) {
                profMap.set(p.id, {
                    name: [p.first_name, p.last_name].filter(Boolean).join(' ').trim() || 'Motorista',
                    phone: p.phone,
                });
            }
        }
        return rows.map((r) => ({
            ...r,
            driver_name: profMap.get(r.driver_id)?.name ?? 'Motorista',
            driver_phone: profMap.get(r.driver_id)?.phone ?? null,
        }));
    },

    async claimDailyGoalReward(): Promise<{ claimed: boolean; reason?: string; reward_label?: string }> {
        const { data, error } = await supabase.rpc('claim_daily_goal_reward');
        if (error) throw new Error(formatSupabaseError(error, 'Erro ao reclamar bónus diário.'));
        return (data && typeof data === 'object' ? data : { claimed: false }) as {
            claimed: boolean;
            reason?: string;
            reward_label?: string;
        };
    },

    async claimWeeklyStreakReward(): Promise<{ claimed: boolean; reason?: string; reward_label?: string }> {
        const { data, error } = await supabase.rpc('claim_weekly_streak_reward');
        if (error) throw new Error(formatSupabaseError(error, 'Erro ao reclamar bónus semanal.'));
        return (data && typeof data === 'object' ? data : { claimed: false }) as {
            claimed: boolean;
            reason?: string;
            reward_label?: string;
        };
    },

    async claimChallenge(challengeId: string): Promise<{ claimed: boolean; reason?: string; reward_label?: string }> {
        const { data, error } = await supabase.rpc('claim_driver_challenge', {
            p_challenge_id: challengeId,
        });
        if (error) throw new Error(formatSupabaseError(error, 'Erro ao reclamar missão.'));
        return (data && typeof data === 'object' ? data : { claimed: false }) as {
            claimed: boolean;
            reason?: string;
            reward_label?: string;
        };
    },

    async fulfillClaim(claimId: string): Promise<{ ok: boolean; notification_id?: string }> {
        const { data, error } = await supabase.rpc('fulfill_driver_challenge_claim', {
            p_claim_id: claimId,
        });
        if (error) throw new Error(formatSupabaseError(error, 'Erro ao confirmar entrega do prémio.'));
        return (data && typeof data === 'object' ? data : { ok: false }) as {
            ok: boolean;
            notification_id?: string;
        };
    },

    async getMonthlyLeaderboard(serviceType?: string | null, month?: string | null): Promise<MonthlyLeaderboardRow[]> {
        const { data, error } = await supabase.rpc('get_monthly_driver_leaderboard', {
            p_service_type: serviceType || null,
            p_month: month || null,
        });
        if (error) return [];
        return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
            rank_position: Number(r.rank_position ?? 0),
            driver_id: String(r.driver_id),
            first_name: String(r.first_name ?? 'Motorista'),
            last_name: String(r.last_name ?? ''),
            phone: typeof r.phone === 'string' ? r.phone : null,
            avatar_url: typeof r.avatar_url === 'string' ? r.avatar_url : null,
            service_type: String(r.service_type ?? 'drive'),
            trips_count: Number(r.trips_count ?? 0),
            rating: typeof r.rating === 'number' ? r.rating : r.rating !== null ? Number(r.rating) : null,
            is_founder_partner: Boolean(r.is_founder_partner),
            founder_number: typeof r.founder_number === 'number' ? r.founder_number : null,
        }));
    },

    async getMyReferralStats(): Promise<ReferralStats> {
        const {
            data: { user },
        } = await supabase.auth.getUser();
        if (!user) return { code: '', referredBy: null, totalInvited: 0, qualifiedCount: 0 };

        const [codeRes, profRes, rewardsRes] = await Promise.all([
            supabase.rpc('get_or_create_my_referral_code'),
            supabase.from('profiles').select('referred_by').eq('id', user.id).maybeSingle(),
            supabase.from('referral_rewards').select('id, status').eq('referrer_id', user.id),
        ]);

        const rewards = (rewardsRes.data ?? []) as Array<{ status: string }>;
        return {
            code: typeof codeRes.data === 'string' ? codeRes.data : '',
            referredBy: typeof profRes.data?.referred_by === 'string' ? profRes.data.referred_by : null,
            totalInvited: rewards.length,
            qualifiedCount: rewards.filter((r) => r.status === 'QUALIFIED' || r.status === 'REWARDED').length,
        };
    },

    async applyReferralCode(code: string): Promise<{ ok: boolean; message: string }> {
        const { data, error } = await supabase.rpc('apply_referral_code', {
            p_code: code.trim().toUpperCase(),
        });
        if (error) {
            return { ok: false, message: formatSupabaseError(error, 'Erro ao aplicar código de convite.') };
        }
        const rec = (data && typeof data === 'object' ? data : {}) as { ok?: boolean; message?: string };
        return {
            ok: Boolean(rec.ok),
            message: rec.message || (rec.ok ? 'Código aplicado com sucesso!' : 'Não foi possível aplicar o código.'),
        };
    },
};
