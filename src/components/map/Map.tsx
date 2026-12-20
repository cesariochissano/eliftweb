import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { LocateFixed } from 'lucide-react';
import maplibreWorkerUrl from './maplibre-worker?worker&url';

import VehicleMarker from './VehicleMarker';
import type { VehicleServiceType } from './VehicleMarker';
import {
    buildDestinationPinElement,
    buildEtaPillElement,
    buildMapPickPinElement,
    buildPickupPinElement,
    buildUserPinElement,
} from './map-icons';
import {
    buildRasterFallbackStyle,
    findFirstSymbolLayerId,
    getRoutePaintSpec,
    isWebGLSupported,
    loadEliftMapStyle,
    type MapLibreLayerLike,
    type RouteVisualMode,
} from '../../services/map-style.service';
import {
    computeNavigationProgress,
    fetchTurnByTurnRoute,
    type NavigationProgress,
    type TurnByTurnRoute,
} from '../../services/navigation-routing.service';
import { fetchRoadRoute } from '../../services/routing.service';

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

interface RouteData {
    key: string;
    coordsLngLat: [number, number][];
    bounds: maplibregl.LngLatBounds;
    durationMinutes: number | null;
    turnByTurn?: TurnByTurnRoute;
}

const DEFAULT_MAPUTO_CENTER: [number, number] = [32.5732, -25.9692]; // [lng, lat]
const ROUTE_SOURCE_ID = 'elift-route-source';
const ROUTE_CASING_LAYER_ID = 'elift-route-casing';
const ROUTE_CORE_LAYER_ID = 'elift-route-core';
const ROUTE_OFFER_LAYER_ID = 'elift-route-offer';
const BUILDINGS_3D_LAYER_ID = 'elift-3d-buildings';

const OFFER_DASH_SEQUENCE: number[][] = [
    [0, 3, 2],
    [0.5, 3, 1.5],
    [1, 3, 1],
    [1.5, 3, 0.5],
    [2, 3, 0],
    [0, 0.5, 2, 2.5],
    [0, 1, 2, 2],
    [0, 1.5, 2, 1.5],
];

function isValidCoordPair(loc?: { lat: number; lng: number } | null): loc is { lat: number; lng: number } {
    return Boolean(
        loc
        && typeof loc.lat === 'number'
        && typeof loc.lng === 'number'
        && Number.isFinite(loc.lat)
        && Number.isFinite(loc.lng)
        && (loc.lat !== 0 || loc.lng !== 0)
    );
}

function buildLngLatBounds(coordsLngLat: [number, number][]): maplibregl.LngLatBounds {
    const bounds = new maplibregl.LngLatBounds();
    for (const coord of coordsLngLat) {
        bounds.extend(coord);
    }
    return bounds;
}

function ensureRouteLayers(map: maplibregl.Map): void {
    const style = map.getStyle();
    if (!style) return;

    if (!map.getSource(ROUTE_SOURCE_ID)) {
        map.addSource(ROUTE_SOURCE_ID, {
            type: 'geojson',
            data: {
                type: 'FeatureCollection',
                features: [],
            },
        });
    }

    const beforeId = findFirstSymbolLayerId((style.layers || []) as MapLibreLayerLike[]);
    const spec = getRoutePaintSpec('trip');

    if (!map.getLayer(ROUTE_CASING_LAYER_ID)) {
        map.addLayer(
            {
                id: ROUTE_CASING_LAYER_ID,
                type: 'line',
                source: ROUTE_SOURCE_ID,
                layout: {
                    'line-join': 'round',
                    'line-cap': 'round',
                    visibility: 'none',
                },
                paint: {
                    'line-color': spec.casingColor,
                    'line-width': spec.casingWidth,
                },
            },
            beforeId
        );
    }

    if (!map.getLayer(ROUTE_CORE_LAYER_ID)) {
        map.addLayer(
            {
                id: ROUTE_CORE_LAYER_ID,
                type: 'line',
                source: ROUTE_SOURCE_ID,
                layout: {
                    'line-join': 'round',
                    'line-cap': 'round',
                    visibility: 'none',
                },
                paint: {
                    'line-width': spec.coreWidth,
                    'line-color': spec.coreColor,
                },
            },
            beforeId
        );
    }

    if (!map.getLayer(ROUTE_OFFER_LAYER_ID)) {
        map.addLayer(
            {
                id: ROUTE_OFFER_LAYER_ID,
                type: 'line',
                source: ROUTE_SOURCE_ID,
                layout: {
                    'line-join': 'round',
                    'line-cap': 'round',
                    visibility: 'none',
                },
                paint: {
                    'line-color': '#10d772',
                    'line-width': 4.5,
                    'line-dasharray': [2, 2],
                },
            },
            beforeId
        );
    }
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
    bottomPadding = 60,
    previewMode = false,
}: MapProps) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<maplibregl.Map | null>(null);
    const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);
    const [styleRevision, setStyleRevision] = useState(0);
    const [webglUnavailable, setWebglUnavailable] = useState(false);

    const [routeData, setRouteData] = useState<RouteData | null>(null);
    const [recenterSignal, setRecenterSignal] = useState(0);
    // Passenger defaults to fast 2D; Driver active navigation defaults to 3D with manual 2D/3D toggle
    const [is3dEnabled, setIs3dEnabled] = useState(() => Boolean(followDriver));
    const [rerouteNonce, setRerouteNonce] = useState(0);

    const lastCameraKeyRef = useRef<string>('');
    const lastRerouteMsRef = useRef<number>(0);
    const fallbackAppliedRef = useRef<boolean>(false);
    const tileErrorsRef = useRef<number>(0);

    // Marker refs managed imperatively over MapLibre instance
    const userMarkerRef = useRef<maplibregl.Marker | null>(null);
    const pickupMarkerRef = useRef<maplibregl.Marker | null>(null);
    const destMarkerRef = useRef<maplibregl.Marker | null>(null);
    const pickMarkerRef = useRef<maplibregl.Marker | null>(null);
    const etaMarkerRef = useRef<maplibregl.Marker | null>(null);

    const isRequesting = tripStatus === 'REQUESTING';
    const isAccepted = tripStatus === 'ACCEPTED';
    const isArrived = tripStatus === 'ARRIVED';
    const isTripInProgress = tripStatus === 'IN_PROGRESS';

    const effectiveDriverPos: [number, number] | null = isValidCoordPair(driverLocation)
        ? [driverLocation.lat, driverLocation.lng]
        : null;

    const routeConfig = useMemo<{
        start: { lat: number; lng: number } | null;
        end: { lat: number; lng: number } | null;
        mode: RouteVisualMode;
    }>(() => {
        if (isRequesting && offeredDriver && (isValidCoordPair(pickupLocation) || isValidCoordPair(userLocation))) {
            return {
                start: { lat: offeredDriver.lat, lng: offeredDriver.lng },
                end: (isValidCoordPair(pickupLocation) ? pickupLocation : userLocation) ?? null,
                mode: 'offer',
            };
        }
        if (isRequesting) {
            if (isValidCoordPair(destinationLocation) && (isValidCoordPair(pickupLocation) || isValidCoordPair(userLocation))) {
                return {
                    start: (isValidCoordPair(pickupLocation) ? pickupLocation : userLocation) ?? null,
                    end: destinationLocation,
                    mode: 'trip',
                };
            }
            return { start: null, end: null, mode: 'offer' };
        }
        if (isAccepted && isValidCoordPair(driverLocation) && (isValidCoordPair(pickupLocation) || isValidCoordPair(userLocation))) {
            return {
                start: driverLocation,
                end: (isValidCoordPair(pickupLocation) ? pickupLocation : userLocation) ?? null,
                mode: 'pickup',
            };
        }
        if (isArrived) {
            return { start: null, end: null, mode: 'arrived' };
        }
        if (isTripInProgress && isValidCoordPair(destinationLocation)) {
            return {
                start: (isValidCoordPair(driverLocation)
                    ? driverLocation
                    : isValidCoordPair(pickupLocation)
                        ? pickupLocation
                        : userLocation) ?? null,
                end: destinationLocation,
                mode: 'trip',
            };
        }
        if (isValidCoordPair(destinationLocation) && (isValidCoordPair(pickupLocation) || isValidCoordPair(userLocation))) {
            return {
                start: (isValidCoordPair(pickupLocation) ? pickupLocation : userLocation) ?? null,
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
        const startKey = onTurnByTurnProgress
            ? `${routeConfig.start.lat.toFixed(2)},${routeConfig.start.lng.toFixed(2)}`
            : `${routeConfig.start.lat.toFixed(4)},${routeConfig.start.lng.toFixed(4)}`;
        const stopsKey = waypoints && waypoints.length > 0
            ? `|w:${waypoints.map((w) => `${w.lat.toFixed(4)},${w.lng.toFixed(4)}`).join(';')}`
            : '';
        return `${routeConfig.mode}:${startKey}->${routeConfig.end.lat.toFixed(4)},${routeConfig.end.lng.toFixed(4)}${stopsKey}`;
    }, [routeConfig.start, routeConfig.end, routeConfig.mode, onTurnByTurnProgress, waypoints]);

    const activeRoute = activeRouteKey && routeData?.key === activeRouteKey ? routeData : null;
    const displayedCoordsLngLat = useMemo(
        () => activeRoute?.coordsLngLat ?? [],
        [activeRoute]
    );
    const currentBounds = activeRoute?.bounds ?? null;

    const isNavDriverMode = Boolean(followDriver || onTurnByTurnProgress);

    const focusPoint = useMemo(() => {
        if (isValidCoordPair(pickingLocation)) return pickingLocation;
        if (isNavDriverMode && (isAccepted || isArrived || isTripInProgress) && isValidCoordPair(driverLocation)) {
            return driverLocation;
        }
        if (isValidCoordPair(pickupLocation)) return pickupLocation;
        if (isValidCoordPair(userLocation)) return userLocation;
        if (isValidCoordPair(driverLocation)) return driverLocation;
        return null;
    }, [pickingLocation, isNavDriverMode, isAccepted, isArrived, isTripInProgress, pickupLocation, userLocation, driverLocation]);

    const routeEtaMinutes =
        routeConfig.mode === 'offer'
            ? candidateEtaMinutes ?? activeRoute?.durationMinutes ?? null
            : tripEtaMinutes ?? activeRoute?.durationMinutes ?? null;

    const routeMidpointLngLat: [number, number] | null =
        displayedCoordsLngLat.length >= 2 && routeEtaMinutes
            ? displayedCoordsLngLat[Math.floor(displayedCoordsLngLat.length / 2)]
            : null;

    // 1. Initialize MapLibre GL JS 3D Map instance
    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        if (!isWebGLSupported()) {
            setWebglUnavailable(true);
            return;
        }

        let isMounted = true;
        let map: maplibregl.Map | null = null;
        let resizeObserver: ResizeObserver | null = null;

        const init = async () => {
            const style = await loadEliftMapStyle();
            if (!isMounted || !containerRef.current) return;

            const startCenter: [number, number] = isValidCoordPair(userLocation)
                ? [userLocation.lng, userLocation.lat]
                : isValidCoordPair(pickupLocation)
                    ? [pickupLocation.lng, pickupLocation.lat]
                    : DEFAULT_MAPUTO_CENTER;

            try {
                if (typeof maplibregl.setWorkerUrl === 'function' && maplibreWorkerUrl) {
                    maplibregl.setWorkerUrl(maplibreWorkerUrl);
                }
                map = new maplibregl.Map({
                    container: containerRef.current,
                    style: style as unknown as maplibregl.StyleSpecification,
                    center: startCenter,
                    zoom: previewMode ? 15.8 : (followDriver ? 17.5 : 15.8),
                    pitch: is3dEnabled ? (followDriver ? 54 : 26) : 0,
                    bearing: 0,
                    interactive: !previewMode,
                    fadeDuration: 150,
                    attributionControl: previewMode ? false : { compact: true },
                    canvasContextAttributes: { antialias: true },
                });
            } catch {
                if (isMounted) setWebglUnavailable(true);
                return;
            }

            mapRef.current = map;

            const handleStyleReady = () => {
                if (!map || !isMounted) return;
                ensureRouteLayers(map);
                if (map.getLayer(BUILDINGS_3D_LAYER_ID)) {
                    map.setLayoutProperty(BUILDINGS_3D_LAYER_ID, 'visibility', is3dEnabled ? 'visible' : 'none');
                }
                setMapInstance(map);
                setStyleRevision((r) => r + 1);
            };

            map.on('load', handleStyleReady);
            map.on('style.load', handleStyleReady);

            map.on('error', (event) => {
                if (!map || !isMounted || fallbackAppliedRef.current) return;
                const sourceId = (event as unknown as { sourceId?: string }).sourceId;
                if (sourceId === ROUTE_SOURCE_ID) return;
                tileErrorsRef.current += 1;
                if (tileErrorsRef.current >= 4) {
                    fallbackAppliedRef.current = true;
                    map.setStyle(buildRasterFallbackStyle() as unknown as maplibregl.StyleSpecification);
                }
            });

            if (typeof ResizeObserver !== 'undefined') {
                resizeObserver = new ResizeObserver(() => {
                    map?.resize();
                });
                resizeObserver.observe(container);
            }
        };

        void init();

        return () => {
            isMounted = false;
            resizeObserver?.disconnect();
            userMarkerRef.current?.remove();
            pickupMarkerRef.current?.remove();
            destMarkerRef.current?.remove();
            pickMarkerRef.current?.remove();
            etaMarkerRef.current?.remove();
            map?.remove();
            mapRef.current = null;
            setMapInstance(null);
        };
        // Only recreate WebGL canvas when previewMode toggles or component mounts
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [previewMode]);

    // 2. Map Click Handler (for map-pick pin placement)
    useEffect(() => {
        if (!mapInstance || !onMapClick) return;
        const handleClick = (e: maplibregl.MapMouseEvent) => {
            onMapClick(e.lngLat.lat, e.lngLat.lng);
        };
        mapInstance.on('click', handleClick);
        return () => {
            mapInstance.off('click', handleClick);
        };
    }, [mapInstance, onMapClick]);

    // 3. Fetch OSRM / Turn-by-Turn route geometry
    useEffect(() => {
        if (!routeConfig.start || !routeConfig.end || !activeRouteKey) {
            onTurnByTurnProgress?.(null);
            return;
        }

        const controller = new AbortController();
        const start = routeConfig.start;
        const end = routeConfig.end;
        const targetLabel = routeConfig.mode === 'pickup' ? 'recolha' : 'destino';

        const fetchRoute = async () => {
            try {
                if (onTurnByTurnProgress) {
                    const tbt = await fetchTurnByTurnRoute({
                        start,
                        end,
                        waypoints,
                        targetLabel,
                        signal: controller.signal,
                    });
                    const coordsLngLat = tbt.coords.map(([lat, lng]) => [lng, lat] as [number, number]);
                    const bounds = buildLngLatBounds(coordsLngLat);
                    const durationMinutes = Math.max(1, Math.round(tbt.totalDurationSeconds / 60));
                    setRouteData({ key: activeRouteKey, coordsLngLat, bounds, durationMinutes, turnByTurn: tbt });
                    onTurnByTurnProgress(computeNavigationProgress(tbt, driverLocation || start, targetLabel));
                    return;
                }

                const road = await fetchRoadRoute({
                    start,
                    end,
                    waypoints,
                    signal: controller.signal,
                });
                const bounds = buildLngLatBounds(road.coordsLngLat);
                const durationMinutes =
                    road.durationSeconds > 0 ? Math.max(1, Math.round(road.durationSeconds / 60)) : null;
                setRouteData((prev) => {
                    if (road.source === 'fallback' && prev?.key === activeRouteKey && prev.coordsLngLat.length > 2) {
                        return prev;
                    }
                    return {
                        key: activeRouteKey,
                        coordsLngLat: road.coordsLngLat,
                        bounds,
                        durationMinutes,
                    };
                });
            } catch (error: unknown) {
                if (!(error instanceof Error && error.name === 'AbortError')) {
                    const fallbackLngLat: [number, number][] = [
                        [start.lng, start.lat],
                        [end.lng, end.lat],
                    ];
                    const bounds = buildLngLatBounds(fallbackLngLat);
                    setRouteData((prev) => {
                        if (prev?.key === activeRouteKey && prev.coordsLngLat.length > 2) {
                            return prev;
                        }
                        return { key: activeRouteKey, coordsLngLat: fallbackLngLat, bounds, durationMinutes: null };
                    });
                }
            }
        };

        void fetchRoute();
        return () => controller.abort();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeRouteKey, Boolean(onTurnByTurnProgress), rerouteNonce]);

    // 4. Sync Route GeoJSON and eLift Green Styling on MapLibre
    useEffect(() => {
        if (!mapInstance) return;
        ensureRouteLayers(mapInstance);

        const source = mapInstance.getSource(ROUTE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
        if (!source) return;

        if (displayedCoordsLngLat.length < 2) {
            source.setData({ type: 'FeatureCollection', features: [] });
            for (const layerId of [ROUTE_CASING_LAYER_ID, ROUTE_CORE_LAYER_ID, ROUTE_OFFER_LAYER_ID]) {
                if (mapInstance.getLayer(layerId)) {
                    mapInstance.setLayoutProperty(layerId, 'visibility', 'none');
                }
            }
            return;
        }

        source.setData({
            type: 'FeatureCollection',
            features: [
                {
                    type: 'Feature',
                    properties: {},
                    geometry: {
                        type: 'LineString',
                        coordinates: displayedCoordsLngLat,
                    },
                },
            ],
        });

        const spec = getRoutePaintSpec(routeConfig.mode);
        const isOffer = routeConfig.mode === 'offer';

        if (mapInstance.getLayer(ROUTE_CASING_LAYER_ID)) {
            mapInstance.setPaintProperty(ROUTE_CASING_LAYER_ID, 'line-color', spec.casingColor);
            mapInstance.setPaintProperty(ROUTE_CASING_LAYER_ID, 'line-width', spec.casingWidth);
            mapInstance.setLayoutProperty(ROUTE_CASING_LAYER_ID, 'visibility', isOffer ? 'none' : 'visible');
        }
        if (mapInstance.getLayer(ROUTE_CORE_LAYER_ID)) {
            mapInstance.setPaintProperty(ROUTE_CORE_LAYER_ID, 'line-width', spec.coreWidth);
            mapInstance.setPaintProperty(ROUTE_CORE_LAYER_ID, 'line-color', spec.coreColor);
            mapInstance.setLayoutProperty(ROUTE_CORE_LAYER_ID, 'visibility', isOffer ? 'none' : 'visible');
        }
        if (mapInstance.getLayer(ROUTE_OFFER_LAYER_ID)) {
            mapInstance.setLayoutProperty(ROUTE_OFFER_LAYER_ID, 'visibility', isOffer ? 'visible' : 'none');
        }
    }, [mapInstance, styleRevision, displayedCoordsLngLat, routeConfig.mode]);

    // Animated dash flow on 'offer' candidate route
    useEffect(() => {
        if (!mapInstance || routeConfig.mode !== 'offer' || displayedCoordsLngLat.length < 2) return;
        let stepIdx = 0;
        const timerId = window.setInterval(() => {
            if (!mapInstance.getLayer(ROUTE_OFFER_LAYER_ID)) return;
            stepIdx = (stepIdx + 1) % OFFER_DASH_SEQUENCE.length;
            mapInstance.setPaintProperty(ROUTE_OFFER_LAYER_ID, 'line-dasharray', OFFER_DASH_SEQUENCE[stepIdx]);
        }, 120);
        return () => window.clearInterval(timerId);
    }, [mapInstance, routeConfig.mode, displayedCoordsLngLat.length]);

    // 5. Turn-by-Turn progress + 3D driver-follow camera + off-route recalculation
    useEffect(() => {
        if (!onTurnByTurnProgress || !activeRoute?.turnByTurn || !isValidCoordPair(driverLocation)) return;
        const targetLabel = routeConfig.mode === 'pickup' ? 'recolha' : 'destino';
        const progress = computeNavigationProgress(activeRoute.turnByTurn, driverLocation, targetLabel);
        onTurnByTurnProgress(progress);

        if (mapInstance && followDriver) {
            mapInstance.easeTo({
                center: [driverLocation.lng, driverLocation.lat],
                zoom: 17.6,
                pitch: is3dEnabled ? 54 : 0,
                bearing: driverBearing,
                duration: 600,
                essential: true,
            });
        }

        if (progress.isOffRoute && Date.now() - lastRerouteMsRef.current > 10_000) {
            lastRerouteMsRef.current = Date.now();
            setRerouteNonce((n) => n + 1);
        }
    }, [
        mapInstance,
        driverLocation,
        driverBearing,
        activeRoute,
        routeConfig.mode,
        followDriver,
        is3dEnabled,
        onTurnByTurnProgress,
    ]);

    // 6. Smart 3D Camera Framing (Home passenger centering + Route bounds + 2D/3D pitch)
    useEffect(() => {
        if (!mapInstance) return;

        if (currentBounds && activeRouteKey) {
            if (followDriver && isValidCoordPair(driverLocation)) {
                const key = `nav:${activeRouteKey}:${is3dEnabled}`;
                if (lastCameraKeyRef.current !== key) {
                    lastCameraKeyRef.current = key;
                    mapInstance.easeTo({
                        center: [driverLocation.lng, driverLocation.lat],
                        zoom: 17.6,
                        pitch: is3dEnabled ? 54 : 0,
                        bearing: driverBearing,
                        duration: 750,
                    });
                }
                return;
            }

            const boundsKey = `bounds:${activeRouteKey}:${Math.round(bottomPadding)}`;
            if (lastCameraKeyRef.current !== boundsKey) {
                lastCameraKeyRef.current = boundsKey;
                mapInstance.fitBounds(currentBounds, {
                    padding: { top: 68, right: 44, bottom: Math.max(60, bottomPadding), left: 44 },
                    pitch: is3dEnabled ? 28 : 0,
                    bearing: 0,
                    maxZoom: 16.8,
                    duration: 750,
                });
            }
            return;
        }

        if (focusPoint) {
            const zoomTarget = previewMode
                ? 15.8
                : isNavDriverMode && (isAccepted || isArrived || isTripInProgress)
                    ? 17.6
                    : isRequesting
                        ? 15.5
                        : isArrived
                            ? 17.6
                            : 16.0;
            const pitchTarget = is3dEnabled ? (isNavDriverMode ? 54 : 26) : 0;
            const bearingTarget = isNavDriverMode && followDriver ? driverBearing : 0;
            const key = `focus:${previewMode ? 'home' : tripStatus || 'IDLE'}:${focusPoint.lat.toFixed(4)},${focusPoint.lng.toFixed(4)}:${is3dEnabled}`;
            if (lastCameraKeyRef.current !== key) {
                const isFirstHomeSnap = previewMode && lastCameraKeyRef.current === '';
                lastCameraKeyRef.current = key;
                if (isFirstHomeSnap) {
                    mapInstance.jumpTo({
                        center: [focusPoint.lng, focusPoint.lat],
                        zoom: zoomTarget,
                        pitch: pitchTarget,
                        bearing: bearingTarget,
                    });
                } else {
                    mapInstance.easeTo({
                        center: [focusPoint.lng, focusPoint.lat],
                        zoom: zoomTarget,
                        pitch: pitchTarget,
                        bearing: bearingTarget,
                        duration: 750,
                    });
                }
            }
        }
    }, [
        mapInstance,
        styleRevision,
        currentBounds,
        activeRouteKey,
        focusPoint,
        bottomPadding,
        previewMode,
        tripStatus,
        isRequesting,
        isAccepted,
        isArrived,
        isTripInProgress,
        isNavDriverMode,
        followDriver,
        driverLocation,
        driverBearing,
        is3dEnabled,
    ]);

    // Sync pitch & 3D buildings visibility instantly when toggling 3D/2D button manually
    useEffect(() => {
        if (!mapInstance || previewMode) return;
        if (mapInstance.getLayer(BUILDINGS_3D_LAYER_ID)) {
            mapInstance.setLayoutProperty(BUILDINGS_3D_LAYER_ID, 'visibility', is3dEnabled ? 'visible' : 'none');
        }
        const targetPitch = is3dEnabled ? (followDriver ? 54 : 26) : 0;
        mapInstance.easeTo({
            pitch: targetPitch,
            bearing: is3dEnabled && followDriver ? driverBearing : 0,
            duration: 450,
        });
        // Triggered intentionally only when user toggles 3D/2D
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [is3dEnabled, styleRevision]);

    // Recenter button effect
    useEffect(() => {
        if (!mapInstance || recenterSignal === 0) return;
        if (followDriver && isValidCoordPair(driverLocation)) {
            mapInstance.easeTo({
                center: [driverLocation.lng, driverLocation.lat],
                zoom: 17.6,
                pitch: is3dEnabled ? 54 : 0,
                bearing: driverBearing,
                duration: 600,
            });
        } else if (currentBounds) {
            mapInstance.fitBounds(currentBounds, {
                padding: { top: 68, right: 44, bottom: Math.max(60, bottomPadding), left: 44 },
                pitch: is3dEnabled ? 30 : 0,
                bearing: 0,
                maxZoom: 16.8,
                duration: 600,
            });
        } else if (focusPoint) {
            mapInstance.easeTo({
                center: [focusPoint.lng, focusPoint.lat],
                zoom: 16.2,
                pitch: is3dEnabled ? 28 : 0,
                bearing: 0,
                duration: 600,
            });
        }
    }, [
        mapInstance,
        recenterSignal,
        currentBounds,
        focusPoint,
        driverLocation,
        driverBearing,
        followDriver,
        bottomPadding,
        is3dEnabled,
    ]);

    // 7. User Position / Radar Halo Marker (Always clear on Home + Search + Requesting)
    const userMarkerRequestingRef = useRef<boolean | null>(null);
    useEffect(() => {
        if (!mapInstance) {
            userMarkerRef.current?.remove();
            userMarkerRef.current = null;
            userMarkerRequestingRef.current = null;
            return;
        }

        const targetCoord = isRequesting
            ? (isValidCoordPair(pickupLocation) ? pickupLocation : userLocation)
            : userLocation;

        if (!isValidCoordPair(targetCoord)) {
            userMarkerRef.current?.remove();
            userMarkerRef.current = null;
            userMarkerRequestingRef.current = null;
            return;
        }

        if (userMarkerRef.current && userMarkerRequestingRef.current === isRequesting) {
            userMarkerRef.current.setLngLat([targetCoord.lng, targetCoord.lat]);
            return;
        }

        userMarkerRef.current?.remove();
        const el = buildUserPinElement({ isRequesting });
        el.style.zIndex = '4';
        userMarkerRequestingRef.current = isRequesting;
        userMarkerRef.current = new maplibregl.Marker({
            element: el,
            anchor: 'center',
            rotationAlignment: 'viewport',
            pitchAlignment: 'viewport',
        })
            .setLngLat([targetCoord.lng, targetCoord.lat])
            .addTo(mapInstance);
    }, [mapInstance, isRequesting, pickupLocation, userLocation]);

    useEffect(() => {
        return () => {
            userMarkerRef.current?.remove();
            userMarkerRef.current = null;
            userMarkerRequestingRef.current = null;
        };
    }, [mapInstance]);

    // 8. Pickup Pin (non-square Halo Target)
    useEffect(() => {
        pickupMarkerRef.current?.remove();
        pickupMarkerRef.current = null;
        if (!mapInstance || !isValidCoordPair(pickupLocation) || isTripInProgress || isRequesting) return;

        const el = buildPickupPinElement(isAccepted ? 'Recolha' : undefined);
        el.style.zIndex = '4';
        pickupMarkerRef.current = new maplibregl.Marker({
            element: el,
            anchor: 'bottom',
            offset: [0, 3],
            rotationAlignment: 'viewport',
            pitchAlignment: 'viewport',
        })
            .setLngLat([pickupLocation.lng, pickupLocation.lat])
            .addTo(mapInstance);

        return () => {
            pickupMarkerRef.current?.remove();
            pickupMarkerRef.current = null;
        };
    }, [mapInstance, pickupLocation, isTripInProgress, isRequesting, isAccepted]);

    // 9. Destination Pin (Teardrop Flag Pin, zero squares)
    useEffect(() => {
        destMarkerRef.current?.remove();
        destMarkerRef.current = null;
        if (!mapInstance || !isValidCoordPair(destinationLocation)) return;

        const el = buildDestinationPinElement();
        el.style.zIndex = '4';
        destMarkerRef.current = new maplibregl.Marker({
            element: el,
            anchor: 'bottom',
            offset: [0, 4],
            rotationAlignment: 'viewport',
            pitchAlignment: 'viewport',
        })
            .setLngLat([destinationLocation.lng, destinationLocation.lat])
            .addTo(mapInstance);

        return () => {
            destMarkerRef.current?.remove();
            destMarkerRef.current = null;
        };
    }, [mapInstance, destinationLocation, isRequesting]);

    // 10. Map Pick Pin
    useEffect(() => {
        pickMarkerRef.current?.remove();
        pickMarkerRef.current = null;
        if (!mapInstance || !isValidCoordPair(pickingLocation)) return;

        const el = buildMapPickPinElement();
        el.style.zIndex = '6';
        pickMarkerRef.current = new maplibregl.Marker({
            element: el,
            anchor: 'bottom',
            offset: [0, 4],
            rotationAlignment: 'viewport',
            pitchAlignment: 'viewport',
        })
            .setLngLat([pickingLocation.lng, pickingLocation.lat])
            .addTo(mapInstance);

        return () => {
            pickMarkerRef.current?.remove();
            pickMarkerRef.current = null;
        };
    }, [mapInstance, pickingLocation]);

    // 11. Route Midpoint ETA Pill
    useEffect(() => {
        etaMarkerRef.current?.remove();
        etaMarkerRef.current = null;
        if (
            !mapInstance
            || !routeMidpointLngLat
            || !routeEtaMinutes
            || routeConfig.mode === 'offer'
            || routeConfig.mode === 'pickup'
        ) {
            return;
        }

        const el = buildEtaPillElement(routeEtaMinutes);
        el.style.zIndex = '5';
        etaMarkerRef.current = new maplibregl.Marker({
            element: el,
            anchor: 'center',
            rotationAlignment: 'viewport',
            pitchAlignment: 'viewport',
        })
            .setLngLat(routeMidpointLngLat)
            .addTo(mapInstance);

        return () => {
            etaMarkerRef.current?.remove();
            etaMarkerRef.current = null;
        };
    }, [mapInstance, routeMidpointLngLat, routeEtaMinutes, routeConfig.mode]);

    const showIdleSurroundingVehicles = !isAccepted && !isArrived && !isTripInProgress;
    const idleDriversFiltered = (otherDrivers ?? []).filter(
        (d) =>
            Number.isFinite(d.lat)
            && Number.isFinite(d.lng)
            && d.id !== offeredDriver?.id
    );

    if (webglUnavailable) {
        return (
            <div className="w-full h-full flex items-center justify-center bg-[#f4f6f3] text-center p-6">
                <div className="max-w-xs space-y-2">
                    <p className="text-sm font-extrabold text-[#101b0d]">Mapa WebGL indisponível</p>
                    <p className="text-xs text-gray-500">
                        Active a aceleração de hardware no navegador para visualizar o mapa 3D do eLift.
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="w-full h-full relative z-0 bg-[#f4f6f3]">
            <div ref={containerRef} className="w-full h-full" />

            {/* Candidate Driver in REQUESTING */}
            {isRequesting && offeredDriver && Number.isFinite(offeredDriver.lat) && Number.isFinite(offeredDriver.lng) && (
                <VehicleMarker
                    key={`offered-${offeredDriver.id}`}
                    map={mapInstance}
                    position={[offeredDriver.lat, offeredDriver.lng]}
                    bearing={offeredDriver.bearing ?? 0}
                    type={offeredDriver.serviceType ?? driverServiceType}
                    visualState="candidate"
                    showThinkingDots
                    etaText={routeEtaMinutes ? `${routeEtaMinutes} min` : null}
                />
            )}

            {/* Assigned / Driver Navigation Cursor or Active Vehicle */}
            {effectiveDriverPos && (
                <VehicleMarker
                    map={mapInstance}
                    position={effectiveDriverPos}
                    bearing={driverBearing}
                    type={driverServiceType}
                    visualState="active"
                    isNavigationCursor={followDriver}
                    etaText={isAccepted && tripEtaMinutes ? `${tripEtaMinutes} min` : null}
                />
            )}

            {/* Surrounding Idle Drivers (Pearl White Top-Down Sprites) */}
            {showIdleSurroundingVehicles && idleDriversFiltered.map((driver) => (
                <VehicleMarker
                    key={driver.id}
                    map={mapInstance}
                    position={[driver.lat, driver.lng]}
                    bearing={driver.bearing ?? 0}
                    type={driver.serviceType ?? 'drive'}
                    visualState="idle"
                />
            ))}

            {/* Minimal Floating Map Controls */}
            {!previewMode && (
                <div className="absolute top-[68px] right-3 z-[410] flex flex-col gap-2">
                    <button
                        type="button"
                        onClick={() => setRecenterSignal((n) => n + 1)}
                        aria-label="Centrar mapa na localização"
                        title="Centrar GPS"
                        className="w-10 h-10 rounded-full bg-white/95 backdrop-blur-sm border border-gray-200/80 shadow-md flex items-center justify-center text-[#101b0d] hover:border-[#10d772] active:scale-95 transition-all"
                    >
                        <LocateFixed size={18} />
                    </button>
                    <button
                        type="button"
                        onClick={() => setIs3dEnabled((v) => !v)}
                        aria-label={is3dEnabled ? 'Alternar para vista 2D' : 'Alternar para vista 3D'}
                        title={is3dEnabled ? 'Vista 2D' : 'Vista 3D'}
                        className={`w-10 h-10 rounded-full backdrop-blur-sm border shadow-md flex items-center justify-center text-[11px] font-black tracking-tight active:scale-95 transition-all ${
                            is3dEnabled
                                ? 'bg-[#101b0d] text-[#10d772] border-[#101b0d]'
                                : 'bg-white/95 text-[#101b0d] border-gray-200/80 hover:border-[#10d772]'
                        }`}
                    >
                        {is3dEnabled ? '3D' : '2D'}
                    </button>
                </div>
            )}
        </div>
    );
}
