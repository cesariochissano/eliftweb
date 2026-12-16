import { EliftIntelligence } from '../lib/elift-intelligence.ts';
import { GeoService } from './geo.service.ts';

export const OFFER_DURATION_MS = 20_000;
export const DRIVER_HEARTBEAT_TTL_MS = 90_000;

export interface DispatchDriverCandidate {
    id: string;
    lat: number;
    lng: number;
    rating?: number | null;
    serviceType?: string | null;
    lastSeen?: string | null;
}

export interface RankedDispatchCandidate extends DispatchDriverCandidate {
    score: number;
}

export interface NextOfferResolution {
    nextDriverId: string | null;
    offerExpiresAt: string | null;
    updatedRejectedIds: string[];
    exhausted: boolean;
}

export function normalizeUuidList(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    const seen = new Set<string>();
    for (const entry of value) {
        if (typeof entry === 'string' && entry.length > 0) {
            seen.add(entry);
        }
    }
    return [...seen];
}

export function isDriverHeartbeatFresh(
    lastSeen: unknown,
    nowMs = Date.now(),
    ttlMs = DRIVER_HEARTBEAT_TTL_MS
): boolean {
    if (typeof lastSeen !== 'string' && typeof lastSeen !== 'number') {
        return false;
    }
    const parsed = typeof lastSeen === 'number' ? lastSeen : Date.parse(lastSeen);
    if (!Number.isFinite(parsed)) return false;
    return nowMs - parsed <= ttlMs;
}

export function formatSupabaseError(error: unknown, fallback: string): string {
    if (error instanceof Error && error.message.trim().length > 0) {
        return error.message.trim();
    }
    if (typeof error === 'string' && error.trim().length > 0) {
        return error.trim();
    }
    if (error && typeof error === 'object') {
        const record = error as { code?: unknown; message?: unknown; details?: unknown; hint?: unknown };
        const rawMsg = typeof record.message === 'string' ? record.message.trim() : '';
        const code = typeof record.code === 'string' ? record.code.trim() : '';
        const details = typeof record.details === 'string' ? record.details.trim() : '';
        const lower = `${rawMsg} ${details}`.toLowerCase();

        if (code === '42501' || lower.includes('row-level security') || lower.includes('permission denied')) {
            return 'Permissão recusada na base de dados (RLS). Execute o script SQL actualizado para viagens/motoristas.';
        }
        if (rawMsg && details && details !== rawMsg) {
            return `${rawMsg} (${details})`;
        }
        if (rawMsg) return rawMsg;
    }
    return fallback;
}

export function rankAvailableDrivers(
    drivers: readonly DispatchDriverCandidate[],
    pickupLat: number,
    pickupLng: number,
    rejectedDriverIds: readonly string[] = [],
    busyDriverIds: readonly string[] = [],
    preferredServiceType?: string | null
): RankedDispatchCandidate[] {
    if (!GeoService.isValidCoordinates(pickupLat, pickupLng)) {
        return [];
    }

    const excluded = new Set([...rejectedDriverIds, ...busyDriverIds]);
    const normalizedPreferred = typeof preferredServiceType === 'string' && preferredServiceType.trim().length > 0
        ? preferredServiceType.trim().toLowerCase()
        : null;

    return drivers
        .filter(
            (driver) =>
                Boolean(driver.id)
                && !excluded.has(driver.id)
                && GeoService.isValidCoordinates(driver.lat, driver.lng)
        )
        .map((driver) => {
            let score = EliftIntelligence.scoreDriverForMatch(
                { lat: driver.lat, lng: driver.lng, rating: driver.rating ?? 5.0 },
                pickupLat,
                pickupLng
            );

            if (normalizedPreferred && typeof driver.serviceType === 'string') {
                const driverService = driver.serviceType.trim().toLowerCase();
                if (driverService === normalizedPreferred || driverService === 'all') {
                    score += 35;
                }
            }

            return {
                ...driver,
                score,
            };
        })
        .sort((a, b) => b.score - a.score);
}

export function buildNextOfferState(params: {
    candidates: readonly DispatchDriverCandidate[];
    pickupLat: number;
    pickupLng: number;
    rejectingDriverId?: string | null;
    existingRejectedIds?: readonly string[];
    busyDriverIds?: readonly string[];
    preferredServiceType?: string | null;
    nowMs?: number;
    offerDurationMs?: number;
}): NextOfferResolution {
    const updatedSet = new Set(params.existingRejectedIds ?? []);
    if (params.rejectingDriverId) {
        updatedSet.add(params.rejectingDriverId);
    }
    const updatedRejectedIds = [...updatedSet];

    const ranked = rankAvailableDrivers(
        params.candidates,
        params.pickupLat,
        params.pickupLng,
        updatedRejectedIds,
        params.busyDriverIds ?? [],
        params.preferredServiceType
    );

    if (ranked.length === 0) {
        return {
            nextDriverId: null,
            offerExpiresAt: null,
            updatedRejectedIds,
            exhausted: true,
        };
    }

    const now = params.nowMs ?? Date.now();
    const duration = params.offerDurationMs ?? OFFER_DURATION_MS;

    return {
        nextDriverId: ranked[0].id,
        offerExpiresAt: new Date(now + duration).toISOString(),
        updatedRejectedIds,
        exhausted: false,
    };
}

export function shouldShowOfferToDriver(
    trip: Record<string, unknown>,
    driverId: string | null | undefined
): boolean {
    if (!driverId || trip.status !== 'REQUESTING') return false;

    const rejectedIds = normalizeUuidList(trip.rejected_driver_ids);
    if (rejectedIds.includes(driverId)) {
        return false;
    }

    const hasSequentialSchema = 'offered_driver_id' in trip || 'rejected_driver_ids' in trip;
    if (typeof trip.offered_driver_id === 'string' && trip.offered_driver_id.length > 0) {
        return trip.offered_driver_id === driverId;
    }

    // Backwards compatibility before db_phase3_sequential_dispatch.sql is executed.
    if (!hasSequentialSchema) {
        return true;
    }

    return false;
}

export function isOfferSchemaUnsupportedError(error: unknown): boolean {
    if (!error || typeof error !== 'object') return false;
    const record = error as { code?: unknown; message?: unknown; details?: unknown };
    const code = typeof record.code === 'string' ? record.code : '';
    const text = `${typeof record.message === 'string' ? record.message : ''} ${typeof record.details === 'string' ? record.details : ''}`.toLowerCase();

    return (
        code === '42703'
        || code === 'PGRST204'
        || text.includes('offered_driver_id')
        || text.includes('offer_expires_at')
        || text.includes('rejected_driver_ids')
    );
}
