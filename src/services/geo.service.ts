import { getGeocode, getLatLng } from 'use-places-autocomplete';
import {
    normalizeSearchText,
    searchLocalMzPlaces,
    type PlaceCategory,
} from './mz-places.data.ts';
import {
    createMapboxSessionToken,
    fetchMapboxSuggestions,
    retrieveMapboxPlace,
} from './mapbox.service.ts';

export type LocationSource =
    | 'saved'
    | 'catalog'
    | 'mapbox'
    | 'mz-catalog'
    | 'photon'
    | 'nominatim'
    | 'google'
    | 'map';

export type PlaceKind = 'poi' | 'address' | 'street' | 'neighborhood';

export interface LocationResult {
    lat: number | null;
    lng: number | null;
    address: string;
    title?: string;
    subtitle?: string;
    source?: LocationSource;
    placeKind?: PlaceKind;
    category?: PlaceCategory;
    isVerified?: boolean;
    mapboxId?: string;
    sessionToken?: string;
    distanceKm?: number;
}

export interface ResolvedTripLocation {
    lat: number;
    lng: number;
    address: string;
    title: string;
    subtitle: string;
}

export interface RouteEstimate {
    distanceKm: number;
    durationMin: number;
    source: 'osrm' | 'fallback';
}

const GOOGLE_KEY_PLACEHOLDERS = new Set([
    '',
    'INSERIR_API_KEY_AQUI',
    'your-google-maps-api-key',
]);

const EARTH_RADIUS_KM = 6371;
const DEFAULT_MAPUTO_CENTER = { lat: -25.9692, lng: 32.5732 };

function toRadians(value: number): number {
    return (value * Math.PI) / 180;
}

interface NominatimAddress {
    amenity?: string;
    shop?: string;
    leisure?: string;
    tourism?: string;
    historic?: string;
    building?: string;
    office?: string;
    public_transport?: string;
    aeroway?: string;
    commercial?: string;
    road?: string;
    street?: string;
    pedestrian?: string;
    residential?: string;
    house_number?: string;
    suburb?: string;
    neighbourhood?: string;
    quarter?: string;
    village?: string;
    hamlet?: string;
    city_district?: string;
    municipality?: string;
    city?: string;
    town?: string;
    county?: string;
    state?: string;
    country_code?: string;
}

interface NominatimItem {
    name?: string;
    namedetails?: { name?: string; 'name:pt'?: string };
    class?: string;
    type?: string;
    lat?: string | number;
    lon?: string | number;
    display_name?: string;
    address?: NominatimAddress;
}

interface PhotonProperties {
    name?: string;
    osm_key?: string;
    osm_value?: string;
    type?: string;
    street?: string;
    housenumber?: string;
    district?: string;
    locality?: string;
    suburb?: string;
    city?: string;
    county?: string;
    state?: string;
    country?: string;
    countrycode?: string;
}

interface PhotonFeature {
    geometry?: {
        coordinates?: [number, number];
    };
    properties?: PhotonProperties;
}

function isInsideMozambiqueBounds(lat: number, lng: number): boolean {
    return lat >= -27.1 && lat <= -10.2 && lng >= 30.0 && lng <= 41.2;
}

function appendUniquePart(parts: string[], candidate?: string | null): void {
    const trimmed = typeof candidate === 'string' ? candidate.trim() : '';
    if (!trimmed) return;
    const normCandidate = normalizeSearchText(trimmed);
    const alreadyExists = parts.some((existing) => {
        const normExisting = normalizeSearchText(existing);
        return normExisting === normCandidate || normExisting.includes(normCandidate);
    });
    if (!alreadyExists) parts.push(trimmed);
}

export function formatSavedPlaceDisplayAddress(name?: string | null, address?: string | null): string {
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanAddr = typeof address === 'string' ? address.trim() : '';
    if (!cleanName) return cleanAddr;
    if (!cleanAddr) return cleanName;
    const normName = normalizeSearchText(cleanName);
    const normAddr = normalizeSearchText(cleanAddr);
    if (normAddr === normName || normAddr.startsWith(`${normName} ·`) || normAddr.startsWith(`${normName},`)) {
        return cleanAddr;
    }
    return `${cleanName} · ${cleanAddr}`;
}

export function formatNominatimAddressParts(item: NominatimItem | null | undefined): {
    title: string;
    subtitle: string;
    address: string;
    placeKind: PlaceKind;
} {
    const addr = item?.address || {};
    const poi =
        item?.namedetails?.['name:pt']
        || item?.namedetails?.name
        || item?.name
        || addr.amenity
        || addr.shop
        || addr.leisure
        || addr.tourism
        || addr.historic
        || addr.aeroway
        || addr.commercial
        || addr.building
        || addr.office
        || addr.public_transport;

    const roadBase = addr.road || addr.street || addr.pedestrian || addr.residential;
    const roadWithNumber = roadBase && addr.house_number ? `${roadBase}, n.º ${addr.house_number}` : roadBase;
    const neighbourhood = addr.neighbourhood || addr.quarter || addr.suburb || addr.village || addr.hamlet;
    const district = addr.city_district;
    const city = addr.city || addr.town || addr.municipality || addr.county;
    const state = addr.state;

    const osmClass = (item?.class || '').toLowerCase();
    const isAdminBoundaryOrPlace = osmClass === 'place' || osmClass === 'boundary';
    let placeKind: PlaceKind = 'neighborhood';

    let title = poi?.trim() || '';
    const subtitleParts: string[] = [];

    if (title) {
        appendUniquePart(subtitleParts, roadWithNumber);
        placeKind = osmClass === 'highway'
            ? 'street'
            : isAdminBoundaryOrPlace
                ? 'neighborhood'
                : 'poi';
    } else if (roadWithNumber) {
        title = roadWithNumber;
        placeKind = 'street';
    } else if (neighbourhood) {
        title = neighbourhood;
        placeKind = 'neighborhood';
    } else if (district) {
        title = district;
        placeKind = 'neighborhood';
    } else if (city) {
        title = city;
        placeKind = 'neighborhood';
    }

    appendUniquePart(subtitleParts, neighbourhood);
    if (district && normalizeSearchText(district) !== normalizeSearchText(title)) {
        appendUniquePart(subtitleParts, district);
    }
    if (city && normalizeSearchText(city) !== normalizeSearchText(title)) {
        appendUniquePart(subtitleParts, city);
    }
    if (state && normalizeSearchText(state) !== normalizeSearchText(city || '')) {
        appendUniquePart(subtitleParts, state);
    }

    if (!title) {
        const fallbackParts = (item?.display_name || '')
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean)
            .slice(0, 4);
        const fallbackTitle = fallbackParts[0] || '';
        const fallbackSubtitle = fallbackParts.slice(1).join(', ');
        return {
            title: fallbackTitle,
            subtitle: fallbackSubtitle,
            address: fallbackParts.join(', '),
            placeKind,
        };
    }

    const subtitle = subtitleParts.slice(0, 3).join(', ');
    const address = subtitle ? `${title}, ${subtitle}` : title;
    return { title, subtitle, address, placeKind };
}

export function formatPhotonAddressParts(props: PhotonProperties | null | undefined): {
    title: string;
    subtitle: string;
    address: string;
    placeKind: PlaceKind;
} {
    if (!props) return { title: '', subtitle: '', address: '', placeKind: 'neighborhood' };
    const roadWithNumber = props.street && props.housenumber
        ? `${props.street}, n.º ${props.housenumber}`
        : props.street;
    const neighborhood = props.locality || props.suburb || props.district;
    const city = props.city || props.county;
    const state = props.state;

    const osmKey = (props.osm_key || '').toLowerCase();
    const photonType = (props.type || '').toLowerCase();
    const isPoiKey = ['amenity', 'shop', 'tourism', 'leisure', 'office', 'craft', 'healthcare', 'building'].includes(osmKey);
    const isNamedNonArea = Boolean(props.name?.trim())
        && !['street', 'locality', 'district', 'city', 'county', 'state'].includes(photonType)
        && osmKey !== 'place'
        && osmKey !== 'boundary'
        && osmKey !== 'highway';

    let placeKind: PlaceKind = 'neighborhood';
    let title = props.name?.trim() || '';
    const subtitleParts: string[] = [];

    if (title) {
        appendUniquePart(subtitleParts, roadWithNumber);
        placeKind = isPoiKey || isNamedNonArea
            ? 'poi'
            : osmKey === 'highway' || photonType === 'street'
                ? 'street'
                : 'neighborhood';
    } else if (roadWithNumber) {
        title = roadWithNumber;
        placeKind = 'street';
    } else if (neighborhood) {
        title = neighborhood;
        placeKind = 'neighborhood';
    } else if (city) {
        title = city;
        placeKind = 'neighborhood';
    }

    appendUniquePart(subtitleParts, neighborhood);
    if (city && normalizeSearchText(city) !== normalizeSearchText(title)) {
        appendUniquePart(subtitleParts, city);
    }
    if (state && normalizeSearchText(state) !== normalizeSearchText(city || '')) {
        appendUniquePart(subtitleParts, state);
    }

    const subtitle = subtitleParts.slice(0, 3).join(', ');
    const address = subtitle ? `${title}, ${subtitle}` : title;
    return { title, subtitle, address, placeKind };
}

function getSourceBaseScore(candidate: LocationResult): number {
    switch (candidate.source) {
        case 'saved':
            return 120;
        case 'catalog':
            return candidate.isVerified !== false ? 48 : 34;
        case 'mz-catalog':
            return 38;
        case 'mapbox':
            return 34;
        case 'google':
            return 32;
        case 'photon':
        case 'nominatim':
        default:
            return 10;
    }
}

function getKindScore(kind?: PlaceKind, category?: PlaceCategory): number {
    if (category === 'neighborhood' || kind === 'neighborhood') return 0;
    if (kind === 'street') return 8;
    if (kind === 'address') return 28;
    return 58; // 'poi' or unspecified non-neighborhood catalog item
}

export function dedupeLocationResults(candidates: LocationResult[]): LocationResult[] {
    const deduped: LocationResult[] = [];
    for (const candidate of candidates) {
        const candidateTitle = normalizeSearchText(candidate.title || candidate.address.split(',')[0]);
        const duplicate = deduped.some((existing) => {
            const existingTitle = normalizeSearchText(existing.title || existing.address.split(',')[0]);
            if (
                existing.lat !== null
                && existing.lng !== null
                && candidate.lat !== null
                && candidate.lng !== null
            ) {
                const distKm = GeoService.calculateHaversineKm(existing.lat, existing.lng, candidate.lat, candidate.lng);
                return distKm < 0.14 && (existingTitle === candidateTitle || !candidate.subtitle);
            }
            return existingTitle === candidateTitle;
        });

        if (!duplicate) {
            deduped.push(candidate);
        }
    }
    return deduped;
}

export function resolveCandidateDistanceKm(
    item: LocationResult,
    biasCoords: { lat: number; lng: number } = DEFAULT_MAPUTO_CENTER
): number | undefined {
    if (typeof item.distanceKm === 'number' && Number.isFinite(item.distanceKm)) {
        return item.distanceKm;
    }
    if (
        item.lat !== null
        && item.lng !== null
        && GeoService.isValidCoordinates(item.lat, item.lng)
    ) {
        return GeoService.calculateHaversineKm(biasCoords.lat, biasCoords.lng, item.lat, item.lng);
    }
    return undefined;
}

export function rankLocationResults(
    results: LocationResult[],
    query: string,
    biasCoords: { lat: number; lng: number } = DEFAULT_MAPUTO_CENTER
): LocationResult[] {
    const normalizedQuery = normalizeSearchText(query);
    const tokens = normalizedQuery.split(/\s+/).filter(Boolean);

    const scoreCandidate = (item: LocationResult, distanceKm?: number): number => {
        const title = normalizeSearchText(item.title || item.address);
        const full = normalizeSearchText(`${item.title || ''} ${item.subtitle || ''} ${item.address}`);

        let textScore = 0;
        if (title === normalizedQuery) textScore = 150;
        else if (title.startsWith(normalizedQuery)) textScore = 100;
        else if (title.includes(normalizedQuery)) textScore = 65;
        else if (tokens.length > 0 && tokens.every((tok) => title.includes(tok))) textScore = 45;
        else if (full.includes(normalizedQuery)) textScore = 30;
        else if (tokens.length > 0 && tokens.every((tok) => full.includes(tok))) textScore = 18;

        const kindScore = getKindScore(item.placeKind, item.category);
        const sourceScore = getSourceBaseScore(item);
        const proximityScore =
            typeof distanceKm === 'number' && Number.isFinite(distanceKm)
                ? Math.max(0, 24 - distanceKm * 0.45)
                : 8;

        return textScore + kindScore + sourceScore + proximityScore;
    };

    return results
        .map((item) => {
            const distanceKm = resolveCandidateDistanceKm(item, biasCoords);
            const enriched = distanceKm !== undefined && item.distanceKm === undefined
                ? { ...item, distanceKm }
                : item;
            return {
                item: enriched,
                score: scoreCandidate(enriched, distanceKm),
            };
        })
        .sort((a, b) => b.score - a.score)
        .map((entry) => entry.item);
}

export const GeoService = {
    hasGoogleMapsApiKey(rawKey?: unknown): boolean {
        const candidate = typeof rawKey === 'string'
            ? rawKey
            : ((import.meta as { env?: Record<string, unknown> }).env?.VITE_GOOGLE_MAPS_API_KEY);
        if (typeof candidate !== 'string') return false;
        const normalized = candidate.trim();
        if (!normalized || GOOGLE_KEY_PLACEHOLDERS.has(normalized)) return false;
        return !normalized.startsWith('INSERIR_') && !normalized.startsWith('your-');
    },

    isValidCoordinates(lat: unknown, lng: unknown): lat is number {
        return typeof lat === 'number'
            && typeof lng === 'number'
            && Number.isFinite(lat)
            && Number.isFinite(lng)
            && lat >= -90
            && lat <= 90
            && lng >= -180
            && lng <= 180
            && (lat !== 0 || lng !== 0);
    },

    isInsideMozambique(lat: number, lng: number): boolean {
        return this.isValidCoordinates(lat, lng) && isInsideMozambiqueBounds(lat, lng);
    },

    calculateHaversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
        const dLat = toRadians(lat2 - lat1);
        const dLon = toRadians(lng2 - lng1);
        const a =
            Math.sin(dLat / 2) * Math.sin(dLat / 2)
            + Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2))
            * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return EARTH_RADIUS_KM * c;
    },

    calculateBearing(
        from: { lat: number; lng: number },
        to: { lat: number; lng: number }
    ): number {
        if (from.lat === to.lat && from.lng === to.lng) return 0;
        const lat1 = toRadians(from.lat);
        const lat2 = toRadians(to.lat);
        const dLng = toRadians(to.lng - from.lng);
        const y = Math.sin(dLng) * Math.cos(lat2);
        const x = Math.cos(lat1) * Math.sin(lat2)
            - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
        const bearingDeg = (Math.atan2(y, x) * 180) / Math.PI;
        return (bearingDeg + 360) % 360;
    },

    async getRouteEstimate(
        origin: { lat: number; lng: number },
        destination: { lat: number; lng: number },
        signal?: AbortSignal
    ): Promise<RouteEstimate> {
        const straightLineKm = Math.max(
            0.3,
            this.calculateHaversineKm(origin.lat, origin.lng, destination.lat, destination.lng)
        );
        const fallbackEstimate: RouteEstimate = {
            distanceKm: Math.max(0.5, Number((straightLineKm * 1.2).toFixed(1))),
            durationMin: Math.max(5, Math.round(straightLineKm * 3)),
            source: 'fallback',
        };

        const timeoutController = new AbortController();
        const timeoutId = setTimeout(() => timeoutController.abort(), 4500);
        const onExternalAbort = () => timeoutController.abort();
        signal?.addEventListener('abort', onExternalAbort, { once: true });

        try {
            const url = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=false`;
            const response = await fetch(url, { signal: timeoutController.signal });
            if (!response.ok) return fallbackEstimate;
            const data = await response.json();
            const route = data?.routes?.[0];
            if (!route || !Number.isFinite(route.distance) || !Number.isFinite(route.duration)) {
                return fallbackEstimate;
            }
            const distanceKm = Math.max(0.3, Number((route.distance / 1000).toFixed(1)));
            const durationMin = Math.max(2, Math.round(route.duration / 60));
            return { distanceKm, durationMin, source: 'osrm' };
        } catch {
            return fallbackEstimate;
        } finally {
            clearTimeout(timeoutId);
            signal?.removeEventListener('abort', onExternalAbort);
        }
    },

    async reverseGeocode(lat: number, lng: number): Promise<string> {
        if (!this.isValidCoordinates(lat, lng)) return '';

        const fallbackLabel = `Local (${lat.toFixed(4)}, ${lng.toFixed(4)})`;

        try {
            const response = await fetch(
                `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&namedetails=1`,
                { headers: { 'Accept-Language': 'pt' } }
            );
            if (response.ok) {
                const data = (await response.json()) as NominatimItem;
                const formatted = formatNominatimAddressParts(data).address;
                if (formatted) return formatted;
            }
        } catch {
            // Try Photon reverse below
        }

        try {
            const photonResp = await fetch(
                `https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&lang=pt`
            );
            if (photonResp.ok) {
                const json = (await photonResp.json()) as { features?: PhotonFeature[] };
                const props = json?.features?.[0]?.properties;
                const formatted = formatPhotonAddressParts(props).address;
                if (formatted) return formatted;
            }
        } catch {
            // Ignore and check nearest known MZ landmark
        }

        const nearbyCatalog = searchLocalMzPlaces('Maputo', { lat, lng });
        if (nearbyCatalog.length > 0) {
            const closest = nearbyCatalog[0];
            if (this.calculateHaversineKm(lat, lng, closest.lat, closest.lng) <= 1.2) {
                return `Próximo a ${closest.address}`;
            }
        }

        return fallbackLabel;
    },

    async searchPlaces(
        query: string,
        signal?: AbortSignal,
        biasCoords?: { lat: number; lng: number } | null,
        options?: { sessionToken?: string }
    ): Promise<LocationResult[]> {
        const trimmed = query.trim();
        if (trimmed.length < 2) return [];

        const bias = biasCoords && this.isValidCoordinates(biasCoords.lat, biasCoords.lng)
            ? biasCoords
            : DEFAULT_MAPUTO_CENTER;
        const sessionToken = options?.sessionToken || createMapboxSessionToken();

        const localCatalogResults: LocationResult[] = searchLocalMzPlaces(trimmed, bias).map((item) => ({
            lat: item.lat,
            lng: item.lng,
            title: item.title,
            subtitle: item.subtitle,
            address: item.address,
            source: 'mz-catalog',
            placeKind: item.category === 'neighborhood' ? 'neighborhood' : 'poi',
            category: item.category,
            isVerified: true,
        }));

        const viewbox = `${(bias.lng - 0.35).toFixed(4)},${(bias.lat + 0.35).toFixed(4)},${(bias.lng + 0.35).toFixed(4)},${(bias.lat - 0.35).toFixed(4)}`;

        const fetchSupabaseCatalog = async (): Promise<LocationResult[]> => {
            const hasSupabaseEnv = Boolean(
                (import.meta as { env?: Record<string, unknown> }).env?.VITE_SUPABASE_URL
            );
            if (!hasSupabaseEnv) return [];
            try {
                const { searchPublicPlacesCatalog } = await import('./places-catalog.service');
                const rows = await searchPublicPlacesCatalog(trimmed, bias);
                return rows.map((row) => ({
                    lat: row.lat,
                    lng: row.lng,
                    title: row.name,
                    subtitle: row.address,
                    address: formatSavedPlaceDisplayAddress(row.name, row.address),
                    source: 'catalog',
                    placeKind: row.category === 'neighborhood' ? 'neighborhood' : 'poi',
                    category: row.category,
                    isVerified: row.isVerified,
                }));
            } catch {
                return [];
            }
        };

        const fetchMapbox = async (): Promise<LocationResult[]> => {
            if (trimmed.length < 3) return [];
            const items = await fetchMapboxSuggestions(trimmed, bias, sessionToken, signal);
            return items.map((item) => ({
                lat: null,
                lng: null,
                title: item.title,
                subtitle: item.subtitle,
                address: item.address,
                source: 'mapbox',
                placeKind: item.placeKind,
                category: item.category,
                mapboxId: item.mapboxId,
                sessionToken: item.sessionToken,
                distanceKm: item.distanceKm,
            }));
        };

        const fetchPhoton = async (): Promise<LocationResult[]> => {
            const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(trimmed)}&lat=${bias.lat}&lon=${bias.lng}&limit=10&bbox=30.0,-27.1,41.2,-10.2`;
            const response = await fetch(url, { signal });
            if (!response.ok) throw new Error('Photon search failed');
            const data = (await response.json()) as { features?: PhotonFeature[] };
            const features = Array.isArray(data?.features) ? data.features : [];
            return features
                .map((feature): LocationResult | null => {
                    const coords = feature.geometry?.coordinates;
                    if (!coords || coords.length < 2) return null;
                    const lng = Number(coords[0]);
                    const lat = Number(coords[1]);
                    if (!this.isValidCoordinates(lat, lng) || !isInsideMozambiqueBounds(lat, lng)) return null;
                    const cc = feature.properties?.countrycode?.toUpperCase();
                    if (cc && cc !== 'MZ') return null;
                    const parts = formatPhotonAddressParts(feature.properties);
                    if (!parts.address) return null;
                    return {
                        lat,
                        lng,
                        title: parts.title,
                        subtitle: parts.subtitle,
                        address: parts.address,
                        source: 'photon',
                        placeKind: parts.placeKind,
                    };
                })
                .filter((item): item is LocationResult => item !== null);
        };

        const fetchNominatim = async (): Promise<LocationResult[]> => {
            const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(trimmed)}&limit=10&addressdetails=1&namedetails=1&countrycodes=mz&viewbox=${encodeURIComponent(viewbox)}`;
            const response = await fetch(url, {
                headers: { 'Accept-Language': 'pt' },
                signal,
            });
            if (!response.ok) throw new Error('Nominatim search failed');
            const data = (await response.json()) as NominatimItem[];
            return data
                .map((item): LocationResult | null => {
                    const lat = parseFloat(String(item.lat ?? ''));
                    const lng = parseFloat(String(item.lon ?? ''));
                    if (!this.isValidCoordinates(lat, lng)) return null;
                    const parts = formatNominatimAddressParts(item);
                    const finalAddress = parts.address || item.display_name || trimmed;
                    return {
                        lat,
                        lng,
                        title: parts.title || finalAddress.split(',')[0],
                        subtitle: parts.subtitle || finalAddress,
                        address: finalAddress,
                        source: 'nominatim',
                        placeKind: parts.placeKind,
                    };
                })
                .filter((item): item is LocationResult => item !== null);
        };

        const settled = await Promise.allSettled([
            fetchSupabaseCatalog(),
            fetchMapbox(),
            fetchPhoton(),
            fetchNominatim(),
        ]);
        if (signal?.aborted) {
            throw new DOMException('Aborted', 'AbortError');
        }

        const catalogRes = settled[0].status === 'fulfilled' ? settled[0].value : [];
        const mapboxRes = settled[1].status === 'fulfilled' ? settled[1].value : [];
        const photonRes = settled[2].status === 'fulfilled' ? settled[2].value : [];
        const nominatimRes = settled[3].status === 'fulfilled' ? settled[3].value : [];

        const bothOsmFailed = settled[2].status === 'rejected' && settled[3].status === 'rejected';
        const combined = [...catalogRes, ...localCatalogResults, ...mapboxRes, ...photonRes, ...nominatimRes];

        if (bothOsmFailed && combined.length === 0) {
            throw new Error('Não foi possível pesquisar endereços em linha. Verifique a sua ligação.');
        }

        const deduped = dedupeLocationResults(combined);
        return rankLocationResults(deduped, trimmed, bias).slice(0, 12);
    },

    async resolveLocationSelection(item: LocationResult): Promise<ResolvedTripLocation | null> {
        if (item.lat !== null && item.lng !== null && this.isValidCoordinates(item.lat, item.lng)) {
            return {
                lat: item.lat,
                lng: item.lng,
                address: item.address,
                title: item.title || item.address.split(',')[0] || 'Local selecionado',
                subtitle: item.subtitle || '',
            };
        }

        if (item.mapboxId) {
            return retrieveMapboxPlace(item.mapboxId, item.sessionToken || '', {
                title: item.title,
                subtitle: item.subtitle,
                address: item.address,
            });
        }

        return null;
    },

    async resolveGooglePlaceId(placeId: string, description: string): Promise<ResolvedTripLocation | null> {
        if (!this.hasGoogleMapsApiKey()) return null;
        try {
            const results = await getGeocode({ placeId });
            const { lat, lng } = await getLatLng(results[0]);
            const parts = description.split(',').map((s) => s.trim());
            return {
                lat,
                lng,
                title: parts[0] || description,
                subtitle: parts.slice(1).join(', '),
                address: description,
            };
        } catch (error) {
            console.error('GeoService Google Resolve Error:', error);
            return null;
        }
    },

    formatAddress(item: NominatimItem | null | undefined): string {
        return formatNominatimAddressParts(item).address;
    },
};
