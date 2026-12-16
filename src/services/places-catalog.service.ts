import { supabase } from '../lib/supabase';
import type { PlaceCategory } from './mz-places.data';

export interface PublicCatalogPlace {
    id: string;
    name: string;
    category: PlaceCategory;
    address: string;
    bairro: string | null;
    city: string;
    province: string;
    lat: number;
    lng: number;
    isVerified: boolean;
    usageCount: number;
    score?: number;
}

interface RawCatalogRow {
    id: string;
    name: string;
    category: PlaceCategory;
    address: string;
    bairro?: string | null;
    city?: string | null;
    province?: string | null;
    lat: number;
    lng: number;
    is_verified?: boolean;
    usage_count?: number;
    score?: number;
}

let catalogRpcUnavailable = false;

function hasSupabaseClient(): boolean {
    return Boolean(supabase && typeof supabase.rpc === 'function');
}

export async function searchPublicPlacesCatalog(
    query: string,
    biasCoords?: { lat: number; lng: number } | null
): Promise<PublicCatalogPlace[]> {
    const trimmed = query.trim();
    if (trimmed.length < 2 || catalogRpcUnavailable || !hasSupabaseClient()) {
        return [];
    }

    try {
        const { data, error } = await supabase.rpc('search_places_catalog', {
            search_query: trimmed,
            user_lat: biasCoords?.lat ?? null,
            user_lng: biasCoords?.lng ?? null,
            max_results: 8,
        });

        if (error) {
            // Gracefully degrade before Phase 6 SQL migration runs
            if (error.code === 'PGRST202' || error.code === '42883' || error.code === '42P01') {
                catalogRpcUnavailable = true;
            }
            return [];
        }

        if (!Array.isArray(data)) return [];
        return (data as RawCatalogRow[])
            .filter((row) => Number.isFinite(row.lat) && Number.isFinite(row.lng))
            .map((row) => ({
                id: row.id,
                name: row.name,
                category: row.category || 'other',
                address: row.address,
                bairro: row.bairro ?? null,
                city: row.city ?? 'Maputo',
                province: row.province ?? 'Maputo',
                lat: Number(row.lat),
                lng: Number(row.lng),
                isVerified: row.is_verified !== false,
                usageCount: Number(row.usage_count ?? 0),
                score: typeof row.score === 'number' ? row.score : undefined,
            }));
    } catch {
        return [];
    }
}

export function resetCatalogAvailabilityForTests(): void {
    catalogRpcUnavailable = false;
}
