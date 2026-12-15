import { getGeocode, getLatLng } from "use-places-autocomplete";

export interface LocationResult {
    lat: number;
    lng: number;
    address: string;
}

export interface RouteEstimate {
    distanceKm: number;
    durationMin: number;
    source: 'osrm' | 'fallback';
}

const GOOGLE_KEY_PLACEHOLDERS = new Set([
    '',
    'INSERIR_API_KEY_AQUI',
    'your-google-maps-api-key'
]);

const EARTH_RADIUS_KM = 6371;

function toRadians(value: number): number {
    return (value * Math.PI) / 180;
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
            source: 'fallback'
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

    // Reverse Geocoding (Lat/Lng -> Address)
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
                // Fall back to Nominatim when Google geocoding fails or quota is blocked.
            }
        }

        try {
            const response = await fetch(
                `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
                { headers: { 'Accept-Language': 'pt' } }
            );
            if (!response.ok) return fallbackLabel;
            const data = await response.json();
            return this.formatAddress(data) || fallbackLabel;
        } catch {
            return fallbackLabel;
        }
    },

    // Search Places (Address -> List of Locations)
    async searchPlaces(query: string, signal?: AbortSignal): Promise<LocationResult[]> {
        const trimmed = query.trim();
        if (trimmed.length < 3) return [];

        try {
            const response = await fetch(
                `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(trimmed)}&limit=5&addressdetails=1&countrycodes=mz`,
                {
                    headers: { 'Accept-Language': 'pt' },
                    signal
                }
            );

            if (!response.ok) throw new Error('Network error');

            const data = await response.json();
            return data
                .map((item: any) => ({
                    lat: parseFloat(item.lat),
                    lng: parseFloat(item.lon),
                    address: this.formatAddress(item) || item.display_name || trimmed
                }))
                .filter((item: LocationResult) => this.isValidCoordinates(item.lat, item.lng));
        } catch (error: any) {
            if (error?.name === 'AbortError') throw error;
            console.warn('GeoService Search Error:', error);
            return [];
        }
    },

    // Helper to resolve Google Place ID
    async resolveGooglePlaceId(placeId: string, description: string): Promise<LocationResult | null> {
        if (!this.hasGoogleMapsApiKey()) return null;
        try {
            const results = await getGeocode({ placeId });
            const { lat, lng } = await getLatLng(results[0]);
            return { lat, lng, address: description };
        } catch (error) {
            console.error("GeoService Google Resolve Error:", error);
            return null;
        }
    },

    // Formatter Helper
    formatAddress(item: any): string {
        const addr = item?.address || {};
        const poi = addr.amenity || addr.shop || addr.leisure || addr.tourism || addr.historic || addr.building || addr.office || addr.public_transport;
        const road = addr.road || addr.street || addr.pedestrian || addr.residential;
        const suburb = addr.suburb || addr.neighbourhood || addr.quarter;
        const city = addr.city || addr.town || addr.village || addr.county;

        let main = poi;
        const contextParts: string[] = [];

        if (main) {
            if (road) contextParts.push(road);
        } else {
            main = road;
        }

        if (suburb) contextParts.push(suburb);
        if (city && city !== suburb) contextParts.push(city);

        if (!main) return item?.display_name?.split(',').slice(0, 3).join(',') || '';

        const context = contextParts.slice(0, 2).join(', ');
        return context ? `${main}, ${context}` : main;
    }
};
