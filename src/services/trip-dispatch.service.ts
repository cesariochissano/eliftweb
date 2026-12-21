import { supabase } from '../lib/supabase';
import {
    DISPATCH_RADIUS_WAVES_KM,
    DRIVER_HEARTBEAT_TTL_MS,
    LONG_WAIT_WARNING_MS,
    OFFER_DURATION_MS,
    buildNextOfferState,
    findAlternativeNearbyService,
    formatSupabaseError,
    isDriverHeartbeatFresh,
    isOfferSchemaUnsupportedError,
    normalizeDispatchService,
    normalizeUuidList,
    rankAvailableDrivers,
    resolveSearchRadiusKm,
    shouldShowOfferToDriver,
    type DispatchAlternativeOption,
    type DispatchDriverCandidate,
    type DispatchServiceKey,
    type NextOfferResolution,
    type RankDriversOptions,
    type RankedDispatchCandidate,
} from './trip-dispatch-core';

export {
    DISPATCH_RADIUS_WAVES_KM,
    DRIVER_HEARTBEAT_TTL_MS,
    LONG_WAIT_WARNING_MS,
    OFFER_DURATION_MS,
    buildNextOfferState,
    findAlternativeNearbyService,
    formatSupabaseError,
    isDriverHeartbeatFresh,
    isOfferSchemaUnsupportedError,
    normalizeDispatchService,
    normalizeUuidList,
    rankAvailableDrivers,
    resolveSearchRadiusKm,
    shouldShowOfferToDriver,
};
export type {
    DispatchAlternativeOption,
    DispatchDriverCandidate,
    DispatchServiceKey,
    NextOfferResolution,
    RankDriversOptions,
    RankedDispatchCandidate,
};

export interface DispatchOfferOutcome {
    supported: boolean;
    offeredDriverId: string | null;
    offerExpiresAt: string | null;
    rejectedDriverIds: string[];
    exhausted: boolean;
    radiusKm?: number;
    alternative?: DispatchAlternativeOption | null;
}

interface OnlineDriverDbRow {
    id: string;
    lat: number | null;
    lng: number | null;
    last_seen?: string | null;
    service_type?: string | null;
    rating?: number | null;
}

interface BusyTripDbRow {
    driver_id: string | null;
}

function isMissingOptionalColumnError(error: unknown, columnName: string): boolean {
    if (!error || typeof error !== 'object') return false;
    const record = error as { code?: unknown; message?: unknown; details?: unknown };
    const code = typeof record.code === 'string' ? record.code : '';
    const text = `${typeof record.message === 'string' ? record.message : ''} ${typeof record.details === 'string' ? record.details : ''}`.toLowerCase();
    return (code === '42703' || code === 'PGRST204') && text.includes(columnName.toLowerCase());
}

export const TripDispatchService = {
    async fetchOnlineDriverRows(): Promise<{ data: OnlineDriverDbRow[]; error: unknown }> {
        const primary = await supabase
            .from('drivers')
            .select('id, lat, lng, last_seen, service_type')
            .eq('is_online', true);

        if (!primary.error && primary.data) {
            return { data: primary.data as OnlineDriverDbRow[], error: null };
        }

        if (isMissingOptionalColumnError(primary.error, 'service_type')) {
            const withoutService = await supabase
                .from('drivers')
                .select('id, lat, lng, last_seen')
                .eq('is_online', true);
            if (!withoutService.error && withoutService.data) {
                return { data: withoutService.data as OnlineDriverDbRow[], error: null };
            }
            if (isMissingOptionalColumnError(withoutService.error, 'last_seen')) {
                const minimal = await supabase
                    .from('drivers')
                    .select('id, lat, lng')
                    .eq('is_online', true);
                return {
                    data: (minimal.data as OnlineDriverDbRow[] | null) ?? [],
                    error: minimal.error,
                };
            }
            return { data: [], error: withoutService.error };
        }

        if (isMissingOptionalColumnError(primary.error, 'last_seen')) {
            const minimal = await supabase
                .from('drivers')
                .select('id, lat, lng')
                .eq('is_online', true);
            return {
                data: (minimal.data as OnlineDriverDbRow[] | null) ?? [],
                error: minimal.error,
            };
        }

        return { data: [], error: primary.error };
    },

    async fetchOnlineCandidatesSnapshot(): Promise<{
        candidates: DispatchDriverCandidate[];
        busyDriverIds: string[];
    }> {
        const [driversResult, { data: busyRows }] = await Promise.all([
            TripDispatchService.fetchOnlineDriverRows(),
            supabase
                .from('trips')
                .select('driver_id')
                .in('status', ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS'])
                .not('driver_id', 'is', null),
        ]);

        if (driversResult.error) {
            console.warn('Failed to fetch online drivers for dispatch:', formatSupabaseError(driversResult.error, 'Drivers unavailable'));
            return { candidates: [], busyDriverIds: [] };
        }

        const busyDriverIds = (busyRows as BusyTripDbRow[] | null ?? [])
            .map((row) => row.driver_id)
            .filter((id): id is string => typeof id === 'string' && id.length > 0);

        const nowMs = Date.now();
        const validOnlineRows = driversResult.data.filter(
            (row): row is OnlineDriverDbRow & { lat: number; lng: number } => {
                if (typeof row.id !== 'string' || typeof row.lat !== 'number' || typeof row.lng !== 'number') {
                    return false;
                }
                if ('last_seen' in row) {
                    return isDriverHeartbeatFresh(row.last_seen, nowMs, DRIVER_HEARTBEAT_TTL_MS);
                }
                return true;
            }
        );

        const ratingsMap = new globalThis.Map<string, number>();
        if (validOnlineRows.length > 0) {
            const { data: profileRatings } = await supabase
                .from('profiles')
                .select('id, rating')
                .in('id', validOnlineRows.map((row) => row.id));
            if (Array.isArray(profileRatings)) {
                profileRatings.forEach((p: { id?: string; rating?: number | null }) => {
                    if (typeof p.id === 'string' && typeof p.rating === 'number' && Number.isFinite(p.rating)) {
                        ratingsMap.set(p.id, p.rating);
                    }
                });
            }
        }

        const candidates: DispatchDriverCandidate[] = validOnlineRows.map((row) => ({
            id: row.id,
            lat: row.lat,
            lng: row.lng,
            lastSeen: row.last_seen ?? null,
            serviceType: row.service_type ?? null,
            rating: ratingsMap.get(row.id) ?? null,
        }));

        return { candidates, busyDriverIds };
    },

    async fetchEligibleDrivers(
        pickupLat: number,
        pickupLng: number,
        rejectedDriverIds: readonly string[] = [],
        preferredServiceType?: string | null,
        options?: RankDriversOptions
    ): Promise<RankedDispatchCandidate[]> {
        const { candidates, busyDriverIds } = await TripDispatchService.fetchOnlineCandidatesSnapshot();
        return rankAvailableDrivers(
            candidates,
            pickupLat,
            pickupLng,
            rejectedDriverIds,
            busyDriverIds,
            preferredServiceType,
            options
        );
    },

    async isDriverCurrentlyFreshOnline(driverId: string): Promise<boolean> {
        const { data, error } = await supabase
            .from('drivers')
            .select('id, is_online, last_seen')
            .eq('id', driverId)
            .maybeSingle();

        if (error) {
            if (isMissingOptionalColumnError(error, 'last_seen')) return true;
            return false;
        }
        if (!data || !data.is_online) return false;
        return isDriverHeartbeatFresh(data.last_seen, Date.now(), DRIVER_HEARTBEAT_TTL_MS);
    },

    async assignInitialOffer(
        tripId: string,
        pickupLat: number,
        pickupLng: number,
        preferredServiceType?: string | null,
        options?: {
            tripCreatedAt?: string | null;
            rejectedDriverIds?: readonly string[];
        }
    ): Promise<DispatchOfferOutcome> {
        const createdMs = options?.tripCreatedAt ? Date.parse(options.tripCreatedAt) : NaN;
        const elapsedMs = Number.isFinite(createdMs) ? Math.max(0, Date.now() - createdMs) : 0;
        const radiusKm = resolveSearchRadiusKm(preferredServiceType, elapsedMs);
        const existingRejected = normalizeUuidList(options?.rejectedDriverIds ?? []);

        const { candidates, busyDriverIds } = await TripDispatchService.fetchOnlineCandidatesSnapshot();
        const ranked = rankAvailableDrivers(
            candidates,
            pickupLat,
            pickupLng,
            existingRejected,
            busyDriverIds,
            preferredServiceType,
            {
                maxRadiusKm: radiusKm,
                strictServiceMatch: true,
            }
        );

        if (ranked.length === 0) {
            const alternative = findAlternativeNearbyService({
                candidates,
                pickupLat,
                pickupLng,
                currentServiceType: preferredServiceType,
                maxRadiusKm: radiusKm,
                rejectedDriverIds: existingRejected,
                busyDriverIds,
            });
            return {
                supported: true,
                offeredDriverId: null,
                offerExpiresAt: null,
                rejectedDriverIds: existingRejected,
                exhausted: true,
                radiusKm,
                alternative,
            };
        }

        const nextDriverId = ranked[0].id;
        const offerExpiresAt = new Date(Date.now() + OFFER_DURATION_MS).toISOString();

        const { data: updatedRow, error } = await supabase
            .from('trips')
            .update({
                offered_driver_id: nextDriverId,
                offer_expires_at: offerExpiresAt,
                rejected_driver_ids: existingRejected,
                updated_at: new Date().toISOString(),
            })
            .eq('id', tripId)
            .eq('status', 'REQUESTING')
            .is('driver_id', null)
            .is('offered_driver_id', null)
            .select('id, offered_driver_id, offer_expires_at, rejected_driver_ids')
            .maybeSingle();

        if (error) {
            if (isOfferSchemaUnsupportedError(error)) {
                return {
                    supported: false,
                    offeredDriverId: null,
                    offerExpiresAt: null,
                    rejectedDriverIds: [],
                    exhausted: false,
                    radiusKm,
                    alternative: null,
                };
            }
            console.warn('Initial sequential offer update skipped:', formatSupabaseError(error, 'Unknown offer error'));
            return {
                supported: true,
                offeredDriverId: null,
                offerExpiresAt: null,
                rejectedDriverIds: existingRejected,
                exhausted: false,
                radiusKm,
                alternative: null,
            };
        }

        if (!updatedRow) {
            return {
                supported: true,
                offeredDriverId: null,
                offerExpiresAt: null,
                rejectedDriverIds: existingRejected,
                exhausted: false,
                radiusKm,
                alternative: null,
            };
        }

        return {
            supported: true,
            offeredDriverId: updatedRow.offered_driver_id ?? nextDriverId,
            offerExpiresAt: updatedRow.offer_expires_at ?? offerExpiresAt,
            rejectedDriverIds: normalizeUuidList(updatedRow.rejected_driver_ids),
            exhausted: false,
            radiusKm,
            alternative: null,
        };
    },

    async advanceTripOffer(params: {
        tripId: string;
        rejectingDriverId?: string | null;
        pickupLat: number;
        pickupLng: number;
        existingRejectedIds?: readonly string[];
        preferredServiceType?: string | null;
        tripCreatedAt?: string | null;
    }): Promise<DispatchOfferOutcome> {
        const { data: currentTrip, error: fetchError } = await supabase
            .from('trips')
            .select('id, status, driver_id, offered_driver_id, rejected_driver_ids, service_type, created_at')
            .eq('id', params.tripId)
            .maybeSingle();

        if (fetchError) {
            if (isOfferSchemaUnsupportedError(fetchError)) {
                return {
                    supported: false,
                    offeredDriverId: null,
                    offerExpiresAt: null,
                    rejectedDriverIds: [],
                    exhausted: false,
                };
            }
            throw new Error(formatSupabaseError(fetchError, 'Erro ao consultar despacho da viagem.'));
        }

        if (!currentTrip || currentTrip.status !== 'REQUESTING' || currentTrip.driver_id) {
            return {
                supported: true,
                offeredDriverId: null,
                offerExpiresAt: null,
                rejectedDriverIds: [],
                exhausted: false,
            };
        }

        const dbRejected = normalizeUuidList(currentTrip.rejected_driver_ids);
        const mergedRejected = normalizeUuidList([...(params.existingRejectedIds ?? []), ...dbRejected]);
        const expectedOfferedId = params.rejectingDriverId ?? currentTrip.offered_driver_id ?? null;
        const preferredService = params.preferredServiceType ?? (typeof currentTrip.service_type === 'string' ? currentTrip.service_type : null);
        const createdRef = params.tripCreatedAt ?? (typeof currentTrip.created_at === 'string' ? currentTrip.created_at : null);
        const createdMs = createdRef ? Date.parse(createdRef) : NaN;
        const elapsedMs = Number.isFinite(createdMs) ? Math.max(0, Date.now() - createdMs) : 0;
        const radiusKm = resolveSearchRadiusKm(preferredService, elapsedMs);

        const { candidates, busyDriverIds } = await TripDispatchService.fetchOnlineCandidatesSnapshot();

        const nextState = buildNextOfferState({
            candidates,
            pickupLat: params.pickupLat,
            pickupLng: params.pickupLng,
            rejectingDriverId: expectedOfferedId,
            existingRejectedIds: mergedRejected,
            busyDriverIds,
            preferredServiceType: preferredService,
            maxRadiusKm: radiusKm,
            strictServiceMatch: true,
        });

        const alternative = nextState.exhausted
            ? findAlternativeNearbyService({
                candidates,
                pickupLat: params.pickupLat,
                pickupLng: params.pickupLng,
                currentServiceType: preferredService,
                maxRadiusKm: radiusKm,
                rejectedDriverIds: nextState.updatedRejectedIds,
                busyDriverIds,
            })
            : null;

        let updateQuery = supabase
            .from('trips')
            .update({
                offered_driver_id: nextState.nextDriverId,
                offer_expires_at: nextState.offerExpiresAt,
                rejected_driver_ids: nextState.updatedRejectedIds,
                updated_at: new Date().toISOString(),
            })
            .eq('id', params.tripId)
            .eq('status', 'REQUESTING')
            .is('driver_id', null);

        if (expectedOfferedId) {
            updateQuery = updateQuery.eq('offered_driver_id', expectedOfferedId);
        } else {
            updateQuery = updateQuery.is('offered_driver_id', null);
        }

        const { data: updatedRow, error: updateError } = await updateQuery
            .select('id, offered_driver_id, offer_expires_at, rejected_driver_ids')
            .maybeSingle();

        if (updateError) {
            if (isOfferSchemaUnsupportedError(updateError)) {
                return {
                    supported: false,
                    offeredDriverId: null,
                    offerExpiresAt: null,
                    rejectedDriverIds: [],
                    exhausted: false,
                    radiusKm,
                    alternative,
                };
            }
            throw new Error(formatSupabaseError(updateError, 'Não foi possível passar o pedido ao motorista seguinte.'));
        }

        if (!updatedRow) {
            return {
                supported: true,
                offeredDriverId: typeof currentTrip.offered_driver_id === 'string' ? currentTrip.offered_driver_id : null,
                offerExpiresAt: null,
                rejectedDriverIds: mergedRejected,
                exhausted: false,
                radiusKm,
                alternative,
            };
        }

        return {
            supported: true,
            offeredDriverId: updatedRow.offered_driver_id ?? null,
            offerExpiresAt: updatedRow.offer_expires_at ?? null,
            rejectedDriverIds: normalizeUuidList(updatedRow.rejected_driver_ids),
            exhausted: nextState.exhausted,
            radiusKm,
            alternative,
        };
    },

    async retryDispatch(
        tripId: string,
        pickupLat: number,
        pickupLng: number,
        preferredServiceType?: string | null
    ): Promise<DispatchOfferOutcome> {
        const { error: resetError } = await supabase
            .from('trips')
            .update({
                offered_driver_id: null,
                offer_expires_at: null,
                rejected_driver_ids: [],
                updated_at: new Date().toISOString(),
            })
            .eq('id', tripId)
            .eq('status', 'REQUESTING')
            .is('driver_id', null);

        if (resetError && isOfferSchemaUnsupportedError(resetError)) {
            return {
                supported: false,
                offeredDriverId: null,
                offerExpiresAt: null,
                rejectedDriverIds: [],
                exhausted: false,
            };
        }

        return TripDispatchService.assignInitialOffer(tripId, pickupLat, pickupLng, preferredServiceType);
    },
};
