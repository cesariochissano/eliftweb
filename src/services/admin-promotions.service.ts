import { supabase } from '../lib/supabase';
import { formatSupabaseError } from './trip-dispatch-core';
import {
    normalizePromoCode,
    validatePromoDraft,
    type PromoCodeRecord,
    type PromoDraftInput,
} from './promo-core';

export type { PromoCodeRecord, PromoDraftInput, PromoDiscountType, PromoLifecycleStatus } from './promo-core';
export { computePromoLifecycleState, generatePromoCode, normalizePromoCode, validatePromoDraft } from './promo-core';

export const AdminPromotionsService = {
    async listPromotions(): Promise<PromoCodeRecord[]> {
        const { data: promos, error } = await supabase
            .from('promo_codes')
            .select('*')
            .order('created_at', { ascending: false });

        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível carregar os códigos promocionais.'));
        }

        const promoList = (promos ?? []) as PromoCodeRecord[];
        const promoIds = promoList.map((p) => p.id);
        const usageCounts = new Map<string, number>();

        if (promoIds.length > 0) {
            const { data: usages } = await supabase
                .from('user_promo_usage')
                .select('promo_code_id')
                .in('promo_code_id', promoIds);

            for (const row of (usages ?? []) as Array<{ promo_code_id?: string | null }>) {
                if (!row.promo_code_id) continue;
                usageCounts.set(row.promo_code_id, (usageCounts.get(row.promo_code_id) ?? 0) + 1);
            }
        }

        return promoList.map((p) => ({
            ...p,
            value: Number(p.value) || 0,
            usageCount: usageCounts.get(p.id) ?? 0,
        }));
    },

    async createPromotion(draft: PromoDraftInput): Promise<PromoCodeRecord> {
        const validationMsg = validatePromoDraft(draft);
        if (validationMsg) {
            throw new Error(validationMsg);
        }

        const payload = {
            code: normalizePromoCode(draft.code),
            description: draft.description?.trim() || null,
            type: draft.type,
            value: draft.value,
            max_uses_global: draft.maxUsesGlobal ?? null,
            max_uses_per_user: draft.maxUsesPerUser ?? 1,
            starts_at: draft.startsAt || new Date().toISOString(),
            expires_at: draft.expiresAt || null,
            is_active: draft.isActive ?? true,
        };

        const { data, error } = await supabase
            .from('promo_codes')
            .insert(payload)
            .select('*')
            .single();

        if (error) {
            if (error.code === '23505') {
                throw new Error('Já existe um código promocional com esse texto.');
            }
            throw new Error(formatSupabaseError(error, 'Erro ao criar código promocional.'));
        }

        return { ...(data as PromoCodeRecord), value: Number(data.value) || 0, usageCount: 0 };
    },

    async toggleActive(promoId: string, nextActive: boolean): Promise<void> {
        const { data, error } = await supabase
            .from('promo_codes')
            .update({ is_active: nextActive })
            .eq('id', promoId)
            .select('id');

        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível actualizar o estado do código.'));
        }
        if (!data || data.length === 0) {
            throw new Error('Sem permissão para alterar este código ou código inexistente.');
        }
    },

    async deletePromotion(promoId: string): Promise<void> {
        const { data, error } = await supabase
            .from('promo_codes')
            .delete()
            .eq('id', promoId)
            .select('id');

        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível eliminar o código promocional.'));
        }
        if (!data || data.length === 0) {
            throw new Error('Sem permissão para eliminar este código ou código já removido.');
        }
    },
};
