import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { supabase } from '../lib/supabase';
import { EliftIntelligence } from '../lib/elift-intelligence';
import type { TripDbRow, SubmitTripRatingInput } from '../services/trip.service';
import { TripService } from '../services/trip.service';
import { isTerminalTripStatus, shouldAcceptTripSyncUpdate } from '../services/trip-realtime';
import { parseTripDistance, parseTripDuration, parseTripMoney, validateTripRequest } from '../services/trip-request.validation';
import { createOrRecoverActiveTrip } from '../services/trip-request.resilience';
import { GeoService } from '../services/geo.service';
import { normalizeSearchText } from '../services/mz-places.data';
import { TripDispatchService, normalizeUuidList } from '../services/trip-dispatch.service';
import { sendTripPushNotification } from '../services/push-subscription.service';
import type { TripStatus, TripDetails, Message, PromoCode, SavedPlace } from '../types/trip';

interface OfflineQueueItem {
    id: string;
    action: 'completeTrip' | 'cancelTrip';
    payload: {
        tripId: string;
        version: number;
        driverId?: string;
        reason?: string;
    };
}

interface RealtimeTripPayload {
    eventType: string;
    new: Record<string, unknown> | null;
    old: Record<string, unknown> | null;
}

interface RealtimeMessagePayload {
    eventType: string;
    new: Message | null;
}

interface TripState {
    status: TripStatus;
    userRole?: 'PASSENGER' | 'DRIVER' | 'FLEET';
    userId?: string; // New: Cache User ID for Realtime
    tripDetails: TripDetails | null;
    tripVersion: number; // New: For conflict resolution
    driverLocation: { lat: number; lng: number } | null;
    cancellationReason: string | null;
    messages: Message[];
    activePromo: PromoCode | null; // New
    savedPlaces: SavedPlace[]; // New (Favorites)
    isSyncing: boolean;
    tripsConnectionIssue: boolean;
    isActionLoading: boolean;
    isSimulatingArrival: boolean;
    isWaitingActive: boolean; // Bloco 7.4
    waitingStartTime: number | null; // Bloco 7.4
    stopArrivalTime: number | null; // Bloco 7.5
    offlineQueue: OfflineQueueItem[]; // New: Offline Queue

    // Actions
    setUserRole: (role: 'PASSENGER' | 'DRIVER' | 'FLEET') => Promise<void>;
    requestTrip: (details: Omit<TripDetails, 'id'>) => Promise<void>;
    updateOfferState: (offer: { offeredDriverId: string | null; offerExpiresAt: string | null; rejectedDriverIds: string[] }) => void;
    acceptTrip: (tripId: string) => Promise<void>;
    arriveAtPickup: (tripId: string) => Promise<void>;
    startTrip: (tripId: string, pin?: string) => Promise<void>;
    completeTrip: (tripId: string) => Promise<void>;
    cancelTrip: (tripId: string, reason: string) => Promise<boolean>;
    syncOfflineQueue: () => Promise<void>; // New: Sync Action
    reconcileActiveTrip: () => Promise<void>;
    resetTrip: () => void;
    sendMessage: (trip_id: string, content: string) => Promise<void>;
    markMessagesAsRead: (trip_id: string) => Promise<void>;
    setActivePromo: (promo: PromoCode | null) => void; // New
    addTip: (trip_id: string, amount: number) => Promise<void>;
    setSimulatingArrival: (isSimulating: boolean) => void;
    addStop: (tripId: string, address: string, lat: number, lng: number) => Promise<void>; // Bloco 7.4
    updateWaitingTick: (tripId: string) => Promise<void>; // Bloco 7.4
    setWaitingActive: (active: boolean) => void; // Bloco 7.4
    setAtStop: (tripId: string) => Promise<void>; // Bloco 7.5

    // Resilience Actions
    rehydrateActiveTrip: () => Promise<void>;
    logEvent: (tripId: string, eventType: string, payload?: Record<string, unknown>) => Promise<void>;

    // Saved Places Actions
    fetchSavedPlaces: () => Promise<void>;
    savePlace: (place: Omit<SavedPlace, 'id'>) => Promise<void>;
    updateSavedPlace: (id: string, place: Omit<SavedPlace, 'id'>) => Promise<void>;
    deleteSavedPlace: (id: string) => Promise<void>;

    // Feedback
    submitDriverRating: (tripId: string, rating: number, comment?: string) => Promise<void>;
    submitTripRating: (input: SubmitTripRatingInput) => Promise<void>;

    // Realtime
    subscribeToTrips: () => void;
    mapTripToDetails: (trip: Record<string, unknown> | TripDbRow) => TripDetails;

    // Auth / Local Session Cleanup
    clearSessionState: () => Promise<void>;
    logout: () => Promise<void>;
}

let activeTripsChannel: ReturnType<typeof supabase.channel> | null = null;
let activeMessagesChannel: ReturnType<typeof supabase.channel> | null = null;
let subscribeGeneration = 0;
let isOfflineSyncRunning = false;

function teardownRealtimeChannels(): number {
    const gen = ++subscribeGeneration;
    const prevTrips = activeTripsChannel;
    activeTripsChannel = null;
    if (prevTrips) {
        void supabase.removeChannel(prevTrips);
    }

    const prevMessages = activeMessagesChannel;
    activeMessagesChannel = null;
    if (prevMessages) {
        void supabase.removeChannel(prevMessages);
    }

    return gen;
}

export const useTripStore = create<TripState>()(
    persist(
        (set, get) => ({
            status: 'IDLE',
            userRole: undefined, // Initialized as undefined, to be set on mount
            userId: undefined,
            tripDetails: null,
            tripVersion: 0,
            driverLocation: null,
            cancellationReason: null,
            messages: [],
            activePromo: null, // New
            savedPlaces: [],
            isSyncing: false,
            tripsConnectionIssue: false,
            isActionLoading: false,
            isSimulatingArrival: false,
            isWaitingActive: false,
            waitingStartTime: null,
            stopArrivalTime: null, // Bloco 7.5
            offlineQueue: [],

            setSimulatingArrival: (isSimulating) => set({ isSimulatingArrival: isSimulating }),
            setWaitingActive: (active) => set({
                isWaitingActive: active,
                waitingStartTime: active ? Date.now() : null
            }),

            setActivePromo: (promo) => set({ activePromo: promo }),

            updateOfferState: (offer) =>
                set((state) => ({
                    tripDetails: state.tripDetails
                        ? {
                            ...state.tripDetails,
                            offeredDriverId: offer.offeredDriverId,
                            offerExpiresAt: offer.offerExpiresAt,
                            rejectedDriverIds: offer.rejectedDriverIds,
                        }
                        : null,
                })),

            fetchSavedPlaces: async () => {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) return;
                const { data, error } = await supabase
                    .from('saved_places')
                    .select('*')
                    .eq('user_id', user.id)
                    .order('created_at', { ascending: false });
                if (error) {
                    console.error('Error fetching saved places:', error);
                    return;
                }
                if (data) set({ savedPlaces: data });
            },

            savePlace: async (place) => {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) return;

                const cleanName = place.name.trim();
                const normName = normalizeSearchText(cleanName);
                const existingOtherIds = place.type === 'other'
                    ? get().savedPlaces
                        .filter((p) => {
                            if (p.type !== 'other') return false;
                            const sameName = normalizeSearchText(p.name) === normName;
                            const nearSameSpot = GeoService.isValidCoordinates(p.lat, p.lng)
                                && GeoService.isValidCoordinates(place.lat, place.lng)
                                && GeoService.calculateHaversineKm(p.lat, p.lng, place.lat, place.lng) < 0.05;
                            return sameName || nearSameSpot;
                        })
                        .map((p) => p.id)
                    : [];

                if (place.type === 'home' || place.type === 'work') {
                    const { error: deleteErr } = await supabase
                        .from('saved_places')
                        .delete()
                        .eq('user_id', user.id)
                        .eq('type', place.type);
                    if (deleteErr) throw deleteErr;
                } else if (existingOtherIds.length > 0) {
                    const { error: deleteErr } = await supabase
                        .from('saved_places')
                        .delete()
                        .eq('user_id', user.id)
                        .in('id', existingOtherIds);
                    if (deleteErr) throw deleteErr;
                }

                const { data, error } = await supabase
                    .from('saved_places')
                    .insert({ ...place, name: cleanName, user_id: user.id })
                    .select()
                    .single();
                if (error) {
                    console.error('Error saving place:', error);
                    throw error;
                }

                set((state) => ({
                    savedPlaces: [
                        data,
                        ...state.savedPlaces.filter((p) => {
                            if (place.type === 'home' || place.type === 'work') {
                                return p.type !== place.type;
                            }
                            return !existingOtherIds.includes(p.id) && p.address !== place.address;
                        }),
                    ]
                }));
                void get().fetchSavedPlaces();
            },

            deleteSavedPlace: async (id) => {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) return;

                const { error } = await supabase
                    .from('saved_places')
                    .delete()
                    .eq('id', id)
                    .eq('user_id', user.id);

                if (error) {
                    console.error('Error deleting saved place:', error);
                    throw error;
                }

                set((state) => ({
                    savedPlaces: state.savedPlaces.filter((place) => place.id !== id)
                }));
            },

            updateSavedPlace: async (id, place) => {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) throw new Error('Sessão inválida. Inicie sessão novamente.');
                const cleanName = place.name.trim();
                const cleanAddress = place.address.trim();
                if (!cleanName || !cleanAddress) {
                    throw new Error('Nome e endereço são obrigatórios.');
                }

                // Enforce unique 'home' / 'work' slots when changing type
                if (place.type === 'home' || place.type === 'work') {
                    await supabase
                        .from('saved_places')
                        .delete()
                        .eq('user_id', user.id)
                        .eq('type', place.type)
                        .neq('id', id);
                }

                const { data, error } = await supabase
                    .from('saved_places')
                    .update({
                        name: cleanName,
                        address: cleanAddress,
                        lat: place.lat,
                        lng: place.lng,
                        type: place.type,
                    })
                    .eq('id', id)
                    .eq('user_id', user.id)
                    .select()
                    .single();

                if (error) throw error;

                set((state) => ({
                    savedPlaces: state.savedPlaces
                        .filter((p) => {
                            if (p.id === id) return true;
                            if (place.type === 'home' || place.type === 'work') return p.type !== place.type;
                            return true;
                        })
                        .map((p) => (p.id === id ? data : p)),
                }));
                void get().fetchSavedPlaces();
            },

            submitDriverRating: async (tripId, rating, comment) => {
                const trip = get().tripDetails;
                if (!trip?.driverId) {
                    throw new Error('Motorista não associado à viagem.');
                }
                await get().submitTripRating({
                    tripId,
                    rateeId: trip.driverId,
                    raterRole: 'PASSENGER',
                    stars: rating,
                    comment,
                });
            },

            submitTripRating: async (input) => {
                await TripService.submitTripRating(input);
                await get().logEvent(input.tripId, input.raterRole === 'PASSENGER' ? 'PASSENGER_RATING' : 'DRIVER_RATING', {
                    rating: Math.max(1, Math.min(5, Math.round(input.stars))),
                    tags: input.tags || [],
                    comment: input.comment?.trim() || null,
                    ratee_id: input.rateeId,
                });
            },

            setUserRole: async (role) => {
                const { data: { user } } = await supabase.auth.getUser();
                if (user) {
                    set({ userRole: role, userId: user.id });
                    // Only rehydrate if we strictly need to, to avoid overwriting current in-memory state if valid
                    await get().rehydrateActiveTrip();
                } else {
                    set({ userRole: role });
                }
            },

            setAtStop: async (tripId) => {
                set({ stopArrivalTime: Date.now() });
                get().logEvent(tripId, 'ARRIVED_AT_STOP');
            },

            logEvent: async (tripId, eventType, payload = {}) => {
                const role = get().userRole;
                try {
                    await supabase.from('trip_events').insert({
                        trip_id: tripId,
                        event_type: eventType,
                        actor: role,
                        payload
                    });
                } catch {
                    console.warn('[Audit Log] Failed to save event (table likely missing):', eventType);
                }
            },

            reconcileActiveTrip: async () => {
                const state = get();
                const currentTripId = state.tripDetails?.id;
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) return;

                try {
                    if (currentTripId && !['IDLE', 'COMPLETED', 'CANCELLED'].includes(state.status)) {
                        const latest = await TripService.getTripById(currentTripId);
                        if (!latest) {
                            get().resetTrip();
                            return;
                        }
                        const nextStatus = latest.status;
                        const nextVersion = typeof latest.trip_version === 'number' ? latest.trip_version : 0;
                        if (shouldAcceptTripSyncUpdate(state.status, state.tripVersion, nextStatus, nextVersion)) {
                            const statusChanged = nextStatus !== state.status;
                            const versionChanged = nextVersion > state.tripVersion;
                            if (statusChanged || versionChanged) {
                                set({
                                    status: nextStatus,
                                    tripDetails: get().mapTripToDetails(latest),
                                    tripVersion: Math.max(state.tripVersion, nextVersion),
                                    cancellationReason: typeof latest.cancellation_reason === 'string'
                                        ? latest.cancellation_reason
                                        : null,
                                });
                            }
                        }
                        return;
                    }

                    if (state.status === 'IDLE') {
                        const role = state.userRole === 'DRIVER' ? 'DRIVER' : 'PASSENGER';
                        const active = await TripService.getActiveTrip(user.id, role);
                        if (active) {
                            set({
                                status: active.status,
                                tripDetails: get().mapTripToDetails(active),
                                tripVersion: active.trip_version || 0,
                            });
                            get().subscribeToTrips();
                        }
                    }
                } catch (err) {
                    console.warn('[Trip Reconcile] Poll check warning:', err);
                }
            },

            rehydrateActiveTrip: async () => {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) {
                    if (get().status !== 'IDLE') get().resetTrip();
                    return;
                }

                set({ isSyncing: true });
                const role = get().userRole || 'PASSENGER'; // Default safe

                try {
                    if (['COMPLETED', 'CANCELLED'].includes(get().status)) {
                        get().resetTrip();
                    }

                    // Use Service
                    // NOTE: getActiveTrip signature verification
                    const safeRole = (role === 'FLEET') ? 'PASSENGER' : role; // Fleet acts as passenger in this context or invalid? Assuming passenger for now or restricting.
                    const trip = await TripService.getActiveTrip(user.id, safeRole as 'PASSENGER' | 'DRIVER');

                    if (trip) {
                        set({
                            status: trip.status,
                            tripDetails: get().mapTripToDetails(trip),
                            tripVersion: trip.trip_version || 0
                        });
                        get().subscribeToTrips();
                        get().logEvent(trip.id, 'RESTORED', { status: trip.status });
                    } else {
                        if (get().status !== 'IDLE') get().resetTrip();
                    }
                } catch (err) {
                    console.error('[Rehydration] Failed:', err);
                } finally {
                    set({ isSyncing: false });
                }
            },

            requestTrip: async (details) => {
                if (get().isActionLoading || get().status !== 'IDLE') return;
                const validationMessage = validateTripRequest(details);
                if (validationMessage) throw new Error(validationMessage);

                set({ isActionLoading: true });
                try {
                    const { data: { user } } = await supabase.auth.getUser();
                    if (!user) throw new Error('User not authenticated');

                    // Wallet payments are disabled until a secure server settlement exists.
                    if (details.paymentMethod === 'WALLET') {
                        throw new Error('Pagamento pela carteira está temporariamente indisponível. Seleccione Dinheiro.');
                    }

                    const distanceKm = parseTripDistance(details.distance);
                    const durationMin = parseTripDuration(details.duration);
                    if (distanceKm === null || durationMin === null) {
                        throw new Error('A distância ou duração da viagem é inválida. Seleccione novamente o destino.');
                    }

                    const promo = get().activePromo;
                    const finalPrice = EliftIntelligence.applyPromoDiscount(details.price, promo);
                    const cleanGuestName = details.guestName?.trim() || '';
                    const cleanGuestPhone = details.guestPhone?.trim() || '';
                    const cleanNotes = details.notes?.trim() || '';

                    // Prepare payload for Service
                    const securityPin = EliftIntelligence.generateSecurityPin();
                    const tripPayload = {
                        passenger_id: user.id,
                        origin_address: details.origin,
                        destination_address: details.destination,
                        price: finalPrice,
                        original_price: details.price,
                        distance_km: distanceKm,
                        duration_min: durationMin,
                        status: 'REQUESTING',
                        payment_method: details.paymentMethod || 'CASH',
                        promo_code_id: promo?.id || null,
                        service_type: details.serviceId,
                        origin_lat: details.originLat,
                        origin_lng: details.originLng,
                        dest_lat: details.destLat,
                        dest_lng: details.destLng,
                        security_pin: securityPin,
                        trip_version: 1,
                        ...(cleanGuestName ? { guest_name: cleanGuestName } : {}),
                        ...(cleanGuestPhone ? { guest_phone: cleanGuestPhone } : {}),
                        ...(cleanNotes ? { pickup_notes: cleanNotes } : {}),
                    };

                    // Reconcile active rows before creation and after ambiguous insert errors.
                    // The database partial unique index is the cross-session duplicate guard.
                    const { trip: data, recovered } = await createOrRecoverActiveTrip(
                        () => TripService.getActiveTrip(user.id, 'PASSENGER'),
                        () => TripService.createTrip(tripPayload)
                    );

                    if (data) {
                        const mappedDetails = get().mapTripToDetails(data);
                        set({
                            status: data.status as TripStatus,
                            tripDetails: mappedDetails,
                            tripVersion: (typeof data.trip_version === 'number' ? data.trip_version : 1),
                            activePromo: null
                        });
                        get().subscribeToTrips();
                        if (recovered) return;

                        if (promo?.id) {
                            void TripService.recordPromoUsage(promo.id, String(data.id));
                        }

                        if (
                            typeof details.originLat === 'number'
                            && typeof details.originLng === 'number'
                        ) {
                            const initialOffer = await TripDispatchService.assignInitialOffer(
                                String(data.id),
                                details.originLat,
                                details.originLng,
                                details.serviceId
                            );
                            if (initialOffer.supported && initialOffer.offeredDriverId) {
                                get().updateOfferState({
                                    offeredDriverId: initialOffer.offeredDriverId,
                                    offerExpiresAt: initialOffer.offerExpiresAt,
                                    rejectedDriverIds: initialOffer.rejectedDriverIds,
                                });
                                void sendTripPushNotification({
                                    tripId: String(data.id),
                                    kind: 'OFFER',
                                    title: 'Novo pedido de viagem eLift',
                                    body: details.origin || 'Passageiro próximo aguarda a sua confirmação.',
                                    url: '/driver/dashboard',
                                    tag: `elift-offer-${data.id}`,
                                });
                            }
                        }

                        void get().logEvent(String(data.id), 'REQUESTED', {
                            serviceId: details.serviceId,
                            paymentMethod: details.paymentMethod || 'CASH'
                        });
                    }

                } catch (err: unknown) {
                    console.error('Error requesting trip:', err);
                    throw err;
                } finally {
                    set({ isActionLoading: false });
                }
            },

            acceptTrip: async (tripId) => {
                if (get().isActionLoading) return;
                set({ isActionLoading: true });
                try {
                    const { data: { user } = {} } = await supabase.auth.getUser();
                    if (!user) throw new Error('User not authenticated');

                    const version = get().tripVersion + 1;
                    const acceptedTrip = await TripService.acceptTrip(tripId, user.id, version);

                    set({
                        status: acceptedTrip.status,
                        tripDetails: get().mapTripToDetails(acceptedTrip),
                        tripVersion: acceptedTrip.trip_version || version
                    });
                    get().subscribeToTrips();

                    get().logEvent(tripId, 'ACCEPTED', { driver_id: user.id });
                    void sendTripPushNotification({
                        tripId,
                        kind: 'STATUS',
                        title: 'Motorista a caminho!',
                        body: 'O seu motorista aceitou a viagem.',
                        url: '/home',
                        tag: `elift-trip-${tripId}-accepted`,
                    });
                } catch (err) {
                    console.error('Error accepting trip:', err);
                    throw err;
                } finally {
                    set({ isActionLoading: false });
                }
            },

            arriveAtPickup: async (tripId) => {
                if (get().isActionLoading) return;
                set({ isActionLoading: true });
                try {
                    const { data: { user } } = await supabase.auth.getUser();
                    if (!user) throw new Error('User not authenticated');
                    const newVersion = (get().tripVersion || 0) + 1;
                    const updatedTrip = await TripService.arriveAtPickup(tripId, user.id, newVersion);

                    set({ status: updatedTrip.status, tripDetails: get().mapTripToDetails(updatedTrip), tripVersion: updatedTrip.trip_version || newVersion });
                    get().logEvent(tripId, 'ARRIVED_AT_PICKUP');
                    set({ waitingStartTime: Date.now() });
                    void sendTripPushNotification({
                        tripId,
                        kind: 'STATUS',
                        title: 'O seu motorista chegou!',
                        body: 'Dirija-se ao ponto de recolha e partilhe o PIN.',
                        url: '/home',
                        tag: `elift-trip-${tripId}-arrived`,
                    });
                } catch (error) {
                    console.error('Arrive Error:', error);
                    throw error;
                } finally {
                    set({ isActionLoading: false });
                }
            },

            startTrip: async (tripId, pin) => {
                if (get().isActionLoading) return;
                set({ isActionLoading: true });
                try {
                    const { data: { user } } = await supabase.auth.getUser();
                    if (!user) throw new Error('User not authenticated');
                    const newVersion = (get().tripVersion || 0) + 1;
                    const updatedTrip = await TripService.startTrip(tripId, user.id, newVersion, pin);

                    set({
                        status: updatedTrip.status,
                        tripDetails: get().mapTripToDetails(updatedTrip),
                        tripVersion: updatedTrip.trip_version || newVersion,
                        isWaitingActive: false,
                        waitingStartTime: null,
                        stopArrivalTime: null
                    });
                    get().logEvent(tripId, 'STARTED');
                    void sendTripPushNotification({
                        tripId,
                        kind: 'STATUS',
                        title: 'Viagem iniciada',
                        body: 'Boa viagem! Acompanhe o trajecto em tempo real.',
                        url: '/home',
                        tag: `elift-trip-${tripId}-in-progress`,
                    });
                } catch (error) {
                    console.error('Start Error:', error);
                    throw error;
                } finally {
                    set({ isActionLoading: false });
                }
            },

            completeTrip: async (tripId) => {
                if (get().isActionLoading) return;
                const trip = get().tripDetails;
                if (!trip || !trip.driverId) return;

                set({ isActionLoading: true });
                try {
                    const newVersion = get().tripVersion + 1;

                    // OFFLINE CHECK
                    if (!navigator.onLine) {
                        // Queue Action
                        const queueItem: OfflineQueueItem = { action: 'completeTrip', payload: { tripId, version: newVersion, driverId: trip.driverId }, id: crypto.randomUUID() };
                        set((state) => ({
                            offlineQueue: [...state.offlineQueue, queueItem],
                            tripVersion: newVersion, // Optimistic update
                            status: 'COMPLETED' // Optimistic UI
                        }));
                        get().logEvent(tripId, 'QUEUED_OFFLINE', { action: 'completeTrip' });
                        set({ isActionLoading: false });
                        return;
                    }

                    const completedTrip = await TripService.completeTrip(tripId, newVersion, trip.driverId);
                    set({ status: completedTrip.status, tripDetails: get().mapTripToDetails(completedTrip), tripVersion: completedTrip.trip_version || newVersion });
                    get().logEvent(tripId, 'COMPLETED');
                    void sendTripPushNotification({
                        tripId,
                        kind: 'STATUS',
                        title: 'Chegou ao destino!',
                        body: 'Confira o recibo e avalie a sua viagem.',
                        url: '/home',
                        tag: `elift-trip-${tripId}-completed`,
                    });
                    // Financial settlement is intentionally not attempted from the client.
                    // The current project has no verified server-side payment/commission flow.
                } finally {
                    set({ isActionLoading: false });
                }
            },

            cancelTrip: async (tripId, reason) => {
                if (get().isActionLoading) return false;
                set({ isActionLoading: true });
                try {
                    const newVersion = get().tripVersion + 1;

                    // OFFLINE CHECK
                    if (!navigator.onLine) {
                        const queueItem: OfflineQueueItem = { action: 'cancelTrip', payload: { tripId, reason, version: newVersion }, id: crypto.randomUUID() };
                        set((state) => ({
                            offlineQueue: [...state.offlineQueue, queueItem],
                            tripVersion: newVersion,
                            status: 'CANCELLED'
                        }));
                        get().logEvent(tripId, 'QUEUED_OFFLINE', { action: 'cancelTrip' });
                        return true; // Queued locally; server confirmation is still pending.
                    }

                    // Use Service
                    await TripService.cancelTrip(tripId, reason, newVersion);
                    void sendTripPushNotification({
                        tripId,
                        kind: 'STATUS',
                        title: 'Viagem cancelada',
                        body: 'A corrida foi encerrada antes da conclusão.',
                        tag: `elift-trip-${tripId}-cancelled`,
                    });

                    set({ tripVersion: newVersion });
                    get().logEvent(tripId, 'CANCELLED', { reason });
                    get().resetTrip();
                    return true;
                } catch (error) {
                    console.error(error);
                    return false;
                } finally {
                    set({ isActionLoading: false });
                }
            },

            syncOfflineQueue: async () => {
                const queue = get().offlineQueue;
                if (isOfflineSyncRunning || queue.length === 0 || (typeof navigator !== 'undefined' && !navigator.onLine)) return;

                isOfflineSyncRunning = true;
                set({ isSyncing: true });
                const failedItems: typeof queue = [];

                try {
                    for (const item of queue) {
                        try {
                            console.log('[Sync] Processing:', item.action);
                            if (item.action === 'completeTrip') {
                                await TripService.completeTrip(item.payload.tripId, item.payload.version, item.payload.driverId);
                            } else if (item.action === 'cancelTrip') {
                                await TripService.cancelTrip(item.payload.tripId, item.payload.reason || 'cancelled', item.payload.version);
                            }
                        } catch (e) {
                            console.error('[Sync] Failed item:', item, e);
                            failedItems.push(item);
                        }
                    }

                    set({ offlineQueue: failedItems, isSyncing: false });
                    if (failedItems.length === 0) {
                        console.log('[Sync] All offline items synced.');
                    }
                    await get().reconcileActiveTrip();
                } finally {
                    isOfflineSyncRunning = false;
                    set({ isSyncing: false });
                }
            },

            addStop: async (tripId, address, lat, lng) => {
                const trip = get().tripDetails;
                if (!trip || !GeoService.isValidCoordinates(lat, lng)) return;

                const refLat = trip.destLat ?? trip.originLat;
                const refLng = trip.destLng ?? trip.originLng;
                const deltaDistKm = (refLat !== undefined && refLng !== undefined)
                    ? Math.max(0.3, Number((GeoService.calculateHaversineKm(refLat, refLng, lat, lng) * 1.15).toFixed(1)))
                    : 1.0;
                const deltaTimeMin = Math.max(2, Math.round(deltaDistKm * 3));

                const origDist = parseTripDistance(trip.distance) ?? 0;
                const origDur = parseTripDuration(trip.duration) ?? 0;

                const impact = EliftIntelligence.calculateStopImpact({
                    serviceType: trip.serviceId,
                    originalDistanceKm: origDist,
                    newDistanceKm: origDist + deltaDistKm,
                    originalDurationMin: origDur,
                    newDurationMin: origDur + deltaTimeMin,
                });

                const newStops = [...(trip.stops || []), {
                    address,
                    lat,
                    lng,
                    created_at: new Date().toISOString(),
                    impact_cost: impact.extraCost,
                    delta_dist: impact.deltaDistance,
                    delta_time: impact.deltaTime
                }];
                const newVersion = (get().tripVersion || 0) + 1;

                const { error } = await supabase.from('trips')
                    .update({
                        stops: newStops,
                        trip_version: newVersion,
                        route_adjustment_cost: (trip.routeAdjustmentCost || 0) + impact.extraCost
                    })
                    .eq('id', tripId);

                if (!error) {
                    set({ tripVersion: newVersion });
                    get().logEvent(tripId, 'STOP_ADDED', {
                        address,
                        extra_cost: impact.extraCost,
                        delta_dist: impact.deltaDistance
                    });
                }
            },

            updateWaitingTick: async (tripId) => {
                const trip = get().tripDetails;
                if (!trip) return;

                const { isWaitingActive, stopArrivalTime } = get();

                // Uber-level rule: Wait time during stop activation after 2-min grace period
                let shouldCharge = isWaitingActive;

                if (stopArrivalTime) {
                    const elapsedMin = (Date.now() - stopArrivalTime) / 60000;
                    if (elapsedMin > 2) {
                        shouldCharge = true;
                    }
                }

                if (!shouldCharge) return;

                const newMinutes = (trip.waitingTimeMin || 0) + 1;
                const newCost = newMinutes * 1;
                const newVersion = (get().tripVersion || 0) + 1;

                const { error } = await supabase.from('trips')
                    .update({
                        waiting_time_minutes: newMinutes,
                        waiting_time_cost: newCost,
                        trip_version: newVersion
                    })
                    .eq('id', tripId);

                if (!error) {
                    get().logEvent(tripId, 'WAITING_TIME_TICK', { minutes: newMinutes });
                }
            },

            resetTrip: () => set({
                status: 'IDLE',
                tripDetails: null,
                tripVersion: 0,
                driverLocation: null,
                cancellationReason: null,
                messages: [],
                activePromo: null,
                isActionLoading: false,
                isSyncing: false,
                isSimulatingArrival: false,
                isWaitingActive: false,
                waitingStartTime: null,
                stopArrivalTime: null
            }),

            sendMessage: async (tripId, content) => {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) return;

                const optimisticId = (typeof crypto !== 'undefined' && crypto.randomUUID)
                    ? crypto.randomUUID()
                    : Math.random().toString(36).substring(2) + Date.now().toString(36);

                const optimisticMessage: Message = {
                    id: optimisticId,
                    trip_id: tripId,
                    sender_id: user.id,
                    content,
                    created_at: new Date().toISOString(),
                    status: 'sending'
                };

                // 1. Optimistic Update (Immediate Feedback)
                set((state) => ({
                    messages: [...state.messages, optimisticMessage]
                }));

                try {
                    const { data, error } = await supabase.from('messages').insert({
                        trip_id: tripId,
                        sender_id: user.id,
                        content
                    }).select().single();

                    if (error) {
                        throw error;
                    }

                    // 2. Clear optimistic and replace with real message data
                    set((state) => ({
                        messages: state.messages.map(m => m.id === optimisticId ? { ...data, status: 'sent' } : m)
                    }));
                    void sendTripPushNotification({
                        tripId,
                        kind: 'CHAT',
                        title: 'Nova mensagem na eLift',
                        body: content.trim().slice(0, 140) || 'Enviou uma mensagem na viagem.',
                        tag: `elift-chat-${tripId}`,
                    });
                } catch (err) {
                    console.error('Final catch in sendMessage:', err);
                    // Revert optimistic if error
                    set((state) => ({
                        messages: state.messages.filter(m => m.id !== optimisticId)
                    }));
                    throw err;
                }
            },

            markMessagesAsRead: async (tripId) => {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) return;

                await supabase
                    .from('messages')
                    .update({ status: 'read', read_at: new Date().toISOString() })
                    .eq('trip_id', tripId)
                    .neq('sender_id', user.id)
                    .neq('status', 'read');
            },

            subscribeToTrips: () => {
                const gen = teardownRealtimeChannels();

                const tripsChannel = supabase
                    .channel(`trips-sync-${gen}`)
                    .on(
                        'postgres_changes',
                        { event: '*', schema: 'public', table: 'trips' },
                        (payload: RealtimeTripPayload) => {
                            const state = get();
                            const role = state.userRole;
                            const userId = state.userId;

                            if (!userId) {
                                console.warn('[Realtime] No userId available in store yet.');
                                return;
                            }

                            const newTrip = payload.new;
                            const oldTrip = payload.old;
                            if (!newTrip && payload.eventType !== 'DELETE') return;

                            const nextStatus = typeof newTrip?.status === 'string' ? (newTrip.status as TripStatus) : null;
                            const dbVersion = typeof newTrip?.trip_version === 'number' ? newTrip.trip_version : 0;

                            if (
                                nextStatus
                                && payload.eventType === 'UPDATE'
                                && !shouldAcceptTripSyncUpdate(state.status, state.tripVersion, nextStatus, dbVersion)
                            ) {
                                console.log('[Realtime] Ignored stale update:', dbVersion, '<', state.tripVersion);
                                return;
                            }

                            // Ignore late terminal events when IDLE, but keep completed/cancelled trips visible for receipts/ratings.
                            if (newTrip && nextStatus && isTerminalTripStatus(nextStatus)) {
                                if (state.status === 'IDLE' || !state.tripDetails) {
                                    return;
                                }
                                if (state.tripDetails.id === newTrip.id) {
                                    set({
                                        status: nextStatus,
                                        tripDetails: get().mapTripToDetails(newTrip),
                                        tripVersion: Math.max(state.tripVersion, dbVersion),
                                        cancellationReason: typeof newTrip.cancellation_reason === 'string' ? newTrip.cancellation_reason : null
                                    });
                                }
                                return;
                            }

                            // DRIVER LOGIC: See trips assigned to them
                            if (role === 'DRIVER' && newTrip && nextStatus) {
                                if (newTrip.driver_id === userId) {
                                    set({
                                        status: nextStatus,
                                        tripDetails: get().mapTripToDetails(newTrip),
                                        tripVersion: Math.max(state.tripVersion, dbVersion)
                                    });
                                } else if (oldTrip && !newTrip?.driver_id && get().tripDetails?.id === oldTrip.id && nextStatus !== 'REQUESTING') {
                                    set({ status: 'IDLE', tripDetails: null, tripVersion: 0 });
                                }
                            }
                            // PASSENGER LOGIC: Only see updates for THEIR trip
                            else if (role === 'PASSENGER' && newTrip && nextStatus) {
                                const currentTripId = state.tripDetails?.id;

                                if (newTrip.id === currentTripId || newTrip.passenger_id === userId) {
                                    set({
                                        status: nextStatus,
                                        tripDetails: get().mapTripToDetails(newTrip),
                                        tripVersion: Math.max(state.tripVersion, dbVersion)
                                    });
                                }
                            }
                        }
                    )
                    .subscribe((channelStatus: string) => {
                        if (activeTripsChannel !== tripsChannel) return;
                        if (channelStatus === 'SUBSCRIBED') {
                            set({ tripsConnectionIssue: false });
                        } else if (channelStatus === 'CHANNEL_ERROR' || channelStatus === 'TIMED_OUT' || channelStatus === 'CLOSED') {
                            const state = get();
                            const needsLiveSync = state.userRole === 'DRIVER' || state.status !== 'IDLE';
                            if (needsLiveSync) {
                                set({ tripsConnectionIssue: true });
                            }
                        }
                    });

                activeTripsChannel = tripsChannel;

                const messagesChannel = supabase
                    .channel(`messages-sync-${gen}`)
                    .on(
                        'postgres_changes',
                        { event: '*', schema: 'public', table: 'messages' }, // Listen to all events (INSERT/UPDATE)
                        async (payload: RealtimeMessagePayload) => {
                            const currentTrip = get().tripDetails;
                            const msg = payload.new;
                            if (!currentTrip || !msg || msg.trip_id !== currentTrip.id) return;

                            const { data: { user } } = await supabase.auth.getUser();
                            if (!user) return;

                            if (payload.eventType === 'INSERT') {
                                if (msg.sender_id !== user.id && msg.status === 'sent') {
                                    supabase.from('messages')
                                        .update({ status: 'delivered', delivered_at: new Date().toISOString() })
                                        .eq('id', msg.id)
                                        .then();
                                }

                                set((state) => {
                                    const exists = state.messages.some(m => m.id === msg.id);
                                    if (exists) return state;
                                    const pendingIndex = state.messages.findIndex(m =>
                                        m.status === 'sending' &&
                                        m.sender_id === msg.sender_id &&
                                        m.content === msg.content
                                    );
                                    if (pendingIndex >= 0) {
                                        const messages = [...state.messages];
                                        messages[pendingIndex] = msg;
                                        return { messages };
                                    }
                                    return { messages: [...state.messages, msg] };
                                });
                            } else if (payload.eventType === 'UPDATE') {
                                set((state) => ({
                                    messages: state.messages.map(m => m.id === msg.id ? msg : m)
                                }));
                            }
                        }
                    )
                    .subscribe();

                activeMessagesChannel = messagesChannel;

                // Initial fetch of messages if there is a trip
                const currentTrip = get().tripDetails;
                if (currentTrip) {
                    supabase
                        .from('messages')
                        .select('*')
                        .eq('trip_id', currentTrip.id)
                        .order('created_at', { ascending: true })
                        .then(({ data }: { data: Message[] | null }) => {
                            if (data) set({ messages: data });
                        });
                }
            },

            mapTripToDetails: (trip: Record<string, unknown>): TripDetails => {
                // Defensive parsing for price to avoid NaN
                const parsedPrice = parseTripMoney(trip.price);
                const cleanPrice = Number.isFinite(parsedPrice) ? parsedPrice : 0;

                // Defensive coordinates parsing
                const parseCoord = (val: unknown) => {
                    const parsed = parseFloat(String(val ?? ''));
                    return Number.isNaN(parsed) ? undefined : parsed;
                };

                return {
                    id: String(trip.id ?? ''),
                    serviceId: typeof trip.service_type === 'string' ? trip.service_type : 'drive',
                    origin: typeof trip.origin_address === 'string' ? trip.origin_address : '',
                    destination: typeof trip.destination_address === 'string' ? trip.destination_address : '',
                    price: cleanPrice,
                    distance: `${trip.distance_km || 0} km`,
                    duration: `${trip.duration_min || 0} min`,
                    passengerId: typeof trip.passenger_id === 'string' ? trip.passenger_id : undefined,
                    driverId: typeof trip.driver_id === 'string' ? trip.driver_id : undefined,
                    offeredDriverId: typeof trip.offered_driver_id === 'string' ? trip.offered_driver_id : null,
                    offerExpiresAt: typeof trip.offer_expires_at === 'string' ? trip.offer_expires_at : null,
                    rejectedDriverIds: normalizeUuidList(trip.rejected_driver_ids),
                    originLat: parseCoord(trip.origin_lat),
                    originLng: parseCoord(trip.origin_lng),
                    destLat: parseCoord(trip.dest_lat),
                    destLng: parseCoord(trip.dest_lng),
                    waitingTimeMin: typeof trip.waiting_time_minutes === 'number' ? trip.waiting_time_minutes : undefined,
                    waitingTimeCost: typeof trip.waiting_time_cost === 'number' ? trip.waiting_time_cost : undefined,
                    stops: Array.isArray(trip.stops) ? trip.stops : undefined,
                    securityPin: EliftIntelligence.deriveTripSecurityPin(String(trip.id ?? ''), trip.security_pin),
                    isCriticalZone: typeof trip.is_critical_zone === 'boolean' ? trip.is_critical_zone : undefined,
                    basePrice: typeof trip.base_price === 'number' ? trip.base_price : undefined,
                    routeAdjustmentCost: typeof trip.route_adjustment_cost === 'number' ? trip.route_adjustment_cost : undefined,
                    paymentMethod: trip.payment_method === 'WALLET' ? 'WALLET' : 'CASH',
                    promoCodeId: typeof trip.promo_code_id === 'string' ? trip.promo_code_id : null,
                    tipAmount: typeof trip.tip_amount === 'number' ? trip.tip_amount : undefined,
                    completedAt: typeof trip.completed_at === 'string'
                        ? trip.completed_at
                        : (typeof trip.updated_at === 'string' ? trip.updated_at : null),
                    guestName: typeof trip.guest_name === 'string' && trip.guest_name.trim() ? trip.guest_name.trim() : undefined,
                    guestPhone: typeof trip.guest_phone === 'string' && trip.guest_phone.trim() ? trip.guest_phone.trim() : undefined,
                    notes: typeof trip.pickup_notes === 'string' && trip.pickup_notes.trim() ? trip.pickup_notes.trim() : undefined,
                };
            },

            addTip: async (tripId: string, amount: number) => {
                const trip = get().tripDetails;
                if (!trip || !trip.driverId) return;

                // 1. Update trip with tip amount
                const { error: tripError } = await supabase
                    .from('trips')
                    .update({ tip_amount: amount })
                    .eq('id', tripId);

                if (tripError) {
                    console.error('Error adding tip to trip:', tripError);
                    return;
                }

                // The client may record the trip tip request, but must not write to the
                // financial ledger. Settlement needs a trusted server-side payment flow.
            },

            clearSessionState: async () => {
                teardownRealtimeChannels();
                get().resetTrip();
                set({ userRole: undefined, userId: undefined });
                if (typeof window !== 'undefined') {
                    try {
                        window.localStorage.removeItem('trip-storage');
                    } catch {
                        // Ignore storage errors in restricted webviews
                    }
                }
            },

            logout: async () => {
                await get().clearSessionState();
            }
        }),
        {
            name: 'trip-storage',
            storage: createJSONStorage(() => localStorage),
            partialize: (state) => ({
                status: state.status,
                tripDetails: state.tripDetails,
                userRole: state.userRole,
                userId: state.userId,
                tripVersion: state.tripVersion,
                activePromo: state.activePromo,
                offlineQueue: state.offlineQueue
            }),
        }
    )
);

// Global Listener for Online Status to Trigger Sync
if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
        const store = useTripStore.getState();
        void store.syncOfflineQueue();
        store.subscribeToTrips();
        void store.reconcileActiveTrip();
    });
}
