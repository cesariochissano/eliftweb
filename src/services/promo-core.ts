export type PromoDiscountType = 'PERCENT' | 'FIXED_AMOUNT';
export type PromoLifecycleStatus = 'ACTIVE' | 'SCHEDULED' | 'EXPIRED' | 'EXHAUSTED' | 'PAUSED';

export interface PromoCodeRecord {
    id: string;
    code: string;
    description: string | null;
    type: PromoDiscountType;
    value: number;
    max_uses_global: number | null;
    max_uses_per_user: number | null;
    starts_at: string | null;
    expires_at: string | null;
    is_active: boolean | null;
    created_at: string | null;
    usageCount?: number;
}

export interface PromoDraftInput {
    code: string;
    description?: string;
    type: PromoDiscountType;
    value: number;
    maxUsesGlobal?: number | null;
    maxUsesPerUser?: number | null;
    startsAt?: string | null;
    expiresAt?: string | null;
    isActive?: boolean;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizePromoCode(raw: string): string {
    return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

export function generatePromoCode(prefix = 'ELIFT'): string {
    const cleanPrefix = normalizePromoCode(prefix) || 'ELIFT';
    let suffix = '';
    for (let i = 0; i < 4; i++) {
        suffix += CODE_CHARS.charAt(Math.floor(Math.random() * CODE_CHARS.length));
    }
    return `${cleanPrefix}-${suffix}`;
}

export function validatePromoDraft(input: PromoDraftInput): string | null {
    const code = normalizePromoCode(input.code);
    if (code.length < 3 || code.length > 24) {
        return 'O código deve ter entre 3 e 24 letras/números.';
    }

    if (!Number.isFinite(input.value) || input.value <= 0) {
        return 'Indique um valor de desconto positivo.';
    }

    if (input.type === 'PERCENT' && input.value > 100) {
        return 'O desconto percentual não pode exceder 100%.';
    }

    if (input.maxUsesGlobal !== undefined && input.maxUsesGlobal !== null) {
        if (!Number.isInteger(input.maxUsesGlobal) || input.maxUsesGlobal < 1) {
            return 'O limite global deve ser um número inteiro positivo.';
        }
    }

    if (input.maxUsesPerUser !== undefined && input.maxUsesPerUser !== null) {
        if (!Number.isInteger(input.maxUsesPerUser) || input.maxUsesPerUser < 1) {
            return 'O limite por utilizador deve ser um número inteiro positivo.';
        }
    }

    if (input.startsAt && input.expiresAt) {
        const startMs = Date.parse(input.startsAt);
        const endMs = Date.parse(input.expiresAt);
        if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs <= startMs) {
            return 'A data de expiração deve ser posterior ao início da campanha.';
        }
    }

    return null;
}

export function computePromoLifecycleState(
    promo: Pick<PromoCodeRecord, 'is_active' | 'starts_at' | 'expires_at' | 'max_uses_global' | 'usageCount'>,
    nowMs = Date.now()
): PromoLifecycleStatus {
    if (!promo.is_active) return 'PAUSED';

    if (promo.expires_at) {
        const expMs = Date.parse(promo.expires_at);
        if (Number.isFinite(expMs) && expMs <= nowMs) {
            return 'EXPIRED';
        }
    }

    if (
        typeof promo.max_uses_global === 'number'
        && promo.max_uses_global > 0
        && (promo.usageCount ?? 0) >= promo.max_uses_global
    ) {
        return 'EXHAUSTED';
    }

    if (promo.starts_at) {
        const startMs = Date.parse(promo.starts_at);
        if (Number.isFinite(startMs) && startMs > nowMs) {
            return 'SCHEDULED';
        }
    }

    return 'ACTIVE';
}
