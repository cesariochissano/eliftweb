import { GeoService } from './geo.service.ts';

export const OFFER_DURATION_MS = 20_000;
export const DRIVER_HEARTBEAT_TTL_MS = 90_000;
export const LONG_WAIT_WARNING_MS = 180_000;

export const DISPATCH_RADIUS_WAVES_KM = {
    txopela: [3, 7, 12],
    bike: [3, 7, 12],
    drive: [4, 8, 15],
    carga: [6, 12, 25],
} as const;

export type DispatchServiceKey = keyof typeof DISPATCH_RADIUS_WAVES_KM;

export interface DispatchAlternativeOption {
    serviceType: DispatchServiceKey;
    count: number;
}

export interface RankDriversOptions {
    maxRadiusKm?: number;
    strictServiceMatch?: boolean;
}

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
    distanceKm: number;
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

export function normalizeDispatchService(raw?: string | null): DispatchServiceKey | 'all' | null {
    if (typeof raw !== 'string') return null;
    const key = raw.trim().toLowerCase();
    if (!key) return null;
    if (key === 'all') return 'all';
    if (key === 'txopela' || key === 'tuktuk') return 'txopela';
    if (key === 'bike' || key === 'moto') return 'bike';
    if (key === 'carga' || key === 'truck' || key === 'van') return 'carga';
    if (key === 'drive' || key === 'economy' || key === 'comfort' || key === 'car') return 'drive';
    return null;
}

export function resolveSearchRadiusKm(serviceType?: string | null, elapsedMs = 0): number {
    const normalized = normalizeDispatchService(serviceType);
    const waves = normalized && normalized !== 'all'
        ? DISPATCH_RADIUS_WAVES_KM[normalized]
        : DISPATCH_RADIUS_WAVES_KM.drive;
    if (!Number.isFinite(elapsedMs) || elapsedMs < 20_000) return waves[0];
    if (elapsedMs < 45_000) return waves[1];
    return waves[2];
}

export function rankAvailableDrivers(
    drivers: readonly DispatchDriverCandidate[],
    pickupLat: number,
    pickupLng: number,
    rejectedDriverIds: readonly string[] = [],
    busyDriverIds: readonly string[] = [],
    preferredServiceType?: string | null,
    options?: RankDriversOptions
): RankedDispatchCandidate[] {
    if (!GeoService.isValidCoordinates(pickupLat, pickupLng)) {
        return [];
    }

    const excluded = new Set([...rejectedDriverIds, ...busyDriverIds]);
    const normalizedPreferred = normalizeDispatchService(preferredServiceType);
    const strictService = Boolean(options?.strictServiceMatch && normalizedPreferred && normalizedPreferred !== 'all');
    const maxRadiusKm =
        typeof options?.maxRadiusKm === 'number' && Number.isFinite(options.maxRadiusKm) && options.maxRadiusKm > 0
            ? options.maxRadiusKm
            : null;

    const ranked: RankedDispatchCandidate[] = [];

    for (const driver of drivers) {
        if (
            !driver.id
            || excluded.has(driver.id)
            || !GeoService.isValidCoordinates(driver.lat, driver.lng)
        ) {
            continue;
        }

        const driverService = normalizeDispatchService(driver.serviceType);
        if (strictService && driverService !== normalizedPreferred && driverService !== 'all') {
            continue;
        }

        const distanceKm = GeoService.calculateHaversineKm(pickupLat, pickupLng, driver.lat, driver.lng);
        if (maxRadiusKm !== null && distanceKm > maxRadiusKm) {
            continue;
        }

        // Real proximity in km dominates; rating acts as a soft tie-breaker
        let score = 100 - distanceKm * 6;
        if (typeof driver.rating === 'number' && Number.isFinite(driver.rating)) {
            score += (driver.rating - 4.0) * 3;
        }
        if (normalizedPreferred && normalizedPreferred !== 'all' && (driverService === normalizedPreferred || driverService === 'all')) {
            score += 35;
        }

        ranked.push({
            ...driver,
            distanceKm: Number(distanceKm.toFixed(2)),
            score,
        });
    }

    return ranked.sort((a, b) => b.score - a.score || a.distanceKm - b.distanceKm);
}

export function findAlternativeNearbyService(params: {
    candidates: readonly DispatchDriverCandidate[];
    pickupLat: number;
    pickupLng: number;
    currentServiceType?: string | null;
    maxRadiusKm: number;
    rejectedDriverIds?: readonly string[];
    busyDriverIds?: readonly string[];
}): DispatchAlternativeOption | null {
    if (!GeoService.isValidCoordinates(params.pickupLat, params.pickupLng)) return null;
    const current = normalizeDispatchService(params.currentServiceType);
    const excluded = new Set([...(params.rejectedDriverIds ?? []), ...(params.busyDriverIds ?? [])]);
    const counts = new Map<DispatchServiceKey, number>();

    for (const driver of params.candidates) {
        if (!driver.id || excluded.has(driver.id) || !GeoService.isValidCoordinates(driver.lat, driver.lng)) {
            continue;
        }
        const svc = normalizeDispatchService(driver.serviceType);
        if (!svc || svc === 'all' || svc === current) continue;
        const distKm = GeoService.calculateHaversineKm(params.pickupLat, params.pickupLng, driver.lat, driver.lng);
        if (distKm <= params.maxRadiusKm) {
            counts.set(svc, (counts.get(svc) ?? 0) + 1);
        }
    }

    let best: DispatchAlternativeOption | null = null;
    for (const [serviceType, count] of counts.entries()) {
        if (!best || count > best.count) {
            best = { serviceType, count };
        }
    }
    return best;
}

export function buildNextOfferState(params: {
    candidates: readonly DispatchDriverCandidate[];
    pickupLat: number;
    pickupLng: number;
    rejectingDriverId?: string | null;
    existingRejectedIds?: readonly string[];
    busyDriverIds?: readonly string[];
    preferredServiceType?: string | null;
    maxRadiusKm?: number;
    strictServiceMatch?: boolean;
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
        params.preferredServiceType,
        {
            maxRadiusKm: params.maxRadiusKm,
            strictServiceMatch: params.strictServiceMatch,
        }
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
