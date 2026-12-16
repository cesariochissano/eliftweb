import { getGeocode, getLatLng } from 'use-places-autocomplete';
import { normalizeSearchText, searchLocalMzPlaces } from './mz-places.data.ts';

export type LocationSource = 'google' | 'photon' | 'nominatim' | 'mz-catalog' | 'map';

export interface LocationResult {
    lat: number;
    lng: number;
    address: string;
    title?: string;
    subtitle?: string;
    source?: LocationSource;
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
    lat?: string | number;
    lon?: string | number;
    display_name?: string;
    address?: NominatimAddress;
}

interface PhotonProperties {
    name?: string;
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

export function formatNominatimAddressParts(item: NominatimItem | null | undefined): {
    title: string;
    subtitle: string;
    address: string;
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

    let title = poi?.trim() || '';
    const subtitleParts: string[] = [];

    if (title) {
        appendUniquePart(subtitleParts, roadWithNumber);
    } else if (roadWithNumber) {
        title = roadWithNumber;
    } else if (neighbourhood) {
        title = neighbourhood;
    } else if (district) {
        title = district;
    } else if (city) {
        title = city;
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
        };
    }

    const subtitle = subtitleParts.slice(0, 3).join(', ');
    const address = subtitle ? `${title}, ${subtitle}` : title;
    return { title, subtitle, address };
}

export function formatPhotonAddressParts(props: PhotonProperties | null | undefined): {
    title: string;
    subtitle: string;
    address: string;
} {
    if (!props) return { title: '', subtitle: '', address: '' };
    const roadWithNumber = props.street && props.housenumber
        ? `${props.street}, n.º ${props.housenumber}`
        : props.street;
    const neighborhood = props.locality || props.suburb || props.district;
    const city = props.city || props.county;
    const state = props.state;

    let title = props.name?.trim() || '';
    const subtitleParts: string[] = [];

    if (title) {
        appendUniquePart(subtitleParts, roadWithNumber);
    } else if (roadWithNumber) {
        title = roadWithNumber;
    } else if (neighborhood) {
        title = neighborhood;
    } else if (city) {
        title = city;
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
    return { title, subtitle, address };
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
        const hasLoadedGoogle = Boolean((globalThis as { google?: { maps?: unknown } }).google?.maps);

        if (this.hasGoogleMapsApiKey() && hasLoadedGoogle) {
            try {
                const results = await getGeocode({ location: { lat, lng } });
                const formatted = results[0]?.formatted_address;
                if (formatted) return formatted;
            } catch {
                // Fall back to OSM reverse providers
            }
        }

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
        biasCoords?: { lat: number; lng: number } | null
    ): Promise<LocationResult[]> {
        const trimmed = query.trim();
        if (trimmed.length < 2) return [];

        const bias = biasCoords && this.isValidCoordinates(biasCoords.lat, biasCoords.lng)
            ? biasCoords
            : DEFAULT_MAPUTO_CENTER;

        const catalogResults: LocationResult[] = searchLocalMzPlaces(trimmed, bias).map((item) => ({
            lat: item.lat,
            lng: item.lng,
            title: item.title,
            subtitle: item.subtitle,
            address: item.address,
            source: 'mz-catalog',
        }));

        const viewbox = `${(bias.lng - 0.35).toFixed(4)},${(bias.lat + 0.35).toFixed(4)},${(bias.lng + 0.35).toFixed(4)},${(bias.lat - 0.35).toFixed(4)}`;

        const fetchPhoton = async (): Promise<LocationResult[]> => {
            const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(trimmed)}&lat=${bias.lat}&lon=${bias.lng}&limit=8&bbox=30.0,-27.1,41.2,-10.2`;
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
                    };
                })
                .filter((item): item is LocationResult => item !== null);
        };

        const fetchNominatim = async (): Promise<LocationResult[]> => {
            const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(trimmed)}&limit=8&addressdetails=1&namedetails=1&countrycodes=mz&viewbox=${encodeURIComponent(viewbox)}`;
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
                    };
                })
                .filter((item): item is LocationResult => item !== null);
        };

        const fetchGoogle = async (): Promise<LocationResult[]> => {
            type AutocompleteCtor = new () => {
                getPlacePredictions: (
                    req: { input: string; componentRestrictions: { country: string } },
                    cb: (predictions: Array<{ place_id: string; description: string }> | null) => void
                ) => void;
            };
            const googleMaps = (globalThis as { google?: { maps?: { places?: { AutocompleteService?: AutocompleteCtor } } } }).google?.maps;
            if (!this.hasGoogleMapsApiKey() || !googleMaps?.places?.AutocompleteService) return [];

            return new Promise<LocationResult[]>((resolve) => {
                try {
                    const service = new googleMaps.places!.AutocompleteService!();
                    service.getPlacePredictions(
                        {
                            input: trimmed,
                            componentRestrictions: { country: 'mz' },
                        },
                        async (predictions: Array<{ place_id: string; description: string }> | null) => {
                            if (!predictions || predictions.length === 0) {
                                resolve([]);
                                return;
                            }
                            const resolved = await Promise.all(
                                predictions.slice(0, 4).map((p) => this.resolveGooglePlaceId(p.place_id, p.description))
                            );
                            resolve(resolved.filter((r): r is LocationResult => r !== null));
                        }
                    );
                } catch {
                    resolve([]);
                }
            });
        };

        const settled = await Promise.allSettled([fetchGoogle(), fetchPhoton(), fetchNominatim()]);
        if (signal?.aborted) {
            throw new DOMException('Aborted', 'AbortError');
        }

        const googleRes = settled[0].status === 'fulfilled' ? settled[0].value : [];
        const photonRes = settled[1].status === 'fulfilled' ? settled[1].value : [];
        const nominatimRes = settled[2].status === 'fulfilled' ? settled[2].value : [];

        const bothOsmFailed = settled[1].status === 'rejected' && settled[2].status === 'rejected';
        const combined = [...googleRes, ...catalogResults, ...photonRes, ...nominatimRes];

        if (bothOsmFailed && combined.length === 0) {
            throw new Error('Não foi possível pesquisar endereços em linha. Verifique a sua ligação.');
        }

        // Deduplicate near-identical locations (< 120m with same normalized title)
        const deduped: LocationResult[] = [];
        for (const candidate of combined) {
            const candidateTitle = normalizeSearchText(candidate.title || candidate.address.split(',')[0]);
            const duplicate = deduped.some((existing) => {
                const distKm = this.calculateHaversineKm(existing.lat, existing.lng, candidate.lat, candidate.lng);
                const existingTitle = normalizeSearchText(existing.title || existing.address.split(',')[0]);
                return distKm < 0.12 && (existingTitle === candidateTitle || !candidate.subtitle);
            });
            if (!duplicate) {
                deduped.push(candidate);
            }
        }

        const normalizedQuery = normalizeSearchText(trimmed);
        return deduped
            .sort((a, b) => {
                const aTitle = normalizeSearchText(a.title || a.address);
                const bTitle = normalizeSearchText(b.title || b.address);
                const aExact = aTitle.startsWith(normalizedQuery) ? 2 : aTitle.includes(normalizedQuery) ? 1 : 0;
                const bExact = bTitle.startsWith(normalizedQuery) ? 2 : bTitle.includes(normalizedQuery) ? 1 : 0;
                if (aExact !== bExact) return bExact - aExact;

                const aDist = this.calculateHaversineKm(bias.lat, bias.lng, a.lat, a.lng);
                const bDist = this.calculateHaversineKm(bias.lat, bias.lng, b.lat, b.lng);
                return aDist - bDist;
            })
            .slice(0, 10);
    },

    async resolveGooglePlaceId(placeId: string, description: string): Promise<LocationResult | null> {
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
                source: 'google',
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
