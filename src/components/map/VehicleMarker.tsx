import React, { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import driveTopImg from '../../assets/map/vehicle-drive-top.png';
import bikeTopImg from '../../assets/map/vehicle-bike-top.png';
import txopelaTopImg from '../../assets/map/vehicle-txopela-top.png';
import cargaTopImg from '../../assets/map/vehicle-carga-top.png';
import navCursorImg from '../../assets/map/nav-cursor-3d.png';

export type VehicleVisualState = 'idle' | 'candidate' | 'active';
export type VehicleServiceType = 'drive' | 'bike' | 'txopela' | 'carga';

interface VehicleMarkerProps {
    map: maplibregl.Map | null;
    position: [number, number]; // [lat, lng]
    bearing: number;
    type?: VehicleServiceType;
    visualState?: VehicleVisualState;
    isNavigationCursor?: boolean;
    showThinkingDots?: boolean;
    etaText?: string | null;
}

const SPRITE_BY_TYPE: Record<VehicleServiceType, { src: string; sizePx: number }> = {
    drive: { src: driveTopImg, sizePx: 44 },
    bike: { src: bikeTopImg, sizePx: 36 },
    txopela: { src: txopelaTopImg, sizePx: 40 },
    carga: { src: cargaTopImg, sizePx: 46 },
};

function normalizeBearingDelta(fromDeg: number, toDeg: number): number {
    let diff = ((toDeg - fromDeg + 540) % 360) - 180;
    if (diff < -180) diff += 360;
    return fromDeg + diff;
}

function createVehicleMarkerElement(options: {
    type: VehicleServiceType;
    visualState: VehicleVisualState;
    isNavigationCursor: boolean;
    showThinkingDots: boolean;
    etaText: string | null;
    initialRelativeDeg: number;
}): HTMLDivElement {
    const {
        type,
        visualState,
        isNavigationCursor,
        showThinkingDots,
        etaText,
        initialRelativeDeg,
    } = options;

    const isHighlighted = visualState === 'candidate' || visualState === 'active';
    const spriteMeta = isNavigationCursor
        ? { src: navCursorImg, sizePx: 46 }
        : (SPRITE_BY_TYPE[type] ?? SPRITE_BY_TYPE.drive);

    const root = document.createElement('div');
    root.className = 'elift-vehicle-marker';
    root.style.cssText = 'position:relative;width:54px;height:54px;display:flex;align-items:center;justify-content:center;pointer-events:none;';

    const showPill = showThinkingDots || Boolean(etaText);
    const pillHtml = showPill
        ? `<div style="
            position:absolute;
            left:50%;
            top:-24px;
            transform:translateX(-50%);
            background:#ffffff;
            border:1px solid rgba(16,27,13,0.14);
            border-radius:9999px;
            padding:3px 9px;
            display:inline-flex;
            align-items:center;
            gap:5px;
            white-space:nowrap;
            box-shadow:0 4px 12px rgba(16,27,13,0.18);
            z-index:20;
        ">
            ${etaText ? `<span style="font-size:10px;font-weight:800;color:#101b0d;line-height:1;">${etaText}</span>` : ''}
            ${showThinkingDots ? `
                <span style="display:inline-flex;align-items:center;gap:2.5px;">
                    <span class="elift-thinking-dot" style="background:#10d772;"></span>
                    <span class="elift-thinking-dot" style="background:#10d772;"></span>
                    <span class="elift-thinking-dot" style="background:#10d772;"></span>
                </span>
            ` : ''}
        </div>`
        : '';

    const activeRingHtml = isHighlighted && !isNavigationCursor
        ? `<div style="
            position:absolute;
            width:46px;
            height:46px;
            border-radius:9999px;
            background:radial-gradient(circle, rgba(16,215,114,0.34) 0%, rgba(16,215,114,0.08) 65%, rgba(16,215,114,0) 100%);
            border:1.5px solid rgba(16,215,114,0.65);
            box-shadow:0 0 14px rgba(16,215,114,0.38);
        "></div>`
        : '';

    const dropShadow = isNavigationCursor
        ? 'drop-shadow(0 4px 12px rgba(16,215,114,0.45)) drop-shadow(0 2px 5px rgba(16,27,13,0.28))'
        : isHighlighted
            ? 'drop-shadow(0 4px 10px rgba(16,215,114,0.42)) drop-shadow(0 3px 6px rgba(16,27,13,0.30))'
            : 'drop-shadow(0 3px 6px rgba(16,27,13,0.28))';

    root.innerHTML = `
        ${pillHtml}
        ${activeRingHtml}
        <div class="elift-vehicle-rotor" style="transform:rotate(${initialRelativeDeg}deg);will-change:transform;display:flex;align-items:center;justify-content:center;position:relative;z-index:2;">
            <img
                src="${spriteMeta.src}"
                alt=""
                draggable="false"
                style="width:${spriteMeta.sizePx}px;height:${spriteMeta.sizePx}px;object-fit:contain;filter:${dropShadow};user-select:none;"
            />
        </div>
    `;

    return root;
}

const VehicleMarker: React.FC<VehicleMarkerProps> = ({
    map,
    position,
    bearing,
    type = 'drive',
    visualState = 'idle',
    isNavigationCursor = false,
    showThinkingDots = false,
    etaText = null,
}) => {
    const markerRef = useRef<maplibregl.Marker | null>(null);
    const animStateRef = useRef<{ lat: number; lng: number; bearing: number }>({
        lat: position[0],
        lng: position[1],
        bearing,
    });
    const latestPosRef = useRef<[number, number]>(position);
    const latestBearingRef = useRef<number>(bearing);

    useEffect(() => {
        latestPosRef.current = position;
        latestBearingRef.current = bearing;
    }, [position, bearing]);

    // Mount / recreate marker DOM only when visual attributes or map change (not on bearing/position ticks)
    useEffect(() => {
        if (!map) return;

        const [curLat, curLng] = latestPosRef.current;
        const curBearing = latestBearingRef.current;
        animStateRef.current = { lat: curLat, lng: curLng, bearing: curBearing };

        const element = createVehicleMarkerElement({
            type,
            visualState,
            isNavigationCursor,
            showThinkingDots,
            etaText,
            initialRelativeDeg: curBearing - map.getBearing(),
        });

        element.style.zIndex = visualState === 'idle' ? '2' : '5';

        const marker = new maplibregl.Marker({
            element,
            anchor: 'center',
            rotationAlignment: 'viewport',
            pitchAlignment: 'viewport',
        })
            .setLngLat([curLng, curLat])
            .addTo(map);

        markerRef.current = marker;

        const syncWithMapBearing = () => {
            const rotor = element.querySelector('.elift-vehicle-rotor') as HTMLElement | null;
            if (rotor) {
                rotor.style.transform = `rotate(${animStateRef.current.bearing - map.getBearing()}deg)`;
            }
        };

        map.on('rotate', syncWithMapBearing);

        return () => {
            map.off('rotate', syncWithMapBearing);
            marker.remove();
            if (markerRef.current === marker) {
                markerRef.current = null;
            }
        };
    }, [map, type, visualState, isNavigationCursor, showThinkingDots, etaText]);

    // Smooth 60 FPS interpolation for coordinate and compass heading updates
    useEffect(() => {
        const marker = markerRef.current;
        if (!map || !marker) {
            animStateRef.current = { lat: position[0], lng: position[1], bearing };
            return;
        }

        const startLat = animStateRef.current.lat;
        const startLng = animStateRef.current.lng;
        const startBearing = animStateRef.current.bearing;
        const targetLat = position[0];
        const targetLng = position[1];
        const targetBearing = normalizeBearingDelta(startBearing, bearing);

        const hasMoved = Math.abs(targetLat - startLat) > 1e-6 || Math.abs(targetLng - startLng) > 1e-6;
        const hasRotated = Math.abs(targetBearing - startBearing) > 0.5;

        if (!hasMoved && !hasRotated) {
            return;
        }

        const durationMs = hasMoved ? 650 : 280;
        const startTime = performance.now();
        let rafId = 0;

        const step = (now: number) => {
            const elapsed = Math.min(1, (now - startTime) / durationMs);
            const eased = 1 - Math.pow(1 - elapsed, 3);

            const lat = startLat + (targetLat - startLat) * eased;
            const lng = startLng + (targetLng - startLng) * eased;
            const rot = startBearing + (targetBearing - startBearing) * eased;

            animStateRef.current = { lat, lng, bearing: rot };
            marker.setLngLat([lng, lat]);

            const rotor = marker.getElement().querySelector('.elift-vehicle-rotor') as HTMLElement | null;
            if (rotor) {
                rotor.style.transform = `rotate(${rot - map.getBearing()}deg)`;
            }

            if (elapsed < 1) {
                rafId = requestAnimationFrame(step);
            } else {
                animStateRef.current = { lat: targetLat, lng: targetLng, bearing };
            }
        };

        rafId = requestAnimationFrame(step);
        return () => cancelAnimationFrame(rafId);
    }, [map, position, bearing]);

    return null;
};

export default VehicleMarker;
