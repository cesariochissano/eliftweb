import { useState, useEffect } from 'react';
import { GeoService } from '../services/geo.service';

const LIBRARIES: string[] = ['places', 'geometry'];

type GoogleMapsGlobal = { google?: { maps?: unknown } };

const hasGoogleMapsLoaded = () =>
    Boolean((globalThis as unknown as GoogleMapsGlobal).google?.maps);

export function useGoogleMapsLoader() {
    const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
    const hasValidKey = GeoService.hasGoogleMapsApiKey(apiKey);
    const [isLoaded, setIsLoaded] = useState(() => hasGoogleMapsLoaded());
    const [loadError, setLoadError] = useState<Error | null>(() =>
        !hasGoogleMapsLoaded() && !hasValidKey ? new Error('Google Maps API Key missing') : null
    );

    useEffect(() => {
        if (hasGoogleMapsLoaded() || !hasValidKey) {
            return;
        }

        const scriptId = 'google-maps-script';
        const existingScript = document.getElementById(scriptId);

        const onLoad = () => setIsLoaded(true);
        const onError = () => setLoadError(new Error('Failed to load Google Maps script'));

        if (existingScript) {
            existingScript.addEventListener('load', onLoad);
            existingScript.addEventListener('error', onError);
            return () => {
                existingScript.removeEventListener('load', onLoad);
                existingScript.removeEventListener('error', onError);
            };
        }

        const script = document.createElement('script');
        script.id = scriptId;
        script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=${LIBRARIES.join(',')}`;
        script.async = true;
        script.defer = true;

        script.addEventListener('load', onLoad);
        script.addEventListener('error', onError);

        document.head.appendChild(script);

        return () => {
            script.removeEventListener('load', onLoad);
            script.removeEventListener('error', onError);
        };
    }, [apiKey, hasValidKey]);

    return { isLoaded, loadError };
}
