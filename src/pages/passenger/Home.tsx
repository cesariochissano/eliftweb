import { useState, useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, X } from 'lucide-react';

import Map from '../../components/map/Map';
import { TripRequestForm } from '../../components/home/TripRequestForm';
import { HomeDashboard } from '../../components/home/HomeDashboard';
import type { RepeatTripPayload } from '../../components/home/RecentActivityList';
import { TripActiveView } from '../../components/home/TripActiveView';
import { HomeSkeleton } from '../../components/home/HomeSkeleton';
import { ChatDrawer } from '../../components/ui/chat-drawer';
import { UnifiedBottomSheet } from '../../components/ui/unified-bottom-sheet';
import { TripNotification } from '../../components/ui/trip-notification';
import type { NotificationType } from '../../components/ui/trip-notification';

import { useTripStore } from '../../stores/useTripStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { useGeolocation } from '../../hooks/useGeolocation';
import { useBackHandler } from '../../hooks/useBackHandler';
import { GeoService } from '../../services/geo.service';
import { currentPickupFromGps } from '../../services/trip-location';
import { supabase } from '../../lib/supabase';
import type { SavedPlace } from '../../types/trip';

interface DriverTrackingState {
    driverId: string;
    location: { lat: number; lng: number };
    bearing: number;
    name: string;
}

interface RealtimeDriverRow {
    id?: string;
    lat?: number;
    lng?: number;
    is_online?: boolean;
}

export default function HomePassenger() {
    const navigate = useNavigate();
    const location = useLocation();
    const initialRepeatTrip = (location.state as { repeatTrip?: RepeatTripPayload } | null)?.repeatTrip;

    const {
        status,
        tripDetails,
        savedPlaces,
        isSyncing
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
    const [activeInput, setActiveInput] = useState<'pickup' | 'destination' | null>(() => {
        if (initialRepeatTrip && !(typeof initialRepeatTrip.destLat === 'number' && typeof initialRepeatTrip.destLng === 'number')) {
            return 'destination';
        }
        return null;
    });
    const [selectedService, setSelectedService] = useState(() => initialRepeatTrip?.serviceType || 'drive');
    const [sheetSnapIndex, setSheetSnapIndex] = useState(0);

    // Real-time Assigned Driver Tracking
    const [driverTracking, setDriverTracking] = useState<DriverTrackingState | null>(null);
    const prevDriverLocationRef = useRef<{ lat: number; lng: number } | null>(null);

    // Drawers & Notifications
    const [isChatOpen, setIsChatOpen] = useState(false);
    const isChatOpenRef = useRef(false);
    const [toast, setToast] = useState<{ visible: boolean; message: string; subMessage?: string; type: NotificationType }>({
        visible: false,
        message: '',
        type: 'default'
    });

    // UI Feedback State
    const [globalError, setGlobalError] = useState<string | null>(null);
    const [isOnline, setIsOnline] = useState(navigator.onLine);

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
        loading: isGeolocationLoading,
        error: geolocationError
    } = useGeolocation(true);
    const [resolvedGpsAddress, setResolvedGpsAddress] = useState<string | null>(null);
    const lastGeocodedCoordsRef = useRef<{ lat: number; lng: number } | null>(null);

    useEffect(() => {
        if (latitude === null || longitude === null || !GeoService.isValidCoordinates(latitude, longitude)) return;
        const prev = lastGeocodedCoordsRef.current;
        if (prev && GeoService.calculateHaversineKm(prev.lat, prev.lng, latitude, longitude) < 0.15) {
            return;
        }
        lastGeocodedCoordsRef.current = { lat: latitude, lng: longitude };
        let cancelled = false;

        void GeoService.reverseGeocode(latitude, longitude).then((addr) => {
            if (cancelled || !addr || addr.startsWith('Local (')) return;
            setResolvedGpsAddress(addr);
        });

        return () => { cancelled = true; };
    }, [latitude, longitude]);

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

    const effectivePickup = pickup ?? currentPickup;
    const currentAddress = effectivePickup?.address
        || (isGeolocationLoading ? 'Localizando...' : geolocationError ? 'Localização indisponível — edite a partida' : 'Selecione o local de partida');
    const [onlineDrivers, setOnlineDrivers] = useState<Array<{ id: string; lat: number; lng: number }>>([]);

    type BottomSheetState = 'HIDDEN' | 'ACTION' | 'SEARCH' | 'SELECT';

    const getSheetState = (): BottomSheetState => {
        if (status !== 'IDLE') return 'HIDDEN';
        if (activeInput) return 'SEARCH';
        if (destination) return 'SELECT';
        return 'ACTION';
    };

    const currentSheetState = getSheetState();

    const selectDestination = (dest: { lat: number; lng: number; address: string } | null) => {
        setDestination(dest);
        if (dest) setSheetSnapIndex(0);
    };

    const openSearchFlow = (preSelectedService?: string) => {
        if (preSelectedService) setSelectedService(preSelectedService);
        setSheetSnapIndex(0);
        setActiveInput('destination');
    };

    const handleRepeatTrip = (trip: RepeatTripPayload) => {
        if (trip.serviceType) setSelectedService(trip.serviceType);
        if (
            typeof trip.originLat === 'number'
            && typeof trip.originLng === 'number'
            && GeoService.isValidCoordinates(trip.originLat, trip.originLng)
        ) {
            setPickup({ lat: trip.originLat, lng: trip.originLng, address: trip.origin });
        }
        if (
            typeof trip.destLat === 'number'
            && typeof trip.destLng === 'number'
            && GeoService.isValidCoordinates(trip.destLat, trip.destLng)
        ) {
            selectDestination({ lat: trip.destLat, lng: trip.destLng, address: trip.destination });
            setActiveInput(null);
        } else {
            setActiveInput('destination');
        }
    };

    const handleSavedPlaceSelect = (place: SavedPlace) => {
        if (!GeoService.isValidCoordinates(place.lat, place.lng)) return;
        selectDestination({ lat: place.lat, lng: place.lng, address: place.address });
        setActiveInput(null);
    };

    const handleDismiss = () => {
        setDestination(null);
        setActiveInput(null);
        setSheetSnapIndex(0);
    };

    const handleTripEnded = () => {
        setDestination(null);
        setActiveInput(null);
        setDriverTracking(null);
        prevDriverLocationRef.current = null;
        setSheetSnapIndex(0);
    };

    // --- EFFECT: Init ---
    useEffect(() => {
        const handleOnline = () => setIsOnline(true);
        const handleOffline = () => setIsOnline(false);

        const initHome = async () => {
            try {
                window.addEventListener('online', handleOnline);
                window.addEventListener('offline', handleOffline);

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

        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
        };
    }, [initialized, navigate]);

    // --- EFFECT: Store Subscription for Notifications (respects settings_notifications) ---
    useEffect(() => {
        let prevStatus = useTripStore.getState().status;
        let prevMsgCount = useTripStore.getState().messages.length;

        return useTripStore.subscribe((state) => {
            const notificationsEnabled = localStorage.getItem('settings_notifications') !== 'false';
            if (!notificationsEnabled) {
                prevStatus = state.status;
                prevMsgCount = state.messages.length;
                return;
            }

            if (state.status !== prevStatus) {
                prevStatus = state.status;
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

            if (state.messages.length > prevMsgCount) {
                const newest = state.messages[state.messages.length - 1];
                prevMsgCount = state.messages.length;
                if (!isChatOpenRef.current && newest && newest.sender_id !== user?.id) {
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
        let channel: ReturnType<typeof supabase.channel> | undefined;
        const fetchDrivers = async () => {
            const { data } = await supabase.from('drivers').select('id, lat, lng, is_online').eq('is_online', true);
            if (data) {
                setOnlineDrivers(
                    (data as RealtimeDriverRow[])
                        .filter((d): d is { id: string; lat: number; lng: number } =>
                            Boolean(d.id) && typeof d.lat === 'number' && typeof d.lng === 'number' && GeoService.isValidCoordinates(d.lat, d.lng)
                        )
                );
            }

            channel = supabase
                .channel('home-drivers-visual')
                .on(
                    'postgres_changes',
                    { event: '*', schema: 'public', table: 'drivers' },
                    (payload: { eventType: string; new: RealtimeDriverRow; old: RealtimeDriverRow }) => {
                        const driver = payload.new;
                        const driverId = driver?.id || payload.old?.id;
                        if (!driverId) return;

                        setOnlineDrivers((prev) => {
                            if (
                                payload.eventType === 'DELETE'
                                || !driver?.is_online
                                || typeof driver?.lat !== 'number'
                                || typeof driver?.lng !== 'number'
                                || !GeoService.isValidCoordinates(driver.lat, driver.lng)
                            ) {
                                return prev.filter((d) => d.id !== driverId);
                            }
                            const nextDriver = { id: driverId, lat: driver.lat, lng: driver.lng };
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

        return () => { if (channel) void supabase.removeChannel(channel); };
    }, []);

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

    // --- BACK HANDLER ---
    useBackHandler(() => {
        if (isChatOpen) { setIsChatOpen(false); return true; }
        if (destination && status === 'IDLE') { selectDestination(null); return true; }
        if (activeInput) { setActiveInput(null); return true; }
        return false;
    });

    if (!isHomeReady) return <HomeSkeleton />;

    const displayName = profile?.first_name || 'Passageiro';
    const displayAvatar = profile?.avatar_url || null;

    const mapPickup = status === 'IDLE'
        ? effectivePickup
        : (tripDetails?.originLat && tripDetails?.originLng ? { lat: tripDetails.originLat, lng: tripDetails.originLng } : null);
    const mapDest = status === 'IDLE'
        ? destination
        : (tripDetails?.destLat && tripDetails?.destLng ? { lat: tripDetails.destLat, lng: tripDetails.destLng } : null);

    const handleMapClick = async (lat: number, lng: number) => {
        if (status !== 'IDLE') return;

        if (activeInput === 'pickup') {
            setPickup({ lat, lng, address: 'A obter endereço...' });
            setActiveInput(null);
            const addr = await GeoService.reverseGeocode(lat, lng);
            setPickup(current => current?.lat === lat && current?.lng === lng
                ? { ...current, address: addr }
                : current);
            return;
        }

        if (currentSheetState === 'SEARCH' || currentSheetState === 'SELECT') {
            selectDestination({ lat, lng, address: 'A obter endereço...' });
            setActiveInput(null);
            const addr = await GeoService.reverseGeocode(lat, lng);
            setDestination(current => current?.lat === lat && current?.lng === lng
                ? { ...current, address: addr }
                : current);
        }
    };

    const getMapPadding = () => {
        if (currentSheetState === 'SELECT') {
            return sheetSnapIndex === 0 ? window.innerHeight * 0.45 : window.innerHeight * 0.8;
        }
        if (currentSheetState === 'SEARCH') return window.innerHeight * 0.8;
        if (status === 'REQUESTING') return 420;
        return 120;
    };

    const mapPadding = getMapPadding();
    const isTrackingPhase = Boolean(tripDetails?.driverId) && ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS'].includes(status);
    const activeTracking = isTrackingPhase && driverTracking && driverTracking.driverId === tripDetails?.driverId
        ? driverTracking
        : null;
    const activeDriverLocation = activeTracking?.location ?? null;
    const activeDriverBearing = activeTracking?.bearing ?? 0;
    const activeDriverName = driverTracking && driverTracking.driverId === tripDetails?.driverId
        ? driverTracking.name
        : 'Motorista';

    const visibleOtherDrivers = tripDetails?.driverId
        ? onlineDrivers.filter((d) => d.id !== tripDetails.driverId)
        : onlineDrivers;
    const rawService = tripDetails?.serviceId || selectedService;
    const mapDriverService: 'drive' | 'bike' | 'txopela' | 'carga' =
        rawService === 'bike' || rawService === 'txopela' || rawService === 'carga' ? rawService : 'drive';

    return (
        <div className="mobile-view-container bg-gray-100 relative h-screen w-full overflow-hidden">
            {!isOnline && (
                <div className="absolute top-0 left-0 right-0 bg-red-500 text-white text-xs font-bold py-1 px-4 text-center z-[3000]">
                    Sem conexão.
                </div>
            )}

            <TripNotification
                isVisible={toast.visible}
                message={toast.message}
                subMessage={toast.subMessage}
                type={toast.type}
                onClose={() => setToast((t) => ({ ...t, visible: false }))}
            />

            <AnimatePresence>
                {isSyncing && (
                    <motion.div
                        initial={{ y: -20, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: -20, opacity: 0 }}
                        className="fixed top-4 left-1/2 -translate-x-1/2 bg-black/80 backdrop-blur-md text-white px-4 py-2 rounded-full z-[5000] flex items-center gap-2 shadow-lg"
                    >
                        <div className="w-3 h-3 border-2 border-green-500 border-t-transparent rounded-full animate-spin" />
                        <span className="text-xs font-medium">Sincronizando...</span>
                    </motion.div>
                )}
            </AnimatePresence>

            <AnimatePresence>
                {globalError && (
                    <motion.div
                        initial={{ y: -100, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: -100, opacity: 0 }}
                        className="fixed top-20 left-4 right-4 bg-red-500 text-white p-4 rounded-xl z-[4000] flex items-center justify-between shadow-lg"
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
            {currentSheetState === 'ACTION' ? (
                <div className="absolute inset-0 z-10 bg-gray-50">
                    <HomeDashboard
                        userName={displayName}
                        greeting="Olá"
                        userAvatar={displayAvatar}
                        currentAddress={currentAddress}
                        onMenuClick={() => navigate('/passenger/menu')}
                        selectedService={selectedService}
                        onServiceSelect={(id) => openSearchFlow(id)}
                        onHistoryClick={() => navigate('/passenger/trips')}
                        onRequestClick={() => openSearchFlow()}
                        savedPlaces={savedPlaces}
                        onSavedPlaceSelect={handleSavedPlaceSelect}
                        onRepeatTrip={handleRepeatTrip}
                    />
                </div>
            ) : (
                <>
                    {/* MAP LAYER */}
                    <div className="absolute inset-0 z-0">
                        <Map
                            userLocation={latitude !== null && longitude !== null ? { lat: latitude, lng: longitude } : undefined}
                            driverLocation={activeDriverLocation}
                            driverBearing={activeDriverBearing}
                            driverServiceType={mapDriverService}
                            otherDrivers={visibleOtherDrivers}
                            pickupLocation={mapPickup}
                            destinationLocation={mapDest}
                            onMapClick={handleMapClick}
                            tripStatus={status}
                            bottomPadding={mapPadding}
                        />
                    </div>

                    {/* CHAT DRAWER */}
                    <ChatDrawer
                        isOpen={isChatOpen}
                        onClose={() => setIsChatOpen(false)}
                        receiverName={activeDriverName}
                    />

                    {/* BOTTOM SHEET */}
                    <UnifiedBottomSheet
                        snapPoints={
                            currentSheetState === 'SEARCH' ? [0.95] :
                                currentSheetState === 'SELECT' ? [0.63, 0.9] :
                                    status === 'REQUESTING' ? [340] :
                                        status === 'ACCEPTED' || status === 'ARRIVED' ? [260, Math.min(window.innerHeight * 0.55, 460)] :
                                            status === 'IN_PROGRESS' ? [210, Math.min(window.innerHeight * 0.55, 460)] :
                                                status === 'COMPLETED' ? [Math.min(window.innerHeight * 0.78, 560)] :
                                                    status === 'CANCELLED' ? [300] : [0.5]
                        }
                        currentIndex={sheetSnapIndex}
                        onSnapChange={(idx) => setSheetSnapIndex(idx)}
                        isDismissible={currentSheetState === 'SEARCH'}
                        onDismiss={handleDismiss}
                        Backdrop={false}
                        className="shadow-2xl bg-white/95 backdrop-blur-xl border-t border-white/20"
                    >
                        {status === 'IDLE' ? (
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
                                hasCurrentGps={currentPickup !== null}
                                pickup={effectivePickup}
                                destination={destination}
                                activeInput={activeInput}
                                setActiveInput={setActiveInput}
                                initialService={selectedService}
                                currentSnapIndex={sheetSnapIndex}
                            />
                        ) : (
                            <TripActiveView
                                onChatOpen={() => setIsChatOpen(true)}
                                onTripEnded={handleTripEnded}
                            />
                        )}
                    </UnifiedBottomSheet>
                </>
            )}
        </div>
    );
}
