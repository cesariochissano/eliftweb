import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { supabase } from '../lib/supabase';
import { EliftIntelligence } from '../lib/elift-intelligence';
import { TripService } from '../services/trip.service';
import { isTerminalTripStatus } from '../services/trip-realtime';
import { parseTripDistance, parseTripDuration, validateTripRequest } from '../services/trip-request.validation';
import { createOrRecoverActiveTrip } from '../services/trip-request.resilience';
import { GeoService } from '../services/geo.service';
import type { TripStatus, TripDetails, Message, PromoCode, SavedPlace } from '../types/trip';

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
    isActionLoading: boolean;
    isSimulatingArrival: boolean;
    isWaitingActive: boolean; // Bloco 7.4
    waitingStartTime: number | null; // Bloco 7.4
    stopArrivalTime: number | null; // Bloco 7.5
    offlineQueue: Array<{ action: string; payload: any; id: string }>; // New: Offline Queue

    // Actions
    setUserRole: (role: 'PASSENGER' | 'DRIVER' | 'FLEET') => Promise<void>;
    requestTrip: (details: Omit<TripDetails, 'id'>) => Promise<void>;
    acceptTrip: (tripId: string) => Promise<void>;
    arriveAtPickup: (tripId: string) => Promise<void>;
    startTrip: (tripId: string) => Promise<void>;
    completeTrip: (tripId: string) => Promise<void>;
    cancelTrip: (tripId: string, reason: string) => Promise<boolean>;
    syncOfflineQueue: () => Promise<void>; // New: Sync Action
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
    logEvent: (tripId: string, eventType: string, payload?: any) => Promise<void>;

    // Saved Places Actions
    fetchSavedPlaces: () => Promise<void>;
    savePlace: (place: Omit<SavedPlace, 'id'>) => Promise<void>;
    deleteSavedPlace: (id: string) => Promise<void>;

    // Feedback
    submitDriverRating: (tripId: string, rating: number, comment?: string) => Promise<void>;

    // Realtime
    subscribeToTrips: () => void;
    mapTripToDetails: (trip: any) => TripDetails;

    // Auth
    logout: () => Promise<void>;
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

            fetchSavedPlaces: async () => {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) return;
                const { data } = await supabase.from('saved_places').select('*').eq('user_id', user.id);
                if (data) set({ savedPlaces: data });
            },

            savePlace: async (place) => {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) return;

                // Upsert logic based on name+user_id? Or just insert?
                // For simplicity, if type is 'home' or 'work', we update existing.
                if (place.type === 'home' || place.type === 'work') {
                    // Delete existing of same type to avoid duplicates (simplest logic)
                    await supabase.from('saved_places').delete().eq('user_id', user.id).eq('type', place.type);
                }

                const { data, error } = await supabase.from('saved_places').insert({ ...place, user_id: user.id }).select().single();
                if (error) {
                    console.error('Error saving place:', error);
                    return;
                }

                // Update local state
                set(state => ({ savedPlaces: [...state.savedPlaces.filter(p => p.address !== place.address), data] }));
                // Re-fetch to be safe/clean
                get().fetchSavedPlaces();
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
                    return;
                }

                set((state) => ({
                    savedPlaces: state.savedPlaces.filter((place) => place.id !== id)
                }));
            },

            submitDriverRating: async (tripId, rating, comment) => {
                const clampedRating = Math.max(1, Math.min(5, Math.round(rating)));
                const trip = get().tripDetails;
                await get().logEvent(tripId, 'PASSENGER_RATING', {
                    rating: clampedRating,
                    comment: comment?.trim() || null,
                    driver_id: trip?.driverId || null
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
                } catch (e) {
                    console.warn('[Audit Log] Failed to save event (table likely missing):', eventType);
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

                    // Prepare payload for Service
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
                        trip_version: 1,
                    };

                    // Reconcile active rows before creation and after ambiguous insert errors.
                    // The database partial unique index is the cross-session duplicate guard.
                    const { trip: data, recovered } = await createOrRecoverActiveTrip(
                        () => TripService.getActiveTrip(user.id, 'PASSENGER'),
                        () => TripService.createTrip(tripPayload)
                    );

                    if (data) {
                        set({
                            status: data.status,
                            tripDetails: get().mapTripToDetails(data),
                            tripVersion: data.trip_version || 1,
                            activePromo: null
                        });
                        get().subscribeToTrips();
                        if (recovered) return;

                        get().logEvent(data.id, 'REQUESTED', {
                            serviceId: details.serviceId,
                            paymentMethod: details.paymentMethod || 'CASH'
                        });

                    }

                } catch (err: any) {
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
                } catch (error) {
                    console.error('Arrive Error:', error);
                    throw error;
                } finally {
                    set({ isActionLoading: false });
                }
            },

            startTrip: async (tripId) => {
                if (get().isActionLoading) return;
                set({ isActionLoading: true });
                try {
                    const { data: { user } } = await supabase.auth.getUser();
                    if (!user) throw new Error('User not authenticated');
                    const newVersion = (get().tripVersion || 0) + 1;
                    const updatedTrip = await TripService.startTrip(tripId, user.id, newVersion);

                    set({ status: updatedTrip.status, tripDetails: get().mapTripToDetails(updatedTrip), tripVersion: updatedTrip.trip_version || newVersion, isWaitingActive: false, waitingStartTime: null, stopArrivalTime: null });
                    get().logEvent(tripId, 'STARTED');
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
                        const queueItem = { action: 'completeTrip', payload: { tripId, version: newVersion, driverId: trip.driverId }, id: crypto.randomUUID() };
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
                        const queueItem = { action: 'cancelTrip', payload: { tripId, reason, version: newVersion }, id: crypto.randomUUID() };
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
                if (queue.length === 0 || !navigator.onLine) return;

                set({ isSyncing: true });
                const failedItems: typeof queue = [];

                for (const item of queue) {
                    try {
                        console.log('[Sync] Processing:', item.action);
                        if (item.action === 'completeTrip') {
                            await TripService.completeTrip(item.payload.tripId, item.payload.version, item.payload.driverId);
                            // Transaction logic logic would need to be here or Service-side
                            // For MVP, assuming Service handles critical data or we duplicate transaction here?
                            // Ideally Service should handle "Complete Trip + Transaction" atomically.
                            // Leaving as is for now: The offline queue mainly ensures the STATUS update reaches server.
                        } else if (item.action === 'cancelTrip') {
                            await TripService.cancelTrip(item.payload.tripId, item.payload.reason, item.payload.version);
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
                cancellationReason: null,
                messages: [],
                activePromo: null,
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
                // Remove existing subscriptions if any
                supabase.channel('trips-channel').unsubscribe();

                supabase
                    .channel('trips-channel')
                    .on(
                        'postgres_changes',
                        { event: '*', schema: 'public', table: 'trips' },
                        (payload: any) => {
                            const state = get();
                            const role = state.userRole;
                            const userId = state.userId;

                            if (!userId) {
                                console.warn('[Realtime] No userId available in store yet.');
                                return;
                            }

                            const newTrip = payload.new;
                            const oldTrip = payload.old;
                            const dbVersion = newTrip?.trip_version || 0;

                            // Deep Sync: Versioning logic
                            if (dbVersion < state.tripVersion && payload.eventType === 'UPDATE') {
                                console.log('[Realtime] Ignored stale update:', dbVersion, '<', state.tripVersion);
                                return;
                            }

                            console.log(`[Realtime Trip Update] Role: ${role}, Event: ${payload.eventType}, New Status: ${newTrip?.status}`);

                            if (!newTrip && payload.eventType !== 'DELETE') return;

                            // Ignore late terminal events when IDLE, but keep completed/cancelled passenger trips
                            // visible briefly so TripActiveView can show the receipt, rating, or cancellation notice.
                            if (newTrip && isTerminalTripStatus(newTrip.status)) {
                                if (state.status === 'IDLE' || !state.tripDetails) {
                                    return;
                                }
                                if (state.tripDetails.id === newTrip.id) {
                                    if (role === 'PASSENGER') {
                                        set({
                                            status: newTrip.status,
                                            tripDetails: get().mapTripToDetails(newTrip),
                                            tripVersion: dbVersion,
                                            cancellationReason: newTrip.cancellation_reason || null
                                        });
                                    } else {
                                        get().resetTrip();
                                    }
                                }
                                return;
                            }

                            // DRIVER LOGIC: See new 'REQUESTING' trips or trips assigned to them
                            if (role === 'DRIVER' && newTrip) {
                                // If it's a trip assigned to THIS driver
                                if (newTrip.driver_id === userId) {
                                    set({ status: newTrip.status, tripDetails: get().mapTripToDetails(newTrip), tripVersion: dbVersion });
                                }
                                // If a trip was accepted by someone else, and we were looking at it
                                else if (oldTrip && !newTrip?.driver_id && get().tripDetails?.id === oldTrip.id && newTrip?.status !== 'REQUESTING') {
                                    set({ status: 'IDLE', tripDetails: null, tripVersion: 0 });
                                }
                            }
                            // PASSENGER LOGIC: Only see updates for THEIR trip
                            else if (role === 'PASSENGER' && newTrip) {
                                const currentTripId = state.tripDetails?.id;

                                if (newTrip.id === currentTripId || newTrip.passenger_id === userId) {
                                    console.log(`[Realtime Sync V2.1] Updating to ${newTrip.status} (v${dbVersion})`);
                                    set({ status: newTrip.status, tripDetails: get().mapTripToDetails(newTrip), tripVersion: dbVersion });
                                }
                            }
                        }
                    )
                    .subscribe();

                supabase.channel('messages-channel').unsubscribe();
                supabase
                    .channel('messages-channel')
                    .on(
                        'postgres_changes',
                        { event: '*', schema: 'public', table: 'messages' }, // Listen to all events (INSERT/UPDATE)
                        async (payload: any) => {
                            const currentTrip = get().tripDetails;
                            if (!currentTrip || !payload.new || payload.new.trip_id !== currentTrip.id) return;

                            const { data: { user } } = await supabase.auth.getUser();
                            if (!user) return;

                            if (payload.eventType === 'INSERT') {
                                // 1. If I am the receiver, mark as DELIVERED in the database
                                if (payload.new.sender_id !== user.id && payload.new.status === 'sent') {
                                    supabase.from('messages')
                                        .update({ status: 'delivered', delivered_at: new Date().toISOString() })
                                        .eq('id', payload.new.id)
                                        .then(); // Fire and forget
                                }

                                // 2. Avoid double-adding if it was the local user (handled by optimistic)
                                set((state) => {
                                    const exists = state.messages.some(m => m.id === payload.new.id);
                                    if (exists) return state;
                                    const pendingIndex = state.messages.findIndex(m =>
                                        m.status === 'sending' &&
                                        m.sender_id === payload.new.sender_id &&
                                        m.content === payload.new.content
                                    );
                                    if (pendingIndex >= 0) {
                                        const messages = [...state.messages];
                                        messages[pendingIndex] = payload.new;
                                        return { messages };
                                    }
                                    return { messages: [...state.messages, payload.new] };
                                });
                            } else if (payload.eventType === 'UPDATE') {
                                // Handle 'delivered' and 'read' updates
                                set((state) => ({
                                    messages: state.messages.map(m => m.id === payload.new.id ? payload.new : m)
                                }));
                            }
                        }
                    )
                    .subscribe();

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

            mapTripToDetails: (trip: Record<string, any>): TripDetails => {
                // Defensive parsing for price to avoid NaN
                const rawPrice = trip.price?.toString() || '0';
                const cleanPrice = parseFloat(rawPrice.replace(/[^0-9.]/g, '')) || 0;

                // Defensive coordinates parsing
                const parseCoord = (val: any) => {
                    const parsed = parseFloat(val);
                    return isNaN(parsed) ? undefined : parsed;
                };

                return {
                    id: trip.id,
                    serviceId: trip.service_type || 'drive',
                    origin: trip.origin_address,
                    destination: trip.destination_address,
                    price: cleanPrice,
                    distance: `${trip.distance_km || 0} km`,
                    duration: `${trip.duration_min || 0} min`,
                    passengerId: trip.passenger_id,
                    driverId: trip.driver_id,
                    originLat: parseCoord(trip.origin_lat),
                    originLng: parseCoord(trip.origin_lng),
                    destLat: parseCoord(trip.dest_lat),
                    destLng: parseCoord(trip.dest_lng),
                    waitingTimeMin: trip.waiting_time_minutes,
                    waitingTimeCost: trip.waiting_time_cost,
                    stops: trip.stops,
                    securityPin: undefined, // Column missing in DB for now
                    isCriticalZone: trip.is_critical_zone,
                    basePrice: trip.base_price,
                    routeAdjustmentCost: trip.route_adjustment_cost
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

            logout: async () => {
                await supabase.auth.signOut();
                get().resetTrip();
                set({ userRole: undefined, userId: undefined });
                localStorage.removeItem('trip-storage');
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
                offlineQueue: state.offlineQueue
            }),
        }
    )
);

// Global Listener for Online Status to Trigger Sync
if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
        useTripStore.getState().syncOfflineQueue();
    });
}
