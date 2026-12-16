import { useState, useEffect, useRef, useCallback } from 'react';

export interface GeolocationState {
    latitude: number | null;
    longitude: number | null;
    speed: number | null;
    error: string | null;
    loading: boolean;
    retry: () => void;
}

const isGeolocationSupported = () => typeof navigator !== 'undefined' && 'geolocation' in navigator;

const MIN_SIGNIFICANT_MOVE_DEG = 0.00011; // ~12m threshold to avoid jitter-induced re-renders

export const useGeolocation = (enableTracking = false): GeolocationState => {
    const [attempt, setAttempt] = useState(0);
    const [state, setState] = useState<Omit<GeolocationState, 'retry'>>(() => {
        if (!isGeolocationSupported()) {
            return {
                latitude: null,
                longitude: null,
                speed: null,
                error: 'Geolocalização não suportada neste dispositivo',
                loading: false,
            };
        }
        return {
            latitude: null,
            longitude: null,
            speed: null,
            error: null,
            loading: true,
        };
    });

    const watchId = useRef<number | null>(null);

    const retry = useCallback(() => {
        if (!isGeolocationSupported()) return;
        setState((prev) => ({ ...prev, error: null, loading: true }));
        setAttempt((prev) => prev + 1);
    }, []);

    useEffect(() => {
        if (!isGeolocationSupported()) return;

        let active = true;

        const onSuccess = (position: GeolocationPosition) => {
            if (!active) return;
            const nextLat = position.coords.latitude;
            const nextLng = position.coords.longitude;
            const nextSpeed = position.coords.speed;
            setState((prev) => {
                if (
                    !prev.loading
                    && prev.error === null
                    && prev.latitude !== null
                    && prev.longitude !== null
                    && Math.abs(prev.latitude - nextLat) < MIN_SIGNIFICANT_MOVE_DEG
                    && Math.abs(prev.longitude - nextLng) < MIN_SIGNIFICANT_MOVE_DEG
                    && prev.speed === nextSpeed
                ) {
                    return prev;
                }
                return {
                    latitude: nextLat,
                    longitude: nextLng,
                    speed: nextSpeed,
                    error: null,
                    loading: false,
                };
            });
        };

        const onError = (error: GeolocationPositionError) => {
            if (!active) return;
            const message = error.code === error.PERMISSION_DENIED
                ? 'Permissão de localização recusada'
                : error.code === error.TIMEOUT
                    ? 'Tempo esgotado ao obter localização'
                    : error.message || 'Localização indisponível';
            setState((prev) => ({ ...prev, error: message, loading: false }));
        };

        if (enableTracking) {
            watchId.current = navigator.geolocation.watchPosition(onSuccess, onError, {
                enableHighAccuracy: true,
                timeout: 10000,
                maximumAge: 15000,
            });
        } else {
            navigator.geolocation.getCurrentPosition(onSuccess, onError, {
                enableHighAccuracy: true,
                timeout: 10000,
            });
        }

        return () => {
            active = false;
            if (watchId.current !== null) {
                navigator.geolocation.clearWatch(watchId.current);
                watchId.current = null;
            }
        };
    }, [enableTracking, attempt]);

    return { ...state, retry };
};
