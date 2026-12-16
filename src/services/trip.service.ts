import { supabase } from '../lib/supabase';
import { formatSupabaseError } from './trip-dispatch-core';
import type { TripStatus } from '../types/trip';

export interface TripDbRow extends Record<string, unknown> {
    id: string;
    status: TripStatus;
    trip_version?: number | null;
}

async function transitionAssignedTrip(
    tripId: string,
    driverId: string,
    fromStatus: 'ACCEPTED' | 'ARRIVED' | 'IN_PROGRESS',
    toStatus: 'ARRIVED' | 'IN_PROGRESS' | 'COMPLETED',
    version: number
): Promise<TripDbRow> {
    const { data, error } = await supabase
        .from('trips')
        .update({ status: toStatus, trip_version: version, updated_at: new Date().toISOString() })
        .eq('id', tripId)
        .eq('driver_id', driverId)
        .eq('status', fromStatus)
        .select('*')
        .maybeSingle();

    if (error) throw new Error(formatSupabaseError(error, `Erro ao actualizar viagem para ${toStatus}.`));
    if (!data) throw new Error(`A viagem já não está no estado ${fromStatus} ou não pertence a este motorista.`);
    return data as TripDbRow;
}

export const TripService = {
    async createTrip(tripData: Record<string, unknown>): Promise<TripDbRow> {
        const { data, error } = await supabase
            .from('trips')
            .insert(tripData)
            .select()
            .single();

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

    async startTrip(tripId: string, driverId: string, version: number): Promise<TripDbRow> {
        return transitionAssignedTrip(tripId, driverId, 'ARRIVED', 'IN_PROGRESS', version);
    },

    async completeTrip(tripId: string, version: number, driverId?: string): Promise<TripDbRow> {
        const { data: { user } } = await supabase.auth.getUser();
        const actingDriverId = driverId || user?.id;
        if (!actingDriverId) throw new Error('Utilizador não autenticado.');
        return transitionAssignedTrip(tripId, actingDriverId, 'IN_PROGRESS', 'COMPLETED', version);
    }
};
