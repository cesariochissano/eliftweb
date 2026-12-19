import { useState, useEffect, useRef, useCallback } from 'react';
import {
    classifyPrecisionTier,
    isApproximatePosition,
    shouldAcceptPositionUpdate,
    type GeoPermissionState,
    type GeoPrecisionTier,
} from './geolocation-core';

export interface GeolocationState {
    latitude: number | null;
    longitude: number | null;
    accuracy: number | null;
    precisionTier: GeoPrecisionTier;
    isApproximate: boolean;
    speed: number | null;
    permissionState: GeoPermissionState;
    error: string | null;
    loading: boolean;
    lastUpdatedAt: number | null;
    retry: () => void;
}

const isGeolocationSupported = () => typeof navigator !== 'undefined' && 'geolocation' in navigator;

const STALE_FIX_RETRY_MS = 30_000;

export const useGeolocation = (enableTracking = false): GeolocationState => {
    const [attempt, setAttempt] = useState(0);
    const [permissionState, setPermissionState] = useState<GeoPermissionState>(() =>
        isGeolocationSupported() ? 'unknown' : 'unsupported'
    );
    const [state, setState] = useState<{
        latitude: number | null;
        longitude: number | null;
        accuracy: number | null;
        speed: number | null;
        timestamp: number | null;
        error: string | null;
        loading: boolean;
    }>(() => {
        if (!isGeolocationSupported()) {
            return {
                latitude: null,
                longitude: null,
                accuracy: null,
                speed: null,
                timestamp: null,
                error: 'Geolocalização não suportada neste dispositivo',
                loading: false,
            };
        }
        return {
            latitude: null,
            longitude: null,
            accuracy: null,
            speed: null,
            timestamp: null,
            error: null,
            loading: true,
        };
    });

    const watchId = useRef<number | null>(null);
    const stateRef = useRef(state);

    useEffect(() => {
        stateRef.current = state;
    }, [state]);

    const retry = useCallback(() => {
        if (!isGeolocationSupported()) return;
        setState((prev) => ({ ...prev, error: null, loading: true }));
        setAttempt((prev) => prev + 1);
    }, []);

    // Track browser/OS geolocation permission changes so granting Location in phone Settings resumes GPS immediately
    useEffect(() => {
        if (!isGeolocationSupported() || typeof navigator.permissions?.query !== 'function') {
            return;
        }

        let cancelled = false;
        let permStatus: PermissionStatus | null = null;
        let lastPerm: PermissionState | null = null;

        const handlePermChange = () => {
            if (!permStatus || cancelled) return;
            const nextPerm = permStatus.state as GeoPermissionState;
            setPermissionState(nextPerm);

            if (nextPerm === 'granted' && lastPerm && lastPerm !== 'granted') {
                setState((prev) => ({ ...prev, error: null, loading: true }));
                setAttempt((prev) => prev + 1);
            } else if (nextPerm === 'denied') {
                setState((prev) => ({
                    ...prev,
                    error: 'Permissão de localização recusada',
                    loading: false,
                }));
            }
            lastPerm = permStatus.state;
        };

        navigator.permissions
            .query({ name: 'geolocation' })
            .then((statusObj) => {
                if (cancelled) return;
                permStatus = statusObj;
                lastPerm = statusObj.state;
                setPermissionState(statusObj.state as GeoPermissionState);
                statusObj.addEventListener('change', handlePermChange);
            })
            .catch(() => {
                // Safari / WebView fallback stays 'unknown' until getCurrentPosition responds
            });

        return () => {
            cancelled = true;
            if (permStatus) {
                permStatus.removeEventListener('change', handlePermChange);
            }
        };
    }, []);

    // Auto-recalibrate GPS when PWA returns to foreground if errored, approximate, or stale
    useEffect(() => {
        if (!isGeolocationSupported()) return;

        const maybeRefreshOnResume = () => {
            if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
                return;
            }
            const current = stateRef.current;
            const isStale = current.timestamp === null || Date.now() - current.timestamp > STALE_FIX_RETRY_MS;
            const needsFix =
                current.error !== null
                || current.latitude === null
                || isApproximatePosition(current.accuracy)
                || (enableTracking && isStale);

            if (needsFix) {
                setAttempt((prev) => prev + 1);
            }
        };

        document.addEventListener('visibilitychange', maybeRefreshOnResume);
        window.addEventListener('focus', maybeRefreshOnResume);
        return () => {
            document.removeEventListener('visibilitychange', maybeRefreshOnResume);
            window.removeEventListener('focus', maybeRefreshOnResume);
        };
    }, [enableTracking]);

    useEffect(() => {
        if (!isGeolocationSupported()) return;

        let active = true;
        let fallbackRequested = false;

        const onSuccess = (position: GeolocationPosition) => {
            if (!active) return;
            setPermissionState('granted');

            const nextFix = {
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
                accuracy: Number.isFinite(position.coords.accuracy) ? position.coords.accuracy : null,
                speed: position.coords.speed,
                timestamp: position.timestamp || Date.now(),
            };

            setState((prev) => {
                if (!shouldAcceptPositionUpdate(prev, nextFix)) {
                    return prev;
                }
                return {
                    ...nextFix,
                    error: null,
                    loading: false,
                };
            });
        };

        const onError = (error: GeolocationPositionError) => {
            if (!active) return;

            if (error.code === error.PERMISSION_DENIED) {
                setPermissionState('denied');
                setState((prev) => ({
                    ...prev,
                    error: 'Permissão de localização recusada',
                    loading: false,
                }));
                return;
            }

            // If indoor high-accuracy fix timed out and we don't have coordinates yet, fall back once to coarse fix
            // while watchPosition continues trying for exact GPS lock.
            if (error.code === error.TIMEOUT && !fallbackRequested && stateRef.current.latitude === null) {
                fallbackRequested = true;
                navigator.geolocation.getCurrentPosition(
                    onSuccess,
                    (fallbackErr) => {
                        if (!active) return;
                        setState((prev) => ({
                            ...prev,
                            error:
                                fallbackErr.code === fallbackErr.PERMISSION_DENIED
                                    ? 'Permissão de localização recusada'
                                    : 'Tempo esgotado ao obter localização exacta',
                            loading: false,
                        }));
                    },
                    {
                        enableHighAccuracy: false,
                        timeout: 8000,
                        maximumAge: 30000,
                    }
                );
                return;
            }

            // Keep existing valid coordinates instead of blanking out GPS on transient timeout
            if (stateRef.current.latitude !== null) {
                setState((prev) => ({ ...prev, loading: false }));
                return;
            }

            const message =
                error.code === error.TIMEOUT
                    ? 'Tempo esgotado ao obter localização'
                    : error.message || 'Localização indisponível';
            setState((prev) => ({ ...prev, error: message, loading: false }));
        };

        // Phase 1: force fresh uncached high-accuracy reading at startup/retry
        navigator.geolocation.getCurrentPosition(onSuccess, onError, {
            enableHighAccuracy: true,
            timeout: 12000,
            maximumAge: 0,
        });

        // Phase 2: continuous GPS watch when tracking is enabled
        if (enableTracking) {
            watchId.current = navigator.geolocation.watchPosition(onSuccess, onError, {
                enableHighAccuracy: true,
                timeout: 15000,
                maximumAge: 5000,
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

    const precisionTier = classifyPrecisionTier(state.accuracy);

    return {
        latitude: state.latitude,
        longitude: state.longitude,
        accuracy: state.accuracy,
        precisionTier,
        isApproximate: isApproximatePosition(state.accuracy),
        speed: state.speed,
        permissionState,
        error: state.error,
        loading: state.loading,
        lastUpdatedAt: state.timestamp,
        retry,
    };
};
