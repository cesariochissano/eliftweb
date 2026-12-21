import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, ArrowLeft, Plus, Shield, X } from 'lucide-react';

import Map from '../../components/map/Map';
import { MapErrorBoundary } from '../../components/map/MapErrorBoundary';
import { TripRequestForm } from '../../components/home/TripRequestForm';
import { HomeDashboard } from '../../components/home/HomeDashboard';
import type { RepeatTripPayload } from '../../components/home/RecentActivityList';
import { TripActiveView } from '../../components/home/TripActiveView';
import { HomeSkeleton } from '../../components/home/HomeSkeleton';
import { ChatDrawer } from '../../components/ui/chat-drawer';
import { UnifiedBottomSheet } from '../../components/ui/unified-bottom-sheet';
import { TripNotification } from '../../components/ui/trip-notification';
import type { NotificationType } from '../../components/ui/trip-notification';
import { EmergencySosModal } from '../../components/safety/EmergencySosModal';
import { PermissionSetupSheet } from '../../components/permissions/PermissionSetupSheet';

import { useTripStore } from '../../stores/useTripStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { useGeolocation } from '../../hooks/useGeolocation';
import { shouldRefreshReverseGeocode } from '../../hooks/geolocation-core';
import { useBackHandler } from '../../hooks/useBackHandler';
import { useWakeLock } from '../../hooks/useWakeLock';
import { GeoService, formatSavedPlaceDisplayAddress } from '../../services/geo.service';
import { currentPickupFromGps } from '../../services/trip-location';
import { getNotificationsPermissionStatus } from '../../services/permissions.service';
import { notifyChatEvent, notifyTripEvent } from '../../services/notifications.service';
import {
    TripDispatchService,
    LONG_WAIT_WARNING_MS,
    isDriverHeartbeatFresh,
    normalizeUuidList,
    resolveSearchRadiusKm,
    type DispatchAlternativeOption,
    type DispatchServiceKey,
} from '../../services/trip-dispatch.service';
import { supabase } from '../../lib/supabase';
import type { SavedPlace, TripStatus } from '../../types/trip';

interface DriverTrackingState {
    driverId: string;
    location: { lat: number; lng: number };
    bearing: number;
    name: string;
}

interface OnlineDriverVisual {
    id: string;
    lat: number;
    lng: number;
    lastSeen: string | null;
}

interface RealtimeDriverRow {
    id?: string;
    lat?: number;
    lng?: number;
    is_online?: boolean;
    last_seen?: string | null;
}

const useIsDesktop = (): boolean => {
    const [isDesktop, setIsDesktop] = useState<boolean>(() =>
        typeof window !== 'undefined' && typeof window.matchMedia === 'function'
            ? window.matchMedia('(min-width: 1024px)').matches
            : false
    );

    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
        const mql = window.matchMedia('(min-width: 1024px)');
        const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
        mql.addEventListener('change', onChange);
        return () => mql.removeEventListener('change', onChange);
    }, []);

    return isDesktop;
};

export default function HomePassenger() {
    const navigate = useNavigate();
    const location = useLocation();
    const isDesktop = useIsDesktop();
    const initialRepeatTrip = (location.state as { repeatTrip?: RepeatTripPayload } | null)?.repeatTrip;

    const {
        status,
        tripDetails,
        savedPlaces,
        reconcileActiveTrip,
    } = useTripStore();

    const { user, profile, initialized } = useAuthStore();
    const isHomeReady = initialized && !!user && !!profile;

    // Local State for Map/Inputs (initialize repeatTrip lazily without effect cascades)
    const [pickup, setPickup] = useState<{ lat: number; lng: number; address: string } | null>(() => {
        if (
            initialRepeatTrip
            && typeof initialRepeatTrip.originLat === 'number'
            && typeof initialRepeatTrip.originLng === 'number'
            && GeoService.isValidCoordinates(initialRepeatTrip.originLat, initialRepeatTrip.originLng)
        ) {
            return { lat: initialRepeatTrip.originLat, lng: initialRepeatTrip.originLng, address: initialRepeatTrip.origin };
        }
        return null;
    });
    const [destination, setDestination] = useState<{ lat: number; lng: number; address: string } | null>(() => {
        if (
            initialRepeatTrip
            && typeof initialRepeatTrip.destLat === 'number'
            && typeof initialRepeatTrip.destLng === 'number'
            && GeoService.isValidCoordinates(initialRepeatTrip.destLat, initialRepeatTrip.destLng)
        ) {
            return { lat: initialRepeatTrip.destLat, lng: initialRepeatTrip.destLng, address: initialRepeatTrip.destination };
        }
        return null;
    });
    const [activeInput, setActiveInput] = useState<'pickup' | 'destination' | 'setup' | null>(() => {
        if (initialRepeatTrip && !(typeof initialRepeatTrip.destLat === 'number' && typeof initialRepeatTrip.destLng === 'number')) {
            return 'destination';
        }
        return null;
    });
    const [isRouteConfirmed, setIsRouteConfirmed] = useState<boolean>(() => Boolean(
        initialRepeatTrip
        && typeof initialRepeatTrip.destLat === 'number'
        && typeof initialRepeatTrip.destLng === 'number'
        && GeoService.isValidCoordinates(initialRepeatTrip.destLat, initialRepeatTrip.destLng)
    ));
    const [selectedService, setSelectedService] = useState(() => initialRepeatTrip?.serviceType || 'drive');
    const [sheetSnapIndex, setSheetSnapIndex] = useState(0);
    const [configuringPlaceSlot, setConfiguringPlaceSlot] = useState<'home' | 'work' | null>(null);
    const [mapPickTarget, setMapPickTarget] = useState<'pickup' | 'destination' | null>(null);
    const [mapPickPreview, setMapPickPreview] = useState<{ lat: number; lng: number; address: string; isResolving?: boolean } | null>(null);
    const [mapPickSuggestedName, setMapPickSuggestedName] = useState('');
    const [guestRider, setGuestRider] = useState<{
        enabled: boolean;
        name: string;
        phone: string;
        notes: string;
    }>({ enabled: false, name: '', phone: '', notes: '' });

    // Real-time Assigned & Candidate Driver Tracking
    const [driverTracking, setDriverTracking] = useState<DriverTrackingState | null>(null);
    const [offeredDriverInfo, setOfferedDriverInfo] = useState<{
        driverId: string;
        firstName: string | null;
        location: { lat: number; lng: number } | null;
    } | null>(null);
    const [dispatchRadar, setDispatchRadar] = useState<{
        tripId: string | null;
        noDriversNearby: boolean;
        radiusKm: number | null;
        alternative: DispatchAlternativeOption | null;
        longWait: boolean;
    }>({
        tripId: null,
        noDriversNearby: false,
        radiusKm: null,
        alternative: null,
        longWait: false,
    });
    const prevDriverLocationRef = useRef<{ lat: number; lng: number } | null>(null);

    // Drawers & Notifications
    const [isChatOpen, setIsChatOpen] = useState(false);
    const [isSosOpen, setIsSosOpen] = useState(false);
    const [permissionSheetOpen, setPermissionSheetOpen] = useState(false);
    const isChatOpenRef = useRef(false);
    const [toast, setToast] = useState<{ visible: boolean; message: string; subMessage?: string; type: NotificationType }>({
        visible: false,
        message: '',
        type: 'default'
    });

    // UI Feedback State
    const [globalError, setGlobalError] = useState<string | null>(null);

    useEffect(() => {
        isChatOpenRef.current = isChatOpen;
    }, [isChatOpen]);

    // Clear consumed repeatTrip navigation state
    useEffect(() => {
        if (initialRepeatTrip) {
            navigate(location.pathname, { replace: true, state: {} });
        }
    }, [initialRepeatTrip, location.pathname, navigate]);

    // Geolocation Setup + Real Reverse Geocode for Current Location
    const {
        latitude,
        longitude,
        accuracy: gpsAccuracy,
        isApproximate: isGpsApproximate,
        permissionState: gpsPermissionState,
        loading: isGeolocationLoading,
        error: geolocationError,
        retry: retryGeolocation
    } = useGeolocation(true);
    const [resolvedGpsAddress, setResolvedGpsAddress] = useState<string | null>(null);
    const lastGeocodedCoordsRef = useRef<{ lat: number; lng: number; accuracy: number | null } | null>(null);

    useEffect(() => {
        if (latitude === null || longitude === null || !GeoService.isValidCoordinates(latitude, longitude)) return;
        const nextSample = { lat: latitude, lng: longitude, accuracy: gpsAccuracy };
        if (!shouldRefreshReverseGeocode(lastGeocodedCoordsRef.current, nextSample, GeoService.calculateHaversineKm)) {
            return;
        }
        lastGeocodedCoordsRef.current = nextSample;
        let cancelled = false;

        void GeoService.reverseGeocode(latitude, longitude).then((addr) => {
            if (cancelled || !addr || addr.startsWith('Local (')) return;
            setResolvedGpsAddress(addr);
        });

        return () => { cancelled = true; };
    }, [latitude, longitude, gpsAccuracy]);

    const baseCurrentPickup = useMemo(
        () => currentPickupFromGps(latitude, longitude),
        [latitude, longitude]
    );
    const currentPickup = useMemo(() => {
        if (!baseCurrentPickup) return null;
        return resolvedGpsAddress
            ? { ...baseCurrentPickup, address: resolvedGpsAddress }
            : baseCurrentPickup;
    }, [baseCurrentPickup, resolvedGpsAddress]);

    const userCoords = useMemo(
        () => (latitude !== null && longitude !== null ? { lat: latitude, lng: longitude } : null),
        [latitude, longitude]
    );

    const effectivePickup = pickup ?? currentPickup;
    const currentAddress = effectivePickup?.address
        || (isGeolocationLoading ? 'Localizando...' : geolocationError ? 'Localização indisponível — edite a partida' : 'Selecione o local de partida');
    const [onlineDrivers, setOnlineDrivers] = useState<OnlineDriverVisual[]>([]);

    type BottomSheetState = 'HIDDEN' | 'ACTION' | 'SEARCH' | 'SELECT';

    const getSheetState = (): BottomSheetState => {
        if (status !== 'IDLE') return 'HIDDEN';
        if (mapPickTarget || configuringPlaceSlot || activeInput) return 'SEARCH';
        if (destination && isRouteConfirmed) return 'SELECT';
        return 'ACTION';
    };

    const currentSheetState = getSheetState();

    const selectDestination = (dest: { lat: number; lng: number; address: string } | null) => {
        setDestination(dest);
        if (dest) {
            setSheetSnapIndex(0);
        } else {
            setIsRouteConfirmed(false);
        }
    };

    const openSearchFlow = (preSelectedService?: string) => {
        if (preSelectedService) setSelectedService(preSelectedService);
        setConfiguringPlaceSlot(null);
        setMapPickTarget(null);
        setMapPickPreview(null);
        setMapPickSuggestedName('');
        setIsRouteConfirmed(false);
        setSheetSnapIndex(0);
        setActiveInput('destination');
    };

    const handleSavedPlaceSelect = (place: SavedPlace) => {
        if (!GeoService.isValidCoordinates(place.lat, place.lng)) return;
        setConfiguringPlaceSlot(null);
        setMapPickTarget(null);
        setMapPickSuggestedName('');
        setIsRouteConfirmed(true);
        selectDestination({
            lat: place.lat,
            lng: place.lng,
            address: formatSavedPlaceDisplayAddress(place.name, place.address),
        });
        setActiveInput(null);
    };

    const handleRepeatRecentTrip = (trip: RepeatTripPayload) => {
        if (trip.serviceType) {
            setSelectedService(trip.serviceType);
        }
        if (
            typeof trip.originLat === 'number' &&
            typeof trip.originLng === 'number' &&
            GeoService.isValidCoordinates(trip.originLat, trip.originLng)
        ) {
            setPickup({ lat: trip.originLat, lng: trip.originLng, address: trip.origin });
        }
        setConfiguringPlaceSlot(null);
        setMapPickTarget(null);
        setMapPickPreview(null);
        setMapPickSuggestedName('');
        if (
            typeof trip.destLat === 'number' &&
            typeof trip.destLng === 'number' &&
            GeoService.isValidCoordinates(trip.destLat, trip.destLng)
        ) {
            setIsRouteConfirmed(true);
            selectDestination({ lat: trip.destLat, lng: trip.destLng, address: trip.destination });
            setActiveInput(null);
        } else {
            setIsRouteConfirmed(false);
            setSheetSnapIndex(0);
            setActiveInput('destination');
        }
    };

    const handleDismiss = () => {
        setConfiguringPlaceSlot(null);
        setMapPickTarget(null);
        setMapPickPreview(null);
        setMapPickSuggestedName('');
        setGuestRider({ enabled: false, name: '', phone: '', notes: '' });
        setIsRouteConfirmed(false);
        setDestination(null);
        setActiveInput(null);
        setSheetSnapIndex(0);
    };

    const handleTripEnded = () => {
        setIsRouteConfirmed(false);
        setDestination(null);
        setActiveInput(null);
        setGuestRider({ enabled: false, name: '', phone: '', notes: '' });
        setDriverTracking(null);
        prevDriverLocationRef.current = null;
        setSheetSnapIndex(0);
    };

    // --- EFFECT: Init ---
    useEffect(() => {
        const initHome = async () => {
            try {
                await useTripStore.getState().setUserRole('PASSENGER');
                useTripStore.getState().subscribeToTrips();
                void useTripStore.getState().fetchSavedPlaces();

                if (!initialized) {
                    const session = await supabase.auth.getSession();
                    if (!session.data.session) {
                        navigate('/');
                    }
                }
            } catch (err) {
                console.error("Home initialization error:", err);
                setGlobalError("Erro ao inicializar o mapa. Tente recarregar.");
            }
        };

        void initHome();
    }, [initialized, navigate]);

    // --- EFFECT: Active Trip Reconciliation Fallback (Guaranteed PASSENGER <-> DRIVER transition sync) ---
    useEffect(() => {
        if (!['REQUESTING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS'].includes(status) || !tripDetails?.id) {
            return;
        }
        const syncNow = () => {
            if (navigator.onLine) {
                void reconcileActiveTrip();
            }
        };
        const intervalId = window.setInterval(syncNow, 4500);
        const onVisible = () => {
            if (document.visibilityState === 'visible') syncNow();
        };
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('focus', syncNow);
        return () => {
            window.clearInterval(intervalId);
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('focus', syncNow);
        };
    }, [status, tripDetails?.id, reconcileActiveTrip]);

    // --- EFFECT: Store Subscription for Modo Viagem & Notifications ---
    useEffect(() => {
        let prevStatus = useTripStore.getState().status;
        let prevMsgCount = useTripStore.getState().messages.length;

        return useTripStore.subscribe((state) => {
            const notificationsEnabled = localStorage.getItem('settings_notifications') !== 'false';

            if (state.status !== prevStatus) {
                prevStatus = state.status;
                if (['ACCEPTED', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'].includes(state.status)) {
                    setSheetSnapIndex(0);
                    void notifyTripEvent({
                        audience: 'passenger',
                        status: state.status,
                        tripId: state.tripDetails?.id,
                    });
                }

                if (notificationsEnabled) {
                    if (state.status === 'ACCEPTED') {
                        setToast({ visible: true, message: 'Motorista encontrado!', subMessage: 'O seu motorista está a caminho.', type: 'info' });
                    } else if (state.status === 'ARRIVED') {
                        setToast({ visible: true, message: 'Motorista chegou!', subMessage: 'Encontre o veículo no ponto de partida.', type: 'arrival' });
                    } else if (state.status === 'IN_PROGRESS') {
                        setToast({ visible: true, message: 'Viagem iniciada', subMessage: 'Boa viagem!', type: 'success' });
                    } else if (state.status === 'COMPLETED') {
                        setToast({ visible: true, message: 'Chegou ao destino!', subMessage: 'Confira o recibo e avalie a viagem.', type: 'success' });
                    } else if (state.status === 'CANCELLED') {
                        setToast({ visible: true, message: 'Viagem cancelada', type: 'default' });
                    }
                }
            }

            if (state.messages.length > prevMsgCount) {
                const newest = state.messages[state.messages.length - 1];
                prevMsgCount = state.messages.length;
                if (newest && newest.sender_id !== user?.id) {
                    void notifyChatEvent({
                        audience: 'passenger',
                        tripId: state.tripDetails?.id,
                        senderLabel: 'Motorista',
                        text: newest.content,
                        isChatOpen: isChatOpenRef.current,
                    });
                }
                if (notificationsEnabled && !isChatOpenRef.current && newest && newest.sender_id !== user?.id) {
                    setToast({
                        visible: true,
                        message: 'Nova mensagem do motorista',
                        subMessage: newest.content,
                        type: 'info'
                    });
                }
            } else {
                prevMsgCount = state.messages.length;
            }
        });
    }, [user?.id]);

    // --- EFFECT: Online Nearby Drivers Realtime ---
    useEffect(() => {
        let isMounted = true;
        let channel: ReturnType<typeof supabase.channel> | undefined;
        const channelName = `home-drivers-visual-${Math.random().toString(36).slice(2, 8)}`;

        const fetchDrivers = async () => {
            const primary = await supabase.from('drivers').select('id, lat, lng, is_online, last_seen').eq('is_online', true);
            let data = primary.data;
            if (primary.error) {
                const fallback = await supabase.from('drivers').select('id, lat, lng, is_online').eq('is_online', true);
                data = fallback.data;
            }
            if (!isMounted) return;
            if (data) {
                const nowMs = Date.now();
                setOnlineDrivers(
                    (data as RealtimeDriverRow[])
                        .filter((d): d is RealtimeDriverRow & { id: string; lat: number; lng: number } => {
                            if (!d.id || typeof d.lat !== 'number' || typeof d.lng !== 'number' || !GeoService.isValidCoordinates(d.lat, d.lng)) {
                                return false;
                            }
                            if ('last_seen' in d) {
                                return isDriverHeartbeatFresh(d.last_seen, nowMs);
                            }
                            return true;
                        })
                        .map((d) => ({ id: d.id, lat: d.lat, lng: d.lng, lastSeen: d.last_seen ?? null }))
                );
            }

            channel = supabase
                .channel(channelName)
                .on(
                    'postgres_changes',
                    { event: '*', schema: 'public', table: 'drivers' },
                    (payload: { eventType: string; new: RealtimeDriverRow; old: RealtimeDriverRow }) => {
                        if (!isMounted) return;
                        const driver = payload.new;
                        const driverId = driver?.id || payload.old?.id;
                        if (!driverId) return;

                        setOnlineDrivers((prev) => {
                            const hasFreshHeartbeat = !('last_seen' in (driver ?? {})) || isDriverHeartbeatFresh(driver?.last_seen);
                            if (
                                payload.eventType === 'DELETE'
                                || !driver?.is_online
                                || !hasFreshHeartbeat
                                || typeof driver?.lat !== 'number'
                                || typeof driver?.lng !== 'number'
                                || !GeoService.isValidCoordinates(driver.lat, driver.lng)
                            ) {
                                return prev.filter((d) => d.id !== driverId);
                            }
                            const nextDriver: OnlineDriverVisual = {
                                id: driverId,
                                lat: driver.lat,
                                lng: driver.lng,
                                lastSeen: driver.last_seen ?? new Date().toISOString(),
                            };
                            const exists = prev.some((d) => d.id === driverId);
                            return exists
                                ? prev.map((d) => (d.id === driverId ? nextDriver : d))
                                : [...prev, nextDriver];
                        });
                    }
                )
                .subscribe();
        };

        fetchDrivers().catch(console.error);
        const staleSweepId = window.setInterval(() => {
            if (!isMounted) return;
            const nowMs = Date.now();
            setOnlineDrivers((prev) => prev.filter((d) => !d.lastSeen || isDriverHeartbeatFresh(d.lastSeen, nowMs)));
        }, 30000);

        return () => {
            isMounted = false;
            window.clearInterval(staleSweepId);
            if (channel) void supabase.removeChannel(channel);
        };
    }, []);

    // --- EFFECT: Sequential Offer Candidate Lookup & Timeout/Poll Supervision ---
    useEffect(() => {
        if (status !== 'REQUESTING' || !tripDetails?.id) return;

        const offeredId = tripDetails.offeredDriverId ?? null;
        let isMounted = true;

        if (offeredId) {
            void Promise.all([
                supabase.from('drivers').select('lat, lng').eq('id', offeredId).maybeSingle(),
                supabase.from('profiles').select('first_name').eq('id', offeredId).maybeSingle()
            ]).then(([{ data: dRow }, { data: pRow }]) => {
                if (!isMounted) return;
                const loc = dRow && typeof dRow.lat === 'number' && typeof dRow.lng === 'number' && GeoService.isValidCoordinates(dRow.lat, dRow.lng)
                    ? { lat: dRow.lat, lng: dRow.lng }
                    : null;
                const firstName = typeof pRow?.first_name === 'string' && pRow.first_name.trim().length > 0
                    ? pRow.first_name.trim()
                    : null;
                setOfferedDriverInfo({ driverId: offeredId, firstName, location: loc });
            });
        }

        let supervising = false;
        const superviseDispatch = async () => {
            if (!isMounted || supervising) return;
            supervising = true;
            try {
                const { data: row, error } = await supabase
                    .from('trips')
                    .select('*')
                    .eq('id', tripDetails.id)
                    .maybeSingle();
                if (!isMounted || error || !row) return;

                if (row.status && row.status !== 'REQUESTING') {
                    const mapped = useTripStore.getState().mapTripToDetails(row);
                    useTripStore.setState({
                        status: row.status as TripStatus,
                        tripDetails: mapped,
                        tripVersion: typeof row.trip_version === 'number' ? row.trip_version : useTripStore.getState().tripVersion
                    });
                    return;
                }

                const dbOfferedId = typeof row.offered_driver_id === 'string' ? row.offered_driver_id : null;
                const dbExpiresAt = typeof row.offer_expires_at === 'string' ? row.offer_expires_at : null;
                const dbRejected = normalizeUuidList(row.rejected_driver_ids);

                useTripStore.getState().updateOfferState({
                    offeredDriverId: dbOfferedId,
                    offerExpiresAt: dbExpiresAt,
                    rejectedDriverIds: dbRejected,
                });

                const lat = typeof row.origin_lat === 'number' ? row.origin_lat : tripDetails.originLat;
                const lng = typeof row.origin_lng === 'number' ? row.origin_lng : tripDetails.originLng;
                if (typeof lat !== 'number' || typeof lng !== 'number') return;

                const createdAt = typeof row.created_at === 'string' ? row.created_at : null;
                const createdMs = createdAt ? Date.parse(createdAt) : NaN;
                const elapsedMs = Number.isFinite(createdMs) ? Math.max(0, Date.now() - createdMs) : 0;
                const serviceKey = typeof row.service_type === 'string' ? row.service_type : tripDetails.serviceId;
                const activeRadiusKm = resolveSearchRadiusKm(serviceKey, elapsedMs);
                const isLongWait = elapsedMs >= LONG_WAIT_WARNING_MS;

                // Rotate if current candidate expired (+2.5s grace) OR became offline/stale
                if (dbOfferedId) {
                    if (isMounted) {
                        setDispatchRadar({
                            tripId: tripDetails.id,
                            noDriversNearby: false,
                            radiusKm: activeRadiusKm,
                            alternative: null,
                            longWait: isLongWait,
                        });
                    }
                    const expiresMs = dbExpiresAt ? Date.parse(dbExpiresAt) : NaN;
                    const expired = Number.isFinite(expiresMs) && Date.now() > expiresMs + 2500;
                    const candidateFresh = expired ? false : await TripDispatchService.isDriverCurrentlyFreshOnline(dbOfferedId);
                    if (expired || !candidateFresh) {
                        const rotated = await TripDispatchService.advanceTripOffer({
                            tripId: tripDetails.id,
                            rejectingDriverId: dbOfferedId,
                            pickupLat: lat,
                            pickupLng: lng,
                            existingRejectedIds: dbRejected,
                            preferredServiceType: serviceKey,
                            tripCreatedAt: createdAt,
                        });
                        if (isMounted && rotated.supported) {
                            useTripStore.getState().updateOfferState({
                                offeredDriverId: rotated.offeredDriverId,
                                offerExpiresAt: rotated.offerExpiresAt,
                                rejectedDriverIds: rotated.rejectedDriverIds,
                            });
                            setDispatchRadar({
                                tripId: tripDetails.id,
                                noDriversNearby: rotated.exhausted && !rotated.offeredDriverId,
                                radiusKm: rotated.radiusKm ?? activeRadiusKm,
                                alternative: rotated.alternative ?? null,
                                longWait: isLongWait,
                            });
                        }
                        return;
                    }
                }

                // Keep listening automatically while REQUESTING (even after prior rejections)
                // so newly online or newly free drivers inside the current wave radius get dispatched immediately.
                if (!dbOfferedId && 'offered_driver_id' in row) {
                    const nextOffer = await TripDispatchService.assignInitialOffer(
                        tripDetails.id,
                        lat,
                        lng,
                        serviceKey,
                        {
                            tripCreatedAt: createdAt,
                            rejectedDriverIds: dbRejected,
                        }
                    );
                    if (isMounted && nextOffer.supported) {
                        if (nextOffer.offeredDriverId) {
                            useTripStore.getState().updateOfferState({
                                offeredDriverId: nextOffer.offeredDriverId,
                                offerExpiresAt: nextOffer.offerExpiresAt,
                                rejectedDriverIds: nextOffer.rejectedDriverIds,
                            });
                            setDispatchRadar({
                                tripId: tripDetails.id,
                                noDriversNearby: false,
                                radiusKm: nextOffer.radiusKm ?? activeRadiusKm,
                                alternative: null,
                                longWait: isLongWait,
                            });
                        } else {
                            setDispatchRadar({
                                tripId: tripDetails.id,
                                noDriversNearby: nextOffer.exhausted,
                                radiusKm: nextOffer.radiusKm ?? activeRadiusKm,
                                alternative: nextOffer.alternative ?? null,
                                longWait: isLongWait,
                            });
                        }
                    }
                }
            } finally {
                supervising = false;
            }
        };

        // Run immediately + react instantly to drivers coming online or finishing trips
        void superviseDispatch();
        let reactiveTimer: number | null = null;
        const triggerReactiveCheck = () => {
            if (reactiveTimer !== null) window.clearTimeout(reactiveTimer);
            reactiveTimer = window.setTimeout(() => {
                void superviseDispatch();
            }, 450);
        };

        const radarChannel = supabase
            .channel(`dispatch-radar-${tripDetails.id}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'drivers' }, (payload: { new?: Record<string, unknown> }) => {
                if (payload.new?.is_online === true) {
                    triggerReactiveCheck();
                }
            })
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'trips' }, (payload: { new?: Record<string, unknown> }) => {
                const nextStatus = payload.new?.status;
                if (nextStatus === 'COMPLETED' || nextStatus === 'CANCELLED') {
                    triggerReactiveCheck();
                }
            })
            .subscribe();

        const intervalId = window.setInterval(() => {
            void superviseDispatch();
        }, 4000);

        return () => {
            isMounted = false;
            if (reactiveTimer !== null) window.clearTimeout(reactiveTimer);
            void supabase.removeChannel(radarChannel);
            window.clearInterval(intervalId);
        };
    }, [status, tripDetails?.id, tripDetails?.offeredDriverId, tripDetails?.originLat, tripDetails?.originLng, tripDetails?.serviceId]);

    // --- EFFECT: Assigned Driver Live Tracking & Name ---
    useEffect(() => {
        const assignedDriverId = tripDetails?.driverId;
        const isTrackingPhase = Boolean(assignedDriverId) && ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS'].includes(status);

        if (!isTrackingPhase || !assignedDriverId) {
            prevDriverLocationRef.current = null;
            return;
        }

        let isMounted = true;
        let resolvedName = 'Motorista';

        const applyDriverCoords = (lat: unknown, lng: unknown) => {
            if (typeof lat !== 'number' || typeof lng !== 'number' || !GeoService.isValidCoordinates(lat, lng)) return;
            const next = { lat, lng };
            const prev = prevDriverLocationRef.current;
            const bearing = prev && GeoService.calculateHaversineKm(prev.lat, prev.lng, next.lat, next.lng) > 0.005
                ? GeoService.calculateBearing(prev, next)
                : 0;
            prevDriverLocationRef.current = next;
            setDriverTracking((current) => ({
                driverId: assignedDriverId,
                location: next,
                bearing: bearing || current?.bearing || 0,
                name: resolvedName
            }));
        };

        const loadAssignedDriver = async () => {
            const [{ data: driverRow }, { data: driverProf }] = await Promise.all([
                supabase.from('drivers').select('lat, lng').eq('id', assignedDriverId).maybeSingle(),
                supabase.from('profiles').select('first_name, last_name').eq('id', assignedDriverId).maybeSingle()
            ]);
            if (!isMounted) return;
            if (driverProf) {
                const name = [driverProf.first_name, driverProf.last_name].filter(Boolean).join(' ').trim();
                if (name) resolvedName = name;
            }
            if (driverRow) applyDriverCoords(driverRow.lat, driverRow.lng);
        };

        void loadAssignedDriver();

        const driverChannel = supabase
            .channel(`assigned-driver-${assignedDriverId}`)
            .on(
                'postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'drivers', filter: `id=eq.${assignedDriverId}` },
                (payload: { new?: RealtimeDriverRow }) => {
                    if (!isMounted || !payload.new) return;
                    applyDriverCoords(payload.new.lat, payload.new.lng);
                }
            )
            .subscribe();

        const fallbackPoll = window.setInterval(() => {
            void supabase
                .from('drivers')
                .select('lat, lng')
                .eq('id', assignedDriverId)
                .maybeSingle()
                .then(({ data }: { data: { lat?: number; lng?: number } | null }) => {
                    if (isMounted && data) applyDriverCoords(data.lat, data.lng);
                });
        }, 6000);

        return () => {
            isMounted = false;
            window.clearInterval(fallbackPoll);
            void supabase.removeChannel(driverChannel);
        };
    }, [tripDetails?.driverId, status]);

    // --- KEEP SCREEN AWAKE DURING ACTIVE TRIP & REQUESTING ---
    useWakeLock(status !== 'IDLE');

    // --- BACK HANDLER ---
    const hasActiveOverlay = Boolean(
        permissionSheetOpen
        || isSosOpen
        || isChatOpen
        || mapPickTarget
        || configuringPlaceSlot
        || activeInput
        || (status === 'IDLE' && destination)
    );

    useBackHandler(() => {
        if (permissionSheetOpen) { setPermissionSheetOpen(false); return true; }
        if (isSosOpen) { setIsSosOpen(false); return true; }
        if (isChatOpen) { setIsChatOpen(false); return true; }
        if (mapPickTarget) {
            setMapPickTarget(null);
            setMapPickPreview(null);
            setMapPickSuggestedName('');
            return true;
        }
        if (configuringPlaceSlot) { setConfiguringPlaceSlot(null); setActiveInput(null); return true; }
        if (activeInput) {
            if (isRouteConfirmed && destination) {
                setActiveInput(null);
            } else {
                handleDismiss();
            }
            return true;
        }
        if (destination && isRouteConfirmed && status === 'IDLE') { handleDismiss(); return true; }
        return false;
    }, hasActiveOverlay);

    const mapPickup = useMemo(() => (
        status === 'IDLE'
            ? effectivePickup
            : (tripDetails?.originLat && tripDetails?.originLng ? { lat: tripDetails.originLat, lng: tripDetails.originLng } : null)
    ), [status, effectivePickup, tripDetails]);

    const mapDest = useMemo(() => (
        status === 'IDLE'
            ? destination
            : (tripDetails?.destLat && tripDetails?.destLng ? { lat: tripDetails.destLat, lng: tripDetails.destLng } : null)
    ), [status, destination, tripDetails]);

    const isTrackingPhase = Boolean(tripDetails?.driverId) && ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS'].includes(status);
    const activeTracking = isTrackingPhase && driverTracking && driverTracking.driverId === tripDetails?.driverId
        ? driverTracking
        : null;
    const activeDriverLocation = activeTracking?.location ?? null;
    const activeDriverBearing = activeTracking?.bearing ?? 0;
    const activeDriverName = driverTracking && driverTracking.driverId === tripDetails?.driverId
        ? driverTracking.name
        : 'Motorista';

    const driverEtaMinutes = useMemo(() => {
        if (status === 'ACCEPTED' && activeDriverLocation && mapPickup) {
            const km = GeoService.calculateHaversineKm(
                activeDriverLocation.lat,
                activeDriverLocation.lng,
                mapPickup.lat,
                mapPickup.lng
            );
            return Math.max(1, Math.round((km / 26) * 60));
        }
        if (status === 'IN_PROGRESS' && mapDest) {
            const fromPoint = activeDriverLocation || mapPickup;
            if (fromPoint) {
                const km = GeoService.calculateHaversineKm(fromPoint.lat, fromPoint.lng, mapDest.lat, mapDest.lng);
                return Math.max(1, Math.round((km / 28) * 60));
            }
        }
        return null;
    }, [status, activeDriverLocation, mapPickup, mapDest]);

    const activeOfferedDriver = useMemo(() => {
        const offeredId = status === 'REQUESTING' ? tripDetails?.offeredDriverId : null;
        if (!offeredId) return null;
        const fromOnline = onlineDrivers.find((d) => d.id === offeredId);
        if (fromOnline) {
            return {
                id: offeredId,
                lat: fromOnline.lat,
                lng: fromOnline.lng,
                serviceType: (tripDetails?.serviceId === 'bike' || tripDetails?.serviceId === 'txopela' || tripDetails?.serviceId === 'carga'
                    ? tripDetails.serviceId
                    : 'drive') as 'drive' | 'bike' | 'txopela' | 'carga',
            };
        }
        if (offeredDriverInfo?.driverId === offeredId && offeredDriverInfo.location) {
            return {
                id: offeredId,
                lat: offeredDriverInfo.location.lat,
                lng: offeredDriverInfo.location.lng,
                serviceType: (tripDetails?.serviceId === 'bike' || tripDetails?.serviceId === 'txopela' || tripDetails?.serviceId === 'carga'
                    ? tripDetails.serviceId
                    : 'drive') as 'drive' | 'bike' | 'txopela' | 'carga',
            };
        }
        return null;
    }, [status, tripDetails, onlineDrivers, offeredDriverInfo]);

    const candidateEtaMinutes = useMemo(() => {
        if (status !== 'REQUESTING' || !activeOfferedDriver || !mapPickup) return null;
        const km = GeoService.calculateHaversineKm(
            activeOfferedDriver.lat,
            activeOfferedDriver.lng,
            mapPickup.lat,
            mapPickup.lng
        );
        return Math.max(1, Math.round((km / 26) * 60));
    }, [status, activeOfferedDriver, mapPickup]);

    const activeOfferedDriverName =
        status === 'REQUESTING' && tripDetails?.offeredDriverId && offeredDriverInfo?.driverId === tripDetails.offeredDriverId
            ? offeredDriverInfo.firstName
            : null;

    const activeDispatchRadar = dispatchRadar.tripId === tripDetails?.id ? dispatchRadar : null;

    const noDriversExhausted = Boolean(
        status === 'REQUESTING'
        && tripDetails?.id
        && !tripDetails.offeredDriverId
        && (activeDispatchRadar?.noDriversNearby || (tripDetails.rejectedDriverIds?.length ?? 0) > 0)
    );

    const handleRetryDispatch = async () => {
        if (!tripDetails?.id || typeof tripDetails.originLat !== 'number' || typeof tripDetails.originLng !== 'number') return;
        const result = await TripDispatchService.retryDispatch(
            tripDetails.id,
            tripDetails.originLat,
            tripDetails.originLng,
            tripDetails.serviceId
        );
        if (result.supported) {
            useTripStore.getState().updateOfferState({
                offeredDriverId: result.offeredDriverId,
                offerExpiresAt: result.offerExpiresAt,
                rejectedDriverIds: result.rejectedDriverIds,
            });
            setDispatchRadar((curr) => ({
                tripId: tripDetails.id,
                noDriversNearby: result.exhausted && !result.offeredDriverId,
                radiusKm: result.radiusKm ?? curr.radiusKm,
                alternative: result.alternative ?? null,
                longWait: curr.tripId === tripDetails.id ? curr.longWait : false,
            }));
        }
    };

    const handleChangeServiceFromRequesting = async (targetService?: DispatchServiceKey): Promise<boolean> => {
        if (!tripDetails?.id || status !== 'REQUESTING') return false;
        const restoredOrigin =
            typeof tripDetails.originLat === 'number' && typeof tripDetails.originLng === 'number'
                ? { lat: tripDetails.originLat, lng: tripDetails.originLng, address: tripDetails.origin }
                : pickup;
        const restoredDestination =
            typeof tripDetails.destLat === 'number' && typeof tripDetails.destLng === 'number'
                ? { lat: tripDetails.destLat, lng: tripDetails.destLng, address: tripDetails.destination }
                : destination;
        const previousService = targetService || tripDetails.serviceId || selectedService;

        const cancelled = await useTripStore.getState().cancelTrip(tripDetails.id, 'passenger_changed_mind');
        if (!cancelled) {
            return false;
        }

        if (restoredOrigin) {
            setPickup(restoredOrigin);
        }
        if (restoredDestination) {
            setDestination(restoredDestination);
        }
        setSelectedService(previousService);
        setIsRouteConfirmed(Boolean(restoredDestination));
        setActiveInput(null);
        setSheetSnapIndex(0);
        return true;
    };

    const handleRequestSheetExpand = useCallback((expanded: boolean) => {
        setSheetSnapIndex(expanded ? 1 : 0);
    }, []);

    if (!isHomeReady) return <HomeSkeleton />;

    const displayName = profile?.first_name || 'Passageiro';
    const displayAvatar = profile?.avatar_url || null;

    const handleMapClick = async (lat: number, lng: number) => {
        if (status !== 'IDLE') return;

        if (mapPickTarget) {
            setMapPickPreview({ lat, lng, address: 'A obter morada completa...', isResolving: true });
            const addr = await GeoService.reverseGeocode(lat, lng);
            setMapPickPreview((current) =>
                current && current.lat === lat && current.lng === lng
                    ? { lat, lng, address: addr, isResolving: false }
                    : current
            );
            return;
        }

        if (activeInput === 'pickup') {
            setPickup({ lat, lng, address: 'A obter endereço...' });
            setActiveInput(destination ? 'setup' : 'destination');
            const addr = await GeoService.reverseGeocode(lat, lng);
            setPickup(current => current?.lat === lat && current?.lng === lng
                ? { ...current, address: addr }
                : current);
            return;
        }

        if (currentSheetState === 'SEARCH' || currentSheetState === 'SELECT') {
            selectDestination({ lat: lat, lng: lng, address: 'A obter endereço...' });
            if (currentSheetState === 'SEARCH') {
                setActiveInput('setup');
            } else {
                setActiveInput(null);
            }
            const addr = await GeoService.reverseGeocode(lat, lng);
            setDestination(current => current?.lat === lat && current?.lng === lng
                ? { ...current, address: addr }
                : current);
        }
    };

    const handleConfirmMapPick = async (options?: { customName?: string; savePrivatePlace?: boolean }) => {
        if (!mapPickTarget || !mapPickPreview || mapPickPreview.isResolving) return;
        const customName = options?.customName?.trim() || '';
        const baseAddress = mapPickPreview.address;
        const formattedAddress = customName
            ? formatSavedPlaceDisplayAddress(customName, baseAddress)
            : baseAddress;

        const chosen = { lat: mapPickPreview.lat, lng: mapPickPreview.lng, address: formattedAddress };
        if (configuringPlaceSlot) {
            try {
                await useTripStore.getState().savePlace({
                    name: configuringPlaceSlot === 'home' ? 'Casa' : 'Trabalho',
                    address: baseAddress,
                    lat: chosen.lat,
                    lng: chosen.lng,
                    type: configuringPlaceSlot,
                });
                setConfiguringPlaceSlot(null);
                setActiveInput(null);
                setMapPickTarget(null);
                setMapPickPreview(null);
                setMapPickSuggestedName('');
                setToast({
                    visible: true,
                    message: `${configuringPlaceSlot === 'home' ? 'Casa' : 'Trabalho'} guardado!`,
                    subMessage: baseAddress,
                    type: 'success',
                });
            } catch {
                setGlobalError('Não foi possível guardar este local.');
            }
            return;
        }

        if (options?.savePrivatePlace && customName.length >= 2) {
            try {
                await useTripStore.getState().savePlace({
                    name: customName,
                    address: baseAddress,
                    lat: chosen.lat,
                    lng: chosen.lng,
                    type: 'other',
                });
            } catch {
                // Keep the trip destination even if personal bookmark failed silently
            }
        }

        if (mapPickTarget === 'pickup') {
            setPickup(chosen);
            setActiveInput(destination ? 'setup' : 'destination');
        } else {
            selectDestination(chosen);
            setActiveInput('setup');
        }
        setMapPickTarget(null);
        setMapPickPreview(null);
        setMapPickSuggestedName('');
    };

    const getMapPadding = () => {
        if (isDesktop) return 60;
        if (mapPickTarget) return configuringPlaceSlot ? 210 : 300;
        if (currentSheetState === 'SELECT') {
            return sheetSnapIndex === 0 ? 508 : Math.round(window.innerHeight * 0.80);
        }
        if (currentSheetState === 'SEARCH') return Math.round(window.innerHeight * 0.85);
        if (status === 'REQUESTING') return 310;
        if (status === 'ACCEPTED' || status === 'ARRIVED') return 330;
        if (status === 'IN_PROGRESS') return 260;
        return 120;
    };

    const mapPadding = getMapPadding();

    const visibleOtherDrivers = tripDetails?.driverId
        ? onlineDrivers.filter((d) => d.id !== tripDetails.driverId)
        : onlineDrivers;
    const rawService = tripDetails?.serviceId || selectedService;
    const mapDriverService: 'drive' | 'bike' | 'txopela' | 'carga' =
        rawService === 'bike' || rawService === 'txopela' || rawService === 'carga' ? rawService : 'drive';

    const showSafetyFloatingButton = ['REQUESTING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS'].includes(status);

    const renderFloatingTripOverlay = (desktop: boolean) => {
        if (!showSafetyFloatingButton) return null;
        const floatingStatusLabel =
            status === 'REQUESTING'
                ? 'A procurar motorista'
                : status === 'ACCEPTED'
                    ? 'Motorista a caminho'
                    : status === 'ARRIVED'
                        ? 'O motorista chegou'
                        : 'Viagem em curso';
        const isInProgress = status === 'IN_PROGRESS';
        const topOffsetClass = desktop ? 'top-4' : 'top-[max(12px,env(safe-area-inset-top))]';
        const sideLeftClass = desktop ? 'left-4' : 'left-3 right-16';
        const sideRightClass = desktop ? 'right-4' : 'right-3';

        return (
            <>
                <div className={`absolute ${topOffsetClass} ${sideLeftClass} z-[450] flex flex-col items-start gap-1.5 pointer-events-none`}>
                    <div className="bg-white/95 backdrop-blur-sm border border-gray-200/80 shadow-md rounded-full px-3.5 py-1.5 flex items-center gap-2 text-xs font-extrabold text-[#101b0d] max-w-full">
                        <span className="w-2 h-2 rounded-full bg-[#10d772] animate-pulse shrink-0" />
                        <span className="truncate">{floatingStatusLabel}</span>
                    </div>
                    {(status === 'ACCEPTED' || status === 'ARRIVED') && tripDetails && (
                        <div className="bg-white/95 backdrop-blur-sm border border-gray-200/80 shadow-md rounded-full px-3 py-1 text-[11px] font-bold text-gray-700 max-w-full truncate">
                            <span className="font-black text-[#101b0d]">{tripDetails.price} MT</span>
                            <span> • Tarifa estimada</span>
                        </div>
                    )}
                </div>
                <button
                    type="button"
                    onClick={() => setIsSosOpen(true)}
                    aria-label={isInProgress ? 'SOS emergência da viagem' : 'Segurança da viagem'}
                    title={isInProgress ? 'SOS Emergência' : 'Segurança'}
                    className={`absolute ${topOffsetClass} ${sideRightClass} z-[450] w-11 h-11 rounded-full flex items-center justify-center active:scale-95 transition-all ${
                        isInProgress
                            ? 'bg-red-600 hover:bg-red-700 text-white shadow-lg ring-4 ring-red-500/20 text-[11px] font-black tracking-wider'
                            : 'bg-white/95 backdrop-blur-sm border border-gray-200/80 shadow-md text-[#101b0d] hover:border-[#10d772]'
                    }`}
                >
                    {isInProgress ? 'SOS' : <Shield size={19} />}
                </button>
            </>
        );
    };

    const renderMap = () => (
        <MapErrorBoundary>
            <Map
                userLocation={userCoords}
                driverLocation={activeDriverLocation}
                driverBearing={activeDriverBearing}
                driverServiceType={mapDriverService}
                otherDrivers={visibleOtherDrivers}
                offeredDriver={activeOfferedDriver}
                candidateEtaMinutes={candidateEtaMinutes}
                tripEtaMinutes={driverEtaMinutes}
                pickupLocation={mapPickup}
                destinationLocation={mapDest}
                pickingLocation={mapPickPreview ? { lat: mapPickPreview.lat, lng: mapPickPreview.lng } : null}
                onMapClick={handleMapClick}
                tripStatus={status}
                bottomPadding={mapPadding}
            />
        </MapErrorBoundary>
    );

    const renderIdleDashboard = () => (
        <HomeDashboard
            userName={displayName}
            userAvatar={displayAvatar}
            currentAddress={currentAddress}
            userCoords={userCoords}
            isGeolocationLoading={isGeolocationLoading}
            geolocationError={geolocationError}
            gpsAccuracy={gpsAccuracy}
            isGpsApproximate={isGpsApproximate}
            gpsPermissionState={gpsPermissionState}
            onRetryGps={retryGeolocation}
            onOpenPermissionHelp={() => setPermissionSheetOpen(true)}
            onEditPickupClick={() => {
                setConfiguringPlaceSlot(null);
                setSheetSnapIndex(0);
                setActiveInput('pickup');
            }}
            selectedService={selectedService}
            onServiceSelect={(id) => openSearchFlow(id)}
            onRequestClick={() => openSearchFlow()}
            savedPlaces={savedPlaces}
            onSavedPlaceSelect={handleSavedPlaceSelect}
            onRepeatTrip={handleRepeatRecentTrip}
            onConfigurePlace={(slot) => {
                setConfiguringPlaceSlot(slot);
                setMapPickTarget(null);
                setMapPickPreview(null);
                setSheetSnapIndex(0);
                setActiveInput('destination');
            }}
            onlineDrivers={visibleOtherDrivers}
            isDesktop={isDesktop}
        />
    );

    const renderTripRequestForm = () => (
        <TripRequestForm
            userName={displayName}
            greeting="Olá"
            userAvatar={displayAvatar}
            currentAddress={currentAddress}
            onMenuClick={() => navigate('/passenger/menu')}
            setDestination={selectDestination}
            setPickup={setPickup}
            onUseCurrentGps={() => {
                setPickup(null);
                setActiveInput(null);
            }}
            onBackToHome={handleDismiss}
            hasCurrentGps={currentPickup !== null}
            pickup={effectivePickup}
            destination={destination}
            activeInput={activeInput}
            setActiveInput={setActiveInput}
            isRouteConfirmed={isRouteConfirmed}
            onConfirmRoute={() => {
                setIsRouteConfirmed(true);
                setActiveInput(null);
                setSheetSnapIndex(0);
            }}
            initialService={selectedService}
            currentSnapIndex={sheetSnapIndex}
            userCoords={userCoords}
            configuringPlaceSlot={configuringPlaceSlot}
            onPlaceSlotSaved={() => {
                setConfiguringPlaceSlot(null);
                setActiveInput(null);
                setMapPickTarget(null);
                setMapPickPreview(null);
                setMapPickSuggestedName('');
                setSheetSnapIndex(0);
            }}
            mapPickTarget={mapPickTarget}
            mapPickPreview={mapPickPreview}
            mapPickSuggestedName={mapPickSuggestedName}
            onStartMapPick={(target, suggestedName) => {
                setMapPickTarget(target);
                setMapPickSuggestedName(suggestedName?.trim() || '');
                const existing = target === 'pickup' ? effectivePickup : destination;
                setMapPickPreview(existing ? { lat: existing.lat, lng: existing.lng, address: existing.address } : null);
                setSheetSnapIndex(0);
            }}
            onConfirmMapPick={handleConfirmMapPick}
            onCancelMapPick={() => {
                setMapPickTarget(null);
                setMapPickPreview(null);
                setMapPickSuggestedName('');
                setSheetSnapIndex(0);
            }}
            onRequestSheetExpand={handleRequestSheetExpand}
            guestRider={guestRider}
            onGuestRiderChange={setGuestRider}
        />
    );

    return (
        <div className="mobile-view-container bg-[#f7f8f6] relative h-dvh w-full overflow-hidden flex flex-col">
            <div className="flex-1 min-h-0 relative w-full overflow-hidden flex flex-col lg:flex-row">
                <TripNotification
                    isVisible={toast.visible}
                    message={toast.message}
                    subMessage={toast.subMessage}
                    type={toast.type}
                    onClose={() => setToast((t) => ({ ...t, visible: false }))}
                />

                <AnimatePresence>
                    {globalError && (
                        <motion.div
                            initial={{ y: -100, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: -100, opacity: 0 }}
                            className="fixed top-20 left-4 right-4 max-w-md mx-auto bg-red-500 text-white p-4 rounded-xl z-[4000] flex items-center justify-between shadow-lg"
                        >
                            <div className="flex items-center gap-3">
                                <AlertCircle size={20} />
                                <span className="text-sm font-bold">{globalError}</span>
                            </div>
                            <button type="button" onClick={() => setGlobalError(null)} aria-label="Fechar erro"><X size={16} /></button>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* LAYOUT SWITCHER */}
                {isDesktop && currentSheetState === 'ACTION' ? (
                    <div className="flex-1 h-full w-full overflow-hidden bg-[#f7f8f6] z-10 flex flex-col">
                        {renderIdleDashboard()}
                    </div>
                ) : isDesktop ? (
                    <>
                        <aside className="w-[420px] xl:w-[440px] shrink-0 h-full bg-[#f7f8f6] border-r border-gray-200/80 z-20 shadow-xl flex flex-col overflow-hidden">
                            {status === 'IDLE' ? (
                                <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white">
                                    {renderTripRequestForm()}
                                </div>
                            ) : (
                                <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white pt-3">
                                    <TripActiveView
                                        onChatOpen={() => setIsChatOpen(true)}
                                        onSosOpen={() => setIsSosOpen(true)}
                                        onTripEnded={handleTripEnded}
                                        driverEtaMinutes={driverEtaMinutes}
                                        offeredDriverName={activeOfferedDriverName}
                                        noDriversExhausted={noDriversExhausted}
                                        searchRadiusKm={activeDispatchRadar?.radiusKm ?? null}
                                        alternativeService={activeDispatchRadar?.alternative ?? null}
                                        longWaitWarning={Boolean(activeDispatchRadar?.longWait)}
                                        onRetryDispatch={() => void handleRetryDispatch()}
                                        onChangeService={handleChangeServiceFromRequesting}
                                        onRequestSheetExpand={handleRequestSheetExpand}
                                    />
                                </div>
                            )}
                        </aside>

                        <div className="flex-1 h-full relative z-0">
                            {renderMap()}
                            {renderFloatingTripOverlay(true)}
                        </div>

                        <ChatDrawer
                            isOpen={isChatOpen}
                            onClose={() => setIsChatOpen(false)}
                            receiverName={activeDriverName}
                        />
                    </>
                ) : currentSheetState === 'ACTION' ? (
                    <div className="w-full h-full flex flex-col bg-[#f7f8f6] z-10 overflow-hidden">
                        {renderIdleDashboard()}
                    </div>
                ) : (
                    <>
                        {/* MAP LAYER */}
                        <div className="absolute inset-0 z-0">
                            {renderMap()}
                        </div>

                        {/* SCREEN 3 TOP FLOATING ROUTE BAR */}
                        {currentSheetState === 'SELECT' && destination && (
                            <div className="absolute top-[max(12px,env(safe-area-inset-top))] left-3 right-3 z-[450] flex items-center gap-2 md:max-w-[540px] md:mx-auto">
                                <button
                                    type="button"
                                    onClick={handleDismiss}
                                    aria-label="Voltar ao início"
                                    className="w-10 h-10 rounded-full bg-white/95 backdrop-blur-sm border border-gray-200/80 shadow-md flex items-center justify-center text-[#101b0d] shrink-0 active:scale-95 transition-transform"
                                >
                                    <ArrowLeft size={18} />
                                </button>

                                <div className="flex-1 min-w-0 bg-white/95 backdrop-blur-sm border border-gray-200/80 shadow-md rounded-full pl-3.5 pr-1.5 py-1.5 flex items-center justify-between gap-2 text-xs font-bold text-[#101b0d]">
                                    <div className="flex-1 min-w-0 flex items-center gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() => setActiveInput('pickup')}
                                            className="truncate hover:text-[#0a9e52] transition-colors text-left"
                                        >
                                            {(pickup?.address || currentAddress).split(',')[0]}
                                        </button>
                                        <span className="text-gray-400 shrink-0">→</span>
                                        <button
                                            type="button"
                                            onClick={() => setActiveInput('destination')}
                                            className="truncate hover:text-[#0a9e52] transition-colors text-left"
                                        >
                                            {destination.address.split(',')[0]}
                                        </button>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setActiveInput('setup')}
                                        aria-label="Editar localização ou opções da viagem"
                                        title="Editar local, passageiro ou guardar favorito"
                                        className="w-7 h-7 rounded-full bg-[#f7f8f6] hover:bg-[#10d772]/20 border border-gray-200/80 text-[#101b0d] flex items-center justify-center shrink-0 active:scale-95 transition-colors"
                                    >
                                        <Plus size={15} />
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* SCREEN 3 TOP STATUS + ESTIMATED FARE + SOS */}
                        {renderFloatingTripOverlay(false)}

                        {/* CHAT DRAWER */}
                        <ChatDrawer
                            isOpen={isChatOpen}
                            onClose={() => setIsChatOpen(false)}
                            receiverName={activeDriverName}
                        />

                        {/* NORMAL LOCATION SCREEN OR BOTTOM SHEET */}
                        {currentSheetState === 'SEARCH' && !mapPickTarget ? (
                            <div className="fixed inset-0 z-[500] h-dvh w-full bg-[#f7f8f6] flex flex-col overflow-hidden md:max-w-[540px] md:mx-auto">
                                {renderTripRequestForm()}
                            </div>
                        ) : (
                            <UnifiedBottomSheet
                                snapPoints={
                                    mapPickTarget ? (configuringPlaceSlot ? [210] : [300, 390]) :
                                        currentSheetState === 'SEARCH' ? [0.92] :
                                            currentSheetState === 'SELECT' ? [502, 0.85] :
                                                status === 'REQUESTING' ? [415, 0.78] :
                                                    status === 'ACCEPTED' ? [305, 0.74] :
                                                        status === 'ARRIVED' ? [370, 0.80] :
                                                            status === 'IN_PROGRESS' ? [164, 0.56] :
                                                                status === 'COMPLETED' ? [0.80, 0.92] :
                                                                    status === 'CANCELLED' ? [290] : [0.55]
                                }
                                currentIndex={sheetSnapIndex}
                                onSnapChange={(idx) => setSheetSnapIndex(idx)}
                                isDismissible={currentSheetState === 'SEARCH' && !mapPickTarget}
                                onDismiss={handleDismiss}
                                Backdrop={false}
                                className="shadow-2xl bg-white md:max-w-[540px] md:mx-auto"
                            >
                                {status === 'IDLE' ? (
                                    renderTripRequestForm()
                                ) : (
                                    <TripActiveView
                                        onChatOpen={() => setIsChatOpen(true)}
                                        onSosOpen={() => setIsSosOpen(true)}
                                        onTripEnded={handleTripEnded}
                                        driverEtaMinutes={driverEtaMinutes}
                                        offeredDriverName={activeOfferedDriverName}
                                        noDriversExhausted={noDriversExhausted}
                                        searchRadiusKm={activeDispatchRadar?.radiusKm ?? null}
                                        alternativeService={activeDispatchRadar?.alternative ?? null}
                                        longWaitWarning={Boolean(activeDispatchRadar?.longWait)}
                                        onRetryDispatch={() => void handleRetryDispatch()}
                                        onChangeService={handleChangeServiceFromRequesting}
                                        onRequestSheetExpand={handleRequestSheetExpand}
                                    />
                                )}
                            </UnifiedBottomSheet>
                        )}
                    </>
                )}

                <EmergencySosModal
                    isOpen={isSosOpen}
                    onClose={() => setIsSosOpen(false)}
                    trip={tripDetails}
                    userRole="PASSENGER"
                    currentCoords={userCoords}
                />

                <PermissionSetupSheet
                    isOpen={permissionSheetOpen}
                    onClose={() => setPermissionSheetOpen(false)}
                    geoStatus={
                        gpsPermissionState === 'granted' || gpsPermissionState === 'denied' || gpsPermissionState === 'unsupported'
                            ? gpsPermissionState
                            : 'prompt'
                    }
                    notifStatus={getNotificationsPermissionStatus()}
                    accuracy={gpsAccuracy}
                    onRetryGps={retryGeolocation}
                />
            </div>
        </div>
    );
}
