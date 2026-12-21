import test from 'node:test';
import assert from 'node:assert/strict';
import {
    buildFleetFinancialCsv,
    computeFleetFinancialSummary,
    computeFleetOverviewMetrics,
    extractStoragePathFromDocumentUrl,
    generateInviteCodeCandidate,
    getDriverFullName,
    getDriverInitials,
    isDriverHeartbeatOnline,
    normalizeEliftServiceType,
} from '../src/services/fleet-core.ts';

test('normalizes legacy vehicle types to the 4 official eLift services', () => {
    assert.equal(normalizeEliftServiceType('ECONOMY'), 'drive');
    assert.equal(normalizeEliftServiceType('COMFORT'), 'drive');
    assert.equal(normalizeEliftServiceType('TXOPELA'), 'txopela');
    assert.equal(normalizeEliftServiceType('BIKE'), 'bike');
    assert.equal(normalizeEliftServiceType('TRUCK'), 'carga');
    assert.equal(normalizeEliftServiceType('PACKAGE'), 'carga');
    assert.equal(normalizeEliftServiceType('carga'), 'carga');
});

test('computes real fleet financial split in MZN for INDIVIDUAL and CORPORATE models without mocks', () => {
    const now = new Date('2026-12-20T12:00:00.000Z');
    const drivers = [
        {
            id: 'd1',
            fleet_id: 'f1',
            is_online: true,
            last_seen: '2026-12-20T11:59:30.000Z',
            lat: -25.96,
            lng: 32.57,
            is_salaried: false,
            service_type: 'drive',
            document_status: 'APPROVED',
            license_url: 'd1/license.jpg',
            id_card_url: 'd1/id.jpg',
            vehicle_photo_url: null,
            vehicle_make: 'Toyota',
            vehicle_model: 'Ractis',
            vehicle_plate: 'ABC 123 MC',
            vehicle_color: 'Branco',
            total_trips: 2,
            rating: 4.9,
            fleet_membership_status: 'ACTIVE',
            fleet_joined_at: null,
            fleet_doc_note: null,
            profiles: { first_name: 'Paulo', last_name: 'Mabunda', phone: '841112233', avatar_url: null },
        },
    ];
    const vehicles = [
        {
            id: 'v1',
            fleet_id: 'f1',
            plate: 'ABC 123 MC',
            make: 'Toyota',
            model: 'Ractis',
            year: 2020,
            color: 'Branco',
            type: 'ECONOMY',
            service_type: 'drive',
            status: 'ACTIVE',
            insurance_expires_at: null,
            inspection_expires_at: null,
            garage_id: null,
            notes: null,
            created_at: '2026-12-01T10:00:00.000Z',
        },
    ];
    const assignments = [
        {
            id: 'a1',
            fleet_id: 'f1',
            driver_id: 'd1',
            vehicle_id: 'v1',
            status: 'ACTIVE',
            started_at: '2026-12-10T10:00:00.000Z',
            ended_at: null,
            created_at: '2026-12-10T10:00:00.000Z',
        },
    ];
    const trips = [
        {
            id: 't1',
            driver_id: 'd1',
            passenger_id: 'p1',
            fleet_id: 'f1',
            status: 'COMPLETED',
            origin_address: 'Baixa',
            destination_address: 'Polana',
            price: 'MT500.00',
            distance_km: '6.5',
            duration_min: 18,
            service_type: 'drive',
            payment_method: 'CASH',
            created_at: '2026-12-20T09:00:00.000Z',
            completed_at: '2026-12-20T09:20:00.000Z',
        },
        {
            id: 't2',
            driver_id: 'd1',
            passenger_id: 'p2',
            fleet_id: 'f1',
            status: 'COMPLETED',
            origin_address: 'Matola',
            destination_address: 'Baixa',
            price: 1000,
            distance_km: 14,
            duration_min: 30,
            service_type: 'drive',
            payment_method: 'CASH',
            created_at: '2026-12-19T14:00:00.000Z',
            completed_at: '2026-12-19T14:30:00.000Z',
        },
    ];

    const individualToday = computeFleetFinancialSummary({
        fleet: { type: 'INDIVIDUAL', owner_commission_rate: 10 },
        drivers,
        vehicles,
        assignments,
        trips,
        maintenance: [
            { id: 'm1', fleet_id: 'f1', vehicle_id: 'v1', title: 'Óleo', category: 'PREVENTIVE', status: 'DONE', cost_mzn: 20, odometer_km: null, scheduled_date: null, completed_at: '2026-12-20T08:00:00.000Z', notes: null, created_at: '2026-12-20T07:00:00.000Z', updated_at: '' },
            { id: 'm2', fleet_id: 'f1', vehicle_id: 'v1', title: 'Motor antigo', category: 'CORRECTIVE', status: 'DONE', cost_mzn: 900, odometer_km: null, scheduled_date: null, completed_at: '2026-10-01T08:00:00.000Z', notes: null, created_at: '2026-10-01T07:00:00.000Z', updated_at: '' },
        ],
        settlements: [{ id: 's1', fleet_id: 'f1', driver_id: 'd1', direction: 'FLEET_TO_DRIVER', amount_mzn: 150, payment_method: 'CASH', period_start: null, period_end: null, reference: null, notes: null, recorded_by: 'u1', settled_at: '', created_at: '' }],
        period: 'today',
        now,
    });

    assert.equal(individualToday.tripCount, 1);
    assert.equal(individualToday.totalGross, 500);
    assert.equal(individualToday.platformTake, 90);
    assert.equal(individualToday.fleetTake, 50);
    assert.equal(individualToday.driverTake, 360);
    assert.equal(individualToday.netAfterMaintenance, 30);
    assert.equal(individualToday.byDriver[0].settledToDriverMzn, 150);

    const corporateAll = computeFleetFinancialSummary({
        fleet: { type: 'CORPORATE', owner_commission_rate: 0 },
        drivers,
        vehicles,
        assignments,
        trips,
        period: 'all',
        now,
    });

    assert.equal(corporateAll.tripCount, 2);
    assert.equal(corporateAll.totalGross, 1500);
    assert.equal(corporateAll.platformTake, 270);
    assert.equal(corporateAll.fleetTake, 1230);
    assert.equal(corporateAll.driverTake, 0);
});

test('computes real overview metrics and avoids fake 4.8 fallback or stale heartbeats', () => {
    const now = new Date('2026-12-20T12:00:00.000Z');
    assert.equal(isDriverHeartbeatOnline(true, '2026-12-20T11:59:10.000Z', now), true);
    assert.equal(isDriverHeartbeatOnline(true, '2026-12-20T11:55:00.000Z', now), false);

    const overview = computeFleetOverviewMetrics({
        fleet: { type: 'INDIVIDUAL', owner_commission_rate: 10 },
        drivers: [
            {
                id: 'd-null-names',
                fleet_id: 'f1',
                is_online: true,
                last_seen: '2026-12-20T11:50:00.000Z',
                lat: null,
                lng: null,
                is_salaried: false,
                service_type: 'drive',
                document_status: 'INCOMPLETE',
                license_url: null,
                id_card_url: null,
                vehicle_photo_url: null,
                vehicle_make: null,
                vehicle_model: null,
                vehicle_plate: null,
                vehicle_color: null,
                total_trips: 0,
                rating: null,
                fleet_membership_status: 'PENDING',
                fleet_joined_at: null,
                fleet_doc_note: null,
                profiles: { first_name: null, last_name: null, phone: null, avatar_url: null },
            },
        ],
        vehicles: [
            {
                id: 'v1',
                fleet_id: 'f1',
                plate: 'MPM 999 MC',
                make: null,
                model: 'Dayun',
                year: 2022,
                color: null,
                type: 'BIKE',
                service_type: 'bike',
                status: 'MAINTENANCE',
                insurance_expires_at: '2026-12-25',
                inspection_expires_at: null,
                garage_id: null,
                notes: null,
                created_at: '2026-12-01T10:00:00.000Z',
            },
        ],
        assignments: [],
        trips: [],
        maintenance: [],
        now,
    });

    assert.equal(overview.averageRating, null);
    assert.equal(overview.earningsDeltaPct, null);
    assert.equal(overview.onlineDriversCount, 0);
    assert.equal(overview.pendingDriversCount, 1);
    assert.ok(overview.alerts.some((a) => a.id === 'pending-membership'));
    assert.ok(overview.alerts.some((a) => a.id === 'expiring-vehicle-docs'));

    assert.equal(getDriverFullName({ id: 'abcdef12', profiles: null }), 'Motorista ABCDEF');
    assert.equal(getDriverInitials({ id: 'abcdef12', profiles: { first_name: null, last_name: null, phone: null, avatar_url: null } }), 'AB');
});

test('extracts private storage paths, formats CSV safely, and generates unambiguous invite codes', () => {
    assert.equal(
        extractStoragePathFromDocumentUrl('https://xyz.supabase.co/storage/v1/object/public/documents/u1/license_123.jpg'),
        'u1/license_123.jpg'
    );
    assert.equal(extractStoragePathFromDocumentUrl('u2/id_456.pdf'), 'u2/id_456.pdf');

    const code = generateInviteCodeCandidate(() => 0.1);
    assert.match(code, /^ELIFT-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);

    const csv = buildFleetFinancialCsv({
        period: 'today',
        tripCount: 1,
        totalGross: 250,
        platformTake: 45,
        fleetTake: 25,
        driverTake: 180,
        maintenanceCost: 0,
        netAfterMaintenance: 25,
        byDriver: [],
        tripSplits: [
            {
                trip: {
                    id: '1',
                    driver_id: 'd1',
                    passenger_id: 'p1',
                    fleet_id: 'f1',
                    status: 'COMPLETED',
                    origin_address: 'Av. 24 de Julho, Maputo',
                    destination_address: 'Costa do Sol "Sul"',
                    price: 250,
                    distance_km: 5,
                    duration_min: 12,
                    service_type: 'drive',
                    payment_method: 'CASH',
                    created_at: '2026-12-20T10:00:00.000Z',
                    completed_at: '2026-12-20T10:15:00.000Z',
                },
                driverName: 'Paulo',
                gross: 250,
                platformTake: 45,
                fleetTake: 25,
                driverTake: 180,
            },
        ],
    });
    assert.ok(csv.includes('"Av. 24 de Julho, Maputo"'));
    assert.ok(csv.includes('"Costa do Sol ""Sul"""'));
});
