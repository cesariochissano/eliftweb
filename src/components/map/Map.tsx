import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, useMap, Polyline } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { LocateFixed } from 'lucide-react';

import icon from 'leaflet/dist/images/marker-icon.png';
import iconShadow from 'leaflet/dist/images/marker-shadow.png';

import VehicleMarker from './VehicleMarker';
import type { VehicleServiceType } from './VehicleMarker';
import {
    computeNavigationProgress,
    fetchTurnByTurnRoute,
    type NavigationProgress,
    type TurnByTurnRoute,
} from '../../services/navigation-routing.service';
import { getMapTileConfig, markMapboxQuotaLimited } from '../../services/mapbox.service';

// Tile provider resolved dynamically per Map component instance (Mapbox Streets optional + OSM fallback)

const DefaultIcon = L.icon({
    iconUrl: icon,
    shadowUrl: iconShadow,
    iconSize: [25, 41],
    iconAnchor: [12, 41],
});
L.Marker.prototype.options.icon = DefaultIcon;

const userIcon = L.divIcon({
    className: 'bg-transparent',
    html: `<div style="position:relative;width:24px;height:24px;display:flex;align-items:center;justify-content:center;">
        <div style="width:18px;height:18px;border-radius:9999px;background:#10d772;border:3.5px solid #ffffff;box-shadow:0 3px 10px rgba(16,27,13,0.28);"></div>
    </div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
});

const requestingRadarIcon = L.divIcon({
    className: 'bg-transparent',
    html: `<div style="position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;">
        <div class="elift-radar-halo"></div>
        <div class="elift-radar-halo" style="animation-delay:0.95s;"></div>
        <div style="position:relative;z-index:2;width:20px;height:20px;border-radius:9999px;background:#10d772;border:4px solid #ffffff;box-shadow:0 4px 14px rgba(16,215,114,0.45);"></div>
    </div>`,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
});

const pickupPinIcon = L.divIcon({
    className: 'bg-transparent',
    html: `<div style="display:flex;flex-direction:column;align-items:center;">
        <div style="width:24px;height:24px;border-radius:9999px;background:#101b0d;border:3px solid #ffffff;box-shadow:0 4px 12px rgba(16,27,13,0.3);display:flex;align-items:center;justify-content:center;">
            <div style="width:9px;height:9px;border-radius:9999px;background:#10d772;"></div>
        </div>
        <div style="width:2.5px;height:8px;background:#101b0d;border-radius:9999px;margin-top:-1px;"></div>
    </div>`,
    iconSize: [24, 32],
    iconAnchor: [12, 31],
});

const destinationPinIcon = L.divIcon({
    className: 'bg-transparent',
    html: `<div style="display:flex;flex-direction:column;align-items:center;">
        <div style="width:24px;height:24px;border-radius:7px;background:#101b0d;border:3px solid #ffffff;box-shadow:0 4px 12px rgba(16,27,13,0.3);display:flex;align-items:center;justify-content:center;">
            <div style="width:8px;height:8px;border-radius:2px;background:#ffffff;"></div>
        </div>
        <div style="width:2.5px;height:8px;background:#101b0d;border-radius:9999px;margin-top:-1px;"></div>
    </div>`,
    iconSize: [24, 32],
    iconAnchor: [12, 31],
});

export interface MapDriverCoord {
    id: string;
    lat: number;
    lng: number;
    bearing?: number;
    serviceType?: VehicleServiceType;
}

interface MapProps {
    userLocation?: { lat: number; lng: number } | null;
    pickupLocation?: { lat: number; lng: number } | null;
    destinationLocation?: { lat: number; lng: number } | null;
    driverLocation?: { lat: number; lng: number } | null;
    driverBearing?: number;
    driverServiceType?: VehicleServiceType;
    otherDrivers?: MapDriverCoord[];
    offeredDriver?: MapDriverCoord | null;
    candidateEtaMinutes?: number | null;
    tripEtaMinutes?: number | null;
    onMapClick?: (lat: number, lng: number) => void;
    pickingLocation?: { lat: number; lng: number } | null;
    waypoints?: Array<{ lat: number; lng: number }>;
    followDriver?: boolean;
    onTurnByTurnProgress?: (progress: NavigationProgress | null) => void;
    tripStatus?: string;
    bottomPadding?: number;
    previewMode?: boolean;
}

type RouteVisualMode = 'trip' | 'offer' | 'pickup' | 'arrived';

interface RouteData {
    key: string;
    coords: [number, number][];
    bounds: L.LatLngBounds;
    durationMinutes: number | null;
    turnByTurn?: TurnByTurnRoute;
}

function buildEtaPillIcon(minutes: number): L.DivIcon {
    return L.divIcon({
        className: 'bg-transparent',
        html: `<div style="
            background:#ffffff;
            color:#101b0d;
            border:1px solid rgba(16,27,13,0.12);
            border-radius:9999px;
            padding:4px 10px;
            font-size:11px;
            font-weight:800;
            white-space:nowrap;
            box-shadow:0 4px 14px rgba(16,27,13,0.16);
            display:inline-flex;
            align-items:center;
            gap:5px;
        ">
            <span style="width:6px;height:6px;border-radius:9999px;background:#10d772;display:inline-block;"></span>
            <span>${minutes} min</span>
        </div>`,
        iconSize: [72, 26],
        iconAnchor: [36, 13],
    });
}

function MapController({
    routeStart,
    routeEnd,
    routeKey,
    routeMode,
    waypoints,
    focusPoint,
    driverLocation,
    followDriver = false,
    wantTurnByTurn = false,
    onTurnByTurnProgress,
    routeData,
    tripStatus,
    onMapClick,
    onRouteLoaded,
    currentBounds,
    bottomPadding = 60,
    recenterSignal,
}: {
    routeStart?: { lat: number; lng: number } | null;
    routeEnd?: { lat: number; lng: number } | null;
    routeKey: string | null;
    routeMode: RouteVisualMode;
    waypoints?: Array<{ lat: number; lng: number }>;
    focusPoint?: { lat: number; lng: number } | null;
    driverLocation?: { lat: number; lng: number } | null;
    followDriver?: boolean;
    wantTurnByTurn?: boolean;
    onTurnByTurnProgress?: (progress: NavigationProgress | null) => void;
    routeData: RouteData | null;
    tripStatus?: string;
    onMapClick?: (lat: number, lng: number) => void;
    onRouteLoaded: (route: RouteData | null) => void;
    currentBounds: L.LatLngBounds | null;
    bottomPadding?: number;
    recenterSignal: number;
}) {
    const map = useMap();
    const lastCameraKeyRef = useRef<string>('');
    const lastRerouteMsRef = useRef<number>(0);
    const [rerouteNonce, setRerouteNonce] = useState(0);

    useEffect(() => {
        if (!routeStart || !routeEnd || !routeKey) {
            onTurnByTurnProgress?.(null);
            if (tripStatus === 'ARRIVED' && focusPoint) {
                const key = `arrived:${focusPoint.lat.toFixed(4)},${focusPoint.lng.toFixed(4)}`;
                if (lastCameraKeyRef.current !== key) {
                    lastCameraKeyRef.current = key;
                    map.flyTo([focusPoint.lat, focusPoint.lng], 18, { animate: true, duration: 0.9 });
                }
                return;
            }
            if (focusPoint) {
                const zoomTarget = tripStatus === 'REQUESTING' ? 15.5 : 16;
                const key = `focus:${tripStatus || 'IDLE'}:${focusPoint.lat.toFixed(4)},${focusPoint.lng.toFixed(4)}`;
                if (lastCameraKeyRef.current !== key) {
                    lastCameraKeyRef.current = key;
                    map.flyTo([focusPoint.lat, focusPoint.lng], zoomTarget, { animate: true, duration: 0.8 });
                }
            }
            return;
        }

        const controller = new AbortController();
        const targetLabel = routeMode === 'pickup' ? 'recolha' : 'destino';
        const fetchRoute = async () => {
            try {
                if (wantTurnByTurn) {
                    const tbt = await fetchTurnByTurnRoute({
                        start: routeStart,
                        end: routeEnd,
                        waypoints,
                        targetLabel,
                        signal: controller.signal,
                    });
                    const bounds = L.latLngBounds(tbt.coords);
                    const durationMinutes = Math.max(1, Math.round(tbt.totalDurationSeconds / 60));
                    onRouteLoaded({ key: routeKey, coords: tbt.coords, bounds, durationMinutes, turnByTurn: tbt });
                    onTurnByTurnProgress?.(computeNavigationProgress(tbt, driverLocation || routeStart, targetLabel));

                    if (lastCameraKeyRef.current !== routeKey) {
                        lastCameraKeyRef.current = routeKey;
                        if (followDriver && driverLocation) {
                            map.flyTo([driverLocation.lat, driverLocation.lng], 17, { animate: true, duration: 0.8 });
                        } else {
                            map.fitBounds(bounds, {
                                paddingTopLeft: [48, 56],
                                paddingBottomRight: [48, bottomPadding],
                                animate: true,
                                duration: 0.9,
                            });
                        }
                    }
                    return;
                }

                const response = await fetch(
                    `https://router.project-osrm.org/route/v1/driving/${routeStart.lng},${routeStart.lat};${routeEnd.lng},${routeEnd.lat}?overview=full&geometries=geojson`,
                    { signal: controller.signal }
                );
                const data = await response.json();
                if (data.routes && data.routes[0]) {
                    const coords = data.routes[0].geometry.coordinates.map((c: [number, number]) => [c[1], c[0]] as [number, number]);
                    const rawSec = Number(data.routes[0].duration);
                    const durationMinutes = Number.isFinite(rawSec) && rawSec > 0 ? Math.max(1, Math.round(rawSec / 60)) : null;
                    const bounds = L.latLngBounds(coords);
                    onRouteLoaded({ key: routeKey, coords, bounds, durationMinutes });

                    if (lastCameraKeyRef.current !== routeKey) {
                        lastCameraKeyRef.current = routeKey;
                        map.fitBounds(bounds, {
                            paddingTopLeft: [48, 56],
                            paddingBottomRight: [48, bottomPadding],
                            animate: true,
                            duration: 0.9,
                        });
                    }
                }
            } catch (error: unknown) {
                if (!(error instanceof Error && error.name === 'AbortError')) {
                    const fallbackCoords: [number, number][] = [
                        [routeStart.lat, routeStart.lng],
                        [routeEnd.lat, routeEnd.lng],
                    ];
                    const bounds = L.latLngBounds(fallbackCoords);
                    onRouteLoaded({ key: routeKey, coords: fallbackCoords, bounds, durationMinutes: null });
                }
            }
        };

        void fetchRoute();
        return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [routeKey, wantTurnByTurn, rerouteNonce]);

    // Lightweight local step-progress update + off-route auto-recalculation when driver moves
    useEffect(() => {
        if (!wantTurnByTurn || !routeData?.turnByTurn || routeData.key !== routeKey || !driverLocation) return;
        const targetLabel = routeMode === 'pickup' ? 'recolha' : 'destino';
        const progress = computeNavigationProgress(routeData.turnByTurn, driverLocation, targetLabel);
        onTurnByTurnProgress?.(progress);

        if (followDriver) {
            map.panTo([driverLocation.lat, driverLocation.lng], { animate: true, duration: 0.5 });
        }

        if (progress.isOffRoute && Date.now() - lastRerouteMsRef.current > 10_000) {
            lastRerouteMsRef.current = Date.now();
            setRerouteNonce((n) => n + 1);
        }
    }, [driverLocation, wantTurnByTurn, routeData, routeKey, routeMode, followDriver, map, onTurnByTurnProgress]);

    useEffect(() => {
        if (currentBounds && !followDriver) {
            map.fitBounds(currentBounds, {
                paddingTopLeft: [48, 56],
                paddingBottomRight: [48, bottomPadding],
                animate: true,
                duration: 0.7,
            });
        }
    }, [bottomPadding, currentBounds, followDriver, map]);

    useEffect(() => {
        if (recenterSignal === 0) return;
        if (followDriver && driverLocation) {
            map.flyTo([driverLocation.lat, driverLocation.lng], 17, { animate: true, duration: 0.6 });
        } else if (currentBounds) {
            map.fitBounds(currentBounds, {
                paddingTopLeft: [48, 56],
                paddingBottomRight: [48, bottomPadding],
                animate: true,
                duration: 0.6,
            });
        } else if (focusPoint) {
            map.flyTo([focusPoint.lat, focusPoint.lng], 16, { animate: true, duration: 0.6 });
        }
    }, [recenterSignal, currentBounds, focusPoint, driverLocation, followDriver, bottomPadding, map]);

    useEffect(() => {
        if (!onMapClick) return;
        const handleClick = (e: L.LeafletMouseEvent) => {
            onMapClick(e.latlng.lat, e.latlng.lng);
        };
        map.on('click', handleClick);
        return () => {
            map.off('click', handleClick);
        };
    }, [map, onMapClick]);

    return null;
}

export default function Map({
    userLocation,
    pickupLocation,
    destinationLocation,
    driverLocation,
    driverBearing = 0,
    driverServiceType = 'drive',
    otherDrivers,
    offeredDriver = null,
    candidateEtaMinutes = null,
    tripEtaMinutes = null,
    onMapClick,
    pickingLocation = null,
    waypoints,
    followDriver = false,
    onTurnByTurnProgress,
    tripStatus,
    bottomPadding,
    previewMode = false,
}: MapProps) {
    const [routeData, setRouteData] = useState<RouteData | null>(null);
    const [recenterSignal, setRecenterSignal] = useState(0);

    const isRequesting = tripStatus === 'REQUESTING';
    const isAccepted = tripStatus === 'ACCEPTED';
    const isArrived = tripStatus === 'ARRIVED';
    const isTripInProgress = tripStatus === 'IN_PROGRESS';

    const effectiveDriverPos: [number, number] | null =
        driverLocation && Number.isFinite(driverLocation.lat) && Number.isFinite(driverLocation.lng)
            ? [driverLocation.lat, driverLocation.lng]
            : null;

    const routeConfig = useMemo<{
        start: { lat: number; lng: number } | null;
        end: { lat: number; lng: number } | null;
        mode: RouteVisualMode;
    }>(() => {
        if (isRequesting && offeredDriver && (pickupLocation || userLocation)) {
            return {
                start: { lat: offeredDriver.lat, lng: offeredDriver.lng },
                end: pickupLocation || userLocation || null,
                mode: 'offer',
            };
        }
        if (isRequesting) {
            return { start: null, end: null, mode: 'offer' };
        }
        if (isAccepted && driverLocation && (pickupLocation || userLocation)) {
            return {
                start: driverLocation,
                end: pickupLocation || userLocation || null,
                mode: 'pickup',
            };
        }
        if (isArrived) {
            return { start: null, end: null, mode: 'arrived' };
        }
        if (isTripInProgress && destinationLocation) {
            return {
                start: driverLocation || pickupLocation || userLocation || null,
                end: destinationLocation,
                mode: 'trip',
            };
        }
        if (destinationLocation && (pickupLocation || userLocation)) {
            return {
                start: pickupLocation || userLocation || null,
                end: destinationLocation,
                mode: 'trip',
            };
        }
        return { start: null, end: null, mode: 'trip' };
    }, [
        isRequesting,
        isAccepted,
        isArrived,
        isTripInProgress,
        offeredDriver,
        driverLocation,
        pickupLocation,
        userLocation,
        destinationLocation,
    ]);

    const activeRouteKey = useMemo(() => {
        if (!routeConfig.start || !routeConfig.end) return null;
        // When following turn-by-turn, avoid invalidating routeKey on small GPS drift (rerouting handles >75m deviation).
        const startKey = onTurnByTurnProgress
            ? `${routeConfig.start.lat.toFixed(2)},${routeConfig.start.lng.toFixed(2)}`
            : `${routeConfig.start.lat.toFixed(4)},${routeConfig.start.lng.toFixed(4)}`;
        const stopsKey = waypoints && waypoints.length > 0
            ? `|w:${waypoints.map((w) => `${w.lat.toFixed(4)},${w.lng.toFixed(4)}`).join(';')}`
            : '';
        return `${routeConfig.mode}:${startKey}->${routeConfig.end.lat.toFixed(4)},${routeConfig.end.lng.toFixed(4)}${stopsKey}`;
    }, [routeConfig.start, routeConfig.end, routeConfig.mode, onTurnByTurnProgress, waypoints]);

    const displayedRoute = activeRouteKey && routeData?.key === activeRouteKey ? routeData.coords : [];
    const currentBounds = activeRouteKey && routeData?.key === activeRouteKey ? routeData.bounds : null;
    const focusPoint = pickingLocation || pickupLocation || userLocation || driverLocation || null;

    const routeEtaMinutes =
        routeConfig.mode === 'offer'
            ? candidateEtaMinutes ?? (activeRouteKey && routeData?.key === activeRouteKey ? routeData.durationMinutes : null)
            : tripEtaMinutes ?? (activeRouteKey && routeData?.key === activeRouteKey ? routeData.durationMinutes : null);

    const routeMidpoint: [number, number] | null =
        displayedRoute.length >= 2 && routeEtaMinutes
            ? displayedRoute[Math.floor(displayedRoute.length / 2)]
            : null;

    const midpointIcon = useMemo(
        () => (routeEtaMinutes ? buildEtaPillIcon(routeEtaMinutes) : null),
        [routeEtaMinutes]
    );

    const [mapboxFallbackActive, setMapboxFallbackActive] = useState(false);
    const mapboxErrorCountRef = useRef(0);

    const tileConfig = useMemo(
        () => getMapTileConfig(mapboxFallbackActive ? { mapboxToken: '' } : undefined),
        [mapboxFallbackActive]
    );

    const showIdleSurroundingVehicles = !isAccepted && !isArrived && !isTripInProgress;
    const idleDriversFiltered = (otherDrivers ?? []).filter(
        (d) =>
            Number.isFinite(d.lat)
            && Number.isFinite(d.lng)
            && d.id !== offeredDriver?.id
    );

    return (
        <div className={`w-full h-full relative z-0 ${tileConfig.isCustomTiles ? 'elift-map-custom' : 'elift-map-osm'}`}>
            <MapContainer
                center={userLocation ? [userLocation.lat, userLocation.lng] : [-25.9692, 32.5732]}
                zoom={previewMode ? 15 : 16}
                style={{ height: '100%', width: '100%' }}
                zoomControl={false}
                scrollWheelZoom={!previewMode}
                dragging={!previewMode}
                doubleClickZoom={!previewMode}
                touchZoom={!previewMode}
                attributionControl={!previewMode}
                className="z-0"
            >
                <TileLayer
                    key={tileConfig.url}
                    url={tileConfig.url}
                    attribution={tileConfig.attribution}
                    eventHandlers={{
                        tileerror: () => {
                            if (!tileConfig.isMapbox || mapboxFallbackActive) return;
                            mapboxErrorCountRef.current += 1;
                            if (mapboxErrorCountRef.current >= 3) {
                                markMapboxQuotaLimited();
                                setMapboxFallbackActive(true);
                            }
                        },
                    }}
                />

                <MapController
                    routeStart={routeConfig.start}
                    routeEnd={routeConfig.end}
                    routeKey={activeRouteKey}
                    routeMode={routeConfig.mode}
                    waypoints={waypoints}
                    focusPoint={focusPoint}
                    driverLocation={driverLocation}
                    followDriver={followDriver}
                    wantTurnByTurn={Boolean(onTurnByTurnProgress)}
                    onTurnByTurnProgress={onTurnByTurnProgress}
                    routeData={routeData}
                    tripStatus={tripStatus}
                    onMapClick={onMapClick}
                    onRouteLoaded={setRouteData}
                    currentBounds={currentBounds}
                    bottomPadding={bottomPadding}
                    recenterSignal={recenterSignal}
                />

                {/* Route Styling by State */}
                {displayedRoute.length > 0 && routeConfig.mode === 'offer' && (
                    <Polyline
                        positions={displayedRoute}
                        color="#10d772"
                        weight={4.5}
                        opacity={0.95}
                        dashArray="9 9"
                        className="elift-route-offer"
                    />
                )}

                {displayedRoute.length > 0 && routeConfig.mode === 'pickup' && (
                    <>
                        <Polyline positions={displayedRoute} color="#101b0d" weight={8} opacity={0.18} />
                        <Polyline positions={displayedRoute} color="#10d772" weight={5} opacity={0.95} />
                    </>
                )}

                {displayedRoute.length > 0 && routeConfig.mode === 'trip' && (
                    <>
                        <Polyline positions={displayedRoute} color="#10d772" weight={9} opacity={0.22} />
                        <Polyline positions={displayedRoute} color="#101b0d" weight={4.5} opacity={0.92} />
                    </>
                )}

                {/* Route Midpoint ETA Floating Pill (Screen 2 / In Progress) */}
                {routeMidpoint && midpointIcon && routeConfig.mode !== 'offer' && routeConfig.mode !== 'pickup' && (
                    <Marker position={routeMidpoint} icon={midpointIcon} interactive={false} zIndexOffset={300} />
                )}

                {/* Passenger Live Dot / Radar Halo */}
                {isRequesting && (pickupLocation || userLocation) ? (
                    <Marker
                        position={[
                            (pickupLocation || userLocation)!.lat,
                            (pickupLocation || userLocation)!.lng,
                        ]}
                        icon={requestingRadarIcon}
                        zIndexOffset={180}
                    />
                ) : userLocation ? (
                    <Marker position={[userLocation.lat, userLocation.lng]} icon={userIcon} zIndexOffset={160} />
                ) : null}

                {/* Geometric Pickup Pin */}
                {pickupLocation && pickupLocation.lat && pickupLocation.lng && !isTripInProgress && !isRequesting && (
                    <Marker position={[pickupLocation.lat, pickupLocation.lng]} icon={pickupPinIcon} zIndexOffset={190} />
                )}

                {/* Geometric Destination Pin */}
                {destinationLocation && destinationLocation.lat && destinationLocation.lng && !isRequesting && (
                    <Marker position={[destinationLocation.lat, destinationLocation.lng]} icon={destinationPinIcon} zIndexOffset={195} />
                )}

                {/* Map Picker Active Pin */}
                {pickingLocation && Number.isFinite(pickingLocation.lat) && Number.isFinite(pickingLocation.lng) && (
                    <Marker position={[pickingLocation.lat, pickingLocation.lng]} icon={pickupPinIcon} zIndexOffset={220} />
                )}

                {/* Candidate Driver in REQUESTING (eLift Green + • • • pill) */}
                {isRequesting && offeredDriver && Number.isFinite(offeredDriver.lat) && Number.isFinite(offeredDriver.lng) && (
                    <VehicleMarker
                        key={`offered-${offeredDriver.id}`}
                        position={[offeredDriver.lat, offeredDriver.lng]}
                        bearing={offeredDriver.bearing ?? 0}
                        type={offeredDriver.serviceType ?? driverServiceType}
                        visualState="candidate"
                        showThinkingDots
                        etaText={routeEtaMinutes ? `${routeEtaMinutes} min` : null}
                    />
                )}

                {/* Assigned Driver during ACCEPTED / ARRIVED / IN_PROGRESS (eLift Green) */}
                {effectiveDriverPos && (
                    <VehicleMarker
                        position={effectiveDriverPos}
                        bearing={driverBearing}
                        type={driverServiceType}
                        visualState="active"
                        etaText={isAccepted && tripEtaMinutes ? `${tripEtaMinutes} min` : null}
                    />
                )}

                {/* Surrounding Idle Drivers (Pearl White) */}
                {showIdleSurroundingVehicles && idleDriversFiltered.map((driver) => (
                    <VehicleMarker
                        key={driver.id}
                        position={[driver.lat, driver.lng]}
                        bearing={driver.bearing ?? 0}
                        type={driver.serviceType ?? 'drive'}
                        visualState="idle"
                    />
                ))}
            </MapContainer>

            {/* Minimal White Circular GPS Recenter Button (replaces Leaflet blue +/- controls) */}
            {!previewMode && (
                <button
                    type="button"
                    onClick={() => setRecenterSignal((n) => n + 1)}
                    aria-label="Centrar mapa na localização"
                    title="Centrar GPS"
                    className="absolute top-[68px] right-3 z-[410] w-10 h-10 rounded-full bg-white/95 backdrop-blur-sm border border-gray-200/80 shadow-md flex items-center justify-center text-[#101b0d] hover:border-[#10d772] active:scale-95 transition-all"
                >
                    <LocateFixed size={18} />
                </button>
            )}
        </div>
    );
}
