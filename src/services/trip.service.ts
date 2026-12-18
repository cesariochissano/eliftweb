import { supabase } from '../lib/supabase';
import { EliftIntelligence } from '../lib/elift-intelligence';
import { formatSupabaseError } from './trip-dispatch-core';
import type { TripStatus } from '../types/trip';

export interface TripDbRow extends Record<string, unknown> {
    id: string;
    status: TripStatus;
    trip_version?: number | null;
}

export interface SubmitTripRatingInput {
    tripId: string;
    rateeId: string;
    raterRole: 'PASSENGER' | 'DRIVER';
    stars: number;
    tags?: string[];
    comment?: string;
}

function isMissingDatabaseObjectError(error: { code?: string; message?: string } | null | undefined, symbolName?: string): boolean {
    if (!error) return false;
    const code = error.code || '';
    const msg = (error.message || '').toLowerCase();
    if (code === '42883' || code === 'PGRST202' || code === '42P01' || code === 'PGRST205' || code === '42703' || code === 'PGRST204') {
        return true;
    }
    const mentionsMissing = msg.includes('could not find') || msg.includes('does not exist') || msg.includes('schema cache');
    return mentionsMissing && (!symbolName || msg.includes(symbolName.toLowerCase()));
}

async function transitionAssignedTrip(
    tripId: string,
    driverId: string,
    fromStatus: 'ACCEPTED' | 'ARRIVED' | 'IN_PROGRESS',
    toStatus: 'ARRIVED' | 'IN_PROGRESS' | 'COMPLETED',
    version: number
): Promise<TripDbRow> {
    const updatePayload: Record<string, unknown> = {
        status: toStatus,
        trip_version: version,
        updated_at: new Date().toISOString()
    };
    if (toStatus === 'COMPLETED') {
        updatePayload.completed_at = new Date().toISOString();
    }

    let { data, error } = await supabase
        .from('trips')
        .update(updatePayload)
        .eq('id', tripId)
        .eq('driver_id', driverId)
        .eq('status', fromStatus)
        .select('*')
        .maybeSingle();

    if (error && toStatus === 'COMPLETED' && isMissingDatabaseObjectError(error, 'completed_at')) {
        delete updatePayload.completed_at;
        const retry = await supabase
            .from('trips')
            .update(updatePayload)
            .eq('id', tripId)
            .eq('driver_id', driverId)
            .eq('status', fromStatus)
            .select('*')
            .maybeSingle();
        data = retry.data;
        error = retry.error;
    }

    if (error) throw new Error(formatSupabaseError(error, `Erro ao actualizar viagem para ${toStatus}.`));
    if (!data) throw new Error(`A viagem já não está no estado ${fromStatus} ou não pertence a este motorista.`);
    return data as TripDbRow;
}

export const TripService = {
    async createTrip(tripData: Record<string, unknown>): Promise<TripDbRow> {
        let { data, error } = await supabase
            .from('trips')
            .insert(tripData)
            .select()
            .single();

        if (error && 'security_pin' in tripData && isMissingDatabaseObjectError(error, 'security_pin')) {
            const fallbackPayload = { ...tripData };
            delete fallbackPayload.security_pin;
            const retry = await supabase
                .from('trips')
                .insert(fallbackPayload)
                .select()
                .single();
            data = retry.data;
            error = retry.error;
        }

        if (error) throw new Error(formatSupabaseError(error, 'Erro ao criar solicitação de viagem.'));
        return data as TripDbRow;
    },

    async cancelTrip(tripId: string, reason: string, version: number): Promise<TripDbRow> {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Utilizador não autenticado.');

        const { data, error } = await supabase
            .from('trips')
            .update({
                status: 'CANCELLED',
                cancellation_reason: reason,
                trip_version: version,
                updated_at: new Date().toISOString()
            })
            .eq('id', tripId)
            .or(`passenger_id.eq.${user.id},driver_id.eq.${user.id}`)
            .in('status', ['REQUESTING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS'])
            .select('*')
            .maybeSingle();

        if (error) throw new Error(formatSupabaseError(error, 'Erro ao cancelar viagem.'));
        if (!data) throw new Error('A viagem já terminou ou não pertence a esta conta.');
        return data as TripDbRow;
    },

    async getTripById(tripId: string): Promise<TripDbRow | null> {
        const { data, error } = await supabase
            .from('trips')
            .select('*')
            .eq('id', tripId)
            .maybeSingle();

        if (error) throw new Error(formatSupabaseError(error, 'Erro ao consultar estado da viagem.'));
        return (data as TripDbRow | null) ?? null;
    },

    async getActiveTrip(userId: string, role: 'PASSENGER' | 'DRIVER'): Promise<TripDbRow | null> {
        const query = supabase.from('trips').select('*');
        const activeStatuses = ['REQUESTING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS'];

        if (role === 'DRIVER') {
            query.eq('driver_id', userId).in('status', activeStatuses);
        } else {
            query.eq('passenger_id', userId).in('status', activeStatuses);
        }

        const { data, error } = await query.order('created_at', { ascending: false }).limit(1).maybeSingle();

        if (error) throw new Error(formatSupabaseError(error, 'Erro ao consultar viagem activa.'));
        return (data as TripDbRow | null) ?? null;
    },

    async acceptTrip(tripId: string, driverId: string, version: number): Promise<TripDbRow> {
        const { data, error } = await supabase
            .from('trips')
            .update({
                status: 'ACCEPTED',
                driver_id: driverId,
                trip_version: version,
                updated_at: new Date().toISOString()
            })
            .eq('id', tripId)
            .eq('status', 'REQUESTING')
            .is('driver_id', null)
            .select('*')
            .maybeSingle();

        if (error) throw new Error(formatSupabaseError(error, 'Não foi possível aceitar esta viagem.'));
        if (!data) {
            throw new Error('Esta viagem já foi aceite, cancelada ou deixou de estar disponível.');
        }
        return data as TripDbRow;
    },

    async arriveAtPickup(tripId: string, driverId: string, version: number): Promise<TripDbRow> {
        return transitionAssignedTrip(tripId, driverId, 'ACCEPTED', 'ARRIVED', version);
    },

    async verifyAndStartTrip(tripId: string, driverId: string, pin: string, version: number): Promise<TripDbRow> {
        const cleanPin = pin.trim();
        if (!/^\d{4}$/.test(cleanPin)) {
            throw new Error('Introduza os 4 dígitos do PIN de embarque.');
        }

        const { data, error } = await supabase.rpc('verify_and_start_trip', {
            p_trip_id: tripId,
            p_pin: cleanPin,
            p_next_version: version,
        });

        if (!error) {
            const row = Array.isArray(data) ? data[0] : data;
            if (!row) {
                throw new Error('Não foi possível confirmar o início da viagem.');
            }
            return row as TripDbRow;
        }

        if (!isMissingDatabaseObjectError(error, 'verify_and_start_trip')) {
            throw new Error(formatSupabaseError(error, 'Código PIN incorrecto ou viagem indisponível.'));
        }

        // Compatibilidade caso o RPC ainda não tenha sido aplicado no Supabase
        const currentTrip = await TripService.getTripById(tripId);
        if (!currentTrip || currentTrip.driver_id !== driverId) {
            throw new Error('Viagem não encontrada para este motorista.');
        }
        const expectedPin = EliftIntelligence.deriveTripSecurityPin(tripId, currentTrip.security_pin);
        if (cleanPin !== expectedPin) {
            throw new Error('Código PIN incorrecto. Confirme os 4 dígitos com o passageiro.');
        }

        return transitionAssignedTrip(tripId, driverId, 'ARRIVED', 'IN_PROGRESS', version);
    },

    async startTrip(tripId: string, driverId: string, version: number, pin?: string): Promise<TripDbRow> {
        if (typeof pin === 'string') {
            return TripService.verifyAndStartTrip(tripId, driverId, pin, version);
        }
        return transitionAssignedTrip(tripId, driverId, 'ARRIVED', 'IN_PROGRESS', version);
    },

    async completeTrip(tripId: string, version: number, driverId?: string): Promise<TripDbRow> {
        const { data: { user } } = await supabase.auth.getUser();
        const actingDriverId = driverId || user?.id;
        if (!actingDriverId) throw new Error('Utilizador não autenticado.');
        return transitionAssignedTrip(tripId, actingDriverId, 'IN_PROGRESS', 'COMPLETED', version);
    },

    async recordPromoUsage(promoId: string, tripId: string): Promise<boolean> {
        const { data, error } = await supabase.rpc('consume_promo_code_for_trip', {
            p_promo_id: promoId,
            p_trip_id: tripId,
        });

        if (!error) {
            return Boolean(data);
        }

        if (!isMissingDatabaseObjectError(error, 'consume_promo_code_for_trip')) {
            console.warn('[Promo] Failed RPC consume_promo_code_for_trip:', error);
            return false;
        }

        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return false;
        const { error: insertError } = await supabase.from('user_promo_usage').insert({
            user_id: user.id,
            promo_code_id: promoId,
            trip_id: tripId,
        });
        if (insertError) {
            console.warn('[Promo] Fallback insert user_promo_usage failed:', insertError);
            return false;
        }
        return true;
    },

    async submitTripRating(input: SubmitTripRatingInput): Promise<void> {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Sessão expirada. Inicie sessão novamente.');

        const clampedStars = Math.max(1, Math.min(5, Math.round(input.stars)));
        const cleanComment = input.comment?.trim() || null;
        const cleanTags = Array.isArray(input.tags) ? input.tags.filter(Boolean) : [];

        const { error } = await supabase.from('trip_ratings').insert({
            trip_id: input.tripId,
            rater_id: user.id,
            ratee_id: input.rateeId,
            rater_role: input.raterRole,
            stars: clampedStars,
            tags: cleanTags,
            comment: cleanComment,
        });

        if (!error) return;

        if (error.code === '23505') {
            throw new Error('Esta viagem já foi avaliada por si.');
        }

        if (error.code === '42501') {
            throw new Error('O prazo de avaliação desta viagem já expirou.');
        }

        if (isMissingDatabaseObjectError(error, 'trip_ratings')) {
            const { error: fallbackError } = await supabase.from('trip_events').insert({
                trip_id: input.tripId,
                event_type: input.raterRole === 'PASSENGER' ? 'PASSENGER_RATING' : 'DRIVER_RATING',
                actor: input.raterRole,
                payload: {
                    rating: clampedStars,
                    tags: cleanTags,
                    comment: cleanComment,
                    ratee_id: input.rateeId,
                }
            });
            if (fallbackError) {
                throw new Error(formatSupabaseError(fallbackError, 'Não foi possível registar a avaliação.'));
            }
            return;
        }

        throw new Error(formatSupabaseError(error, 'Não foi possível guardar a avaliação.'));
    },

    async fetchUserRatedTripIds(userId: string): Promise<string[]> {
        const { data, error } = await supabase
            .from('trip_ratings')
            .select('trip_id')
            .eq('rater_id', userId);

        if (error || !data) return [];
        return data.map((row: { trip_id: string }) => row.trip_id);
    }
};
