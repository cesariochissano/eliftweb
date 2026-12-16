import { normalizeSearchText, type PlaceCategory } from './mz-places.data.ts';

export interface MapTileConfig {
    url: string;
    attribution: string;
    isCustomTiles: boolean;
    isMapbox: boolean;
}

export interface MapboxSuggestionItem {
    mapboxId: string;
    sessionToken: string;
    title: string;
    subtitle: string;
    address: string;
    placeKind: 'poi' | 'address' | 'street' | 'neighborhood';
    category: PlaceCategory;
    distanceKm?: number;
}

export interface MapboxRetrievedPlace {
    lat: number;
    lng: number;
    title: string;
    subtitle: string;
    address: string;
}

interface RawMapboxSuggestion {
    mapbox_id?: string;
    name?: string;
    feature_type?: string;
    full_address?: string;
    place_formatted?: string;
    address?: string;
    distance?: number;
    poi_category?: string[];
    poi_category_ids?: string[];
}

interface RawMapboxFeature {
    geometry?: {
        coordinates?: [number, number];
    };
    properties?: {
        name?: string;
        full_address?: string;
        place_formatted?: string;
        address?: string;
    };
}

const DEFAULT_OSM_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const MAPBOX_ATTRIBUTION =
    '&copy; <a href="https://www.mapbox.com/about/maps/">Mapbox</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

const MAPBOX_TOKEN_PLACEHOLDERS = new Set([
    '',
    'INSERIR_TOKEN_AQUI',
    'your-mapbox-token',
    'your-mapbox-access-token',
]);

const CIRCUIT_OPEN_MS = 15 * 60 * 1000;
let circuitOpenUntilMs = 0;

const suggestCache = new Map<string, { expiresAt: number; items: MapboxSuggestionItem[] }>();
const retrieveCache = new Map<string, MapboxRetrievedPlace>();
const SUGGEST_CACHE_TTL_MS = 3 * 60 * 1000;

function readEnvValue(key: string): unknown {
    return (import.meta as { env?: Record<string, unknown> }).env?.[key];
}

function isInsideMozambiqueBounds(lat: number, lng: number): boolean {
    return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -27.1 && lat <= -10.2 && lng >= 30.0 && lng <= 41.2;
}

export function getMapboxAccessToken(rawToken?: unknown): string {
    const candidate = typeof rawToken === 'string' ? rawToken : readEnvValue('VITE_MAPBOX_ACCESS_TOKEN');
    if (typeof candidate !== 'string') return '';
    const normalized = candidate.trim();
    if (!normalized || MAPBOX_TOKEN_PLACEHOLDERS.has(normalized)) return '';
    if (normalized.startsWith('INSERIR_') || normalized.startsWith('your-')) return '';
    // Only public pk.* tokens are safe in client bundles
    if (!normalized.startsWith('pk.')) return '';
    return normalized;
}

export function hasMapboxAccessToken(rawToken?: unknown): boolean {
    return getMapboxAccessToken(rawToken).length > 0;
}

export function isMapboxCircuitOpen(nowMs = Date.now()): boolean {
    return nowMs < circuitOpenUntilMs;
}

export function markMapboxQuotaLimited(nowMs = Date.now()): void {
    circuitOpenUntilMs = nowMs + CIRCUIT_OPEN_MS;
}

export function resetMapboxCircuitForTests(): void {
    circuitOpenUntilMs = 0;
    suggestCache.clear();
    retrieveCache.clear();
}

export function createMapboxSessionToken(): string {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
        return globalThis.crypto.randomUUID();
    }
    return `elift-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getMapTileConfig(options?: {
    explicitTileUrl?: unknown;
    mapboxToken?: unknown;
    nowMs?: number;
}): MapTileConfig {
    const rawExplicit =
        options && 'explicitTileUrl' in options ? options.explicitTileUrl : readEnvValue('VITE_MAP_TILE_URL');
    const explicitUrl = typeof rawExplicit === 'string' ? rawExplicit.trim() : '';

    if (explicitUrl) {
        return {
            url: explicitUrl,
            attribution: explicitUrl.includes('mapbox')
                ? MAPBOX_ATTRIBUTION
                : explicitUrl.includes('cartocdn')
                    ? `${OSM_ATTRIBUTION} &copy; <a href="https://carto.com/attributions">CARTO</a>`
                    : OSM_ATTRIBUTION,
            isCustomTiles: explicitUrl !== DEFAULT_OSM_TILE_URL,
            isMapbox: explicitUrl.includes('api.mapbox.com'),
        };
    }

    const token = getMapboxAccessToken(options?.mapboxToken);
    if (token && !isMapboxCircuitOpen(options?.nowMs)) {
        return {
            url: `https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/256/{z}/{x}/{y}@2x?access_token=${encodeURIComponent(token)}`,
            attribution: MAPBOX_ATTRIBUTION,
            isCustomTiles: true,
            isMapbox: true,
        };
    }

    return {
        url: DEFAULT_OSM_TILE_URL,
        attribution: OSM_ATTRIBUTION,
        isCustomTiles: false,
        isMapbox: false,
    };
}

function mapMapboxPoiCategory(categories?: string[]): PlaceCategory {
    if (!Array.isArray(categories) || categories.length === 0) return 'other';
    const joined = normalizeSearchText(categories.join(' '));
    if (/(restaurant|food|cafe|coffee|bar|pub|fast_food|bakery)/.test(joined)) return 'restaurant';
    if (/(pharmacy|drugstore)/.test(joined)) return 'pharmacy';
    if (/(hospital|clinic|medical|health|doctor)/.test(joined)) return 'health';
    if (/(school|university|college|education)/.test(joined)) return 'school';
    if (/(gas|fuel|petrol)/.test(joined)) return 'fuel';
    if (/(bank|atm|finance)/.test(joined)) return 'bank';
    if (/(bus|transit|airport|train|station|ferry|port)/.test(joined)) return 'transport';
    if (/(shop|store|mall|supermarket|market|grocery|retail)/.test(joined)) return 'shop';
    if (/(hotel|lodging|museum|park|stadium|monument|church|mosque|beach)/.test(joined)) return 'landmark';
    return 'other';
}

function classifyMapboxFeatureType(featureType?: string): MapboxSuggestionItem['placeKind'] {
    const normalized = (featureType || '').toLowerCase();
    if (normalized === 'poi') return 'poi';
    if (normalized === 'address') return 'address';
    if (normalized === 'street') return 'street';
    return 'neighborhood';
}

function stripLeadingTitle(fullText: string, title: string): string {
    const cleanFull = fullText.trim();
    const cleanTitle = title.trim();
    if (!cleanFull || !cleanTitle) return cleanFull;
    const normFull = normalizeSearchText(cleanFull);
    const normTitle = normalizeSearchText(cleanTitle);
    if (normFull === normTitle) return '';
    if (normFull.startsWith(`${normTitle},`)) {
        return cleanFull.slice(cleanTitle.length + 1).trim();
    }
    return cleanFull;
}

export function parseMapboxSuggestPayload(payload: unknown, sessionToken: string): MapboxSuggestionItem[] {
    const rawSuggestions = (payload as { suggestions?: RawMapboxSuggestion[] } | null)?.suggestions;
    if (!Array.isArray(rawSuggestions)) return [];

    const items: MapboxSuggestionItem[] = [];
    for (const raw of rawSuggestions) {
        if (!raw?.mapbox_id || !raw?.name) continue;
        if ((raw.feature_type || '').toLowerCase() === 'category') continue;

        const title = raw.name.trim();
        const contextText = (raw.full_address || raw.place_formatted || raw.address || '').trim();
        const subtitle = stripLeadingTitle(contextText, title) || (raw.place_formatted?.trim() ?? '');
        const address = contextText || (subtitle ? `${title}, ${subtitle}` : title);
        const placeKind = classifyMapboxFeatureType(raw.feature_type);
        const category: PlaceCategory =
            placeKind === 'neighborhood'
                ? 'neighborhood'
                : mapMapboxPoiCategory([...(raw.poi_category_ids ?? []), ...(raw.poi_category ?? [])]);
        const distanceKm =
            typeof raw.distance === 'number' && Number.isFinite(raw.distance)
                ? Number((raw.distance / 1000).toFixed(2))
                : undefined;

        items.push({
            mapboxId: raw.mapbox_id,
            sessionToken,
            title,
            subtitle,
            address,
            placeKind,
            category,
            distanceKm,
        });
    }

    return items;
}

export function parseMapboxRetrievePayload(
    payload: unknown,
    fallback?: { title?: string; subtitle?: string; address?: string }
): MapboxRetrievedPlace | null {
    const features = (payload as { features?: RawMapboxFeature[] } | null)?.features;
    const first = Array.isArray(features) ? features[0] : null;
    const coords = first?.geometry?.coordinates;
    if (!coords || coords.length < 2) return null;

    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!isInsideMozambiqueBounds(lat, lng)) return null;

    const props = first?.properties;
    const title = (props?.name || fallback?.title || '').trim();
    const rawAddress = (props?.full_address || props?.place_formatted || props?.address || fallback?.address || '').trim();
    const subtitle = stripLeadingTitle(rawAddress, title) || fallback?.subtitle || '';
    const address =
        title && rawAddress && !normalizeSearchText(rawAddress).startsWith(normalizeSearchText(title))
            ? `${title} · ${rawAddress}`
            : rawAddress || title;

    return {
        lat,
        lng,
        title: title || address.split(',')[0] || 'Local selecionado',
        subtitle,
        address,
    };
}

export async function fetchMapboxSuggestions(
    query: string,
    biasCoords: { lat: number; lng: number },
    sessionToken: string,
    signal?: AbortSignal,
    rawToken?: unknown
): Promise<MapboxSuggestionItem[]> {
    const trimmed = query.trim();
    const token = getMapboxAccessToken(rawToken);
    if (trimmed.length < 3 || !token || isMapboxCircuitOpen()) {
        return [];
    }

    const cacheKey = `${normalizeSearchText(trimmed)}|${biasCoords.lat.toFixed(2)},${biasCoords.lng.toFixed(2)}`;
    const cached = suggestCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
        return cached.items;
    }

    const params = new URLSearchParams({
        q: trimmed,
        access_token: token,
        session_token: sessionToken,
        language: 'pt',
        country: 'MZ',
        limit: '6',
        types: 'poi,address,place,locality,neighborhood,street',
        proximity: `${biasCoords.lng.toFixed(5)},${biasCoords.lat.toFixed(5)}`,
    });

    const url = `https://api.mapbox.com/search/searchbox/v1/suggest?${params.toString()}`;
    const response = await fetch(url, { signal });

    if (response.status === 401 || response.status === 402 || response.status === 403 || response.status === 429) {
        markMapboxQuotaLimited();
        return [];
    }

    if (!response.ok) {
        return [];
    }

    const json = (await response.json()) as unknown;
    const parsed = parseMapboxSuggestPayload(json, sessionToken);
    suggestCache.set(cacheKey, { expiresAt: Date.now() + SUGGEST_CACHE_TTL_MS, items: parsed });
    return parsed;
}

export async function retrieveMapboxPlace(
    mapboxId: string,
    sessionToken: string,
    fallback?: { title?: string; subtitle?: string; address?: string },
    rawToken?: unknown
): Promise<MapboxRetrievedPlace | null> {
    if (!mapboxId) return null;

    const cached = retrieveCache.get(mapboxId);
    if (cached) return cached;

    const token = getMapboxAccessToken(rawToken);
    if (!token || isMapboxCircuitOpen()) return null;

    const params = new URLSearchParams({
        access_token: token,
        session_token: sessionToken || createMapboxSessionToken(),
        language: 'pt',
    });

    const url = `https://api.mapbox.com/search/searchbox/v1/retrieve/${encodeURIComponent(mapboxId)}?${params.toString()}`;
    const response = await fetch(url);

    if (response.status === 401 || response.status === 402 || response.status === 403 || response.status === 429) {
        markMapboxQuotaLimited();
        return null;
    }

    if (!response.ok) return null;

    const json = (await response.json()) as unknown;
    const retrieved = parseMapboxRetrievePayload(json, fallback);
    if (retrieved) {
        retrieveCache.set(mapboxId, retrieved);
    }
    return retrieved;
}
