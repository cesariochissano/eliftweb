import { useMemo, useState } from 'react';
import { Car, MapPin, Navigation, Radio, Users, Warehouse } from 'lucide-react';
import MapComponent, { type MapDriverCoord } from '../../../components/map/Map';
import { MapErrorBoundary } from '../../../components/map/MapErrorBoundary';
import {
    ELIFT_SERVICES,
    getDriverFullName,
    isDriverHeartbeatOnline,
    normalizeEliftServiceType,
} from '../../../services/fleet-core';
import type {
    FleetAssignmentRecord,
    FleetDriverRow,
    FleetGarageRecord,
    FleetTripRecord,
    FleetVehicleRecord,
    FleetViewId,
} from '../../../types/fleet';

interface FleetMapPanelProps {
    drivers: FleetDriverRow[];
    vehicles: FleetVehicleRecord[];
    assignments: FleetAssignmentRecord[];
    trips: FleetTripRecord[];
    garages: FleetGarageRecord[];
    onNavigateToView: (view: FleetViewId) => void;
}

type MapFilterMode = 'all' | 'online' | 'in_trip';

export default function FleetMapPanel({
    drivers,
    vehicles,
    assignments,
    trips,
    garages,
    onNavigateToView,
}: FleetMapPanelProps) {
    const [filter, setFilter] = useState<MapFilterMode>('all');
    const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);

    const activeTripsByDriver = useMemo(() => {
        const m = new Map<string, FleetTripRecord>();
        for (const t of trips) {
            if (
                t.driver_id &&
                (t.status === 'ACCEPTED' || t.status === 'ARRIVED' || t.status === 'IN_PROGRESS')
            ) {
                m.set(t.driver_id, t);
            }
        }
        return m;
    }, [trips]);

    const vehicleByDriver = useMemo(() => {
        const vMap = new Map<string, FleetVehicleRecord>();
        for (const v of vehicles) vMap.set(v.id, v);
        const out = new Map<string, FleetVehicleRecord>();
        for (const a of assignments) {
            if (a.status === 'ACTIVE') {
                const v = vMap.get(a.vehicle_id);
                if (v) out.set(a.driver_id, v);
            }
        }
        return out;
    }, [vehicles, assignments]);

    const locatedDrivers = useMemo(() => {
        return drivers.filter((d) => {
            const hasCoords =
                typeof d.lat === 'number' &&
                Number.isFinite(d.lat) &&
                typeof d.lng === 'number' &&
                Number.isFinite(d.lng);
            if (!hasCoords) return false;
            const freshOnline = isDriverHeartbeatOnline(d.is_online, d.last_seen);
            const inTrip = activeTripsByDriver.has(d.id);
            if (filter === 'online') return freshOnline && !inTrip;
            if (filter === 'in_trip') return inTrip;
            return true;
        });
    }, [drivers, filter, activeTripsByDriver]);

    const selectedDriver = useMemo(
        () => locatedDrivers.find((d) => d.id === selectedDriverId) ?? null,
        [locatedDrivers, selectedDriverId]
    );

    const otherDriversCoords: MapDriverCoord[] = useMemo(
        () =>
            locatedDrivers
                .filter((d) => d.id !== selectedDriver?.id)
                .map((d) => {
                    const v = vehicleByDriver.get(d.id);
                    return {
                        id: d.id,
                        lat: d.lat as number,
                        lng: d.lng as number,
                        serviceType: normalizeEliftServiceType(v?.service_type ?? d.service_type),
                    };
                }),
        [locatedDrivers, selectedDriver?.id, vehicleByDriver]
    );

    const focusedCoord = useMemo(() => {
        if (selectedDriver && typeof selectedDriver.lat === 'number' && typeof selectedDriver.lng === 'number') {
            return { lat: selectedDriver.lat, lng: selectedDriver.lng };
        }
        const first = locatedDrivers[0];
        if (first && typeof first.lat === 'number' && typeof first.lng === 'number') {
            return { lat: first.lat, lng: first.lng };
        }
        const firstGarage = garages.find((g) => typeof g.lat === 'number' && typeof g.lng === 'number');
        if (firstGarage) {
            return { lat: firstGarage.lat as number, lng: firstGarage.lng as number };
        }
        return null;
    }, [selectedDriver, locatedDrivers, garages]);

    const selectedVehicle = selectedDriver ? vehicleByDriver.get(selectedDriver.id) ?? null : null;
    const selectedTrip = selectedDriver ? activeTripsByDriver.get(selectedDriver.id) ?? null : null;
    const selectedService = selectedDriver
        ? normalizeEliftServiceType(selectedVehicle?.service_type ?? selectedDriver.service_type)
        : 'drive';

    const onlineCount = locatedDrivers.filter((d) => isDriverHeartbeatOnline(d.is_online, d.last_seen)).length;
    const onlineWithoutGpsCount = drivers.filter(
        (d) =>
            isDriverHeartbeatOnline(d.is_online, d.last_seen) &&
            !(typeof d.lat === 'number' && typeof d.lng === 'number')
    ).length;
    const inTripCount = activeTripsByDriver.size;
    const locatedGaragesCount = garages.filter((g) => g.lat !== null && g.lng !== null).length;

    return (
        <div className="space-y-4">
            {/* Header Strip */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                    {(
                        [
                            { id: 'all', label: `Com GPS (${locatedDrivers.length})` },
                            { id: 'online', label: `Online (${onlineCount})` },
                            { id: 'in_trip', label: `Em Viagem (${inTripCount})` },
                        ] as const
                    ).map((chip) => (
                        <button
                            key={chip.id}
                            type="button"
                            onClick={() => setFilter(chip.id)}
                            className={`px-3.5 py-2 rounded-full text-xs font-extrabold whitespace-nowrap transition-all ${
                                filter === chip.id
                                    ? 'bg-[#101b0d] text-white'
                                    : 'bg-white border border-gray-200/80 text-gray-600'
                            }`}
                        >
                            {chip.label}
                        </button>
                    ))}
                </div>

                <div className="flex items-center gap-2 text-xs font-bold text-gray-500">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-gray-200/80 text-[#0a9e52]">
                        <Radio size={13} className="animate-pulse" />
                        Realtime activo
                    </span>
                    {onlineWithoutGpsCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
                            {onlineWithoutGpsCount} online sem GPS
                        </span>
                    )}
                    {locatedGaragesCount > 0 && (
                        <button
                            type="button"
                            onClick={() => onNavigateToView('garages')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-gray-200/80 text-[#101b0d] hover:border-[#10d772]"
                        >
                            <Warehouse size={13} />
                            {locatedGaragesCount} {locatedGaragesCount === 1 ? 'base' : 'bases'}
                        </button>
                    )}
                </div>
            </div>

            {/* Interactive Map Viewport */}
            <div className="bg-white rounded-3xl border border-gray-200/80 overflow-hidden shadow-sm relative h-[56dvh] min-h-[360px] lg:h-[620px]">
                <MapErrorBoundary>
                    <MapComponent
                        userLocation={focusedCoord}
                        driverLocation={
                            selectedDriver && typeof selectedDriver.lat === 'number' && typeof selectedDriver.lng === 'number'
                                ? { lat: selectedDriver.lat, lng: selectedDriver.lng }
                                : undefined
                        }
                        driverServiceType={selectedService}
                        otherDrivers={otherDriversCoords}
                        bottomPadding={selectedDriver ? 160 : 60}
                    />
                </MapErrorBoundary>

                {/* Top Overlay Pill if zero located drivers */}
                {locatedDrivers.length === 0 && (
                    <div className="absolute inset-x-4 top-4 z-10 pointer-events-none flex justify-center">
                        <div className="bg-[#101b0d]/95 text-white px-4 py-2.5 rounded-full text-xs font-bold flex items-center gap-2 shadow-lg pointer-events-auto">
                            <MapPin size={14} className="text-[#10d772]" />
                            <span>
                                {drivers.length === 0
                                    ? 'Vincule motoristas para acompanhar localizações ao vivo.'
                                    : 'Nenhum motorista da frota emitiu GPS recentemente neste filtro.'}
                            </span>
                        </div>
                    </div>
                )}

                {/* Bottom Driver Strip / Focused Driver Card */}
                {locatedDrivers.length > 0 && (
                    <div className="absolute inset-x-3 bottom-3 z-10 space-y-2">
                        {selectedDriver && (
                            <div className="bg-[#101b0d] text-white rounded-3xl p-4 shadow-2xl border border-white/10 space-y-2.5">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <span className="font-extrabold text-sm truncate">
                                                {getDriverFullName(selectedDriver)}
                                            </span>
                                            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#10d772]/20 text-[#10d772]">
                                                {isDriverHeartbeatOnline(selectedDriver.is_online, selectedDriver.last_seen)
                                                    ? 'Online'
                                                    : 'Offline recente'}
                                            </span>
                                        </div>
                                        <p className="text-xs text-gray-300 mt-0.5 flex items-center gap-1.5">
                                            <Car size={12} className="text-[#10d772]" />
                                            {selectedVehicle
                                                ? `${selectedVehicle.plate} · ${ELIFT_SERVICES[selectedService].label}`
                                                : `Sem viatura atribuída · ${ELIFT_SERVICES[selectedService].label}`}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setSelectedDriverId(null)}
                                        className="text-[11px] font-bold text-gray-400 hover:text-white px-2 py-1"
                                    >
                                        Limpar
                                    </button>
                                </div>

                                {selectedTrip ? (
                                    <div className="bg-white/10 rounded-2xl p-2.5 text-xs space-y-1">
                                        <div className="flex items-center justify-between font-bold text-[#10d772]">
                                            <span className="flex items-center gap-1">
                                                <Navigation size={12} /> Viagem em curso ({selectedTrip.status})
                                            </span>
                                        </div>
                                        <p className="text-gray-200 truncate">
                                            {selectedTrip.origin_address} → {selectedTrip.destination_address}
                                        </p>
                                    </div>
                                ) : (
                                    <p className="text-[11px] text-gray-400">
                                        Última actualização GPS:{' '}
                                        {selectedDriver.last_seen
                                            ? new Date(selectedDriver.last_seen).toLocaleTimeString('pt-MZ', {
                                                  hour: '2-digit',
                                                  minute: '2-digit',
                                              })
                                            : 'Recente'}
                                    </p>
                                )}
                            </div>
                        )}

                        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                            {locatedDrivers.map((d) => {
                                const isSelected = d.id === selectedDriverId;
                                const isFresh = isDriverHeartbeatOnline(d.is_online, d.last_seen);
                                const inTrip = activeTripsByDriver.has(d.id);
                                return (
                                    <button
                                        key={d.id}
                                        type="button"
                                        onClick={() =>
                                            setSelectedDriverId((curr) => (curr === d.id ? null : d.id))
                                        }
                                        className={`shrink-0 px-3.5 py-2 rounded-full text-xs font-extrabold flex items-center gap-2 shadow-md transition-all ${
                                            isSelected
                                                ? 'bg-[#101b0d] text-white border border-[#10d772]'
                                                : 'bg-white/95 backdrop-blur-sm text-[#101b0d] border border-gray-200/80'
                                        }`}
                                    >
                                        <span
                                            className={`w-2 h-2 rounded-full ${
                                                inTrip
                                                    ? 'bg-amber-500'
                                                    : isFresh
                                                      ? 'bg-[#10d772]'
                                                      : 'bg-gray-300'
                                            }`}
                                        />
                                        <Users size={12} className="opacity-70" />
                                        <span>{getDriverFullName(d).split(' ')[0]}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
