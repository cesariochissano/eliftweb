import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTripStore } from '../../stores/useTripStore';
import type { TripDetails } from '../../types/trip';
import { useDriverStore } from '../../stores/useDriverStore';
import { Button } from '../../components/ui/button';
import { Power, User, BarChart2, Home, Bot, LogOut } from 'lucide-react';
import { useGeolocation } from '../../hooks/useGeolocation';
import { supabase } from '../../lib/supabase';
import { ChatDrawer } from '../../components/ui/chat-drawer';
import { AIAssistantDrawer } from '../../components/ui/ai-assistant-drawer';
import Map from '../../components/map/Map';
import { DriverRequestCard } from '../../components/driver/DriverRequestCard';
import { DriverNavigationMode } from '../../components/driver/DriverNavigationMode';
import GamificationWidget from './components/GamificationWidget';
import { reconcileDriverRequestIds } from '../../services/driver-request-reconciliation';

export default function DriverDashboard() {
    // 1. Stores
    const {
        status,
        tripDetails,
        userRole,
        userId,
        isActionLoading,
        acceptTrip: acceptTripFromStore,
        arriveAtPickup,
        startTrip,
        completeTrip,
        cancelTrip,
        logout
    } = useTripStore();

    const navigate = useNavigate();

    const {
        isOnline,
        incomingRequests,
        setOnlineStatus,
        updateLocation,
        addRequest,
        ignoreRequest,
        metrics,
        walletBalance,
        fetchBalance,
        fetchMetrics,
        fetchFleetInfo
    } = useDriverStore();

    // 2. Local State
    const [activeTab, setActiveTab] = useState<'home' | 'earnings' | 'profile'>('home');
    const [isChatOpen, setIsChatOpen] = useState(false);
    const [isAiOpen, setIsAiOpen] = useState(false);
    const [requestError, setRequestError] = useState<string | null>(null);
    const [requestConnectionError, setRequestConnectionError] = useState<string | null>(null);
    const [tripActionError, setTripActionError] = useState<string | null>(null);
    const [isLoggingOut, setIsLoggingOut] = useState(false);
    const [passengerContact, setPassengerContact] = useState<{ name: string; phone: string | null }>({ name: 'Passageiro', phone: null });

    // 3. Geolocation & Updates
    const { latitude, longitude } = useGeolocation(isOnline);
    const lastUpdateRef = useRef<number>(0);
    const ignoredRequestIdsRef = useRef<Set<string>>(new Set());
    const lookedUpPassengerIdsRef = useRef<Set<string>>(new Set());
    const passengerNamesRef = useRef(new globalThis.Map<string, string>());
    const refreshAvailableRequestsRef = useRef<(() => Promise<void>) | null>(null);

    // --- EFFECT: Init & Rehydration ---
    useEffect(() => {
        const init = async () => {
            await useTripStore.getState().setUserRole('DRIVER');
            useTripStore.getState().subscribeToTrips();

            // Fetch Real Data
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                fetchBalance(user.id);
                fetchMetrics();
                fetchFleetInfo(user.id);
            }
        };
        init();
    }, []);

    // --- EFFECT: Location Sync ---
    useEffect(() => {
        const update = async () => {
            if (!isOnline || !latitude || !longitude) return;
            const now = Date.now();
            if (now - lastUpdateRef.current < 10000) return; // Throttle 10s

            await updateLocation(latitude, longitude);
            lastUpdateRef.current = now;
        };
        update();
    }, [latitude, longitude, isOnline]);

    useEffect(() => {
        let isCurrent = true;
        const passengerId = tripDetails?.passengerId;
        setPassengerContact({ name: 'Passageiro', phone: null });
        if (!passengerId) return () => { isCurrent = false; };

        void supabase.from('profiles').select('first_name, last_name, phone').eq('id', passengerId).maybeSingle()
            .then(({ data }: { data: { first_name?: string | null; last_name?: string | null; phone?: string | null } | null }) => {
                if (!isCurrent || !data) return;
                const name = [data.first_name, data.last_name].filter(Boolean).join(' ').trim();
                setPassengerContact({ name: name || 'Passageiro', phone: data.phone || null });
            });

        return () => { isCurrent = false; };
    }, [tripDetails?.passengerId]);

    // --- EFFECT: Load and synchronize requests while available ---
    useEffect(() => {
        if (!isOnline) return;

        let isMounted = true;
        const canReceiveRequests = () => {
            const tripState = useTripStore.getState();
            if (tripState.userRole !== 'DRIVER' || !tripState.userId) return false;
            const hasAssignedActiveTrip = ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS'].includes(tripState.status)
                && tripState.tripDetails?.driverId === tripState.userId;
            return !hasAssignedActiveTrip;
        };

        const toRequest = (req: Record<string, any>) => ({
            ...req,
            id: req.id,
            origin: req.origin_address,
            destination: req.destination_address,
            passengerName: passengerNamesRef.current.get(req.passenger_id) || undefined,
            price: req.price === null || req.price === undefined || !Number.isFinite(Number(req.price))
                ? Number.NaN
                : Number(req.price),
            distance: req.distance_km === null || req.distance_km === undefined || !Number.isFinite(Number(req.distance_km))
                ? '—'
                : `${Number(req.distance_km)} km`,
            duration: req.duration_min === null || req.duration_min === undefined || !Number.isFinite(Number(req.duration_min))
                ? '—'
                : `${Number(req.duration_min)} min`
        });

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
                setRequestConnectionError('Não foi possível sincronizar os pedidos. A tentar novamente…');
                return;
            }
            if (!isMounted) return;
            setRequestConnectionError(null);
            if (isMounted && data && canReceiveRequests()) {
                if (data.length > 0) setRequestError(null);

                const visibleData = data.filter((request: Record<string, any>) => !ignoredRequestIdsRef.current.has(request.id));
                const reconciliation = reconcileDriverRequestIds(
                    useDriverStore.getState().incomingRequests.map((request) => request.id),
                    visibleData.map((request: Record<string, any>) => request.id),
                    ignoredRequestIdsRef.current
                );
                // Drop stale cards as soon as the trips query returns; profile lookup is secondary.
                reconciliation.removeIds.forEach(ignoreRequest);

                const passengerIdsToLookup = [...new Set<string>(data
                    .map((request: Record<string, any>) => request.passenger_id)
                    .filter((id: string | null | undefined): id is string => typeof id === 'string' && id.length > 0))]
                    .filter((id) => !passengerNamesRef.current.has(id) && !lookedUpPassengerIdsRef.current.has(id));
                passengerIdsToLookup.forEach((id) => lookedUpPassengerIdsRef.current.add(id));
                if (passengerIdsToLookup.length > 0) {
                    const { data: profiles, error: profilesError } = await supabase
                        .from('profiles')
                        .select('id, first_name, last_name')
                        .in('id', passengerIdsToLookup);
                    if (profilesError) {
                        console.warn('Passenger names unavailable for driver requests:', profilesError.message);
                    } else {
                        profiles?.forEach((profile: { id: string; first_name?: string | null; last_name?: string | null }) => {
                            const name = [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim();
                            if (name) passengerNamesRef.current.set(profile.id, name);
                        });
                    }
                }

                if (!isMounted || !canReceiveRequests()) return;
                visibleData.forEach((request: Record<string, any>) => {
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
                (payload: { eventType: string; new: Record<string, any>; old: Record<string, any> }) => {
                    const trip = payload.new;
                    const tripId = trip?.id || payload.old?.id;
                    if (!tripId) return;
                    if (payload.eventType === 'DELETE' || trip?.status !== 'REQUESTING') {
                        // Keep this tombstone through in-flight queries so stale results cannot resurrect the card.
                        ignoredRequestIdsRef.current.add(tripId);
                        ignoreRequest(tripId);
                        return;
                    }
                    if (canReceiveRequests()) {
                        setRequestError(null);
                        if (!ignoredRequestIdsRef.current.has(tripId)) addRequest(toRequest(trip));
                    }
                }
            )
            .subscribe((channelStatus: 'SUBSCRIBED' | 'TIMED_OUT' | 'CLOSED' | 'CHANNEL_ERROR', error?: Error) => {
                if (!isMounted) return;
                if (channelStatus === 'SUBSCRIBED') {
                    setRequestConnectionError(null);
                    // Backfill after the listener is live so inserts cannot fall into a query/subscribe gap.
                    void loadRequests();
                } else if (channelStatus === 'CHANNEL_ERROR' || channelStatus === 'TIMED_OUT') {
                    console.error('Driver requests Realtime unavailable:', channelStatus, error);
                    setRequestConnectionError('Ligação em tempo real instável. A sincronizar os pedidos…');
                }
            });

        // Realtime is primary; this is a recovery path if the socket drops or is rejected.
        // Realtime should clear a lost request immediately; 4s polling is the bounded recovery path.
        const recoveryPoll = window.setInterval(() => { void loadRequests(); }, 4000);

        return () => {
            isMounted = false;
            if (refreshAvailableRequestsRef.current === loadRequests) refreshAvailableRequestsRef.current = null;
            window.clearInterval(recoveryPoll);
            void supabase.removeChannel(channel);
        };
    }, [isOnline, status, userRole, userId, addRequest, ignoreRequest]);

    const handleAcceptRequest = async (tripId: string) => {
        if (isActionLoading) return;
        setRequestError(null);
        try {
            await acceptTripFromStore(tripId);
            ignoreRequest(tripId);
        } catch (error) {
            // Remove the stale action immediately, then let the database decide whether it is still open.
            ignoredRequestIdsRef.current.add(tripId);
            ignoreRequest(tripId);
            setRequestError(error instanceof Error ? error.message : 'Não foi possível aceitar esta viagem.');
            void (async () => {
                try {
                    const { data, error: lookupError } = await supabase.from('trips').select('*').eq('id', tripId).maybeSingle();
                    if (lookupError) {
                        console.error('Could not reconcile failed trip acceptance:', lookupError);
                        return;
                    }
                    if (data?.status === 'REQUESTING') {
                        ignoredRequestIdsRef.current.delete(tripId);
                        addRequest({
                            ...data,
                            origin: data.origin_address,
                            destination: data.destination_address,
                            passengerName: passengerNamesRef.current.get(data.passenger_id) || undefined,
                            price: data.price === null || data.price === undefined || !Number.isFinite(Number(data.price)) ? Number.NaN : Number(data.price),
                            distance: data.distance_km === null || data.distance_km === undefined || !Number.isFinite(Number(data.distance_km)) ? '—' : `${Number(data.distance_km)} km`,
                            duration: data.duration_min === null || data.duration_min === undefined || !Number.isFinite(Number(data.duration_min)) ? '—' : `${Number(data.duration_min)} min`
                        });
                    }
                } catch (lookupError) {
                    console.error('Could not reconcile failed trip acceptance:', lookupError);
                } finally {
                    void refreshAvailableRequestsRef.current?.();
                }
            })();
        }
    };


    // --- HANDLERS ---
    const handleAction = async (action: string) => {
        if (!tripDetails) return;
        setTripActionError(null);
        try {
            switch (action) {
                case 'arrive': await arriveAtPickup(tripDetails.id); break;
                case 'start': await startTrip(tripDetails.id); break;
                case 'complete': await completeTrip(tripDetails.id); break;
                case 'cancel':
                    if (!await cancelTrip(tripDetails.id, 'driver_cancelled')) {
                        throw new Error('Não foi possível cancelar esta viagem. Tente novamente.');
                    }
                    break;
                case 'chat': setIsChatOpen(true); break;
            }
        } catch (error) {
            setTripActionError(error instanceof Error ? error.message : 'Não foi possível actualizar o estado da viagem.');
        }
    };

    const handleNavigate = () => {
        if (!tripDetails) return;
        const target = status === 'ACCEPTED' ? tripDetails.origin : tripDetails.destination;
        window.open(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(target)}`, '_blank');
    };

    const handleLogout = async () => {
        if (isLoggingOut) return;
        setIsLoggingOut(true);
        try {
            // Mark the driver offline before ending the authenticated session.
            await setOnlineStatus(false);
            useDriverStore.setState({ isOnline: false, isLocationTracking: false, incomingRequests: [] });
            await logout();
            navigate('/', { replace: true });
        } catch (error) {
            setTripActionError(error instanceof Error ? error.message : 'Não foi possível terminar a sessão.');
            setIsLoggingOut(false);
        }
    };

    // --- RENDER HELPERS ---
    const renderHomeContent = () => {
        if (!isOnline) {
            return (
                <div className="absolute inset-0 z-50 flex items-center justify-center bg-white/80 backdrop-blur-sm px-6">
                    <div className="bg-white p-8 rounded-3xl shadow-2xl text-center border border-gray-100 max-w-sm w-full">
                        <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-6">
                            <Power size={32} className="text-gray-400" />
                        </div>
                        <h2 className="text-2xl font-bold text-[#101b0d] mb-2">Você está Offline</h2>
                        <p className="text-gray-500 font-medium mb-8">Fique online para começar a faturar.</p>
                        <Button
                            className="w-full h-14 bg-black text-white rounded-xl font-bold text-lg shadow-lg hover:bg-gray-800"
                            onClick={() => setOnlineStatus(true)}
                        >
                            FICAR ONLINE
                        </Button>
                    </div>
                </div>
            );
        }

        // Active Trip Mode
        if (['ACCEPTED', 'ARRIVED', 'IN_PROGRESS'].includes(status) && tripDetails) {
            return (
                <DriverNavigationMode
                    trip={tripDetails}
                    status={status as any}
                    isActionLoading={isActionLoading}
                    actionError={tripActionError}
                    passengerName={passengerContact.name}
                    passengerPhone={passengerContact.phone}
                    onAction={handleAction}
                    onNavigate={handleNavigate}
                />
            );
        }

        // Request Mode (Overlay)
        if (status === 'IDLE' && incomingRequests.length > 0) {
            const req = incomingRequests[0];
            const cardTrip: TripDetails = {
                ...req,
                serviceId: req.serviceId || 'drive',
                status: 'REQUESTING' as any,
                tripDetails: null
            } as any;

            return (
                <DriverRequestCard
                    trip={cardTrip}
                    onAccept={() => void handleAcceptRequest(req.id)}
                    onReject={() => {
                        ignoredRequestIdsRef.current.add(req.id);
                        ignoreRequest(req.id);
                    }}
                    isLoading={isActionLoading}
                    errorMessage={requestError || requestConnectionError}
                />
            );
        }

        // Idle Radar Mode
        return (
            <div className="absolute bottom-24 left-1/2 -translate-x-1/2 flex flex-col items-center gap-3">
                {(requestError || requestConnectionError) && <p role="status" className="max-w-[min(90vw,420px)] bg-amber-50 text-amber-800 px-4 py-3 rounded-2xl text-sm font-medium shadow-lg">{requestError || requestConnectionError}</p>}
                <div className="bg-white/90 backdrop-blur px-6 py-3 rounded-full shadow-lg flex items-center gap-3 animate-pulse">
                    <div className="w-3 h-3 bg-green-500 rounded-full" />
                    <span className="font-bold text-sm text-[#101b0d]">Procurando passageiros...</span>
                </div>
            </div>
        );
    };


    return (
        <div className="min-h-dvh bg-gray-50 flex flex-col relative overflow-hidden">

            {/* --- MAP LAYER --- */}
            <div className="absolute inset-0 z-0">
                <Map
                    driverLocation={latitude && longitude ? { lat: latitude, lng: longitude } : undefined}
                    pickupLocation={tripDetails ? { lat: tripDetails.originLat!, lng: tripDetails.originLng! } : null}
                    destinationLocation={tripDetails ? { lat: tripDetails.destLat!, lng: tripDetails.destLng! } : null}
                    tripStatus={status}
                />
            </div>

            {/* --- HEADER --- */}
            <header className="fixed top-0 left-0 right-0 z-40 px-6 pb-4 pt-safe flex items-center justify-between pointer-events-none">
                <div className="pointer-events-auto bg-white/90 backdrop-blur-md px-4 py-2 rounded-full shadow-sm flex items-center gap-2">
                    <User size={16} />
                    <span className="font-bold text-xs text-[#101b0d]">{activeTab === 'home' ? 'Motorista' : activeTab}</span>
                    {activeTab === 'home' && isOnline && <span className="w-2 h-2 bg-green-500 rounded-full" />}
                </div>

                {isOnline && (
                    <Button
                        size="sm"
                        variant="ghost"
                        className="pointer-events-auto bg-white/90 shadow-sm w-10 h-10 rounded-full p-0 text-red-500"
                        onClick={() => setOnlineStatus(false)}
                    >
                        <Power size={18} />
                    </Button>
                )}
            </header>

            {/* --- MAIN ORCHESTRATOR --- */}
            <main className="flex-1 relative z-10 pointer-events-none">
                <div className="pointer-events-auto h-full">
                    {activeTab === 'home' && renderHomeContent()}

                    {activeTab === 'earnings' && (
                        <div className="h-full bg-white animate-in slide-in-from-bottom pt-20 px-6">
                            <h2 className="text-2xl font-black mb-4">Ganhos</h2>
                            <div className="bg-gray-900 text-white p-6 rounded-3xl mb-6 shadow-xl relative overflow-hidden">
                                <div className="absolute top-0 right-0 w-32 h-32 bg-primary/10 rounded-full -translate-y-16 translate-x-16" />
                                <p className="text-gray-400 text-xs font-bold uppercase tracking-widest mb-1">Saldo na Carteira</p>
                                <h3 className="text-3xl font-black mb-4">{walletBalance.toLocaleString()} MT</h3>
                                <Button
                                    className="bg-primary text-black font-bold h-10 px-6 rounded-full hover:bg-green-600 transition-colors"
                                    onClick={() => navigate('/passenger/wallet')}
                                >
                                    IR PARA CARTEIRA
                                </Button>
                            </div>
                            <GamificationWidget totalTrips={metrics?.tripsToday || 0} rating={metrics?.rating || 5.0} />
                        </div>
                    )}

                    {activeTab === 'profile' && (
                        <section className="absolute inset-x-0 bottom-20 top-20 overflow-y-auto bg-gray-50 px-5 py-6">
                            <div className="mx-auto w-full max-w-lg rounded-3xl border border-gray-100 bg-white p-6 shadow-sm">
                                <div className="mb-6 flex items-center gap-4">
                                    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gray-100 text-gray-600">
                                        <User size={26} />
                                    </div>
                                    <div>
                                        <h2 className="text-xl font-bold text-[#101b0d]">Perfil do motorista</h2>
                                        <p className="text-sm text-gray-500">Conta e sessão</p>
                                    </div>
                                </div>
                                {tripActionError && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{tripActionError}</p>}
                                <Button
                                    variant="outline"
                                    className="h-12 w-full border-red-100 font-bold text-red-600 hover:bg-red-50"
                                    onClick={() => void handleLogout()}
                                    disabled={isLoggingOut}
                                >
                                    <LogOut size={18} className="mr-2" />
                                    {isLoggingOut ? 'A terminar sessão…' : 'Terminar sessão'}
                                </Button>
                            </div>
                        </section>
                    )}
                </div>
            </main>

            {/* --- TAB BAR --- */}
            <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 px-6 pt-2 pb-safe flex justify-between items-center z-[1000] shadow-[0_-5px_20px_rgba(0,0,0,0.05)]">
                <button onClick={() => setActiveTab('home')} className={`flex flex-col items-center gap-1 p-2 rounded-xl transition-all ${activeTab === 'home' ? 'text-black' : 'text-gray-400'}`}>
                    <Home size={24} className={activeTab === 'home' ? 'fill-current' : ''} />
                    <span className="text-[10px] font-bold mt-0.5">Início</span>
                </button>
                <button onClick={() => setActiveTab('earnings')} className={`flex flex-col items-center gap-1 p-2 rounded-xl transition-all ${activeTab === 'earnings' ? 'text-black' : 'text-gray-400'}`}>
                    <BarChart2 size={24} className={activeTab === 'earnings' ? 'fill-current' : ''} />
                    <span className="text-[10px] font-bold mt-0.5">Ganhos</span>
                </button>
                <button onClick={() => setActiveTab('profile')} className={`flex flex-col items-center gap-1 p-2 rounded-xl transition-all ${activeTab === 'profile' ? 'text-black' : 'text-gray-400'}`}>
                    <User size={24} className={activeTab === 'profile' ? 'fill-current' : ''} />
                    <span className="text-[10px] font-bold mt-0.5">Perfil</span>
                </button>
            </nav>

            {/* --- DRAWERS --- */}
            <ChatDrawer isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} receiverName={passengerContact.name} />
            <AIAssistantDrawer isOpen={isAiOpen} onClose={() => setIsAiOpen(false)} userRole="driver" />

            {/* AI Button */}
            <div className={`fixed bottom-24 right-4 z-[900] pointer-events-auto transition-transform ${activeTab !== 'home' ? 'translate-y-20' : ''}`}>
                <Button className="w-12 h-12 rounded-full bg-black text-white shadow-xl flex items-center justify-center p-0" onClick={() => setIsAiOpen(true)}>
                    <Bot size={24} />
                </Button>
            </div>

        </div>
    );
}
