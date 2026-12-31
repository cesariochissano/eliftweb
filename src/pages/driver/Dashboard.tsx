import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Power,
    BarChart2,
    Bell,
    Home,
    Bot,
    User as UserIcon,
    Volume2,
    VolumeX,
    Sparkles,
    AlertCircle,
    FileCheck,
    X,
    Eye,
    EyeOff,
} from 'lucide-react';
import { useTripStore } from '../../stores/useTripStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { useDriverStore } from '../../stores/useDriverStore';
import type { TripDetails } from '../../types/trip';
import { Button } from '../../components/ui/button';
import { Logo } from '../../components/ui/logo';
import { useGeolocation } from '../../hooks/useGeolocation';
import { formatApproximateRadiusLabel } from '../../hooks/geolocation-core';
import { useBackHandler } from '../../hooks/useBackHandler';
import { useWakeLock } from '../../hooks/useWakeLock';
import { notifyChatEvent, notifyTripEvent } from '../../services/notifications.service';
import { NotificationsCenterService } from '../../services/notifications-center.service';
import {
    getNotificationsPermissionStatus,
    isPermissionOnboardingCoolingDown,
} from '../../services/permissions.service';
import { PermissionSetupSheet } from '../../components/permissions/PermissionSetupSheet';
import { supabase } from '../../lib/supabase';
import { ChatDrawer } from '../../components/ui/chat-drawer';
import { AIAssistantDrawer } from '../../components/ui/ai-assistant-drawer';
import { EmergencySosModal } from '../../components/safety/EmergencySosModal';
import Map from '../../components/map/Map';
import { MapErrorBoundary } from '../../components/map/MapErrorBoundary';
import { DriverRequestCard } from '../../components/driver/DriverRequestCard';
import { DriverNavigationMode } from '../../components/driver/DriverNavigationMode';
import { DriverCompletionSummary } from '../../components/driver/DriverCompletionSummary';
import { PwaInstallPromptBanner } from '../../components/pwa/PwaInstallPromptBanner';
import { DriverEarningsPanel } from '../../components/driver/DriverEarningsPanel';
import { DriverAccountPanel } from '../../components/driver/DriverAccountPanel';
import { reconcileDriverRequestIds } from '../../services/driver-request-reconciliation';
import { TripDispatchService, formatSupabaseError, shouldShowOfferToDriver } from '../../services/trip-dispatch.service';
import { parseTripMoney } from '../../services/trip-request.validation';
import { GeoService } from '../../services/geo.service';
import { VoiceGuidanceService } from '../../services/voice-guidance.service';
import { EliftIntelligence } from '../../lib/elift-intelligence';
import type { NavigationProgress } from '../../services/navigation-routing.service';
import type { VehicleServiceType } from '../../components/map/VehicleMarker';

interface RawDriverTripRow {
    id: string;
    passenger_id?: string | null;
    service_type?: string | null;
    origin_address?: string;
    destination_address?: string;
    origin_lat?: number | null;
    origin_lng?: number | null;
    dest_lat?: number | null;
    dest_lng?: number | null;
    price?: number | string | null;
    distance_km?: number | string | null;
    duration_min?: number | string | null;
    status?: string;
    offered_driver_id?: string | null;
    offer_expires_at?: string | null;
    rejected_driver_ids?: string[] | null;
}

interface RealtimeTripChange {
    eventType: string;
    new: RawDriverTripRow | null;
    old: RawDriverTripRow | null;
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

export default function DriverDashboard() {
    const navigate = useNavigate();
    const isDesktop = useIsDesktop();

    const {
        status,
        tripDetails,
        userRole,
        userId,
        messages,
        cancellationReason,
        isActionLoading,
        acceptTrip: acceptTripFromStore,
        arriveAtPickup,
        startTrip,
        completeTrip,
        cancelTrip,
        resetTrip,
        logEvent,
    } = useTripStore();

    const { user, profile, fetchProfile, logout: logoutAuthStore } = useAuthStore();

    const {
        isOnline,
        incomingRequests,
        setOnlineStatus,
        sendHeartbeat,
        updateLocation,
        addRequest,
        ignoreRequest,
        metrics,
        accountInfo,
        walletBalance,
        statusError,
        fetchBalance,
        fetchMetrics,
        fetchFleetInfo,
    } = useDriverStore();
    const submitTripRating = useTripStore((state) => state.submitTripRating);
    const reconcileActiveTrip = useTripStore((state) => state.reconcileActiveTrip);

    const [activeTab, setActiveTab] = useState<'home' | 'earnings' | 'account'>('home');
    const [isChatOpen, setIsChatOpen] = useState(false);
    const [isAiOpen, setIsAiOpen] = useState(false);
    const [isSosOpen, setIsSosOpen] = useState(false);
    const [permissionSheetOpen, setPermissionSheetOpen] = useState(false);
    const [unreadNotifs, setUnreadNotifs] = useState(0);
    const [showEarnings, setShowEarnings] = useState(true);
    const [voiceEnabled, setVoiceEnabled] = useState<boolean>(() => VoiceGuidanceService.isEnabled());
    const [requestError, setRequestError] = useState<string | null>(null);
    const [requestConnectionError, setRequestConnectionError] = useState<string | null>(null);
    const [tripActionError, setTripActionError] = useState<string | null>(null);
    const [isLoggingOut, setIsLoggingOut] = useState(false);
    const [openNetworkRequestsCount, setOpenNetworkRequestsCount] = useState(0);
    const [passengerContact, setPassengerContact] = useState<{
        name: string;
        phone: string | null;
        rating?: number | null;
        ratingCount?: number | null;
    }>({
        name: 'Passageiro',
        phone: null,
        rating: null,
        ratingCount: null,
    });
    const [navigationProgress, setNavigationProgress] = useState<NavigationProgress | null>(null);
    const [driverPose, setDriverPose] = useState<{ lat: number; lng: number; bearing: number } | null>(null);

    const hasActiveTripState = ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'].includes(status);
    const {
        latitude,
        longitude,
        accuracy: gpsAccuracy,
        isApproximate: isGpsApproximate,
        permissionState: gpsPermissionState,
        error: geolocationError,
        retry: retryGeolocation,
    } = useGeolocation(isOnline || hasActiveTripState);

    const lastUpdateRef = useRef<number>(0);
    const prevGeoRef = useRef<{ lat: number; lng: number } | null>(null);
    const ignoredRequestIdsRef = useRef<Set<string>>(new Set());
    const lookedUpPassengerIdsRef = useRef<Set<string>>(new Set());
    const passengerNamesRef = useRef(new globalThis.Map<string, string>());
    const announcedOffersRef = useRef<Set<string>>(new Set());
    const prevTripStatusRef = useRef<string>(status);
    const prevMsgCountRef = useRef<number>(messages.length);
    const refreshAvailableRequestsRef = useRef<(() => Promise<void>) | null>(null);

    const currentCoords = useMemo(() => {
        if (typeof latitude === 'number' && typeof longitude === 'number' && GeoService.isValidCoordinates(latitude, longitude)) {
            return { lat: latitude, lng: longitude };
        }
        return null;
    }, [latitude, longitude]);

    // Track driver bearing smoothly when GPS advances
    useEffect(() => {
        if (!currentCoords) return;
        const prev = prevGeoRef.current;
        const nextBearing =
            prev && GeoService.calculateHaversineKm(prev.lat, prev.lng, currentCoords.lat, currentCoords.lng) > 0.005
                ? GeoService.calculateBearing(prev, currentCoords)
                : driverPose?.bearing ?? 0;
        prevGeoRef.current = currentCoords;
        setDriverPose({ lat: currentCoords.lat, lng: currentCoords.lng, bearing: nextBearing });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentCoords]);

    // Init & Rehydration
    useEffect(() => {
        const init = async () => {
            await useTripStore.getState().setUserRole('DRIVER');
            useTripStore.getState().subscribeToTrips();

            const { data: { user: authUser } } = await supabase.auth.getUser();
            if (authUser) {
                if (!useAuthStore.getState().profile) {
                    void fetchProfile(authUser.id);
                }
                void fetchBalance(authUser.id);
                void fetchMetrics();
                void fetchFleetInfo(authUser.id);
                void NotificationsCenterService.countUnread().then(setUnreadNotifs).catch(() => undefined);
            }
        };
        void init();
    }, [fetchBalance, fetchMetrics, fetchFleetInfo, fetchProfile]);

    // Real-time unread notification counter
    useEffect(() => {
        const uid = user?.id;
        if (!uid) return;
        const refreshUnread = () => {
            void NotificationsCenterService.countUnread().then(setUnreadNotifs).catch(() => undefined);
        };
        const channel = supabase
            .channel(`driver-bell-${uid}`)
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` },
                refreshUnread
            )
            .subscribe();
        return () => {
            void supabase.removeChannel(channel);
        };
    }, [user?.id]);

    // Proactive one-time permission sheet for existing & new drivers
    useEffect(() => {
        if (isPermissionOnboardingCoolingDown()) return;
        const notifStatus = getNotificationsPermissionStatus();
        const needsNotif = notifStatus === 'prompt';
        const needsGps = gpsPermissionState === 'prompt' || gpsPermissionState === 'denied';
        if (!needsNotif && !needsGps) return;
        const timer = window.setTimeout(() => {
            setPermissionSheetOpen(true);
        }, 900);
        return () => window.clearTimeout(timer);
    }, [gpsPermissionState]);

    // GPS location sync & 15s heartbeat while online
    useEffect(() => {
        if (!isOnline) return;

        if (currentCoords) {
            const now = Date.now();
            if (now - lastUpdateRef.current >= 8000) {
                lastUpdateRef.current = now;
                void updateLocation(currentCoords.lat, currentCoords.lng);
            }
        }
    }, [currentCoords, isOnline, updateLocation]);

    useEffect(() => {
        if (!isOnline) return;
        void sendHeartbeat(currentCoords);
        const heartbeatId = window.setInterval(() => {
            void sendHeartbeat(currentCoords);
        }, 15_000);

        const handlePageHide = () => {
            void supabase.auth.getUser().then(({ data: { user: currentUser } }: { data: { user: { id: string } | null } }) => {
                if (currentUser?.id) {
                    void supabase.from('drivers').update({ is_online: false }).eq('id', currentUser.id);
                }
            });
        };

        window.addEventListener('pagehide', handlePageHide);
        return () => {
            window.clearInterval(heartbeatId);
            window.removeEventListener('pagehide', handlePageHide);
        };
    }, [isOnline, currentCoords, sendHeartbeat]);

    // Load active passenger contact & rating
    useEffect(() => {
        let isCurrent = true;
        const passengerId = tripDetails?.passengerId;
        if (!passengerId) {
            return () => {
                isCurrent = false;
            };
        }

        void (async () => {
            const primary = await supabase
                .from('profiles')
                .select('first_name, last_name, phone, rating, rating_count')
                .eq('id', passengerId)
                .maybeSingle();

            let row = primary.data as {
                first_name?: string | null;
                last_name?: string | null;
                phone?: string | null;
                rating?: number | null;
                rating_count?: number | null;
            } | null;

            if (primary.error) {
                const fallback = await supabase
                    .from('profiles')
                    .select('first_name, last_name, phone')
                    .eq('id', passengerId)
                    .maybeSingle();
                row = fallback.data as typeof row;
            }

            if (!isCurrent || !row) return;
            const name = [row.first_name, row.last_name].filter(Boolean).join(' ').trim();
            setPassengerContact({
                name: name || 'Passageiro',
                phone: row.phone || null,
                rating: typeof row.rating === 'number' ? row.rating : null,
                ratingCount: typeof row.rating_count === 'number' ? row.rating_count : null,
            });
        })();

        return () => {
            isCurrent = false;
        };
    }, [tripDetails?.passengerId]);

    // Active-trip reconciliation fallback poll so passenger cancellations or state shifts arrive even if Realtime drops
    useEffect(() => {
        if (!['ACCEPTED', 'ARRIVED', 'IN_PROGRESS'].includes(status) || !tripDetails?.id) return;
        const syncNow = () => {
            if (navigator.onLine) {
                void reconcileActiveTrip();
            }
        };
        const intervalId = window.setInterval(syncNow, 5000);
        const onVisible = () => {
            if (document.visibilityState === 'visible') syncNow();
        };
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            window.clearInterval(intervalId);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [status, tripDetails?.id, reconcileActiveTrip]);

    // Load and synchronize incoming offers while online
    useEffect(() => {
        if (!isOnline) return;

        let isMounted = true;
        const canReceiveRequests = () => {
            const tripState = useTripStore.getState();
            if (tripState.userRole !== 'DRIVER' || !tripState.userId) return false;
            const hasAssignedActiveTrip = ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED'].includes(tripState.status)
                && tripState.tripDetails?.driverId === tripState.userId;
            return !hasAssignedActiveTrip;
        };

        const toRequest = (req: RawDriverTripRow) => {
            const parsedPrice = parseTripMoney(req.price);
            return {
                ...req,
                id: req.id,
                origin: req.origin_address || '',
                destination: req.destination_address || '',
                passengerName: (req.passenger_id ? passengerNamesRef.current.get(req.passenger_id) : undefined) || undefined,
                price: Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : Number.NaN,
                distance: req.distance_km === null || req.distance_km === undefined || !Number.isFinite(Number(req.distance_km))
                    ? '—'
                    : `${Number(req.distance_km)} km`,
                duration: req.duration_min === null || req.duration_min === undefined || !Number.isFinite(Number(req.duration_min))
                    ? '—'
                    : `${Number(req.duration_min)} min`,
            };
        };

        let loadInFlight = false;
        const loadRequests = async () => {
            if (!isMounted || loadInFlight || !canReceiveRequests()) return;
            loadInFlight = true;
            try {
                const { data, error } = await supabase
                    .from('trips')
                    .select('*')
                    .eq('status', 'REQUESTING')
                    .order('created_at', { ascending: true });

                if (error) {
                    console.error('Failed to load available trips:', error);
                    setRequestConnectionError(formatSupabaseError(error, 'Não foi possível sincronizar os pedidos. A tentar novamente…'));
                    return;
                }
                if (!isMounted) return;
                setRequestConnectionError(null);
                if (isMounted && data && canReceiveRequests()) {
                    const rows = data as RawDriverTripRow[];
                    setOpenNetworkRequestsCount(rows.length);

                    const activeDriverId = useTripStore.getState().userId;
                    const visibleData = rows.filter(
                        (request) =>
                            !ignoredRequestIdsRef.current.has(request.id)
                            && shouldShowOfferToDriver(request as unknown as Record<string, unknown>, activeDriverId)
                    );
                    const reconciliation = reconcileDriverRequestIds(
                        useDriverStore.getState().incomingRequests.map((request) => request.id),
                        visibleData.map((request) => request.id),
                        ignoredRequestIdsRef.current
                    );
                    reconciliation.removeIds.forEach(ignoreRequest);

                    const passengerIdsToLookup = [...new Set<string>(
                        rows
                            .map((request) => request.passenger_id)
                            .filter((id): id is string => typeof id === 'string' && id.length > 0)
                    )].filter((id) => !passengerNamesRef.current.has(id) && !lookedUpPassengerIdsRef.current.has(id));
                    passengerIdsToLookup.forEach((id) => lookedUpPassengerIdsRef.current.add(id));

                    if (passengerIdsToLookup.length > 0) {
                        const { data: profiles, error: profilesError } = await supabase
                            .from('profiles')
                            .select('id, first_name, last_name')
                            .in('id', passengerIdsToLookup);
                        if (!profilesError) {
                            profiles?.forEach((prof: { id: string; first_name?: string | null; last_name?: string | null }) => {
                                const name = [prof.first_name, prof.last_name].filter(Boolean).join(' ').trim();
                                if (name) passengerNamesRef.current.set(prof.id, name);
                            });
                        }
                    }

                    if (!isMounted || !canReceiveRequests()) return;
                    visibleData.forEach((request) => {
                        if (!ignoredRequestIdsRef.current.has(request.id)) addRequest(toRequest(request));
                    });
                }
            } finally {
                loadInFlight = false;
            }
        };
        refreshAvailableRequestsRef.current = loadRequests;
        void loadRequests();

        const channel = supabase
            .channel('driver-requests')
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'trips' },
                (payload: RealtimeTripChange) => {
                    const trip = payload.new;
                    const tripId = trip?.id || payload.old?.id;
                    if (!tripId) return;
                    if (payload.eventType === 'DELETE' || trip?.status !== 'REQUESTING') {
                        ignoredRequestIdsRef.current.add(tripId);
                        ignoreRequest(tripId);
                        return;
                    }
                    const currentDriverId = useTripStore.getState().userId;
                    if (!shouldShowOfferToDriver(trip as unknown as Record<string, unknown>, currentDriverId)) {
                        ignoreRequest(tripId);
                        return;
                    }
                    if (canReceiveRequests()) {
                        if (!ignoredRequestIdsRef.current.has(tripId)) addRequest(toRequest(trip));
                    }
                }
            )
            .subscribe((channelStatus: 'SUBSCRIBED' | 'TIMED_OUT' | 'CLOSED' | 'CHANNEL_ERROR', error?: Error) => {
                if (!isMounted) return;
                if (channelStatus === 'SUBSCRIBED') {
                    setRequestConnectionError(null);
                    void loadRequests();
                } else if (channelStatus === 'CHANNEL_ERROR' || channelStatus === 'TIMED_OUT') {
                    console.error('Driver requests Realtime unavailable:', channelStatus, error);
                    setRequestConnectionError('Ligação em tempo real instável. A sincronizar os pedidos…');
                }
            });

        const recoveryPoll = window.setInterval(() => {
            void loadRequests();
        }, 4000);

        return () => {
            isMounted = false;
            if (refreshAvailableRequestsRef.current === loadRequests) refreshAvailableRequestsRef.current = null;
            window.clearInterval(recoveryPoll);
            void supabase.removeChannel(channel);
        };
    }, [isOnline, status, userRole, userId, addRequest, ignoreRequest]);

    // Voice & Audio Chime for incoming offer
    useEffect(() => {
        if (!isOnline || status !== 'IDLE' || incomingRequests.length === 0) return;
        const req = incomingRequests[0];
        if (!req?.id || announcedOffersRef.current.has(req.id)) return;
        announcedOffersRef.current.add(req.id);

        VoiceGuidanceService.playOfferChime();
        const pricePart = Number.isFinite(req.price) && req.price > 0 ? ` Valor estimado ${Math.round(req.price)} Meticais.` : '';
        VoiceGuidanceService.speak(`Novo pedido de viagem.${pricePart}`, {
            interrupt: true,
            milestoneKey: `offer-${req.id}`,
        });
        void notifyTripEvent({
            audience: 'driver',
            status: 'INCOMING_OFFER',
            tripId: req.id,
            subtitle: `${req.origin || req.origin_address || 'Passageiro próximo'}${pricePart ? ` ·${pricePart}` : ''}`,
        });
    }, [isOnline, status, incomingRequests]);

    // Voice announcements on trip phase transitions
    useEffect(() => {
        if (prevTripStatusRef.current === status) return;
        prevTripStatusRef.current = status;

        if (status === 'ACCEPTED') {
            VoiceGuidanceService.resetMilestones();
            VoiceGuidanceService.speak('Viagem aceite. Siga as indicações até ao ponto de recolha.', {
                interrupt: true,
                milestoneKey: `phase-accepted-${tripDetails?.id}`,
            });
        } else if (status === 'ARRIVED') {
            VoiceGuidanceService.speak('Chegou ao ponto de recolha. Aguarde pelo passageiro.', {
                interrupt: true,
                milestoneKey: `phase-arrived-${tripDetails?.id}`,
            });
        } else if (status === 'IN_PROGRESS') {
            VoiceGuidanceService.resetMilestones();
            VoiceGuidanceService.speak(`Viagem iniciada. Siga até ${tripDetails?.destination?.split(',')[0] || 'ao destino'}.`, {
                interrupt: true,
                milestoneKey: `phase-start-${tripDetails?.id}`,
            });
        } else if (status === 'COMPLETED') {
            VoiceGuidanceService.speak('Viagem concluída. Confira o valor e avalie o passageiro.', {
                interrupt: true,
                milestoneKey: `phase-done-${tripDetails?.id}`,
            });
            void fetchMetrics();
            if (userId) void fetchBalance(userId);
        } else if (status === 'CANCELLED') {
            VoiceGuidanceService.speak('A viagem foi cancelada.', { interrupt: true });
            void notifyTripEvent({
                audience: 'driver',
                status: 'CANCELLED',
                tripId: tripDetails?.id,
            });
        } else if (status === 'IDLE') {
            VoiceGuidanceService.stop();
            VoiceGuidanceService.resetMilestones();
        }
    }, [status, tripDetails?.id, tripDetails?.destination, fetchMetrics, fetchBalance, userId]);

    // System notification & haptic cue for incoming passenger chat messages
    useEffect(() => {
        if (messages.length > prevMsgCountRef.current) {
            const newest = messages[messages.length - 1];
            prevMsgCountRef.current = messages.length;
            if (newest && newest.sender_id !== userId) {
                void notifyChatEvent({
                    audience: 'driver',
                    tripId: tripDetails?.id,
                    senderLabel: passengerContact.name || 'Passageiro',
                    text: newest.content,
                    isChatOpen,
                });
            }
        } else {
            prevMsgCountRef.current = messages.length;
        }
    }, [messages, userId, tripDetails?.id, passengerContact.name, isChatOpen]);

    // Voice guidance for approaching navigation maneuvers (250m & 60m thresholds)
    useEffect(() => {
        if (!['ACCEPTED', 'IN_PROGRESS'].includes(status) || !navigationProgress?.currentStep || !tripDetails?.id) {
            return;
        }
        const step = navigationProgress.currentStep;
        const dist = navigationProgress.distanceToNextManeuverMeters;
        if (step.maneuverKind === 'depart') return;

        if (dist <= 60) {
            VoiceGuidanceService.speak(step.instruction, {
                milestoneKey: `turn-60-${tripDetails.id}-${status}-${step.index}`,
            });
        } else if (dist <= 250) {
            const rounded = Math.max(80, Math.round(dist / 20) * 20);
            VoiceGuidanceService.speak(`Em ${rounded} metros, ${step.instruction}`, {
                milestoneKey: `turn-250-${tripDetails.id}-${status}-${step.index}`,
            });
        }
    }, [status, navigationProgress, tripDetails?.id]);

    const handleToggleOnline = async (nextOnline: boolean) => {
        setRequestError(null);
        if (nextOnline) {
            VoiceGuidanceService.unlockAudio();
        }
        const ok = await setOnlineStatus(nextOnline, currentCoords);
        if (!ok) return;
        if (!nextOnline) {
            VoiceGuidanceService.stop();
        } else {
            void refreshAvailableRequestsRef.current?.();
        }
    };

    const handleToggleVoice = useCallback(() => {
        setVoiceEnabled((prev) => {
            const next = !prev;
            VoiceGuidanceService.setEnabled(next);
            if (next) {
                VoiceGuidanceService.unlockAudio();
                VoiceGuidanceService.speak('Guia de voz activada.', { interrupt: true });
            }
            return next;
        });
    }, []);

    const handleAcceptRequest = async (tripId: string) => {
        if (isActionLoading) return;
        setRequestError(null);
        VoiceGuidanceService.unlockAudio();
        try {
            await acceptTripFromStore(tripId);
            ignoreRequest(tripId);
        } catch (error) {
            ignoredRequestIdsRef.current.add(tripId);
            ignoreRequest(tripId);
            setRequestError(formatSupabaseError(error, 'Não foi possível aceitar esta viagem.'));
            void (async () => {
                try {
                    const { data, error: lookupError } = await supabase
                        .from('trips')
                        .select('*')
                        .eq('id', tripId)
                        .maybeSingle();
                    if (lookupError) return;
                    if (data?.status === 'REQUESTING') {
                        ignoredRequestIdsRef.current.delete(tripId);
                        const parsedPrice = parseTripMoney(data.price);
                        addRequest({
                            ...data,
                            origin: data.origin_address,
                            destination: data.destination_address,
                            passengerName: passengerNamesRef.current.get(data.passenger_id) || undefined,
                            price: Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : Number.NaN,
                            distance: data.distance_km === null || data.distance_km === undefined || !Number.isFinite(Number(data.distance_km)) ? '—' : `${Number(data.distance_km)} km`,
                            duration: data.duration_min === null || data.duration_min === undefined || !Number.isFinite(Number(data.duration_min)) ? '—' : `${Number(data.duration_min)} min`,
                        });
                    }
                } finally {
                    void refreshAvailableRequestsRef.current?.();
                }
            })();
        }
    };

    const handleAction = async (action: string, payload?: unknown) => {
        if (!tripDetails) return;
        setTripActionError(null);
        try {
            switch (action) {
                case 'arrive':
                    await arriveAtPickup(tripDetails.id);
                    break;
                case 'start': {
                    const enteredPin = typeof payload === 'string' ? payload : undefined;
                    await startTrip(tripDetails.id, enteredPin);
                    break;
                }
                case 'complete':
                    await completeTrip(tripDetails.id);
                    break;
                case 'cancel': {
                    const reason = typeof payload === 'string' && payload.trim() ? payload.trim() : 'driver_cancelled';
                    if (!(await cancelTrip(tripDetails.id, reason))) {
                        throw new Error('Não foi possível cancelar esta viagem. Tente novamente.');
                    }
                    break;
                }
                case 'chat':
                    setIsChatOpen(true);
                    break;
                case 'sos':
                    setIsSosOpen(true);
                    break;
            }
        } catch (error) {
            const readable = formatSupabaseError(error, 'Não foi possível actualizar o estado da viagem.');
            if (action === 'start') {
                throw new Error(readable);
            }
            setTripActionError(readable);
        }
    };

    const handleNavigateExternal = () => {
        if (!tripDetails) return;
        const targetCoords =
            status === 'ACCEPTED' && GeoService.isValidCoordinates(tripDetails.originLat, tripDetails.originLng)
                ? `${tripDetails.originLat},${tripDetails.originLng}`
                : status !== 'ACCEPTED' && GeoService.isValidCoordinates(tripDetails.destLat, tripDetails.destLng)
                    ? `${tripDetails.destLat},${tripDetails.destLng}`
                    : null;
        const target = targetCoords || (status === 'ACCEPTED' ? tripDetails.origin : tripDetails.destination);
        window.open(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(target)}&travelmode=driving`, '_blank');
    };

    const handleLogout = async () => {
        if (isLoggingOut) return;
        setIsLoggingOut(true);
        try {
            VoiceGuidanceService.stop();
            await setOnlineStatus(false);
            await logoutAuthStore('local');
            navigate('/', { replace: true });
        } catch (error) {
            setTripActionError(formatSupabaseError(error, 'Não foi possível terminar a sessão.'));
            setIsLoggingOut(false);
        }
    };

    const driverDisplayName = useMemo(() => {
        const full = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim();
        if (full) return full;
        if (user?.email) return String(user.email).split('@')[0];
        return 'Conta Motorista';
    }, [profile?.first_name, profile?.last_name, user?.email]);

    const vehicleLabel = useMemo(() => {
        const v = accountInfo.vehicle;
        const parts = [v.make, v.model, v.plate].filter(Boolean);
        return parts.length > 0 ? parts.join(' · ') : '';
    }, [accountInfo.vehicle]);

    const aiContextData = useMemo(
        () => ({
            status,
            todayEarnings: metrics.earningsToday,
            weekEarnings: metrics.weekEarnings,
            todayTrips: metrics.tripsToday,
            totalTrips: metrics.totalTrips,
            walletBalance: walletBalance ?? 0,
            rating: metrics.rating ?? 5.0,
            acceptanceRate: metrics.acceptanceRate ?? 100,
            fleetType: accountInfo.fleetType || 'INDIVIDUAL',
            fleetId: accountInfo.fleetId,
            documentStatus: accountInfo.documentStatus,
            vehicleLabel,
            openRequestsCount: openNetworkRequestsCount,
            tripDetails,
        }),
        [status, metrics, walletBalance, accountInfo, vehicleLabel, openNetworkRequestsCount, tripDetails]
    );

    const proactiveInsight = useMemo(
        () =>
            EliftIntelligence.getDriverProactiveInsight({
                isOnline,
                tripsToday: metrics.tripsToday,
                earningsToday: metrics.earningsToday,
                documentStatus: accountInfo.documentStatus,
                openRequestsCount: openNetworkRequestsCount,
                rating: metrics.rating,
            }),
        [isOnline, metrics.tripsToday, metrics.earningsToday, metrics.rating, accountInfo.documentStatus, openNetworkRequestsCount]
    );

    const unreadMessagesCount = useMemo(
        () => messages.filter((m) => m.sender_id !== userId && m.status !== 'read').length,
        [messages, userId]
    );

    const activeStopsWaypoints = useMemo(() => {
        if (!Array.isArray(tripDetails?.stops) || status !== 'IN_PROGRESS') return [];
        return tripDetails.stops
            .map((s) => ({ lat: Number(s?.lat), lng: Number(s?.lng) }))
            .filter((pt) => GeoService.isValidCoordinates(pt.lat, pt.lng));
    }, [tripDetails?.stops, status]);

    const handleProgressUpdate = useCallback((progress: NavigationProgress | null) => {
        setNavigationProgress(progress);
    }, []);

    const isNavigationActive = ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS'].includes(status) && Boolean(tripDetails);
    const hasIncomingOffer = isOnline && status === 'IDLE' && incomingRequests.length > 0;
    const isTerminalTripOverlay = (status === 'COMPLETED' || status === 'CANCELLED') && Boolean(tripDetails);

    const hasDriverBottomSheetOpen =
        activeTab === 'home'
        && (isNavigationActive || hasIncomingOffer || isTerminalTripOverlay);

    useWakeLock(isOnline || hasActiveTripState);

    const hasDriverOverlay = Boolean(isSosOpen || isChatOpen || isAiOpen || activeTab !== 'home');
    useBackHandler(() => {
        if (isSosOpen) { setIsSosOpen(false); return true; }
        if (isChatOpen) { setIsChatOpen(false); return true; }
        if (isAiOpen) { setIsAiOpen(false); return true; }
        if (activeTab !== 'home') { setActiveTab('home'); return true; }
        return false;
    }, hasDriverOverlay);

    const effectiveDriverPassengerName = tripDetails?.guestName
        ? `${tripDetails.guestName} (Terceiro)`
        : passengerContact.name;
    const effectiveDriverPassengerPhone = tripDetails?.guestPhone || passengerContact.phone;

    const renderHomePanel = () => {
        if (isNavigationActive && tripDetails) {
            return (
                <DriverNavigationMode
                    trip={tripDetails}
                    status={status as 'ACCEPTED' | 'ARRIVED' | 'IN_PROGRESS'}
                    isActionLoading={isActionLoading}
                    actionError={tripActionError}
                    passengerName={effectiveDriverPassengerName}
                    passengerPhone={effectiveDriverPassengerPhone}
                    passengerRating={passengerContact.rating}
                    passengerRatingCount={passengerContact.ratingCount}
                    unreadMessagesCount={unreadMessagesCount}
                    navigationProgress={navigationProgress}
                    voiceEnabled={voiceEnabled}
                    onToggleVoice={handleToggleVoice}
                    onAction={handleAction}
                    onNavigate={handleNavigateExternal}
                    isDesktop={isDesktop}
                />
            );
        }

        if (status === 'COMPLETED' && tripDetails) {
            return (
                <DriverCompletionSummary
                    trip={tripDetails}
                    passengerName={passengerContact.name}
                    driverRating={metrics.rating}
                    tripsToday={metrics.tripsToday}
                    isFleetDriver={Boolean(accountInfo.fleetId)}
                    onRatePassenger={async (rating) => {
                        if (tripDetails.passengerId) {
                            await submitTripRating({
                                tripId: tripDetails.id,
                                rateeId: tripDetails.passengerId,
                                raterRole: 'DRIVER',
                                stars: rating,
                            });
                        } else {
                            await logEvent(tripDetails.id, 'DRIVER_RATING', {
                                rating,
                                passenger_id: null,
                            });
                        }
                    }}
                    onFinish={() => {
                        resetTrip();
                        void fetchMetrics();
                        if (userId) void fetchBalance(userId);
                    }}
                    isDesktop={isDesktop}
                />
            );
        }

        if (status === 'CANCELLED') {
            return (
                <div className={isDesktop ? 'p-5 bg-white flex-1 flex flex-col justify-center' : 'fixed inset-x-0 bottom-0 z-[1100]'}>
                    <div className="bg-white rounded-t-[2rem] lg:rounded-3xl p-5 pb-[max(20px,env(safe-area-inset-bottom))] shadow-2xl lg:shadow-sm border border-gray-200/80 space-y-4 max-w-[540px] mx-auto w-full">
                        <div className="flex items-start gap-3 text-red-700">
                            <AlertCircle size={22} className="shrink-0 mt-0.5" />
                            <div>
                                <h3 className="font-extrabold text-base text-[#101b0d]">Viagem Cancelada</h3>
                                <p className="text-xs text-gray-600 mt-0.5">
                                    {cancellationReason ? `Motivo: ${cancellationReason}` : 'A solicitação foi cancelada antes da conclusão.'}
                                </p>
                            </div>
                        </div>
                        <Button
                            type="button"
                            onClick={() => resetTrip()}
                            className="w-full h-12 rounded-2xl bg-[#101b0d] text-white font-extrabold"
                        >
                            Voltar ao Radar
                        </Button>
                    </div>
                </div>
            );
        }

        if (hasIncomingOffer) {
            const req = incomingRequests[0];
            const reqPickupLat = Number(req.origin_lat);
            const reqPickupLng = Number(req.origin_lng);
            const pickupDistLabel =
                currentCoords && GeoService.isValidCoordinates(reqPickupLat, reqPickupLng)
                    ? `${GeoService.calculateHaversineKm(currentCoords.lat, currentCoords.lng, reqPickupLat, reqPickupLng).toFixed(1)} km`
                    : null;

            const cardTrip: TripDetails = {
                ...req,
                serviceId: (typeof req.service_type === 'string' && req.service_type)
                    || (typeof req.serviceId === 'string' && req.serviceId)
                    || 'drive',
                guestName:
                    typeof req.guest_name === 'string' && req.guest_name.trim()
                        ? req.guest_name.trim()
                        : typeof req.guestName === 'string' && req.guestName.trim()
                          ? req.guestName.trim()
                          : undefined,
                guestPhone:
                    typeof req.guest_phone === 'string' && req.guest_phone.trim()
                        ? req.guest_phone.trim()
                        : typeof req.guestPhone === 'string' && req.guestPhone.trim()
                          ? req.guestPhone.trim()
                          : undefined,
                notes:
                    typeof req.pickup_notes === 'string' && req.pickup_notes.trim()
                        ? req.pickup_notes.trim()
                        : typeof req.notes === 'string' && req.notes.trim()
                          ? req.notes.trim()
                          : undefined,
            };

            const handleRejectOffer = () => {
                ignoredRequestIdsRef.current.add(req.id);
                ignoreRequest(req.id);
                setRequestError(null);
                if (userId && GeoService.isValidCoordinates(reqPickupLat, reqPickupLng)) {
                    void TripDispatchService.advanceTripOffer({
                        tripId: req.id,
                        rejectingDriverId: userId,
                        pickupLat: reqPickupLat,
                        pickupLng: reqPickupLng,
                        existingRejectedIds: Array.isArray(req.rejected_driver_ids) ? req.rejected_driver_ids : [],
                        preferredServiceType: cardTrip.serviceId,
                    }).catch((err) => console.warn('Could not rotate trip offer on reject:', err));
                }
            };

            return (
                <DriverRequestCard
                    key={`${req.id}-${req.offer_expires_at || ''}`}
                    trip={cardTrip}
                    offerExpiresAt={typeof req.offer_expires_at === 'string' ? req.offer_expires_at : null}
                    pickupDistanceLabel={pickupDistLabel}
                    onAccept={() => void handleAcceptRequest(req.id)}
                    onReject={handleRejectOffer}
                    isLoading={isActionLoading}
                    errorMessage={requestError || requestConnectionError}
                    isDesktop={isDesktop}
                />
            );
        }

        if (!isOnline) {
            return (
                <div className={isDesktop ? 'flex-1 overflow-y-auto p-5 space-y-4 bg-[#f7f8f6]' : 'fixed inset-x-0 bottom-[calc(74px+env(safe-area-inset-bottom,0px))] z-30 px-4 pb-2 pointer-events-none flex flex-col items-center gap-2.5'}>
                    {!isDesktop && <PwaInstallPromptBanner className="pointer-events-auto w-full max-w-[520px]" />}
                    <div className="pointer-events-auto w-full max-w-[520px] max-h-[calc(100dvh-152px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] overflow-y-auto bg-white rounded-3xl p-5 shadow-xl border border-gray-200/80 space-y-4">
                        {isDesktop && <PwaInstallPromptBanner />}
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <p className="text-[11px] font-extrabold uppercase tracking-wider text-gray-400">
                                    Turno Desligado
                                </p>
                                <h2 className="text-2xl font-black text-[#101b0d] mt-0.5 leading-tight">
                                    Olá, {driverDisplayName.split(' ')[0]}
                                </h2>
                                <p className="text-xs text-gray-500 mt-0.5">
                                    Active o turno para receber viagens na sua zona.
                                </p>
                            </div>
                            <div className="w-11 h-11 rounded-full bg-[#101b0d] text-[#10d772] ring-2 ring-[#10d772] flex items-center justify-center shrink-0 font-black text-base">
                                {driverDisplayName.charAt(0).toUpperCase()}
                            </div>
                        </div>

                        {/* Contrast by Intent Dark Card: Ganhos de Hoje + Eye Toggle */}
                        <div className="rounded-[24px] bg-[#101b0d] text-white p-4 shadow-md space-y-3">
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] font-extrabold uppercase tracking-wider text-white/60">
                                    Ganhos de Hoje
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setShowEarnings((v) => !v)}
                                    aria-label={showEarnings ? 'Ocultar ganhos' : 'Mostrar ganhos'}
                                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 transition-colors"
                                >
                                    {showEarnings ? <Eye size={15} /> : <EyeOff size={15} />}
                                </button>
                            </div>

                            <div className="flex items-baseline justify-between gap-2">
                                <p className="text-2xl font-black text-[#10d772] tabular-nums-elift">
                                    {showEarnings ? `${metrics.earningsToday.toLocaleString('pt-MZ')} MT` : '•••• MT'}
                                </p>
                                <div className="flex items-center gap-3 text-xs font-bold text-white/80 tabular-nums-elift">
                                    <span>{metrics.tripsToday} {metrics.tripsToday === 1 ? 'corrida' : 'corridas'}</span>
                                    <span className="text-white/30">•</span>
                                    <span>
                                        {showEarnings
                                            ? (walletBalance === null ? 'Carteira —' : `${walletBalance.toLocaleString('pt-MZ')} MT`)
                                            : 'Carteira •••'}
                                    </span>
                                </div>
                            </div>
                        </div>

                        {accountInfo.documentStatus === 'APPROVED' && (accountInfo.missingBackSides?.length ?? 0) > 0 && (
                            <button
                                type="button"
                                onClick={() => navigate('/driver/documents')}
                                className="w-full rounded-2xl bg-[#10d772]/10 border border-[#10d772]/35 px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left"
                            >
                                <span className="text-xs font-bold text-[#101b0d] flex items-start gap-2 min-w-0">
                                    <FileCheck size={15} className="shrink-0 mt-0.5 text-[#0a9e52]" />
                                    <span className="leading-snug">
                                        Conta activa! Quando puder, envie {accountInfo.missingBackSides?.join(' e ')} para completar o arquivo.
                                    </span>
                                </span>
                                <span className="text-[11px] font-extrabold text-[#0a9e52] shrink-0 underline">Enviar</span>
                            </button>
                        )}

                        {accountInfo.documentStatus !== 'APPROVED' && (
                            <button
                                type="button"
                                onClick={() => navigate('/driver/documents')}
                                className="w-full rounded-2xl bg-amber-50 border border-amber-200/80 px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left"
                            >
                                <span className="text-xs font-bold text-amber-800 flex items-start gap-2 min-w-0">
                                    <FileCheck size={15} className="shrink-0 mt-0.5" />
                                    <span className="leading-snug">
                                        {accountInfo.documentStatus === 'REJECTED'
                                            ? 'Alguns documentos precisam de correcção. Rever em Documentos & Viatura.'
                                            : accountInfo.documentStatus === 'PENDING'
                                              ? 'Documentos em análise (até 24h úteis). Avisaremos assim que a conta estiver activa.'
                                              : 'Faltam documentos para activar o teu turno. Concluir em Documentos & Viatura.'}
                                    </span>
                                </span>
                                <span className="text-[11px] font-extrabold text-amber-900 shrink-0 underline">Ver</span>
                            </button>
                        )}

                        {/* Proactive Contextual AI Insight */}
                        <button
                            type="button"
                            onClick={() => setIsAiOpen(true)}
                            className={`w-full rounded-2xl px-3.5 py-2.5 border flex items-center justify-between gap-2 text-left transition-colors ${
                                proactiveInsight.tone === 'warning'
                                    ? 'bg-amber-50/60 border-amber-200 text-amber-900'
                                    : proactiveInsight.tone === 'accent'
                                        ? 'bg-[#10d772]/10 border-[#10d772]/35 text-[#101b0d]'
                                        : 'bg-[#f7f8f6] border-gray-200/80 text-[#101b0d]'
                            }`}
                        >
                            <span className="flex items-start gap-2 text-xs font-bold min-w-0">
                                <Sparkles size={14} className="text-[#0a9e52] shrink-0 mt-0.5" />
                                <span className="line-clamp-2 leading-snug">{proactiveInsight.label}</span>
                            </span>
                            <Bot size={15} className="text-gray-500 shrink-0" />
                        </button>

                        {statusError && (
                            <p role="alert" className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                                {statusError}
                            </p>
                        )}

                        {(geolocationError || isGpsApproximate) && (
                            <div className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                                <span>
                                    {geolocationError
                                        ? 'Active a localização GPS exacta do dispositivo para receber ofertas por proximidade.'
                                        : `Sinal GPS aproximado (${formatApproximateRadiusLabel(gpsAccuracy) ?? 'impreciso'}). Recalibre para maior precisão.`}
                                </span>
                                <button
                                    type="button"
                                    onClick={retryGeolocation}
                                    className="font-extrabold text-amber-950 underline shrink-0"
                                >
                                    Recalibrar
                                </button>
                            </div>
                        )}

                        <Button
                            type="button"
                            className="w-full h-[52px] bg-[#101b0d] hover:bg-black text-white rounded-full font-extrabold text-base shadow-lg"
                            onClick={() => void handleToggleOnline(true)}
                        >
                            FICAR ONLINE
                        </Button>
                    </div>
                </div>
            );
        }

        // Online Idle Radar Mode
        return (
            <div className={isDesktop ? 'flex-1 flex flex-col justify-between p-5 bg-[#f7f8f6]' : 'fixed bottom-[calc(86px+env(safe-area-inset-bottom,0px))] left-0 right-0 px-4 flex flex-col items-center gap-2.5 pointer-events-none z-30'}>
                {isDesktop && (
                    <div className="space-y-3">
                        <div className="bg-white rounded-3xl p-4 border border-gray-200/80 shadow-sm flex items-center justify-between gap-3">
                            <div>
                                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0a9e52]">Radar Activo</p>
                                <h2 className="text-lg font-black text-[#101b0d]">A aguardar pedidos…</h2>
                                <p className="text-xs text-gray-500 mt-0.5">
                                    {openNetworkRequestsCount > 0
                                        ? `${openNetworkRequestsCount} pedidos abertos na rede`
                                        : 'Será notificado assim que surgir viagem próxima'}
                                </p>
                            </div>
                            <span className="w-3.5 h-3.5 rounded-full bg-[#10d772] animate-ping shrink-0" />
                        </div>

                        <button
                            type="button"
                            onClick={() => setIsAiOpen(true)}
                            className="w-full bg-white rounded-2xl p-3.5 border border-gray-200/80 shadow-sm flex items-center justify-between gap-2 text-left hover:border-[#10d772]"
                        >
                            <span className="flex items-center gap-2 text-xs font-bold text-[#101b0d] min-w-0">
                                <Sparkles size={15} className="text-[#0a9e52] shrink-0" />
                                <span className="truncate">{proactiveInsight.label}</span>
                            </span>
                            <Bot size={16} className="text-gray-500 shrink-0" />
                        </button>
                    </div>
                )}

                <div className="pointer-events-auto w-full max-w-[420px] flex flex-col items-center gap-2">
                    {(requestError || requestConnectionError || statusError) && (
                        <div role="status" className="w-full bg-amber-50 border border-amber-200 text-amber-900 px-3.5 py-2.5 rounded-2xl text-xs font-semibold shadow-md flex items-center justify-between gap-2">
                            <span className="min-w-0 flex-1">{requestError || requestConnectionError || statusError}</span>
                            {requestError && (
                                <button
                                    type="button"
                                    onClick={() => setRequestError(null)}
                                    aria-label="Fechar alerta"
                                    className="p-0.5 rounded hover:bg-amber-100 shrink-0"
                                >
                                    <X size={14} />
                                </button>
                            )}
                        </div>
                    )}

                    <div className="bg-white/95 backdrop-blur border border-gray-200/90 px-4 py-2.5 rounded-full shadow-lg flex items-center gap-3">
                        <span className="w-2.5 h-2.5 bg-[#10d772] rounded-full animate-pulse shrink-0" />
                        <span className="font-extrabold text-xs sm:text-sm text-[#101b0d]">
                            Procurando passageiros…
                        </span>
                        {!isDesktop && (
                            <button
                                type="button"
                                onClick={() => setIsAiOpen(true)}
                                aria-label="Abrir Co-Piloto IA eLift"
                                className="ml-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#f7f8f6] border border-gray-200 text-[11px] font-bold text-[#101b0d]"
                            >
                                <Bot size={13} className="text-[#0a9e52]" />
                                IA
                            </button>
                        )}
                    </div>
                </div>
            </div>
        );
    };

    const rawService = tripDetails?.serviceId || accountInfo.serviceType || 'drive';
    const mapServiceType: VehicleServiceType =
        rawService === 'bike' || rawService === 'txopela' || rawService === 'carga' ? rawService : 'drive';

    const renderMap = () => (
        <MapErrorBoundary>
            <Map
                driverLocation={driverPose ? { lat: driverPose.lat, lng: driverPose.lng } : currentCoords}
                driverBearing={driverPose?.bearing ?? 0}
                driverServiceType={mapServiceType}
                pickupLocation={
                    tripDetails?.originLat && tripDetails?.originLng
                        ? { lat: tripDetails.originLat, lng: tripDetails.originLng }
                        : null
                }
                destinationLocation={
                    tripDetails?.destLat && tripDetails?.destLng
                        ? { lat: tripDetails.destLat, lng: tripDetails.destLng }
                        : null
                }
                waypoints={activeStopsWaypoints}
                followDriver={isNavigationActive && !isDesktop}
                onTurnByTurnProgress={isNavigationActive ? handleProgressUpdate : undefined}
                tripStatus={status}
                bottomPadding={isDesktop ? 60 : hasDriverBottomSheetOpen ? 310 : 190}
            />
        </MapErrorBoundary>
    );

    return (
        <div className="h-dvh w-full bg-[#f7f8f6] flex flex-col lg:flex-row relative overflow-hidden">
            {isDesktop ? (
                <>
                    {/* DESKTOP LEFT SIDEBAR */}
                    <aside className="w-[420px] xl:w-[440px] shrink-0 h-full bg-[#f7f8f6] border-r border-gray-200/80 z-20 shadow-xl flex flex-col overflow-hidden">
                        {/* Desktop Real Driver Header */}
                        <header className="shrink-0 bg-white px-4 py-3 border-b border-gray-200/70 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <Logo className="h-6 shrink-0" />
                                <span className="text-gray-300">|</span>
                                <span className="font-extrabold text-sm text-[#101b0d] truncate">{driverDisplayName}</span>
                                <span className={`w-2 h-2 rounded-full shrink-0 ${isOnline ? 'bg-[#10d772]' : 'bg-gray-300'}`} />
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => navigate('/notifications')}
                                    aria-label="Notificações"
                                    className="relative w-9 h-9 rounded-full bg-[#f7f8f6] border border-gray-200 flex items-center justify-center text-[#101b0d]"
                                >
                                    <Bell size={16} />
                                    {unreadNotifs > 0 && (
                                        <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#101b0d] text-[#10d772] text-[9px] font-black flex items-center justify-center">
                                            {unreadNotifs > 9 ? '9+' : unreadNotifs}
                                        </span>
                                    )}
                                </button>
                                <button
                                    type="button"
                                    onClick={handleToggleVoice}
                                    aria-label={voiceEnabled ? 'Silenciar voz' : 'Activar voz'}
                                    className={`w-9 h-9 rounded-full border flex items-center justify-center ${
                                        voiceEnabled ? 'bg-[#10d772]/15 border-[#10d772]/40 text-[#0a9e52]' : 'bg-gray-100 border-gray-200 text-gray-500'
                                    }`}
                                >
                                    {voiceEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => void handleToggleOnline(!isOnline)}
                                    title={isOnline ? 'Ficar Offline' : 'Ficar Online'}
                                    className={`px-3 h-9 rounded-full text-xs font-extrabold border transition-colors ${
                                        isOnline
                                            ? 'bg-red-50 border-red-200 text-red-600 hover:bg-red-100'
                                            : 'bg-[#10d772]/15 border-[#10d772]/40 text-[#0a9e52] hover:bg-[#10d772]/25'
                                    }`}
                                >
                                    {isOnline ? 'Offline' : 'Online'}
                                </button>
                            </div>
                        </header>

                        {/* Desktop Segmented Navigation (hidden during urgent offer/navigation) */}
                        {!hasDriverBottomSheetOpen && (
                            <nav className="shrink-0 bg-white px-4 py-2 border-b border-gray-100 grid grid-cols-3 gap-1.5">
                                {([
                                    { id: 'home', label: 'Início', icon: Home },
                                    { id: 'earnings', label: 'Ganhos', icon: BarChart2 },
                                    { id: 'account', label: 'Conta', icon: UserIcon },
                                ] as const).map((tab) => {
                                    const Icon = tab.icon;
                                    const active = activeTab === tab.id;
                                    return (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            onClick={() => setActiveTab(tab.id)}
                                            className={`h-9 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all ${
                                                active
                                                    ? 'bg-[#101b0d] text-white shadow-sm'
                                                    : 'bg-[#f7f8f6] text-gray-600 hover:text-[#101b0d]'
                                            }`}
                                        >
                                            <Icon size={14} />
                                            <span>{tab.label}</span>
                                        </button>
                                    );
                                })}
                            </nav>
                        )}

                        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                            {activeTab === 'home' && renderHomePanel()}
                            {activeTab === 'earnings' && (
                                <div className="flex-1 overflow-y-auto p-4">
                                    <DriverEarningsPanel />
                                </div>
                            )}
                            {activeTab === 'account' && (
                                <div className="flex-1 overflow-y-auto p-4">
                                    <DriverAccountPanel
                                        voiceEnabled={voiceEnabled}
                                        onToggleVoice={handleToggleVoice}
                                        onOpenAi={() => setIsAiOpen(true)}
                                        onLogout={handleLogout}
                                        isLoggingOut={isLoggingOut}
                                        gpsAccuracy={gpsAccuracy}
                                        onRecalibrateGps={retryGeolocation}
                                    />
                                </div>
                            )}
                        </div>
                    </aside>

                    <div className="flex-1 h-full relative z-0">{renderMap()}</div>
                </>
            ) : (
                <>
                    {/* MOBILE MAP LAYER */}
                    <div className="absolute inset-0 z-0">{renderMap()}</div>

                    {/* MOBILE TOP HEADER WITH REAL DRIVER IDENTITY */}
                    <header className="fixed top-0 left-0 right-0 z-[500] px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))] flex items-center justify-between gap-2 pointer-events-none">
                        <button
                            type="button"
                            onClick={() => !hasDriverBottomSheetOpen && setActiveTab('account')}
                            className="pointer-events-auto bg-white/95 backdrop-blur-md border border-gray-200/80 px-3.5 py-2 rounded-full shadow-md flex items-center gap-2 max-w-[68%]"
                        >
                            <div className="w-6 h-6 rounded-full bg-[#101b0d] text-[#10d772] text-[11px] font-black flex items-center justify-center shrink-0">
                                {driverDisplayName.charAt(0).toUpperCase()}
                            </div>
                            <span className="font-extrabold text-xs text-[#101b0d] truncate">{driverDisplayName}</span>
                            <span className={`w-2 h-2 rounded-full shrink-0 ${isOnline ? 'bg-[#10d772]' : 'bg-gray-300'}`} />
                        </button>

                        <div className="flex items-center gap-2 pointer-events-auto">
                            {!isNavigationActive && (
                                <button
                                    type="button"
                                    onClick={() => navigate('/notifications')}
                                    aria-label="Notificações"
                                    className="relative bg-white/95 backdrop-blur-md border border-gray-200/80 shadow-md w-9 h-9 rounded-full flex items-center justify-center text-[#101b0d]"
                                >
                                    <Bell size={16} />
                                    {unreadNotifs > 0 && (
                                        <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#101b0d] text-[#10d772] text-[9px] font-black flex items-center justify-center">
                                            {unreadNotifs > 9 ? '9+' : unreadNotifs}
                                        </span>
                                    )}
                                </button>
                            )}
                            {!isNavigationActive && (
                                <button
                                    type="button"
                                    onClick={handleToggleVoice}
                                    aria-label={voiceEnabled ? 'Silenciar voz' : 'Activar voz'}
                                    className="bg-white/95 backdrop-blur-md border border-gray-200/80 shadow-md w-9 h-9 rounded-full flex items-center justify-center text-[#101b0d]"
                                >
                                    {voiceEnabled ? <Volume2 size={16} className="text-[#0a9e52]" /> : <VolumeX size={16} className="text-gray-400" />}
                                </button>
                            )}
                            {isOnline && !isNavigationActive && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    aria-label="Desligar turno (ficar offline)"
                                    className="bg-white/95 border border-gray-200/80 shadow-md w-9 h-9 rounded-full p-0 text-red-500 hover:bg-red-50"
                                    onClick={() => void handleToggleOnline(false)}
                                >
                                    <Power size={17} />
                                </Button>
                            )}
                        </div>
                    </header>

                    {/* MOBILE MAIN ORCHESTRATOR */}
                    <main className="flex-1 relative z-10 pointer-events-none">
                        <div className="pointer-events-auto h-full">
                            {activeTab === 'home' && renderHomePanel()}

                            {activeTab === 'earnings' && (
                                <div className="fixed inset-0 bg-[#f7f8f6] z-40 overflow-y-auto pt-[max(68px,calc(56px+env(safe-area-inset-top)))] pb-nav-safe px-4">
                                    <div className="max-w-lg mx-auto">
                                        <h1 className="text-2xl font-black text-[#101b0d] mb-4">Ganhos</h1>
                                        <DriverEarningsPanel />
                                    </div>
                                </div>
                            )}

                            {activeTab === 'account' && (
                                <div className="fixed inset-0 bg-[#f7f8f6] z-40 overflow-y-auto pt-[max(68px,calc(56px+env(safe-area-inset-top)))] pb-nav-safe px-4">
                                    <div className="max-w-lg mx-auto">
                                        <h1 className="text-2xl font-black text-[#101b0d] mb-4">Conta</h1>
                                        <DriverAccountPanel
                                            voiceEnabled={voiceEnabled}
                                            onToggleVoice={handleToggleVoice}
                                            onOpenAi={() => setIsAiOpen(true)}
                                            onLogout={handleLogout}
                                            isLoggingOut={isLoggingOut}
                                            gpsAccuracy={gpsAccuracy}
                                            onRecalibrateGps={retryGeolocation}
                                        />
                                    </div>
                                </div>
                            )}
                        </div>
                    </main>

                    {/* MOBILE BOTTOM NAV (Hidden during urgent trip offer, navigation, or completion summary) */}
                    {!hasDriverBottomSheetOpen && (
                        <nav className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-gray-200/80 px-6 pt-2 pb-[max(8px,env(safe-area-inset-bottom))] flex justify-around items-center z-[1000] shadow-[0_-4px_20px_rgba(16,27,13,0.06)]">
                            <button
                                type="button"
                                onClick={() => setActiveTab('home')}
                                className={`flex flex-col items-center gap-0.5 py-1 px-4 rounded-xl transition-colors ${activeTab === 'home' ? 'text-[#101b0d]' : 'text-gray-400'}`}
                            >
                                <Home size={22} className={activeTab === 'home' ? 'text-[#0a9e52]' : ''} />
                                <span className="text-[11px] font-extrabold">Início</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('earnings')}
                                className={`flex flex-col items-center gap-0.5 py-1 px-4 rounded-xl transition-colors ${activeTab === 'earnings' ? 'text-[#101b0d]' : 'text-gray-400'}`}
                            >
                                <BarChart2 size={22} className={activeTab === 'earnings' ? 'text-[#0a9e52]' : ''} />
                                <span className="text-[11px] font-extrabold">Ganhos</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('account')}
                                className={`flex flex-col items-center gap-0.5 py-1 px-4 rounded-xl transition-colors ${activeTab === 'account' ? 'text-[#101b0d]' : 'text-gray-400'}`}
                            >
                                <UserIcon size={22} className={activeTab === 'account' ? 'text-[#0a9e52]' : ''} />
                                <span className="text-[11px] font-extrabold">Conta</span>
                            </button>
                        </nav>
                    )}
                </>
            )}

            {/* DRAWERS */}
            <ChatDrawer isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} receiverName={passengerContact.name} />
            <EmergencySosModal
                isOpen={isSosOpen}
                onClose={() => setIsSosOpen(false)}
                trip={tripDetails}
                userRole="DRIVER"
                currentCoords={currentCoords}
                counterpartInfo={`${passengerContact.name}${vehicleLabel ? ` · ${vehicleLabel}` : ''}`}
            />
            <AIAssistantDrawer
                isOpen={isAiOpen}
                onClose={() => setIsAiOpen(false)}
                userRole="driver"
                contextData={aiContextData}
            />
            <PermissionSetupSheet
                isOpen={permissionSheetOpen}
                onClose={() => setPermissionSheetOpen(false)}
                role="driver"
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
    );
}
