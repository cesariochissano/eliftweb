import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, ZoomControl, useMap, Polyline } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

import icon from 'leaflet/dist/images/marker-icon.png';
import iconShadow from 'leaflet/dist/images/marker-shadow.png';

import VehicleMarker from './VehicleMarker';
import pinPickup from '../../assets/map/pin_pickup.png';

const DEFAULT_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_URL = import.meta.env.VITE_MAP_TILE_URL || DEFAULT_TILE_URL;
const TILE_ATTRIBUTION = TILE_URL.includes('cartocdn')
    ? '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
    : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const passengerPinIcon = L.icon({
    iconUrl: pinPickup,
    iconSize: [48, 56],
    iconAnchor: [24, 56],
    popupAnchor: [0, -50],
    className: 'drop-shadow-xl'
});

const destinationPinIcon = L.icon({
    iconUrl: pinPickup,
    iconSize: [48, 56],
    iconAnchor: [24, 56],
    popupAnchor: [0, -50],
    className: 'drop-shadow-xl hue-rotate-[140deg] brightness-90 saturate-150'
});

const DefaultIcon = L.icon({
    iconUrl: icon,
    shadowUrl: iconShadow,
    iconSize: [25, 41],
    iconAnchor: [12, 41]
});

L.Marker.prototype.options.icon = DefaultIcon;

const userIcon = L.divIcon({
    className: 'bg-transparent',
    html: `<div style="background-color: #10d772; width: 22px; height: 22px; border-radius: 50%; border: 4px solid white; box-shadow: 0 4px 6px rgba(0,0,0,0.2);"></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    popupAnchor: [0, -10]
});

interface MapProps {
    userLocation?: { lat: number; lng: number } | null;
    pickupLocation?: { lat: number; lng: number } | null;
    destinationLocation?: { lat: number; lng: number } | null;
    driverLocation?: { lat: number; lng: number } | null;
    driverBearing?: number;
    driverServiceType?: 'drive' | 'bike' | 'txopela' | 'carga';
    otherDrivers?: Array<{ id: string; lat: number; lng: number; bearing?: number; serviceType?: 'drive' | 'bike' | 'txopela' | 'carga' }>;
    onMapClick?: (lat: number, lng: number) => void;
    tripStatus?: string;
    bottomPadding?: number;
}

interface RouteData {
    key: string;
    coords: [number, number][];
    bounds: L.LatLngBounds;
}

function MapController({
    routeStart,
    routeEnd,
    routeKey,
    onMapClick,
    onRouteLoaded,
    currentBounds,
    bottomPadding = 50
}: {
    routeStart?: { lat: number; lng: number } | null;
    routeEnd?: { lat: number; lng: number } | null;
    routeKey: string | null;
    onMapClick?: (lat: number, lng: number) => void;
    onRouteLoaded: (route: RouteData) => void;
    currentBounds: L.LatLngBounds | null;
    bottomPadding?: number;
}) {
    const map = useMap();

    useEffect(() => {
        if (!routeStart || !routeEnd || !routeKey) {
            if (routeStart && routeStart.lat && routeStart.lng) {
                map.flyTo([routeStart.lat, routeStart.lng], 16, { animate: true });
            }
            return;
        }

        const controller = new AbortController();
        const fetchRoute = async () => {
            try {
                const response = await fetch(
                    `https://router.project-osrm.org/route/v1/driving/${routeStart.lng},${routeStart.lat};${routeEnd.lng},${routeEnd.lat}?overview=full&geometries=geojson`,
                    { signal: controller.signal }
                );
                const data = await response.json();
                if (data.routes && data.routes[0]) {
                    const coords = data.routes[0].geometry.coordinates.map((c: [number, number]) => [c[1], c[0]] as [number, number]);
                    const bounds = L.latLngBounds(coords);
                    onRouteLoaded({ key: routeKey, coords, bounds });

                    map.fitBounds(bounds, {
                        paddingTopLeft: [50, 50],
                        paddingBottomRight: [50, bottomPadding],
                        animate: true,
                        duration: 1
                    });
                }
            } catch (error: unknown) {
                if (!(error instanceof Error && error.name === 'AbortError')) {
                    console.error('Routing error:', error);
                }
            }
        };

        void fetchRoute();
        return () => controller.abort();
    }, [routeStart, routeEnd, routeKey, map, onRouteLoaded, bottomPadding]);

    useEffect(() => {
        if (currentBounds) {
            map.fitBounds(currentBounds, {
                paddingTopLeft: [50, 50],
                paddingBottomRight: [50, bottomPadding],
                animate: true,
                duration: 0.8
            });
        }
    }, [bottomPadding, currentBounds, map]);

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
    onMapClick,
    tripStatus,
    bottomPadding
}: MapProps) {
    const [routeData, setRouteData] = useState<RouteData | null>(null);

    const isTripInProgress = tripStatus === 'IN_PROGRESS';
    const routeStart = pickupLocation || userLocation || null;
    const routeEnd = tripStatus === 'IDLE' && !destinationLocation ? null : destinationLocation || null;
    const activeRouteKey =
        routeStart && routeEnd && tripStatus !== undefined
            ? `${routeStart.lat},${routeStart.lng}->${routeEnd.lat},${routeEnd.lng}`
            : routeStart && routeEnd
                ? `${routeStart.lat},${routeStart.lng}->${routeEnd.lat},${routeEnd.lng}`
                : null;

    const displayedRoute = activeRouteKey && routeData?.key === activeRouteKey ? routeData.coords : [];
    const currentBounds = activeRouteKey && routeData?.key === activeRouteKey ? routeData.bounds : null;

    const effectiveDriverPos: [number, number] | null =
        driverLocation && Number.isFinite(driverLocation.lat) && Number.isFinite(driverLocation.lng)
            ? [driverLocation.lat, driverLocation.lng]
            : null;

    return (
        <div className="w-full h-full relative z-0">
            <MapContainer
                center={userLocation ? [userLocation.lat, userLocation.lng] : [-25.9692, 32.5732]}
                zoom={16}
                style={{ height: '100%', width: '100%' }}
                zoomControl={false}
                className="z-0"
            >
                <TileLayer
                    url={TILE_URL}
                    attribution={TILE_ATTRIBUTION}
                />
                <ZoomControl position="topright" />

                <MapController
                    routeStart={routeStart}
                    routeEnd={routeEnd}
                    routeKey={activeRouteKey}
                    onMapClick={onMapClick}
                    onRouteLoaded={setRouteData}
                    currentBounds={currentBounds}
                    bottomPadding={bottomPadding}
                />

                {displayedRoute.length > 0 && (
                    <Polyline
                        positions={displayedRoute}
                        color="#000000"
                        weight={5}
                        opacity={0.8}
                    />
                )}

                {userLocation && (
                    <Marker position={[userLocation.lat, userLocation.lng]} icon={userIcon} />
                )}

                {pickupLocation && pickupLocation.lat && pickupLocation.lng && !isTripInProgress && (
                    <Marker position={[pickupLocation.lat, pickupLocation.lng]} icon={passengerPinIcon} />
                )}

                {destinationLocation && destinationLocation.lat && destinationLocation.lng && (
                    <Marker position={[destinationLocation.lat, destinationLocation.lng]} icon={destinationPinIcon} />
                )}

                {effectiveDriverPos && (
                    <VehicleMarker
                        position={effectiveDriverPos}
                        bearing={driverBearing}
                        type={driverServiceType}
                    />
                )}

                {otherDrivers?.filter(d => Number.isFinite(d.lat) && Number.isFinite(d.lng)).map(driver => (
                    <VehicleMarker
                        key={driver.id}
                        position={[driver.lat, driver.lng]}
                        bearing={driver.bearing ?? 0}
                        type={driver.serviceType ?? 'drive'}
                    />
                ))}
            </MapContainer>
        </div>
    );
}
