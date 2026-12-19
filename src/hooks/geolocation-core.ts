export type GeoPrecisionTier = 'exact' | 'approximate' | 'unknown';
export type GeoPermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported' | 'unknown';

export const EXACT_ACCURACY_METERS = 35;
export const ACCEPTABLE_ACCURACY_METERS = 100;
export const APPROXIMATE_REGRESSION_METERS = 150;
export const MIN_SIGNIFICANT_MOVE_DEG = 0.00011; // ~12m threshold to avoid GPS jitter
export const ACCURACY_IMPROVEMENT_RATIO = 0.6;
export const RECENT_EXACT_FIX_WINDOW_MS = 45_000;

export interface GeoFixSnapshot {
    latitude: number | null;
    longitude: number | null;
    accuracy: number | null;
    speed: number | null;
    timestamp: number | null;
    loading: boolean;
    error: string | null;
}

export interface IncomingGeoFix {
    latitude: number;
    longitude: number;
    accuracy: number | null;
    speed: number | null;
    timestamp: number;
}

export function classifyPrecisionTier(accuracy: number | null | undefined): GeoPrecisionTier {
    if (typeof accuracy !== 'number' || !Number.isFinite(accuracy) || accuracy <= 0) {
        return 'unknown';
    }
    return accuracy <= ACCEPTABLE_ACCURACY_METERS ? 'exact' : 'approximate';
}

export function isApproximatePosition(accuracy: number | null | undefined): boolean {
    return classifyPrecisionTier(accuracy) === 'approximate';
}

export function formatApproximateRadiusLabel(accuracy: number | null | undefined): string | null {
    if (typeof accuracy !== 'number' || !Number.isFinite(accuracy) || accuracy <= ACCEPTABLE_ACCURACY_METERS) {
        return null;
    }
    if (accuracy >= 1000) {
        return `~${(accuracy / 1000).toFixed(1)} km`;
    }
    return `~${Math.round(accuracy)} m`;
}

/**
 * Decides whether a new geolocation fix should update React state:
 * - Always accepts initial fix, error recovery, or meaningful accuracy gains
 *   (so exact GPS overrides an approximate cell/Wi-Fi fix immediately).
 * - Rejects coarse approximate regressions right after a recent exact GPS fix.
 */
export function shouldAcceptPositionUpdate(prev: GeoFixSnapshot, next: IncomingGeoFix): boolean {
    if (!Number.isFinite(next.latitude) || !Number.isFinite(next.longitude)) {
        return false;
    }

    if (prev.latitude === null || prev.longitude === null || prev.loading || prev.error !== null) {
        return true;
    }

    const prevAcc = typeof prev.accuracy === 'number' && Number.isFinite(prev.accuracy) && prev.accuracy > 0
        ? prev.accuracy
        : null;
    const nextAcc = typeof next.accuracy === 'number' && Number.isFinite(next.accuracy) && next.accuracy > 0
        ? next.accuracy
        : null;

    if (
        prevAcc !== null
        && prevAcc <= EXACT_ACCURACY_METERS
        && prev.timestamp !== null
        && next.timestamp - prev.timestamp < RECENT_EXACT_FIX_WINDOW_MS
        && nextAcc !== null
        && nextAcc > APPROXIMATE_REGRESSION_METERS
    ) {
        return false;
    }

    if (nextAcc !== null && (prevAcc === null || nextAcc <= prevAcc * ACCURACY_IMPROVEMENT_RATIO)) {
        return true;
    }

    return (
        Math.abs(prev.latitude - next.latitude) >= MIN_SIGNIFICANT_MOVE_DEG
        || Math.abs(prev.longitude - next.longitude) >= MIN_SIGNIFICANT_MOVE_DEG
        || prev.speed !== next.speed
    );
}

/**
 * Triggers a fresh reverse geocode both on movement >= 80m and when accuracy
 * improves from coarse/unknown (> 80m) to exact GPS (<= 35m).
 */
export function shouldRefreshReverseGeocode(
    prev: { lat: number; lng: number; accuracy: number | null } | null,
    next: { lat: number; lng: number; accuracy: number | null },
    distanceKmFn: (lat1: number, lng1: number, lat2: number, lng2: number) => number
): boolean {
    if (!prev) return true;
    if (distanceKmFn(prev.lat, prev.lng, next.lat, next.lng) >= 0.08) {
        return true;
    }

    const wasCoarse = prev.accuracy === null || prev.accuracy > 80;
    const isNowExact = next.accuracy !== null && Number.isFinite(next.accuracy) && next.accuracy <= EXACT_ACCURACY_METERS;
    return wasCoarse && isNowExact;
}
