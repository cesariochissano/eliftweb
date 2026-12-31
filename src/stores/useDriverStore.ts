import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { supabase } from '../lib/supabase';
import { GeoService } from '../services/geo.service';
import { formatSupabaseError } from '../services/trip-dispatch-core';
import { computeDriverMetricsFromTrips, type DriverMetrics } from '../services/driver-metrics';
import { getApprovedBackSideMissingItems } from '../services/driver-onboarding-core';

export type { DriverMetrics };

export interface IncomingRequest {
    id: string;
    origin: string;
    destination: string;
    price: number;
    distance: string;
    duration: string;
    [key: string]: unknown;
}

export interface DriverVehicleInfo {
    make: string | null;
    model: string | null;
    plate: string | null;
    color: string | null;
    year: number | null;
    serviceType: string;
    source: 'assignment' | 'driver' | 'none';
}

export interface DriverAccountInfo {
    documentStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'INCOMPLETE';
    serviceType: string;
    fleetId: string | null;
    fleetName: string | null;
    fleetType: 'INDIVIDUAL' | 'CORPORATE' | null;
    fleetMembershipStatus?: 'ACTIVE' | 'PENDING' | 'SUSPENDED' | null;
    missingBackSides?: string[];
    isFounderPartner?: boolean;
    founderNumber?: number | null;
    vehicle: DriverVehicleInfo;
}

interface DriverState {
    isOnline: boolean;
    metrics: DriverMetrics;
    accountInfo: DriverAccountInfo;
    isLocationTracking: boolean;
    incomingRequests: IncomingRequest[];
    walletBalance: number | null;
    walletError: string | null;
    statusError: string | null;
    fleetType: 'INDIVIDUAL' | 'CORPORATE';

    setOnlineStatus: (status: boolean, coords?: { lat: number; lng: number } | null) => Promise<boolean>;
    sendHeartbeat: (coords?: { lat: number; lng: number } | null) => Promise<void>;
    updateLocation: (lat: number, lng: number) => Promise<void>;
    updateServiceType: (serviceType: string) => Promise<boolean>;
    fetchMetrics: () => Promise<void>;
    addRequest: (req: IncomingRequest) => void;
    ignoreRequest: (reqId: string) => void;
    fetchBalance: (userId: string) => Promise<void>;
    fetchFleetInfo: (userId: string) => Promise<void>;
    toggleOnline: (status: boolean, coords?: { lat: number; lng: number } | null) => Promise<boolean>;
}

const DEFAULT_ACCOUNT_INFO: DriverAccountInfo = {
    documentStatus: 'INCOMPLETE',
    serviceType: 'drive',
    fleetId: null,
    fleetName: null,
    fleetType: null,
    fleetMembershipStatus: null,
    vehicle: {
        make: null,
        model: null,
        plate: null,
        color: null,
        year: null,
        serviceType: 'drive',
        source: 'none',
    },
};

function isMissingColumnError(error: unknown): boolean {
    if (!error || typeof error !== 'object') return false;
    const record = error as { code?: unknown; message?: unknown };
    const code = typeof record.code === 'string' ? record.code : '';
    const msg = typeof record.message === 'string' ? record.message.toLowerCase() : '';
    return code === '42703' || code === 'PGRST204' || msg.includes('column');
}

export const useDriverStore = create<DriverState>()(
    persist(
        (set, get) => ({
            isOnline: false,
            isLocationTracking: false,
            incomingRequests: [],
            walletBalance: null,
            walletError: null,
            statusError: null,
            fleetType: 'INDIVIDUAL',
            accountInfo: DEFAULT_ACCOUNT_INFO,
            metrics: {
                tripsToday: 0,
                earningsToday: 0,
                weekEarnings: 0,
                totalTrips: 0,
                rating: null,
                acceptanceRate: null,
            },

            setOnlineStatus: async (status: boolean, coords?: { lat: number; lng: number } | null) => {
                set({ statusError: null });
                try {
                    const { data: { user } } = await supabase.auth.getUser();
                    if (!user) {
                        set({ statusError: 'Sessão expirada. Inicie sessão novamente.' });
                        return false;
                    }

                    if (status) {
                        const { data: docCheck, error: docCheckErr } = await supabase
                            .from('drivers')
                            .select('document_status, fleet_id, fleet_membership_status')
                            .eq('id', user.id)
                            .maybeSingle();
                        const resolvedDoc =
                            !docCheckErr && typeof docCheck?.document_status === 'string'
                                ? docCheck.document_status.toUpperCase()
                                : get().accountInfo.documentStatus;
                        if (resolvedDoc !== 'APPROVED') {
                            set({
                                isOnline: false,
                                isLocationTracking: false,
                                statusError:
                                    'A sua documentação precisa de aprovação da equipa eLift para ficar Online. Verifique em Documentos & Viatura.',
                            });
                            return false;
                        }
                        if (!docCheckErr && docCheck?.fleet_id) {
                            const membershipStatus =
                                typeof docCheck.fleet_membership_status === 'string'
                                    ? docCheck.fleet_membership_status.toUpperCase()
                                    : 'ACTIVE';
                            if (membershipStatus !== 'ACTIVE') {
                                set({
                                    isOnline: false,
                                    isLocationTracking: false,
                                    statusError:
                                        membershipStatus === 'SUSPENDED'
                                            ? 'O seu vínculo com a frota está suspenso. Contacte o gestor da sua frota.'
                                            : 'Aguarde a aprovação do gestor da sua frota para ficar Online.',
                                });
                                return false;
                            }
                            const { data: fleetRow } = await supabase
                                .from('fleets')
                                .select('status')
                                .eq('id', docCheck.fleet_id)
                                .maybeSingle();
                            if (fleetRow?.status && String(fleetRow.status).toUpperCase() !== 'ACTIVE') {
                                set({
                                    isOnline: false,
                                    isLocationTracking: false,
                                    statusError:
                                        'A frota associada está temporariamente suspensa. Contacte o gestor ou o suporte eLift.',
                                });
                                return false;
                            }
                        }
                    }

                    const nowIso = new Date().toISOString();
                    const updatePayload: Record<string, unknown> = {
                        is_online: status,
                        last_seen: nowIso,
                    };

                    if (coords && GeoService.isValidCoordinates(coords.lat, coords.lng)) {
                        updatePayload.lat = coords.lat;
                        updatePayload.lng = coords.lng;
                    }

                    // Prefer UPDATE over UPSERT so Postgres does not fire BEFORE INSERT on existing rows
                    let updateRes = await supabase
                        .from('drivers')
                        .update(updatePayload)
                        .eq('id', user.id)
                        .select('id, is_online')
                        .maybeSingle();

                    if (updateRes.error && isMissingColumnError(updateRes.error)) {
                        const minimalUpdate: Record<string, unknown> = {
                            is_online: status,
                            ...(coords && GeoService.isValidCoordinates(coords.lat, coords.lng)
                                ? { lat: coords.lat, lng: coords.lng }
                                : {}),
                        };
                        updateRes = await supabase
                            .from('drivers')
                            .update(minimalUpdate)
                            .eq('id', user.id)
                            .select('id, is_online')
                            .maybeSingle();
                    }

                    if (updateRes.error) {
                        throw updateRes.error;
                    }

                    let resolvedOnline = status;
                    if (!updateRes.data) {
                        const insertPayload: Record<string, unknown> = { id: user.id, ...updatePayload };
                        const insertRes = await supabase
                            .from('drivers')
                            .insert(insertPayload)
                            .select('id, is_online')
                            .maybeSingle();
                        if (insertRes.error) throw insertRes.error;
                        resolvedOnline = Boolean(insertRes.data?.is_online);
                    } else if (typeof updateRes.data.is_online === 'boolean') {
                        resolvedOnline = updateRes.data.is_online;
                    }

                    if (status && !resolvedOnline) {
                        set({
                            isOnline: false,
                            isLocationTracking: false,
                            statusError:
                                'Não foi possível activar o turno na base de dados. Verifique a aprovação dos documentos e o vínculo com a frota.',
                        });
                        return false;
                    }

                    set({
                        isOnline: resolvedOnline,
                        isLocationTracking: resolvedOnline,
                        ...(resolvedOnline ? {} : { incomingRequests: [] }),
                    });
                    return true;
                } catch (err) {
                    const readable = formatSupabaseError(err, 'Não foi possível actualizar o estado do turno.');
                    console.error('Failed to set online status:', err);
                    set({ statusError: readable });
                    return false;
                }
            },

            toggleOnline: async (status, coords) => get().setOnlineStatus(status, coords),

            sendHeartbeat: async (coords) => {
                if (!get().isOnline) return;
                try {
                    const { data: { user } } = await supabase.auth.getUser();
                    if (!user) return;

                    const payload: Record<string, unknown> = {
                        is_online: true,
                        last_seen: new Date().toISOString(),
                    };
                    if (coords && GeoService.isValidCoordinates(coords.lat, coords.lng)) {
                        payload.lat = coords.lat;
                        payload.lng = coords.lng;
                    }

                    const { data, error } = await supabase
                        .from('drivers')
                        .update(payload)
                        .eq('id', user.id)
                        .select('is_online')
                        .maybeSingle();

                    if (error) {
                        if (!isMissingColumnError(error)) {
                            console.warn('Driver heartbeat warning:', formatSupabaseError(error, 'heartbeat error'));
                        }
                        return;
                    }

                    if (data && data.is_online === false) {
                        set({
                            isOnline: false,
                            isLocationTracking: false,
                            incomingRequests: [],
                            statusError:
                                'O seu turno foi encerrado porque a elegibilidade da conta ou frota mudou.',
                        });
                    }
                } catch (err) {
                    console.warn('Driver heartbeat error:', err);
                }
            },

            updateLocation: async (lat, lng) => {
                if (!get().isOnline || !GeoService.isValidCoordinates(lat, lng)) return;
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) return;

                const { error } = await supabase
                    .from('drivers')
                    .update({
                        lat,
                        lng,
                        is_online: true,
                        last_seen: new Date().toISOString(),
                    })
                    .eq('id', user.id);

                if (error) console.error('Loc update failed', error);
            },

            updateServiceType: async (serviceType: string) => {
                try {
                    const { data: { user } } = await supabase.auth.getUser();
                    if (!user) return false;
                    const { error } = await supabase
                        .from('drivers')
                        .upsert({ id: user.id, service_type: serviceType }, { onConflict: 'id' });
                    if (error) throw error;
                    set((state) => ({
                        accountInfo: {
                            ...state.accountInfo,
                            serviceType,
                            vehicle: { ...state.accountInfo.vehicle, serviceType },
                        },
                    }));
                    return true;
                } catch (err) {
                    console.error('Failed to update driver service type:', err);
                    return false;
                }
            },

            fetchMetrics: async () => {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) return;

                try {
                    const [
                        tripsResult,
                        driverResult,
                        profileResult,
                        rejectedOffersResult,
                        assignmentResult,
                    ] = await Promise.all([
                        supabase
                            .from('trips')
                            .select('status, price, created_at')
                            .eq('driver_id', user.id),
                        supabase
                            .from('drivers')
                            .select('*')
                            .eq('id', user.id)
                            .maybeSingle(),
                        supabase
                            .from('profiles')
                            .select('rating, fleet_id')
                            .eq('id', user.id)
                            .maybeSingle(),
                        supabase
                            .from('trips')
                            .select('id', { count: 'exact', head: true })
                            .contains('rejected_driver_ids', [user.id]),
                        supabase
                            .from('assignments')
                            .select('vehicle_id, vehicles(plate, model, year, type)')
                            .eq('driver_id', user.id)
                            .eq('status', 'ACTIVE')
                            .maybeSingle(),
                    ]);

                    const driverRow = (driverResult.data as Record<string, unknown> | null) ?? null;
                    const profileRow = (profileResult.data as { rating?: number | null; fleet_id?: string | null } | null) ?? null;
                    const trips = Array.isArray(tripsResult.data) ? tripsResult.data : [];
                    const rejectedCount = !rejectedOffersResult.error && typeof rejectedOffersResult.count === 'number'
                        ? rejectedOffersResult.count
                        : 0;

                    const storedTotalTrips = typeof driverRow?.total_trips === 'number' ? driverRow.total_trips : null;
                    const storedRating = typeof driverRow?.rating === 'number'
                        ? driverRow.rating
                        : (typeof profileRow?.rating === 'number' ? profileRow.rating : null);

                    const computedMetrics = computeDriverMetricsFromTrips({
                        trips,
                        storedTotalTrips,
                        storedRating,
                        rejectedCount,
                    });

                    const hasUploadedAnyDoc = Boolean(
                        driverRow?.license_url || driverRow?.id_card_url || driverRow?.vehicle_photo_url
                    );
                    const rawDocStatus = typeof driverRow?.document_status === 'string'
                        ? driverRow.document_status.toUpperCase()
                        : (hasUploadedAnyDoc ? 'PENDING' : 'INCOMPLETE');
                    const documentStatus: DriverAccountInfo['documentStatus'] =
                        rawDocStatus === 'APPROVED'
                            ? 'APPROVED'
                            : rawDocStatus === 'REJECTED'
                              ? 'REJECTED'
                              : hasUploadedAnyDoc
                                ? 'PENDING'
                                : 'INCOMPLETE';

                    const assignmentVehicleRaw = (assignmentResult.data as { vehicles?: unknown } | null)?.vehicles;
                    const assignmentVehicle = Array.isArray(assignmentVehicleRaw)
                        ? (assignmentVehicleRaw[0] as { plate?: string; model?: string; year?: number; type?: string } | undefined)
                        : (assignmentVehicleRaw as { plate?: string; model?: string; year?: number; type?: string } | null);

                    const driverServiceType = typeof driverRow?.service_type === 'string' && driverRow.service_type
                        ? driverRow.service_type
                        : 'drive';

                    let vehicle: DriverVehicleInfo = {
                        make: null,
                        model: null,
                        plate: null,
                        color: null,
                        year: null,
                        serviceType: driverServiceType,
                        source: 'none',
                    };

                    if (assignmentVehicle && (assignmentVehicle.plate || assignmentVehicle.model)) {
                        vehicle = {
                            make: null,
                            model: assignmentVehicle.model ?? null,
                            plate: assignmentVehicle.plate ?? null,
                            color: null,
                            year: typeof assignmentVehicle.year === 'number' ? assignmentVehicle.year : null,
                            serviceType: driverServiceType,
                            source: 'assignment',
                        };
                    } else if (driverRow && (driverRow.vehicle_make || driverRow.vehicle_model || driverRow.vehicle_plate)) {
                        vehicle = {
                            make: typeof driverRow.vehicle_make === 'string' ? driverRow.vehicle_make : null,
                            model: typeof driverRow.vehicle_model === 'string' ? driverRow.vehicle_model : null,
                            plate: typeof driverRow.vehicle_plate === 'string' ? driverRow.vehicle_plate : null,
                            color: typeof driverRow.vehicle_color === 'string' ? driverRow.vehicle_color : null,
                            year: null,
                            serviceType: driverServiceType,
                            source: 'driver',
                        };
                    }

                    const fleetMembershipStatus =
                        driverRow?.fleet_membership_status === 'PENDING' || driverRow?.fleet_membership_status === 'SUSPENDED'
                            ? driverRow.fleet_membership_status
                            : 'ACTIVE';
                    const fleetId = (typeof driverRow?.fleet_id === 'string' ? driverRow.fleet_id : null)
                        ?? profileRow?.fleet_id
                        ?? null;
                    let fleetName: string | null = null;
                    let fleetType: 'INDIVIDUAL' | 'CORPORATE' | null = null;
                    if (fleetId) {
                        const { data: fleetData } = await supabase
                            .from('fleets')
                            .select('name, type')
                            .eq('id', fleetId)
                            .maybeSingle();
                        if (fleetData) {
                            fleetName = fleetData.name ?? null;
                            fleetType = fleetData.type === 'CORPORATE' ? 'CORPORATE' : 'INDIVIDUAL';
                        }
                    }

                    const missingBackSides =
                        documentStatus === 'APPROVED' && driverRow
                            ? getApprovedBackSideMissingItems({
                                  license_url: typeof driverRow.license_url === 'string' ? driverRow.license_url : null,
                                  license_back_url: typeof driverRow.license_back_url === 'string' ? driverRow.license_back_url : null,
                                  id_card_url: typeof driverRow.id_card_url === 'string' ? driverRow.id_card_url : null,
                                  id_card_back_url: typeof driverRow.id_card_back_url === 'string' ? driverRow.id_card_back_url : null,
                              })
                            : [];

                    set({
                        metrics: computedMetrics,
                        fleetType: fleetType ?? 'INDIVIDUAL',
                        accountInfo: {
                            documentStatus,
                            serviceType: driverServiceType,
                            fleetId,
                            fleetName,
                            fleetType,
                            fleetMembershipStatus: fleetId ? fleetMembershipStatus : null,
                            missingBackSides,
                            isFounderPartner: Boolean(driverRow?.is_founder_partner),
                            founderNumber: typeof driverRow?.founder_number === 'number' ? driverRow.founder_number : null,
                            vehicle,
                        },
                    });
                } catch (err) {
                    console.error('Error fetching driver metrics:', err);
                }
            },

            fetchBalance: async (userId) => {
                try {
                    const { data: wallet, error } = await supabase
                        .from('driver_wallets')
                        .select('balance')
                        .eq('driver_id', userId)
                        .maybeSingle();

                    if (error) {
                        set({ walletError: formatSupabaseError(error, 'Erro ao consultar carteira.') });
                        return;
                    }

                    set({
                        walletBalance: typeof wallet?.balance === 'number' ? wallet.balance : 0,
                        walletError: null,
                    });
                } catch (err) {
                    console.error('Error fetching driver wallet balance:', err);
                    set({ walletError: 'Não foi possível consultar o saldo da carteira.' });
                }
            },

            fetchFleetInfo: async (userId) => {
                try {
                    const { data: driver } = await supabase
                        .from('drivers')
                        .select('fleet_id')
                        .eq('id', userId)
                        .maybeSingle();

                    if (!driver?.fleet_id) return;
                    const { data: fleet } = await supabase
                        .from('fleets')
                        .select('name, type')
                        .eq('id', driver.fleet_id)
                        .maybeSingle();

                    if (fleet) {
                        const resolvedType = fleet.type === 'CORPORATE' ? 'CORPORATE' : 'INDIVIDUAL';
                        set((state) => ({
                            fleetType: resolvedType,
                            accountInfo: {
                                ...state.accountInfo,
                                fleetId: driver.fleet_id,
                                fleetName: fleet.name ?? null,
                                fleetType: resolvedType,
                            },
                        }));
                    }
                } catch (err) {
                    console.error('Error fetching fleet info:', err);
                }
            },

            addRequest: (req) => {
                set((state) => {
                    const existingIndex = state.incomingRequests.findIndex((request) => request.id === req.id);
                    if (existingIndex === -1) return { incomingRequests: [...state.incomingRequests, req] };

                    const incomingRequests = [...state.incomingRequests];
                    incomingRequests[existingIndex] = { ...incomingRequests[existingIndex], ...req };
                    return { incomingRequests };
                });
            },

            ignoreRequest: (reqId) => {
                set((state) => ({ incomingRequests: state.incomingRequests.filter((r) => r.id !== reqId) }));
            },
        }),
        {
            name: 'driver-session-storage',
            storage: createJSONStorage(() =>
                typeof window !== 'undefined' ? window.sessionStorage : ({
                    getItem: () => null,
                    setItem: () => undefined,
                    removeItem: () => undefined,
                } as unknown as Storage)
            ),
            partialize: (state) => ({ isOnline: state.isOnline, metrics: state.metrics }),
        }
    )
);
