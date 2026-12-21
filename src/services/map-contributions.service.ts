import { supabase } from '../lib/supabase';
import {
    validateMapContributionInput,
    type ContributionType,
    type MapContributionInput,
} from './map-contributions.validation';
import type { PlaceCategory } from './mz-places.data';

export type ContributionStatus = 'pending' | 'approved' | 'rejected';

export interface MapContributionStats {
    totalSubmitted: number;
    approvedCount: number;
    pendingCount: number;
    rejectedCount: number;
    isCitySpecialist: boolean;
}

export interface MapContributionRow {
    id: string;
    user_id: string;
    contribution_type: ContributionType;
    title: string;
    category: string | null;
    object_subtype: string | null;
    address_details: string | null;
    bairro: string | null;
    city: string | null;
    opening_hours: string | null;
    notes: string | null;
    lat: number;
    lng: number;
    target_place_id: string | null;
    status: ContributionStatus;
    rejection_reason: string | null;
    created_at: string;
    author?: {
        first_name?: string | null;
        last_name?: string | null;
        email?: string | null;
    } | null;
}

export interface CatalogPlaceAdminRow {
    id: string;
    name: string;
    category: PlaceCategory;
    address: string;
    bairro: string | null;
    city: string;
    province: string;
    lat: number;
    lng: number;
    opening_hours: string | null;
    is_verified: boolean;
    is_active: boolean;
    usage_count: number;
    created_at: string;
}

const DEFAULT_STATS: MapContributionStats = {
    totalSubmitted: 0,
    approvedCount: 0,
    pendingCount: 0,
    rejectedCount: 0,
    isCitySpecialist: false,
};

export const MapContributionsService = {
    async getMyStats(): Promise<MapContributionStats> {
        try {
            const { data, error } = await supabase.rpc('get_my_map_contribution_stats');
            if (error || !data) return DEFAULT_STATS;
            const row = Array.isArray(data) ? data[0] : data;
            if (!row) return DEFAULT_STATS;
            return {
                totalSubmitted: Number(row.total_submitted ?? 0),
                approvedCount: Number(row.approved_count ?? 0),
                pendingCount: Number(row.pending_count ?? 0),
                rejectedCount: Number(row.rejected_count ?? 0),
                isCitySpecialist: Boolean(row.is_city_specialist),
            };
        } catch {
            return DEFAULT_STATS;
        }
    },

    async getMyContributions(): Promise<MapContributionRow[]> {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return [];

        const { data, error } = await supabase
            .from('map_contributions')
            .select('*')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(30);

        if (error || !Array.isArray(data)) return [];
        return data as MapContributionRow[];
    },

    async submitContribution(input: MapContributionInput): Promise<MapContributionRow> {
        const validation = validateMapContributionInput(input);
        if (!validation.valid) {
            throw new Error(validation.error);
        }

        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
            throw new Error('Sessão expirada. Entre novamente para enviar a melhoria.');
        }

        const payload = {
            user_id: user.id,
            contribution_type: input.contributionType,
            title: input.title.trim(),
            category: input.category?.trim() || null,
            object_subtype: input.objectSubtype?.trim() || null,
            address_details: input.addressDetails?.trim() || null,
            bairro: input.bairro?.trim() || null,
            city: input.city?.trim() || 'Maputo',
            opening_hours: input.openingHours?.trim() || null,
            notes: input.notes?.trim() || null,
            lat: input.lat,
            lng: input.lng,
            target_place_id: input.targetPlaceId || null,
            status: 'pending' as const,
        };

        const { data, error } = await supabase
            .from('map_contributions')
            .insert(payload)
            .select()
            .single();

        if (error) {
            const msg = error.message || '';
            if (msg.includes('publico identificavel') || msg.includes('rotulo pessoal') || msg.includes('categoria')) {
                throw new Error(msg);
            }
            if (error.code === '42P01') {
                throw new Error('Módulo de mapa ainda não inicializado na base de dados (execute o script Fase 6).');
            }
            throw new Error('Não foi possível enviar a melhoria agora. Tente novamente.');
        }

        return data as MapContributionRow;
    },

    async listAdminContributions(statusFilter: ContributionStatus | 'all' = 'pending'): Promise<MapContributionRow[]> {
        let query = supabase
            .from('map_contributions')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(100);

        if (statusFilter !== 'all') {
            query = query.eq('status', statusFilter);
        }

        const { data, error } = await query;
        if (error) {
            if (error.code === '42P01') {
                throw new Error('Tabela map_contributions ausente. Execute db_phase6_places_catalog_and_map_contributions.sql no Supabase.');
            }
            throw new Error(error.message || 'Não foi possível carregar as contribuições do mapa.');
        }
        if (!Array.isArray(data)) {
            return [];
        }

        const rows = data as MapContributionRow[];
        const userIds = Array.from(new Set(rows.map((r) => r.user_id).filter(Boolean)));
        if (userIds.length === 0) return rows;

        const { data: profilesData } = await supabase
            .from('profiles')
            .select('id, first_name, last_name, email')
            .in('id', userIds);

        const profileMap = new Map<string, { first_name?: string | null; last_name?: string | null; email?: string | null }>();
        if (Array.isArray(profilesData)) {
            for (const prof of profilesData) {
                profileMap.set(prof.id, prof);
            }
        }

        return rows.map((row) => ({
            ...row,
            author: profileMap.get(row.user_id) ?? null,
        }));
    },

    async reviewContribution(
        contributionId: string,
        decision: 'approved' | 'rejected',
        reason?: string,
        publishToCatalog = true
    ): Promise<void> {
        const { error } = await supabase.rpc('review_map_contribution', {
            p_contribution_id: contributionId,
            p_decision: decision,
            p_reason: reason?.trim() || null,
            p_publish_to_catalog: publishToCatalog,
        });

        if (error) {
            throw new Error(error.message || 'Erro ao processar revisão.');
        }
    },

    async listAdminCatalog(search?: string): Promise<CatalogPlaceAdminRow[]> {
        let query = supabase
            .from('places_catalog')
            .select('*')
            .order('updated_at', { ascending: false })
            .limit(100);

        const cleanSearch = search?.trim();
        if (cleanSearch) {
            query = query.or(`name.ilike.%${cleanSearch}%,address.ilike.%${cleanSearch}%,city.ilike.%${cleanSearch}%`);
        }

        const { data, error } = await query;
        if (error) {
            if (error.code === '42P01') {
                throw new Error('Tabela places_catalog ausente. Execute db_phase6_places_catalog_and_map_contributions.sql no Supabase.');
            }
            throw new Error(error.message || 'Não foi possível carregar o catálogo de locais.');
        }
        if (!Array.isArray(data)) {
            return [];
        }

        return data as CatalogPlaceAdminRow[];
    },

    async createAdminCatalogPlace(place: {
        name: string;
        category: PlaceCategory;
        address: string;
        bairro?: string;
        city: string;
        province?: string;
        lat: number;
        lng: number;
    }): Promise<void> {
        const cleanCity = place.city.trim() || 'Maputo';
        const { error } = await supabase.from('places_catalog').insert({
            name: place.name.trim(),
            category: place.category,
            address: place.address.trim(),
            bairro: place.bairro?.trim() || null,
            city: cleanCity,
            province: place.province?.trim() || cleanCity,
            lat: place.lat,
            lng: place.lng,
            keywords: [place.name.trim().toLowerCase(), (place.bairro || '').trim().toLowerCase()].filter(Boolean),
            is_verified: true,
            is_active: true,
        });

        if (error) {
            throw new Error(error.message || 'Erro ao adicionar local ao catálogo.');
        }
    },

    async toggleCatalogPlaceActive(id: string, isActive: boolean): Promise<void> {
        const { error } = await supabase
            .from('places_catalog')
            .update({ is_active: isActive, updated_at: new Date().toISOString() })
            .eq('id', id);

        if (error) {
            throw new Error(error.message || 'Erro ao actualizar local.');
        }
    },
};
