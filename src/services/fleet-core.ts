import { EliftIntelligence } from '../lib/elift-intelligence.ts';
import { parseTripMoney } from './trip-request.validation.ts';
import type {
    DriverDocumentStatus,
    EliftServiceType,
    FinancialPeriodFilter,
    FleetAlertItem,
    FleetAssignmentRecord,
    FleetDriverPerformance,
    FleetDriverRow,
    FleetFinancialSummary,
    FleetMaintenanceRecord,
    FleetMembershipStatus,
    FleetOverviewMetrics,
    FleetRecord,
    FleetSettlementRecord,
    FleetTripRecord,
    FleetType,
    FleetVehicleRecord,
    FleetViewId,
} from '../types/fleet.ts';

export const DRIVER_HEARTBEAT_TTL_MS = 90_000;

export const ELIFT_SERVICES: Record<
    EliftServiceType,
    {
        id: EliftServiceType;
        label: string;
        shortLabel: string;
        description: string;
        legacyDbType: string;
    }
> = {
    drive: {
        id: 'drive',
        label: 'Lift Drive',
        shortLabel: 'Drive',
        description: 'Viaturas ligeiras de passageiros',
        legacyDbType: 'ECONOMY',
    },
    txopela: {
        id: 'txopela',
        label: 'Lift Txopela',
        shortLabel: 'Txopela',
        description: 'Triciclos urbanos de curta distância',
        legacyDbType: 'TXOPELA',
    },
    bike: {
        id: 'bike',
        label: 'Lift Bike',
        shortLabel: 'Bike',
        description: 'Motociclos e entregas rápidas',
        legacyDbType: 'BIKE',
    },
    carga: {
        id: 'carga',
        label: 'Lift Carga',
        shortLabel: 'Carga',
        description: 'Carrinhas e transporte de carga',
        legacyDbType: 'TRUCK',
    },
};

export function normalizeEliftServiceType(raw?: string | null): EliftServiceType {
    const clean = (raw ?? '').trim().toLowerCase();
    if (clean === 'txopela') return 'txopela';
    if (clean === 'bike') return 'bike';
    if (clean === 'carga' || clean === 'truck' || clean === 'package') return 'carga';
    return 'drive';
}

export function normalizeDocumentStatus(raw?: string | null, hasAnyFile?: boolean): DriverDocumentStatus {
    const clean = (raw ?? '').trim().toUpperCase();
    if (clean === 'APPROVED' || clean === 'PENDING' || clean === 'REJECTED') {
        return clean;
    }
    return hasAnyFile ? 'PENDING' : 'INCOMPLETE';
}

export function normalizeMembershipStatus(raw?: string | null): FleetMembershipStatus {
    const clean = (raw ?? '').trim().toUpperCase();
    if (clean === 'PENDING' || clean === 'SUSPENDED') return clean;
    return 'ACTIVE';
}

export function getDriverFullName(driver: Pick<FleetDriverRow, 'id' | 'profiles'>): string {
    const first = driver.profiles?.first_name?.trim() ?? '';
    const last = driver.profiles?.last_name?.trim() ?? '';
    const full = `${first} ${last}`.trim();
    return full || `Motorista ${driver.id.slice(0, 6).toUpperCase()}`;
}

export function getDriverInitials(driver: Pick<FleetDriverRow, 'id' | 'profiles'>): string {
    const first = driver.profiles?.first_name?.trim() ?? '';
    const last = driver.profiles?.last_name?.trim() ?? '';
    if (first && last) return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
    if (first) return first.slice(0, 2).toUpperCase();
    return driver.id.slice(0, 2).toUpperCase();
}

export function isDriverHeartbeatOnline(
    isOnline: boolean | null | undefined,
    lastSeenIso: string | null | undefined,
    now: Date = new Date()
): boolean {
    if (!isOnline) return false;
    if (!lastSeenIso) return true;
    const seenAt = new Date(lastSeenIso);
    if (Number.isNaN(seenAt.getTime())) return true;
    return now.getTime() - seenAt.getTime() <= DRIVER_HEARTBEAT_TTL_MS;
}

export function formatMzn(value: number, showDecimals = false): string {
    const safe = Number.isFinite(value) ? value : 0;
    return `${safe.toLocaleString('pt-MZ', {
        minimumFractionDigits: showDecimals ? 2 : 0,
        maximumFractionDigits: showDecimals ? 2 : 0,
    })} MT`;
}

export function generateInviteCodeCandidate(randomFn: () => number = Math.random): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 6; i += 1) {
        const index = Math.min(chars.length - 1, Math.floor(randomFn() * chars.length));
        suffix += chars.charAt(index);
    }
    return `ELIFT-${suffix}`;
}

export function extractStoragePathFromDocumentUrl(urlOrPath: string | null | undefined): string | null {
    if (!urlOrPath) return null;
    const trimmed = urlOrPath.trim();
    if (!trimmed) return null;

    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
        return trimmed.replace(/^\/+/, '');
    }

    const match = /\/storage\/v1\/object\/(?:public\/|authenticated\/|sign\/)?documents\/([^?]+)/.exec(trimmed);
    if (match?.[1]) {
        return decodeURIComponent(match[1]);
    }

    return null;
}

export function isTripWithinPeriod(
    trip: Pick<FleetTripRecord, 'created_at' | 'completed_at'>,
    period: FinancialPeriodFilter,
    now: Date = new Date()
): boolean {
    if (period === 'all') return true;
    const refIso = trip.completed_at ?? trip.created_at;
    const date = new Date(refIso);
    if (Number.isNaN(date.getTime())) return false;

    const start = new Date(now);
    start.setHours(0, 0, 0, 0);

    if (period === 'today') {
        return date >= start;
    }
    if (period === '7d') {
        start.setDate(start.getDate() - 6);
        return date >= start;
    }
    start.setDate(start.getDate() - 29);
    return date >= start;
}

function getSafeTripAmount(price: number | string | null | undefined): number {
    const parsed = parseTripMoney(price);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function getSafeDistanceKm(distance: number | string | null | undefined): number {
    if (typeof distance === 'number') return Number.isFinite(distance) && distance > 0 ? distance : 0;
    if (typeof distance === 'string') {
        const parsed = Number.parseFloat(distance.replace(',', '.'));
        return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    }
    return 0;
}

export function computeFleetFinancialSummary(params: {
    fleet: Pick<FleetRecord, 'type' | 'owner_commission_rate'>;
    drivers: readonly FleetDriverRow[];
    vehicles: readonly FleetVehicleRecord[];
    assignments: readonly FleetAssignmentRecord[];
    trips: readonly FleetTripRecord[];
    maintenance?: readonly FleetMaintenanceRecord[];
    settlements?: readonly FleetSettlementRecord[];
    period: FinancialPeriodFilter;
    now?: Date;
}): FleetFinancialSummary {
    const now = params.now ?? new Date();
    const fleetType: FleetType = params.fleet.type === 'CORPORATE' ? 'CORPORATE' : 'INDIVIDUAL';
    const ownerCommissionRate = Number(params.fleet.owner_commission_rate ?? 10);

    const driverMap = new Map<string, FleetDriverRow>();
    for (const d of params.drivers) {
        driverMap.set(d.id, d);
    }

    const vehicleMap = new Map<string, FleetVehicleRecord>();
    for (const v of params.vehicles) {
        vehicleMap.set(v.id, v);
    }

    const activeAssignmentByDriver = new Map<string, FleetVehicleRecord>();
    for (const a of params.assignments) {
        if (a.status === 'ACTIVE') {
            const v = vehicleMap.get(a.vehicle_id);
            if (v) activeAssignmentByDriver.set(a.driver_id, v);
        }
    }

    // Precompute completed trip counts per driver-day across all fleet completed trips
    const completedTrips = params.trips.filter((t) => t.status === 'COMPLETED');
    const driverDayCount = new Map<string, number>();
    for (const trip of completedTrips) {
        if (!trip.driver_id) continue;
        const d = new Date(trip.completed_at ?? trip.created_at);
        if (Number.isNaN(d.getTime())) continue;
        const key = `${trip.driver_id}:${d.toISOString().slice(0, 10)}`;
        driverDayCount.set(key, (driverDayCount.get(key) ?? 0) + 1);
    }

    const filteredTrips = completedTrips.filter((t) => isTripWithinPeriod(t, params.period, now));

    const todayStr = now.toISOString().slice(0, 10);
    const perDriver = new Map<string, FleetDriverPerformance>();

    for (const d of params.drivers) {
        const assignedVehicle = activeAssignmentByDriver.get(d.id);
        const vehicleLabel = assignedVehicle
            ? [assignedVehicle.make, assignedVehicle.model].filter(Boolean).join(' ') || assignedVehicle.model
            : null;
        perDriver.set(d.id, {
            driverId: d.id,
            driverName: getDriverFullName(d),
            phone: d.profiles?.phone ?? '—',
            avatarUrl: d.profiles?.avatar_url ?? null,
            isOnline: Boolean(d.is_online),
            isFreshOnline: isDriverHeartbeatOnline(d.is_online, d.last_seen, now),
            isSalaried: Boolean(d.is_salaried),
            membershipStatus: normalizeMembershipStatus(d.fleet_membership_status),
            documentStatus: normalizeDocumentStatus(
                d.document_status,
                Boolean(d.license_url || d.id_card_url || d.vehicle_photo_url)
            ),
            serviceType: normalizeEliftServiceType(assignedVehicle?.service_type ?? d.service_type),
            rating: typeof d.rating === 'number' && d.rating > 0 ? Number(d.rating.toFixed(2)) : null,
            tripsCount: 0,
            tripsTodayCount: 0,
            grossMzn: 0,
            platformTakeMzn: 0,
            fleetTakeMzn: 0,
            driverTakeMzn: 0,
            settledToDriverMzn: 0,
            settledFromDriverMzn: 0,
            assignedVehicleLabel: vehicleLabel,
            assignedVehiclePlate: assignedVehicle?.plate ?? null,
        });
    }

    let totalGross = 0;
    let platformTake = 0;
    let fleetTake = 0;
    let driverTake = 0;
    const tripSplits: FleetFinancialSummary['tripSplits'] = [];

    for (const trip of filteredTrips) {
        const gross = getSafeTripAmount(trip.price);
        const driverRow = trip.driver_id ? driverMap.get(trip.driver_id) : undefined;
        const tripDate = new Date(trip.completed_at ?? trip.created_at);
        const dayKey = !Number.isNaN(tripDate.getTime()) ? tripDate.toISOString().slice(0, 10) : todayStr;
        const tripsOnDay = trip.driver_id ? driverDayCount.get(`${trip.driver_id}:${dayKey}`) ?? 1 : 1;

        const platformComm = EliftIntelligence.calculateCommission({
            tripPrice: gross,
            driverRating: typeof driverRow?.rating === 'number' && driverRow.rating > 0 ? driverRow.rating : 5,
            tripsToday: tripsOnDay,
            isFleetDriver: true,
            cancelRate: 0,
        });

        const split = EliftIntelligence.calculateSplit({
            tripPrice: gross,
            platformCommission: platformComm,
            fleetType,
            ownerCommissionRate,
        });

        totalGross += gross;
        platformTake += split.platformTake;
        fleetTake += split.fleetTake;
        driverTake += split.driverTake;

        const driverName = driverRow
            ? getDriverFullName(driverRow)
            : trip.driver_id
                ? `Motorista ${trip.driver_id.slice(0, 6).toUpperCase()}`
                : 'Não identificado';

        tripSplits.push({
            trip,
            driverName,
            gross,
            platformTake: split.platformTake,
            fleetTake: split.fleetTake,
            driverTake: split.driverTake,
        });

        if (trip.driver_id) {
            const perf = perDriver.get(trip.driver_id);
            if (perf) {
                perf.tripsCount += 1;
                if (dayKey === todayStr) perf.tripsTodayCount += 1;
                perf.grossMzn += gross;
                perf.platformTakeMzn += split.platformTake;
                perf.fleetTakeMzn += split.fleetTake;
                perf.driverTakeMzn += split.driverTake;
            }
        }
    }

    for (const s of params.settlements ?? []) {
        const perf = perDriver.get(s.driver_id);
        if (!perf) continue;
        if (s.direction === 'FLEET_TO_DRIVER') {
            perf.settledToDriverMzn += Number(s.amount_mzn || 0);
        } else {
            perf.settledFromDriverMzn += Number(s.amount_mzn || 0);
        }
    }

    const maintenanceCost = (params.maintenance ?? [])
        .filter((m) => m.status === 'DONE' || m.status === 'IN_PROGRESS')
        .filter((m) =>
            isTripWithinPeriod(
                {
                    created_at: m.scheduled_date ?? m.created_at,
                    completed_at: m.completed_at ?? null,
                },
                params.period,
                now
            )
        )
        .reduce((acc, m) => acc + Number(m.cost_mzn || 0), 0);

    const byDriver = Array.from(perDriver.values()).sort((a, b) => b.grossMzn - a.grossMzn || b.tripsCount - a.tripsCount);

    return {
        period: params.period,
        tripCount: filteredTrips.length,
        totalGross: Math.round(totalGross),
        platformTake: Math.round(platformTake),
        fleetTake: Math.round(fleetTake),
        driverTake: Math.round(driverTake),
        maintenanceCost: Math.round(maintenanceCost),
        netAfterMaintenance: Math.round(fleetTake - maintenanceCost),
        byDriver,
        tripSplits: tripSplits.sort(
            (a, b) =>
                new Date(b.trip.completed_at ?? b.trip.created_at).getTime() -
                new Date(a.trip.completed_at ?? a.trip.created_at).getTime()
        ),
    };
}

export function computeFleetOverviewMetrics(params: {
    fleet: Pick<FleetRecord, 'type' | 'owner_commission_rate'>;
    drivers: readonly FleetDriverRow[];
    vehicles: readonly FleetVehicleRecord[];
    assignments: readonly FleetAssignmentRecord[];
    trips: readonly FleetTripRecord[];
    maintenance: readonly FleetMaintenanceRecord[];
    now?: Date;
}): FleetOverviewMetrics {
    const now = params.now ?? new Date();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const yesterdayStart = new Date(todayStart);
    yesterdayStart.setDate(yesterdayStart.getDate() - 1);

    const todaySummary = computeFleetFinancialSummary({
        fleet: params.fleet,
        drivers: params.drivers,
        vehicles: params.vehicles,
        assignments: params.assignments,
        trips: params.trips,
        maintenance: params.maintenance,
        period: 'today',
        now,
    });

    const completedTrips = params.trips.filter((t) => t.status === 'COMPLETED');
    let earningsYesterday = 0;
    let totalDistanceKm = 0;

    for (const t of completedTrips) {
        totalDistanceKm += getSafeDistanceKm(t.distance_km);
        const dt = new Date(t.completed_at ?? t.created_at);
        if (!Number.isNaN(dt.getTime()) && dt >= yesterdayStart && dt < todayStart) {
            earningsYesterday += getSafeTripAmount(t.price);
        }
    }

    const earningsDeltaPct =
        earningsYesterday > 0
            ? Math.round(((todaySummary.totalGross - earningsYesterday) / earningsYesterday) * 100)
            : null;

    const activeMembers = params.drivers.filter((d) => normalizeMembershipStatus(d.fleet_membership_status) === 'ACTIVE');
    const pendingDrivers = params.drivers.filter((d) => normalizeMembershipStatus(d.fleet_membership_status) === 'PENDING');
    const onlineDrivers = activeMembers.filter((d) => isDriverHeartbeatOnline(d.is_online, d.last_seen, now));

    const activeVehicles = params.vehicles.filter((v) => v.status === 'ACTIVE');
    const maintenanceVehicles = params.vehicles.filter((v) => v.status === 'MAINTENANCE');

    const ratedDrivers = params.drivers.filter((d) => typeof d.rating === 'number' && d.rating > 0);
    const averageRating =
        ratedDrivers.length > 0
            ? Number(
                  (ratedDrivers.reduce((sum, d) => sum + Number(d.rating ?? 0), 0) / ratedDrivers.length).toFixed(2)
              )
            : null;

    const availabilityPct =
        activeMembers.length > 0
            ? Math.round((onlineDrivers.length / activeMembers.length) * 100)
            : params.vehicles.length > 0
              ? Math.round((activeVehicles.length / params.vehicles.length) * 100)
              : null;

    // Build genuine operational alerts
    const alerts: FleetAlertItem[] = [];
    if (pendingDrivers.length > 0) {
        alerts.push({
            id: 'pending-membership',
            severity: 'warning',
            title: `${pendingDrivers.length} ${pendingDrivers.length === 1 ? 'motorista aguarda' : 'motoristas aguardam'} aceitação`,
            description: 'Reveja os pedidos de entrada na sua frota antes de atribuir viaturas.',
            targetView: 'drivers',
            count: pendingDrivers.length,
        });
    }

    const docsAttention = params.drivers.filter((d) => {
        const docStatus = normalizeDocumentStatus(
            d.document_status,
            Boolean(d.license_url || d.id_card_url || d.vehicle_photo_url)
        );
        return docStatus !== 'APPROVED';
    });
    if (docsAttention.length > 0) {
        alerts.push({
            id: 'docs-attention',
            severity: docsAttention.some((d) => normalizeDocumentStatus(d.document_status) === 'REJECTED')
                ? 'critical'
                : 'warning',
            title: `${docsAttention.length} ${docsAttention.length === 1 ? 'motorista sem validação final' : 'motoristas sem validação final'}`,
            description: 'Verifique Carta de Condução, BI e estado documental.',
            targetView: 'documents',
            count: docsAttention.length,
        });
    }

    const openMaintenance = params.maintenance.filter((m) => m.status === 'IN_PROGRESS' || m.status === 'SCHEDULED');
    if (maintenanceVehicles.length > 0 || openMaintenance.length > 0) {
        alerts.push({
            id: 'maintenance-open',
            severity: maintenanceVehicles.length > 0 ? 'warning' : 'info',
            title: `${Math.max(maintenanceVehicles.length, openMaintenance.length)} ${
                Math.max(maintenanceVehicles.length, openMaintenance.length) === 1
                    ? 'registo de manutenção em aberto'
                    : 'registos de manutenção em aberto'
            }`,
            description: 'Acompanhe oficinas, custos e retorno de viaturas ao activo.',
            targetView: 'maintenance',
            count: Math.max(maintenanceVehicles.length, openMaintenance.length),
        });
    }

    const thirtyDaysFromNow = new Date(now);
    thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);
    const expiringVehicles = params.vehicles.filter((v) => {
        const checkDate = (iso: string | null) => {
            if (!iso) return false;
            const d = new Date(iso);
            return !Number.isNaN(d.getTime()) && d <= thirtyDaysFromNow;
        };
        return checkDate(v.insurance_expires_at) || checkDate(v.inspection_expires_at);
    });
    if (expiringVehicles.length > 0) {
        alerts.push({
            id: 'expiring-vehicle-docs',
            severity: 'critical',
            title: `${expiringVehicles.length} ${expiringVehicles.length === 1 ? 'viatura com seguro ou inspecção' : 'viaturas com seguro ou inspecção'} a vencer`,
            description: 'Renove dentro de 30 dias para evitar paragens operacionais.',
            targetView: 'vehicles',
            count: expiringVehicles.length,
        });
    }

    const activeDriverIdsAssigned = new Set(
        params.assignments.filter((a) => a.status === 'ACTIVE').map((a) => a.driver_id)
    );
    const unassignedActiveDrivers = activeMembers.filter((d) => !activeDriverIdsAssigned.has(d.id));
    if (unassignedActiveDrivers.length > 0 && activeVehicles.length > 0) {
        alerts.push({
            id: 'unassigned-drivers',
            severity: 'info',
            title: `${unassignedActiveDrivers.length} ${unassignedActiveDrivers.length === 1 ? 'motorista sem viatura atribuída' : 'motoristas sem viatura atribuída'}`,
            description: 'Vincule motorista a viatura na aba Atribuições.',
            targetView: 'assignments',
            count: unassignedActiveDrivers.length,
        });
    }

    return {
        earningsToday: todaySummary.totalGross,
        earningsYesterday: Math.round(earningsYesterday),
        earningsDeltaPct,
        fleetProfitToday: todaySummary.fleetTake,
        tripsToday: todaySummary.tripCount,
        completedTripsTotal: completedTrips.length,
        totalDistanceKm: Number(totalDistanceKm.toFixed(1)),
        onlineDriversCount: onlineDrivers.length,
        activeDriversCount: activeMembers.length,
        pendingDriversCount: pendingDrivers.length,
        activeVehiclesCount: activeVehicles.length,
        totalVehiclesCount: params.vehicles.length,
        maintenanceVehiclesCount: maintenanceVehicles.length,
        availabilityPct,
        averageRating,
        ratedDriversCount: ratedDrivers.length,
        maintenanceCostTotal: todaySummary.maintenanceCost,
        alerts,
    };
}

function escapeCsvCell(value: string | number): string {
    const raw = String(value ?? '');
    if (raw.includes(',') || raw.includes('"') || raw.includes('\n')) {
        return `"${raw.replace(/"/g, '""')}"`;
    }
    return raw;
}

export function buildFleetFinancialCsv(summary: FleetFinancialSummary): string {
    const header = [
        'Data',
        'Motorista',
        'Serviço',
        'Origem',
        'Destino',
        'Bruto (MT)',
        'Taxa eLift (MT)',
        'Lucro Frota (MT)',
        'Ganho Motorista (MT)',
    ];
    const rows = summary.tripSplits.map((item) => {
        const dt = new Date(item.trip.completed_at ?? item.trip.created_at).toISOString();
        return [
            dt,
            item.driverName,
            ELIFT_SERVICES[normalizeEliftServiceType(item.trip.service_type)].label,
            item.trip.origin_address,
            item.trip.destination_address,
            item.gross,
            item.platformTake,
            item.fleetTake,
            item.driverTake,
        ]
            .map(escapeCsvCell)
            .join(',');
    });

    return [header.map(escapeCsvCell).join(','), ...rows].join('\n');
}

export type FleetMobileBucket = 'overview' | 'operations' | 'map' | 'financials' | 'management';

export function getMobileBucketForView(view: FleetViewId): FleetMobileBucket {
    switch (view) {
        case 'overview':
            return 'overview';
        case 'drivers':
        case 'vehicles':
        case 'assignments':
            return 'operations';
        case 'map':
            return 'map';
        case 'financials':
            return 'financials';
        case 'documents':
        case 'maintenance':
        case 'garages':
        case 'account':
            return 'management';
    }
}
