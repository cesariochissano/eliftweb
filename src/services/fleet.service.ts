import { supabase } from '../lib/supabase';
import { formatSupabaseError } from './trip-dispatch-core';
import {
    generateInviteCodeCandidate,
    normalizeEliftServiceType,
} from './fleet-core';
import { getSignedStorageDocumentUrl } from './storage-documents.service';
import type {
    EliftServiceType,
    FleetAssignmentRecord,
    FleetDriverRow,
    FleetGarageRecord,
    FleetMaintenanceCategory,
    FleetMaintenanceRecord,
    FleetMaintenanceStatus,
    FleetMembershipStatus,
    FleetRecord,
    FleetSettlementRecord,
    FleetSnapshot,
    FleetTransactionRecord,
    FleetTripRecord,
    FleetType,
    FleetVehicleRecord,
    SettlementDirection,
    SettlementMethod,
    VehicleStatus,
} from '../types/fleet';

export interface CreateFleetInput {
    name: string;
    type: FleetType;
    ownerCommissionRate: number;
    legalName?: string;
    nuit?: string;
    phone?: string;
    city?: string;
    requireDriverApproval?: boolean;
}

export interface UpsertVehicleInput {
    plate: string;
    make?: string;
    model: string;
    year: number | null;
    color?: string;
    service_type: EliftServiceType;
    status: VehicleStatus;
    insurance_expires_at?: string | null;
    inspection_expires_at?: string | null;
    garage_id?: string | null;
    notes?: string;
}

export interface UpsertMaintenanceInput {
    vehicle_id: string;
    title: string;
    category: FleetMaintenanceCategory;
    status: FleetMaintenanceStatus;
    cost_mzn: number;
    odometer_km: number | null;
    scheduled_date: string | null;
    notes?: string;
    syncVehicleStatus?: boolean;
}

export interface UpsertGarageInput {
    name: string;
    address?: string;
    neighborhood?: string;
    lat?: number | null;
    lng?: number | null;
    capacity: number;
    contact_phone?: string;
    is_active: boolean;
}

export interface RecordSettlementInput {
    driver_id: string;
    direction: SettlementDirection;
    amount_mzn: number;
    payment_method: SettlementMethod;
    period_start?: string | null;
    period_end?: string | null;
    reference?: string;
    notes?: string;
}

function normalizeFleetRecord(raw: Record<string, unknown>): FleetRecord {
    return {
        id: String(raw.id),
        owner_id: String(raw.owner_id),
        name: String(raw.name ?? 'Minha Frota'),
        type: raw.type === 'CORPORATE' ? 'CORPORATE' : 'INDIVIDUAL',
        invite_code: typeof raw.invite_code === 'string' ? raw.invite_code : null,
        owner_commission_rate: Number(raw.owner_commission_rate ?? 10),
        status: raw.status === 'SUSPENDED' || raw.status === 'PENDING' ? raw.status : 'ACTIVE',
        legal_name: typeof raw.legal_name === 'string' ? raw.legal_name : null,
        nuit: typeof raw.nuit === 'string' ? raw.nuit : null,
        phone: typeof raw.phone === 'string' ? raw.phone : null,
        city: typeof raw.city === 'string' ? raw.city : null,
        require_driver_approval: Boolean(raw.require_driver_approval),
        created_at: String(raw.created_at ?? new Date().toISOString()),
        updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : undefined,
    };
}

export const FleetService = {
    async fetchMyFleet(ownerId: string): Promise<FleetRecord | null> {
        const { data, error } = await supabase
            .from('fleets')
            .select('*')
            .eq('owner_id', ownerId)
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();

        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível carregar os dados da frota.'));
        }

        return data ? normalizeFleetRecord(data as Record<string, unknown>) : null;
    },

    async createFleet(ownerId: string, input: CreateFleetInput): Promise<FleetRecord> {
        const cleanName = input.name.trim();
        if (cleanName.length < 2) {
            throw new Error('O nome da frota deve ter pelo menos 2 caracteres.');
        }

        for (let attempt = 0; attempt < 5; attempt += 1) {
            const inviteCode = generateInviteCodeCandidate();
            const payload = {
                owner_id: ownerId,
                name: cleanName,
                type: input.type,
                invite_code: inviteCode,
                owner_commission_rate:
                    input.type === 'INDIVIDUAL'
                        ? Math.max(0, Math.min(60, Number(input.ownerCommissionRate) || 10))
                        : 0,
                status: 'ACTIVE',
                legal_name: input.type === 'CORPORATE' ? input.legalName?.trim() || null : null,
                nuit: input.type === 'CORPORATE' ? input.nuit?.trim() || null : null,
                phone: input.phone?.trim() || null,
                city: input.city?.trim() || null,
                require_driver_approval: Boolean(input.requireDriverApproval),
            };

            const { data, error } = await supabase
                .from('fleets')
                .insert(payload)
                .select('*')
                .single();

            if (!error && data) {
                const fleet = normalizeFleetRecord(data as Record<string, unknown>);
                await supabase
                    .from('profiles')
                    .update({ fleet_id: fleet.id })
                    .eq('id', ownerId);
                return fleet;
            }

            if (error?.code === '23505') {
                continue;
            }
            throw new Error(formatSupabaseError(error, 'Não foi possível registar a frota.'));
        }

        throw new Error('Não foi possível gerar um código de convite único. Tente novamente.');
    },

    async updateFleetSettings(
        fleetId: string,
        patch: Partial<{
            name: string;
            type: FleetType;
            owner_commission_rate: number;
            legal_name: string | null;
            nuit: string | null;
            phone: string | null;
            city: string | null;
            require_driver_approval: boolean;
        }>
    ): Promise<FleetRecord> {
        const { data, error } = await supabase
            .from('fleets')
            .update(patch)
            .eq('id', fleetId)
            .select('*')
            .single();

        if (error || !data) {
            throw new Error(formatSupabaseError(error, 'Não foi possível actualizar a configuração da frota.'));
        }

        return normalizeFleetRecord(data as Record<string, unknown>);
    },

    async regenerateInviteCode(fleetId: string): Promise<string> {
        const { data, error } = await supabase.rpc('regenerate_fleet_invite_code', {
            p_fleet_id: fleetId,
        });

        if (error || typeof data !== 'string') {
            throw new Error(formatSupabaseError(error, 'Não foi possível regenerar o código de convite.'));
        }

        return data;
    },

    async fetchFleetSnapshot(fleetId: string): Promise<FleetSnapshot> {
        const [
            driversRes,
            vehiclesRes,
            assignmentsRes,
            tripsRes,
            txRes,
            maintenanceRes,
            garagesRes,
            settlementsRes,
        ] = await Promise.all([
            supabase
                .from('drivers')
                .select(
                    `
                    id,
                    fleet_id,
                    is_online,
                    last_seen,
                    lat,
                    lng,
                    is_salaried,
                    service_type,
                    document_status,
                    license_url,
                    license_status,
                    license_back_url,
                    license_back_status,
                    id_card_url,
                    id_card_status,
                    id_card_back_url,
                    id_card_back_status,
                    vehicle_photo_url,
                    vehicle_photo_status,
                    vehicle_make,
                    vehicle_model,
                    vehicle_plate,
                    vehicle_color,
                    total_trips,
                    rating,
                    fleet_membership_status,
                    fleet_joined_at,
                    fleet_doc_note,
                    profiles!drivers_id_fkey (
                        first_name,
                        last_name,
                        phone,
                        avatar_url,
                        rating,
                        rating_count
                    )
                `
                )
                .eq('fleet_id', fleetId)
                .order('is_online', { ascending: false }),
            supabase
                .from('vehicles')
                .select('*')
                .eq('fleet_id', fleetId)
                .order('created_at', { ascending: false }),
            supabase
                .from('assignments')
                .select(
                    `
                    id,
                    fleet_id,
                    driver_id,
                    vehicle_id,
                    status,
                    started_at,
                    ended_at,
                    created_at,
                    driver_profile:profiles!assignments_driver_id_fkey (
                        first_name,
                        last_name,
                        phone,
                        avatar_url
                    ),
                    vehicle:vehicles (
                        id,
                        plate,
                        make,
                        model,
                        year,
                        color,
                        service_type,
                        status
                    )
                `
                )
                .eq('fleet_id', fleetId)
                .order('started_at', { ascending: false }),
            supabase
                .from('trips')
                .select(
                    'id, driver_id, passenger_id, fleet_id, status, origin_address, destination_address, price, distance_km, duration_min, service_type, payment_method, created_at, completed_at'
                )
                .eq('fleet_id', fleetId)
                .in('status', ['COMPLETED', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS'])
                .order('created_at', { ascending: false })
                .limit(500),
            supabase
                .from('transactions')
                .select('*')
                .eq('fleet_id', fleetId)
                .order('created_at', { ascending: false })
                .limit(50),
            supabase
                .from('vehicle_maintenance')
                .select('*')
                .eq('fleet_id', fleetId)
                .order('created_at', { ascending: false }),
            supabase
                .from('fleet_garages')
                .select('*')
                .eq('fleet_id', fleetId)
                .order('created_at', { ascending: false }),
            supabase
                .from('fleet_settlements')
                .select('*')
                .eq('fleet_id', fleetId)
                .order('settled_at', { ascending: false })
                .limit(100),
        ]);

        const warnings: string[] = [];
        const checks: Array<[string, { error: unknown }]> = [
            ['motoristas', driversRes],
            ['viaturas', vehiclesRes],
            ['atribuições', assignmentsRes],
            ['viagens', tripsRes],
            ['transacções', txRes],
            ['manutenções', maintenanceRes],
            ['garagens', garagesRes],
            ['acertos financeiros', settlementsRes],
        ];
        for (const [label, res] of checks) {
            if (res.error) {
                warnings.push(
                    `${label}: ${formatSupabaseError(res.error, 'Erro ao carregar dados.')}`
                );
            }
        }
        if (warnings.length === checks.length) {
            throw new Error(warnings[0] || 'Erro ao carregar os dados operacionais da frota.');
        }

        const normalizeNested = <T>(val: T | T[] | null | undefined): T | null =>
            Array.isArray(val) ? (val[0] ?? null) : (val ?? null);

        const drivers = ((driversRes.data ?? []) as Array<Record<string, unknown>>).map((row) => {
            const profileStub = normalizeNested(
                row.profiles as FleetDriverRow['profiles'] | Array<FleetDriverRow['profiles']> | null | undefined
            );
            return {
                id: String(row.id),
                fleet_id: typeof row.fleet_id === 'string' ? row.fleet_id : null,
                is_online: Boolean(row.is_online),
                last_seen: typeof row.last_seen === 'string' ? row.last_seen : null,
                lat: typeof row.lat === 'number' ? row.lat : null,
                lng: typeof row.lng === 'number' ? row.lng : null,
                is_salaried: Boolean(row.is_salaried),
                service_type: normalizeEliftServiceType(typeof row.service_type === 'string' ? row.service_type : null),
                document_status: typeof row.document_status === 'string' ? row.document_status : 'INCOMPLETE',
                license_url: typeof row.license_url === 'string' ? row.license_url : null,
                license_status: typeof row.license_status === 'string' ? row.license_status : null,
                license_back_url: typeof row.license_back_url === 'string' ? row.license_back_url : null,
                license_back_status: typeof row.license_back_status === 'string' ? row.license_back_status : null,
                id_card_url: typeof row.id_card_url === 'string' ? row.id_card_url : null,
                id_card_status: typeof row.id_card_status === 'string' ? row.id_card_status : null,
                id_card_back_url: typeof row.id_card_back_url === 'string' ? row.id_card_back_url : null,
                id_card_back_status: typeof row.id_card_back_status === 'string' ? row.id_card_back_status : null,
                vehicle_photo_url: typeof row.vehicle_photo_url === 'string' ? row.vehicle_photo_url : null,
                vehicle_photo_status: typeof row.vehicle_photo_status === 'string' ? row.vehicle_photo_status : null,
                vehicle_make: typeof row.vehicle_make === 'string' ? row.vehicle_make : null,
                vehicle_model: typeof row.vehicle_model === 'string' ? row.vehicle_model : null,
                vehicle_plate: typeof row.vehicle_plate === 'string' ? row.vehicle_plate : null,
                vehicle_color: typeof row.vehicle_color === 'string' ? row.vehicle_color : null,
                total_trips: Number(row.total_trips ?? 0),
                rating:
                    typeof row.rating === 'number'
                        ? row.rating
                        : typeof profileStub?.rating === 'number'
                          ? profileStub.rating
                          : null,
                fleet_membership_status: (row.fleet_membership_status === 'PENDING' || row.fleet_membership_status === 'SUSPENDED'
                    ? row.fleet_membership_status
                    : 'ACTIVE') as FleetMembershipStatus,
                fleet_joined_at: typeof row.fleet_joined_at === 'string' ? row.fleet_joined_at : null,
                fleet_doc_note: typeof row.fleet_doc_note === 'string' ? row.fleet_doc_note : null,
                profiles: profileStub,
            };
        });

        const vehicles = ((vehiclesRes.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
            id: String(row.id),
            fleet_id: String(row.fleet_id),
            plate: String(row.plate ?? ''),
            make: typeof row.make === 'string' ? row.make : null,
            model: String(row.model ?? ''),
            year: typeof row.year === 'number' ? row.year : null,
            color: typeof row.color === 'string' ? row.color : null,
            type: typeof row.type === 'string' ? row.type : null,
            service_type: normalizeEliftServiceType(
                typeof row.service_type === 'string' ? row.service_type : typeof row.type === 'string' ? row.type : null
            ),
            status: (row.status === 'MAINTENANCE' || row.status === 'INACTIVE' ? row.status : 'ACTIVE') as VehicleStatus,
            insurance_expires_at: typeof row.insurance_expires_at === 'string' ? row.insurance_expires_at : null,
            inspection_expires_at: typeof row.inspection_expires_at === 'string' ? row.inspection_expires_at : null,
            garage_id: typeof row.garage_id === 'string' ? row.garage_id : null,
            notes: typeof row.notes === 'string' ? row.notes : null,
            created_at: String(row.created_at ?? ''),
            updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
        })) satisfies FleetVehicleRecord[];

        const assignments = ((assignmentsRes.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
            id: String(row.id),
            fleet_id: String(row.fleet_id),
            driver_id: String(row.driver_id),
            vehicle_id: String(row.vehicle_id),
            status: (row.status === 'ENDED' ? 'ENDED' : 'ACTIVE') as 'ACTIVE' | 'ENDED',
            started_at: String(row.started_at ?? row.created_at ?? ''),
            ended_at: typeof row.ended_at === 'string' ? row.ended_at : null,
            created_at: String(row.created_at ?? ''),
            driver_profile: normalizeNested(row.driver_profile as FleetAssignmentRecord['driver_profile']),
            vehicle: normalizeNested(row.vehicle as FleetAssignmentRecord['vehicle']),
        })) satisfies FleetAssignmentRecord[];

        return {
            drivers,
            vehicles,
            assignments,
            trips: (tripsRes.data ?? []) as FleetTripRecord[],
            transactions: (txRes.data ?? []) as FleetTransactionRecord[],
            maintenance: ((maintenanceRes.data ?? []) as Array<Record<string, unknown>>).map((m) => ({
                id: String(m.id),
                fleet_id: String(m.fleet_id),
                vehicle_id: String(m.vehicle_id),
                title: String(m.title ?? ''),
                category: m.category as FleetMaintenanceCategory,
                status: m.status as FleetMaintenanceStatus,
                cost_mzn: Number(m.cost_mzn ?? 0),
                odometer_km: typeof m.odometer_km === 'number' ? m.odometer_km : null,
                scheduled_date: typeof m.scheduled_date === 'string' ? m.scheduled_date : null,
                completed_at: typeof m.completed_at === 'string' ? m.completed_at : null,
                notes: typeof m.notes === 'string' ? m.notes : null,
                created_at: String(m.created_at ?? ''),
                updated_at: String(m.updated_at ?? ''),
            })) satisfies FleetMaintenanceRecord[],
            garages: ((garagesRes.data ?? []) as Array<Record<string, unknown>>).map((g) => ({
                id: String(g.id),
                fleet_id: String(g.fleet_id),
                name: String(g.name ?? ''),
                address: typeof g.address === 'string' ? g.address : null,
                neighborhood: typeof g.neighborhood === 'string' ? g.neighborhood : null,
                lat: typeof g.lat === 'number' ? g.lat : null,
                lng: typeof g.lng === 'number' ? g.lng : null,
                capacity: Number(g.capacity ?? 10),
                contact_phone: typeof g.contact_phone === 'string' ? g.contact_phone : null,
                is_active: Boolean(g.is_active ?? true),
                created_at: String(g.created_at ?? ''),
                updated_at: String(g.updated_at ?? ''),
            })) satisfies FleetGarageRecord[],
            settlements: ((settlementsRes.data ?? []) as Array<Record<string, unknown>>).map((s) => ({
                id: String(s.id),
                fleet_id: String(s.fleet_id),
                driver_id: String(s.driver_id),
                direction: (s.direction === 'DRIVER_TO_FLEET' ? 'DRIVER_TO_FLEET' : 'FLEET_TO_DRIVER') as SettlementDirection,
                amount_mzn: Number(s.amount_mzn ?? 0),
                payment_method: s.payment_method as SettlementMethod,
                period_start: typeof s.period_start === 'string' ? s.period_start : null,
                period_end: typeof s.period_end === 'string' ? s.period_end : null,
                reference: typeof s.reference === 'string' ? s.reference : null,
                notes: typeof s.notes === 'string' ? s.notes : null,
                recorded_by: String(s.recorded_by ?? ''),
                settled_at: String(s.settled_at ?? ''),
                created_at: String(s.created_at ?? ''),
            })) satisfies FleetSettlementRecord[],
            loadWarnings: warnings,
        };
    },

    async updateDriverMembershipStatus(driverId: string, status: FleetMembershipStatus): Promise<void> {
        const { error } = await supabase
            .from('drivers')
            .update({ fleet_membership_status: status })
            .eq('id', driverId);

        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível actualizar o vínculo do motorista.'));
        }
    },

    async updateDriverSalaried(driverId: string, isSalaried: boolean): Promise<void> {
        const { error } = await supabase
            .from('drivers')
            .update({ is_salaried: isSalaried })
            .eq('id', driverId);

        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível actualizar o regime salarial.'));
        }
    },

    async updateDriverDocNote(driverId: string, note: string | null): Promise<void> {
        const { error } = await supabase
            .from('drivers')
            .update({ fleet_doc_note: note?.trim() || null })
            .eq('id', driverId);

        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível guardar a nota documental.'));
        }
    },

    async removeDriverFromFleet(fleetId: string, driverId: string): Promise<void> {
        const { error } = await supabase.rpc('remove_driver_from_fleet', {
            p_fleet_id: fleetId,
            p_driver_id: driverId,
        });

        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível desvincular o motorista da frota.'));
        }
    },

    async upsertVehicle(fleetId: string, input: UpsertVehicleInput, vehicleId?: string): Promise<void> {
        const cleanPlate = input.plate.trim().toUpperCase();
        if (!cleanPlate || !input.model.trim()) {
            throw new Error('Preencha a matrícula e o modelo da viatura.');
        }

        const legacyTypeMap: Record<EliftServiceType, string> = {
            drive: 'ECONOMY',
            txopela: 'TXOPELA',
            bike: 'BIKE',
            carga: 'TRUCK',
        };

        const payload = {
            fleet_id: fleetId,
            plate: cleanPlate,
            make: input.make?.trim() || null,
            model: input.model.trim(),
            year: input.year,
            color: input.color?.trim() || null,
            type: legacyTypeMap[input.service_type],
            service_type: input.service_type,
            status: input.status,
            insurance_expires_at: input.insurance_expires_at || null,
            inspection_expires_at: input.inspection_expires_at || null,
            garage_id: input.garage_id || null,
            notes: input.notes?.trim() || null,
        };

        const { error } = vehicleId
            ? await supabase.from('vehicles').update(payload).eq('id', vehicleId)
            : await supabase.from('vehicles').insert(payload);

        if (error) {
            if (error.code === '23505') {
                throw new Error('Já existe uma viatura registada com essa matrícula.');
            }
            throw new Error(formatSupabaseError(error, 'Não foi possível guardar os dados da viatura.'));
        }
    },

    async deleteVehicle(vehicleId: string): Promise<void> {
        const { error } = await supabase.from('vehicles').delete().eq('id', vehicleId);
        if (error) {
            if (error.code === '23503') {
                throw new Error('Encerre ou remova atribuições e registos ligados a esta viatura antes de a eliminar.');
            }
            throw new Error(formatSupabaseError(error, 'Não foi possível remover a viatura.'));
        }
    },

    async assignVehicleToDriver(fleetId: string, driverId: string, vehicleId: string): Promise<void> {
        const { error } = await supabase.rpc('assign_vehicle_to_driver', {
            p_fleet_id: fleetId,
            p_driver_id: driverId,
            p_vehicle_id: vehicleId,
        });

        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível atribuir a viatura ao motorista.'));
        }
    },

    async endVehicleAssignment(assignmentId: string): Promise<void> {
        const { error } = await supabase.rpc('end_vehicle_assignment', {
            p_assignment_id: assignmentId,
        });

        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível encerrar a atribuição.'));
        }
    },

    async upsertMaintenance(fleetId: string, input: UpsertMaintenanceInput, maintenanceId?: string): Promise<void> {
        const payload = {
            fleet_id: fleetId,
            vehicle_id: input.vehicle_id,
            title: input.title.trim(),
            category: input.category,
            status: input.status,
            cost_mzn: Math.max(0, Number(input.cost_mzn) || 0),
            odometer_km: input.odometer_km,
            scheduled_date: input.scheduled_date || null,
            completed_at: input.status === 'DONE' ? new Date().toISOString() : null,
            notes: input.notes?.trim() || null,
        };

        const { error } = maintenanceId
            ? await supabase.from('vehicle_maintenance').update(payload).eq('id', maintenanceId)
            : await supabase.from('vehicle_maintenance').insert(payload);

        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível guardar o registo de manutenção.'));
        }

        if (input.syncVehicleStatus) {
            if (input.status === 'IN_PROGRESS') {
                await supabase
                    .from('vehicles')
                    .update({ status: 'MAINTENANCE' })
                    .eq('id', input.vehicle_id)
                    .eq('fleet_id', fleetId);
            } else if (input.status === 'DONE') {
                // Only return to ACTIVE if currently in MAINTENANCE (never reactivate INACTIVE vehicles)
                await supabase
                    .from('vehicles')
                    .update({ status: 'ACTIVE' })
                    .eq('id', input.vehicle_id)
                    .eq('fleet_id', fleetId)
                    .eq('status', 'MAINTENANCE');
            }
        }
    },

    async deleteMaintenance(maintenanceId: string): Promise<void> {
        const { error } = await supabase.from('vehicle_maintenance').delete().eq('id', maintenanceId);
        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível remover o registo de manutenção.'));
        }
    },

    async upsertGarage(fleetId: string, input: UpsertGarageInput, garageId?: string): Promise<void> {
        const payload = {
            fleet_id: fleetId,
            name: input.name.trim(),
            address: input.address?.trim() || null,
            neighborhood: input.neighborhood?.trim() || null,
            lat: typeof input.lat === 'number' ? input.lat : null,
            lng: typeof input.lng === 'number' ? input.lng : null,
            capacity: Math.max(1, Number(input.capacity) || 10),
            contact_phone: input.contact_phone?.trim() || null,
            is_active: input.is_active,
        };

        const { error } = garageId
            ? await supabase.from('fleet_garages').update(payload).eq('id', garageId)
            : await supabase.from('fleet_garages').insert(payload);

        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível guardar os dados da garagem.'));
        }
    },

    async deleteGarage(garageId: string): Promise<void> {
        const { error } = await supabase.from('fleet_garages').delete().eq('id', garageId);
        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível remover a garagem.'));
        }
    },

    async recordSettlement(fleetId: string, input: RecordSettlementInput): Promise<void> {
        const { error } = await supabase.from('fleet_settlements').insert({
            fleet_id: fleetId,
            driver_id: input.driver_id,
            direction: input.direction,
            amount_mzn: Math.max(1, Number(input.amount_mzn) || 0),
            payment_method: input.payment_method,
            period_start: input.period_start || null,
            period_end: input.period_end || null,
            reference: input.reference?.trim() || null,
            notes: input.notes?.trim() || null,
        });

        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível registar o acerto financeiro.'));
        }
    },

    async deleteSettlement(settlementId: string): Promise<void> {
        const { error } = await supabase.from('fleet_settlements').delete().eq('id', settlementId);
        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível eliminar o registo de acerto.'));
        }
    },

    async getSignedDocumentUrl(urlOrPath: string | null | undefined): Promise<string | null> {
        return getSignedStorageDocumentUrl(urlOrPath);
    },
};
