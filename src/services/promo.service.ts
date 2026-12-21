import { supabase } from '../lib/supabase';
import type { PromoCode } from '../types/trip';

export type PromoValidationResult =
    | { ok: true; promo: PromoCode; message: string }
    | { ok: false; message: string };

export async function validateAndFetchPromoCode(rawCode: string): Promise<PromoValidationResult> {
    const normalizedCode = rawCode.trim().toUpperCase();
    if (!normalizedCode) {
        return { ok: false, message: 'Introduza um código promocional.' };
    }

    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
        return { ok: false, message: 'Precisa de estar autenticado para validar códigos.' };
    }

    const { data: promo, error } = await supabase
        .from('promo_codes')
        .select('*')
        .ilike('code', normalizedCode)
        .maybeSingle();

    if (error) {
        console.error('Promo lookup failed:', error);
        return { ok: false, message: 'Não foi possível validar o código agora. Tente novamente.' };
    }

    if (!promo) {
        return { ok: false, message: 'Este código não é válido.' };
    }

    if (!promo.is_active) {
        return { ok: false, message: 'Este código expirou ou está inactivo.' };
    }

    const now = new Date();
    if (promo.starts_at && new Date(promo.starts_at) > now) {
        return { ok: false, message: 'Este código promocional ainda não começou a vigorar.' };
    }
    if (promo.expires_at && new Date(promo.expires_at) < now) {
        return { ok: false, message: 'Este código promocional já expirou.' };
    }

    const maxPerUser = Number.isFinite(Number(promo.max_uses_per_user))
        ? Number(promo.max_uses_per_user)
        : 1;
    const { count: userUsageCount, error: usageError } = await supabase
        .from('user_promo_usage')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('promo_code_id', promo.id);

    if (usageError) {
        console.error('Promo user usage check failed:', usageError);
        return { ok: false, message: 'Não foi possível verificar a elegibilidade deste código agora.' };
    }

    if (typeof userUsageCount === 'number' && userUsageCount >= maxPerUser) {
        return { ok: false, message: 'Já atingiu o limite de utilizações para este código.' };
    }

    if (promo.max_uses_global !== null && promo.max_uses_global !== undefined) {
        const { count: globalUsageCount, error: globalUsageError } = await supabase
            .from('user_promo_usage')
            .select('id', { count: 'exact', head: true })
            .eq('promo_code_id', promo.id);

        if (globalUsageError) {
            console.error('Promo global usage check failed:', globalUsageError);
            return { ok: false, message: 'Não foi possível verificar a disponibilidade global do código.' };
        }

        if (typeof globalUsageCount === 'number' && globalUsageCount >= Number(promo.max_uses_global)) {
            return { ok: false, message: 'Este código promocional já atingiu o limite máximo global.' };
        }
    }

    const promoData: PromoCode = {
        id: String(promo.id),
        code: String(promo.code),
        description: typeof promo.description === 'string' ? promo.description : '',
        type: promo.type === 'FIXED_AMOUNT' ? 'FIXED_AMOUNT' : 'PERCENT',
        value: Number(promo.value) || 0,
    };

    const discountLabel = promoData.type === 'PERCENT' ? `${promoData.value}%` : `${promoData.value} MT`;
    return {
        ok: true,
        promo: promoData,
        message: `Código aplicado! Desconto de ${discountLabel}.`,
    };
}
