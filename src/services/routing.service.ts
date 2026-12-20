import {
    getMapboxAccessToken,
    isMapboxCircuitOpen,
    markMapboxQuotaLimited,
} from './mapbox.service.ts';

export interface LatLngPoint {
    lat: number;
    lng: number;
}

export interface DirectionsRawStep {
    distance?: number;
    duration?: number;
    name?: string;
    maneuver?: {
        type?: string;
        modifier?: string;
        exit?: number;
        location?: [number, number];
    };
}

export interface RawDirectionsRoute {
    distance?: number;
    duration?: number;
    geometry?: {
        coordinates?: [number, number][];
    };
    legs?: Array<{
        steps?: DirectionsRawStep[];
    }>;
}

export interface RoadRouteResult {
    rawRoute: RawDirectionsRoute | null;
    coordsLngLat: [number, number][];
    coordsLatLng: [number, number][];
    distanceMeters: number;
    durationSeconds: number;
    source: 'mapbox' | 'osrm' | 'fallback';
}

const ROUTE_CACHE_TTL_MS = 2 * 60 * 1000;
const ROUTE_REQUEST_TIMEOUT_MS = 6500;
const MAX_ROUTE_CACHE_ENTRIES = 80;
const MAX_WAYPOINTS_WITH_ENDPOINTS = 25;

const routeCache = new Map<string, { expiresAt: number; result: RoadRouteResult }>();
const inFlightRoutes = new Map<string, Promise<RoadRouteResult>>();

function isValidLatLng(point: LatLngPoint | null | undefined): point is LatLngPoint {
    return (
        Boolean(point)
        && Number.isFinite(point!.lat)
        && Number.isFinite(point!.lng)
        && Math.abs(point!.lat) <= 90
        && Math.abs(point!.lng) <= 180
        && (Math.abs(point!.lat) > 0.0001 || Math.abs(point!.lng) > 0.0001)
    );
}

function haversineKm(a: LatLngPoint, b: LatLngPoint): number {
    const earthRadiusKm = 6371;
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const sinLat = Math.sin(dLat / 2);
    const sinLng = Math.sin(dLng / 2);
    const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
    return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function buildDirectionsRouteKey(points: LatLngPoint[]): string {
    return points.map((pt) => `${pt.lat.toFixed(4)},${pt.lng.toFixed(4)}`).join('->');
}

export function clearRoutingCacheForTests(): void {
    routeCache.clear();
    inFlightRoutes.clear();
}

export function parseRawDirectionsRoute(
    rawRoute: RawDirectionsRoute | null | undefined,
    source: 'mapbox' | 'osrm'
): RoadRouteResult | null {
    const coords = Array.isArray(rawRoute?.geometry?.coordinates)
        ? rawRoute.geometry.coordinates.filter(
              (c): c is [number, number] =>
                  Array.isArray(c)
                  && c.length >= 2
                  && Number.isFinite(Number(c[0]))
                  && Number.isFinite(Number(c[1]))
          )
        : [];

    if (coords.length < 2) return null;

    const coordsLngLat: [number, number][] = coords.map((c) => [Number(c[0]), Number(c[1])]);
    const coordsLatLng: [number, number][] = coords.map((c) => [Number(c[1]), Number(c[0])]);
    const rawDistance = Number(rawRoute?.distance);
    const rawDuration = Number(rawRoute?.duration);

    return {
        rawRoute: rawRoute ?? null,
        coordsLngLat,
        coordsLatLng,
        distanceMeters: Number.isFinite(rawDistance) && rawDistance > 0 ? Math.round(rawDistance) : 500,
        durationSeconds: Number.isFinite(rawDuration) && rawDuration > 0 ? Math.round(rawDuration) : 120,
        source,
    };
}

function buildFallbackRoute(points: LatLngPoint[]): RoadRouteResult {
    const valid = points.filter((p) => isValidLatLng(p));
    const straightKm = valid.length >= 2
        ? Math.max(0.3, haversineKm(valid[0], valid[valid.length - 1]))
        : 0.5;
    const distanceMeters = Math.round(Math.max(500, straightKm * 1200));
    const durationSeconds = Math.max(120, Math.round(straightKm * 3 * 60));

    return {
        rawRoute: null,
        coordsLngLat: valid.map((p) => [p.lng, p.lat]),
        coordsLatLng: valid.map((p) => [p.lat, p.lng]),
        distanceMeters,
        durationSeconds,
        source: 'fallback',
    };
}

async function fetchJsonWithTimeout(
    url: string,
    timeoutMs: number
): Promise<{ ok: boolean; status: number; data: { code?: string; routes?: RawDirectionsRoute[] } | null }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) {
            return { ok: false, status: res.status, data: null };
        }
        const data = (await res.json()) as { code?: string; routes?: RawDirectionsRoute[] };
        return { ok: true, status: res.status, data };
    } catch {
        return { ok: false, status: 0, data: null };
    } finally {
        clearTimeout(timer);
    }
}

async function requestRoadDirections(points: LatLngPoint[]): Promise<RoadRouteResult> {
    const capped =
        points.length <= MAX_WAYPOINTS_WITH_ENDPOINTS
            ? points
            : [points[0], ...points.slice(1, MAX_WAYPOINTS_WITH_ENDPOINTS - 1), points[points.length - 1]];
    const coordsPath = capped.map((pt) => `${pt.lng},${pt.lat}`).join(';');

    // 1. Primary provider: Mapbox Directions API when a public pk.* token is active
    const mapboxToken = getMapboxAccessToken();
    if (mapboxToken && !isMapboxCircuitOpen()) {
        const mapboxUrl =
            `https://api.mapbox.com/directions/v5/mapbox/driving/${coordsPath}`
            + `?alternatives=false&geometries=geojson&overview=full&steps=true&language=pt`
            + `&access_token=${encodeURIComponent(mapboxToken)}`;

        const mapboxRes = await fetchJsonWithTimeout(mapboxUrl, ROUTE_REQUEST_TIMEOUT_MS);
        if (
            mapboxRes.status === 401
            || mapboxRes.status === 402
            || mapboxRes.status === 403
            || mapboxRes.status === 429
        ) {
            markMapboxQuotaLimited();
        } else if (mapboxRes.ok && mapboxRes.data?.routes?.[0]) {
            const parsed = parseRawDirectionsRoute(mapboxRes.data.routes[0], 'mapbox');
            if (parsed) return parsed;
        }
    }

    // 2. Secondary fallback: public OSRM server
    const osrmUrl =
        `https://router.project-osrm.org/route/v1/driving/${coordsPath}`
        + `?overview=full&geometries=geojson&steps=true`;
    const osrmRes = await fetchJsonWithTimeout(osrmUrl, ROUTE_REQUEST_TIMEOUT_MS);
    if (osrmRes.ok && osrmRes.data?.routes?.[0]) {
        const parsed = parseRawDirectionsRoute(osrmRes.data.routes[0], 'osrm');
        if (parsed) return parsed;
    }

    // 3. Final offline fallback
    return buildFallbackRoute(capped);
}

function awaitWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
    if (!signal) return promise;
    if (signal.aborted) {
        return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'));
    }
    return new Promise<T>((resolve, reject) => {
        const onAbort = () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
        };
        signal.addEventListener('abort', onAbort, { once: true });
        promise.then(
            (val) => {
                signal.removeEventListener('abort', onAbort);
                resolve(val);
            },
            (err) => {
                signal.removeEventListener('abort', onAbort);
                reject(err);
            }
        );
    });
}

function pruneCacheIfNeeded(nowMs: number): void {
    for (const [k, entry] of routeCache.entries()) {
        if (entry.expiresAt <= nowMs) {
            routeCache.delete(k);
        }
    }
    while (routeCache.size >= MAX_ROUTE_CACHE_ENTRIES) {
        const oldestKey = routeCache.keys().next().value;
        if (!oldestKey) break;
        routeCache.delete(oldestKey);
    }
}

/**
 * Fetches a real street route using Mapbox Directions first and OSRM as fallback,
 * deduplicating concurrent requests and caching road geometries cleanly.
 */
export async function fetchRoadRoute(params: {
    start: LatLngPoint;
    end: LatLngPoint;
    waypoints?: LatLngPoint[];
    signal?: AbortSignal;
}): Promise<RoadRouteResult> {
    const allPoints = [params.start, ...(params.waypoints ?? []), params.end].filter((pt) =>
        isValidLatLng(pt)
    );
    if (allPoints.length < 2) {
        return buildFallbackRoute(allPoints);
    }

    const cacheKey = buildDirectionsRouteKey(allPoints);
    const now = Date.now();
    const cached = routeCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
        return cached.result;
    }

    let pending = inFlightRoutes.get(cacheKey);
    if (!pending) {
        pending = requestRoadDirections(allPoints)
            .then((result) => {
                if (result.source !== 'fallback') {
                    pruneCacheIfNeeded(Date.now());
                    routeCache.set(cacheKey, {
                        expiresAt: Date.now() + ROUTE_CACHE_TTL_MS,
                        result,
                    });
                }
                return result;
            })
            .finally(() => {
                inFlightRoutes.delete(cacheKey);
            });
        inFlightRoutes.set(cacheKey, pending);
    }

    return awaitWithAbort(pending, params.signal);
}
