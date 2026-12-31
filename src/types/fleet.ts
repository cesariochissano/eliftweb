export type FleetType = 'INDIVIDUAL' | 'CORPORATE';
export type FleetStatus = 'ACTIVE' | 'SUSPENDED' | 'PENDING';
export type EliftServiceType = 'drive' | 'txopela' | 'bike' | 'carga';
export type VehicleStatus = 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE';
export type FleetMembershipStatus = 'ACTIVE' | 'PENDING' | 'SUSPENDED';
export type DriverDocumentStatus = 'INCOMPLETE' | 'PENDING' | 'APPROVED' | 'REJECTED';

export type FleetViewId =
    | 'overview'
    | 'drivers'
    | 'vehicles'
    | 'assignments'
    | 'map'
    | 'financials'
    | 'documents'
    | 'maintenance'
    | 'garages'
    | 'account';

export type FleetMaintenanceCategory =
    | 'PREVENTIVE'
    | 'CORRECTIVE'
    | 'INSPECTION'
    | 'INSURANCE'
    | 'TIRES'
    | 'OTHER';

export type FleetMaintenanceStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';

export type SettlementDirection = 'FLEET_TO_DRIVER' | 'DRIVER_TO_FLEET';
export type SettlementMethod = 'CASH' | 'MPESA' | 'EMOLA' | 'BANK_TRANSFER' | 'OTHER';

export type FinancialPeriodFilter = 'today' | '7d' | '30d' | 'all';

export interface FleetRecord {
    id: string;
    owner_id: string;
    name: string;
    type: FleetType;
    invite_code: string | null;
    owner_commission_rate: number;
    status: FleetStatus;
    legal_name: string | null;
    nuit: string | null;
    phone: string | null;
    city: string | null;
    require_driver_approval: boolean;
    created_at: string;
    updated_at?: string;
}

export interface FleetProfileStub {
    first_name: string | null;
    last_name: string | null;
    phone: string | null;
    avatar_url: string | null;
    rating?: number | null;
    rating_count?: number | null;
}

export interface FleetDriverRow {
    id: string;
    fleet_id: string | null;
    is_online: boolean;
    last_seen: string | null;
    lat: number | null;
    lng: number | null;
    is_salaried: boolean;
    service_type: EliftServiceType | string;
    document_status: DriverDocumentStatus | string;
    license_url: string | null;
    license_status?: string | null;
    license_back_url?: string | null;
    license_back_status?: string | null;
    id_card_url: string | null;
    id_card_status?: string | null;
    id_card_back_url?: string | null;
    id_card_back_status?: string | null;
    vehicle_photo_url: string | null;
    vehicle_photo_status?: string | null;
    vehicle_make: string | null;
    vehicle_model: string | null;
    vehicle_plate: string | null;
    vehicle_color: string | null;
    total_trips: number;
    rating: number | null;
    fleet_membership_status: FleetMembershipStatus;
    fleet_joined_at: string | null;
    fleet_doc_note: string | null;
    profiles: FleetProfileStub | null;
}

export interface FleetVehicleRecord {
    id: string;
    fleet_id: string;
    plate: string;
    make: string | null;
    model: string;
    year: number | null;
    color: string | null;
    type: string | null;
    service_type: EliftServiceType;
    status: VehicleStatus;
    insurance_expires_at: string | null;
    inspection_expires_at: string | null;
    garage_id: string | null;
    notes: string | null;
    created_at: string;
    updated_at?: string;
}

export interface FleetAssignmentRecord {
    id: string;
    fleet_id: string;
    driver_id: string;
    vehicle_id: string;
    status: 'ACTIVE' | 'ENDED';
    started_at: string;
    ended_at: string | null;
    created_at: string;
    driver_profile?: FleetProfileStub | null;
    vehicle?: Pick<FleetVehicleRecord, 'id' | 'plate' | 'make' | 'model' | 'year' | 'color' | 'service_type' | 'status'> | null;
}

export interface FleetTripRecord {
    id: string;
    driver_id: string | null;
    passenger_id: string;
    fleet_id: string | null;
    status: string;
    origin_address: string;
    destination_address: string;
    price: number | string;
    distance_km: number | string | null;
    duration_min: number | null;
    service_type: string | null;
    payment_method: string | null;
    created_at: string;
    completed_at: string | null;
}

export interface FleetTransactionRecord {
    id: string;
    driver_id: string;
    trip_id: string | null;
    fleet_id: string | null;
    amount: number | string;
    type: string;
    description: string | null;
    created_at: string;
}

export interface FleetMaintenanceRecord {
    id: string;
    fleet_id: string;
    vehicle_id: string;
    title: string;
    category: FleetMaintenanceCategory;
    status: FleetMaintenanceStatus;
    cost_mzn: number;
    odometer_km: number | null;
    scheduled_date: string | null;
    completed_at: string | null;
    notes: string | null;
    created_at: string;
    updated_at: string;
}

export interface FleetGarageRecord {
    id: string;
    fleet_id: string;
    name: string;
    address: string | null;
    neighborhood: string | null;
    lat: number | null;
    lng: number | null;
    capacity: number;
    contact_phone: string | null;
    is_active: boolean;
    created_at: string;
    updated_at: string;
}

export interface FleetSettlementRecord {
    id: string;
    fleet_id: string;
    driver_id: string;
    direction: SettlementDirection;
    amount_mzn: number;
    payment_method: SettlementMethod;
    period_start: string | null;
    period_end: string | null;
    reference: string | null;
    notes: string | null;
    recorded_by: string;
    settled_at: string;
    created_at: string;
}

export interface FleetAlertItem {
    id: string;
    severity: 'critical' | 'warning' | 'info';
    title: string;
    description: string;
    targetView: FleetViewId;
    count?: number;
}

export interface FleetOverviewMetrics {
    earningsToday: number;
    earningsYesterday: number;
    earningsDeltaPct: number | null;
    fleetProfitToday: number;
    tripsToday: number;
    completedTripsTotal: number;
    totalDistanceKm: number;
    onlineDriversCount: number;
    activeDriversCount: number;
    pendingDriversCount: number;
    activeVehiclesCount: number;
    totalVehiclesCount: number;
    maintenanceVehiclesCount: number;
    availabilityPct: number | null;
    averageRating: number | null;
    ratedDriversCount: number;
    maintenanceCostTotal: number;
    alerts: FleetAlertItem[];
}

export interface FleetDriverPerformance {
    driverId: string;
    driverName: string;
    phone: string;
    avatarUrl: string | null;
    isOnline: boolean;
    isFreshOnline: boolean;
    isSalaried: boolean;
    membershipStatus: FleetMembershipStatus;
    documentStatus: DriverDocumentStatus;
    serviceType: EliftServiceType;
    rating: number | null;
    tripsCount: number;
    tripsTodayCount: number;
    grossMzn: number;
    platformTakeMzn: number;
    fleetTakeMzn: number;
    driverTakeMzn: number;
    settledToDriverMzn: number;
    settledFromDriverMzn: number;
    assignedVehicleLabel: string | null;
    assignedVehiclePlate: string | null;
}

export interface FleetFinancialSummary {
    period: FinancialPeriodFilter;
    tripCount: number;
    totalGross: number;
    platformTake: number;
    fleetTake: number;
    driverTake: number;
    maintenanceCost: number;
    netAfterMaintenance: number;
    byDriver: FleetDriverPerformance[];
    tripSplits: Array<{
        trip: FleetTripRecord;
        driverName: string;
        gross: number;
        platformTake: number;
        fleetTake: number;
        driverTake: number;
    }>;
}

export interface FleetSnapshot {
    drivers: FleetDriverRow[];
    vehicles: FleetVehicleRecord[];
    assignments: FleetAssignmentRecord[];
    trips: FleetTripRecord[];
    transactions: FleetTransactionRecord[];
    maintenance: FleetMaintenanceRecord[];
    garages: FleetGarageRecord[];
    settlements: FleetSettlementRecord[];
    loadWarnings?: string[];
}
