import { supabase } from '../lib/supabase';
// import { TripDetails } from '../stores/useTripStore'; // Removed circular dependency, unused.

async function transitionAssignedTrip(
    tripId: string,
    driverId: string,
    fromStatus: 'ACCEPTED' | 'ARRIVED' | 'IN_PROGRESS',
    toStatus: 'ARRIVED' | 'IN_PROGRESS' | 'COMPLETED',
    version: number
): Promise<Record<string, any>> {
    const { data, error } = await supabase
        .from('trips')
        .update({ status: toStatus, trip_version: version, updated_at: new Date().toISOString() })
        .eq('id', tripId)
        .eq('driver_id', driverId)
        .eq('status', fromStatus)
        .select('*')
        .maybeSingle();

    if (error) throw error;
    if (!data) throw new Error(`A viagem já não está no estado ${fromStatus} ou não pertence a este motorista.`);
    return data;
}

export const TripService = {
    // Criar Viagem
    async createTrip(tripData: any): Promise<any> {
        const { data, error } = await supabase
            .from('trips')
            .insert(tripData)
            .select()
            .single();

        if (error) throw error;
        return data;
    },

    // Cancelar Viagem
    async cancelTrip(tripId: string, reason: string, version: number): Promise<Record<string, any>> {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('User not authenticated');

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

        if (error) throw error;
        if (!data) throw new Error('A viagem já terminou ou não pertence a esta conta.');
        return data;
    },

    // Obter Viagem Ativa
    async getActiveTrip(userId: string, role: 'PASSENGER' | 'DRIVER'): Promise<any> {
        const query = supabase.from('trips').select('*');
        const activeStatuses = ['REQUESTING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS'];

        if (role === 'DRIVER') {
            query.eq('driver_id', userId).in('status', activeStatuses);
        } else {
            query.eq('passenger_id', userId).in('status', activeStatuses);
        }

        const { data, error } = await query.order('created_at', { ascending: false }).limit(1).maybeSingle();

        if (error) throw error;
        return data;
    },

    // Aceitar Viagem
    async acceptTrip(tripId: string, driverId: string, version: number): Promise<Record<string, any>> {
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

        if (error) throw error;
        if (!data) {
            throw new Error('Esta viagem já foi aceite, cancelada ou deixou de estar disponível.');
        }
        return data;
    },

    // Chegar ao Ponto de Recolha
    async arriveAtPickup(tripId: string, driverId: string, version: number): Promise<Record<string, any>> {
        return transitionAssignedTrip(tripId, driverId, 'ACCEPTED', 'ARRIVED', version);
    },

    // Iniciar Viagem
    async startTrip(tripId: string, driverId: string, version: number): Promise<Record<string, any>> {
        return transitionAssignedTrip(tripId, driverId, 'ARRIVED', 'IN_PROGRESS', version);
    },

    // Completar Viagem
    async completeTrip(tripId: string, version: number, driverId?: string): Promise<Record<string, any>> {
        const { data: { user } } = await supabase.auth.getUser();
        const actingDriverId = driverId || user?.id;
        if (!actingDriverId) throw new Error('User not authenticated');
        return transitionAssignedTrip(tripId, actingDriverId, 'IN_PROGRESS', 'COMPLETED', version);
    }
};
