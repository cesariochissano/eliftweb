import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Marker } from 'react-leaflet';
import L from 'leaflet';

export type VehicleVisualState = 'idle' | 'candidate' | 'active';
export type VehicleServiceType = 'drive' | 'bike' | 'txopela' | 'carga';

interface VehicleMarkerProps {
    position: [number, number];
    bearing: number;
    type?: VehicleServiceType;
    visualState?: VehicleVisualState;
    showThinkingDots?: boolean;
    etaText?: string | null;
}

function normalizeBearingDelta(fromDeg: number, toDeg: number): number {
    let diff = ((toDeg - fromDeg + 540) % 360) - 180;
    if (diff < -180) diff += 360;
    return fromDeg + diff;
}

function buildVehicleSvg(type: VehicleServiceType, visualState: VehicleVisualState): string {
    const isHighlighted = visualState === 'candidate' || visualState === 'active';
    const bodyFill = isHighlighted ? '#10d772' : '#ffffff';
    const strokeColor = '#101b0d';
    const cabinFill = isHighlighted ? '#0a2917' : '#1f2937';
    const shadow = isHighlighted
        ? 'drop-shadow(0 4px 10px rgba(16, 215, 114, 0.45)) drop-shadow(0 2px 4px rgba(16, 27, 13, 0.25))'
        : 'drop-shadow(0 2px 5px rgba(16, 27, 13, 0.24))';

    if (type === 'bike') {
        return `<svg viewBox="0 0 36 52" width="24" height="34" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:${shadow};">
            <rect x="14.5" y="4" width="7" height="10" rx="3.5" fill="${strokeColor}"/>
            <path d="M9 14H27" stroke="${strokeColor}" stroke-width="3" stroke-linecap="round"/>
            <rect x="11" y="13" width="14" height="24" rx="6" fill="${bodyFill}" stroke="${strokeColor}" stroke-width="2"/>
            <rect x="13" y="21" width="10" height="10" rx="3" fill="${cabinFill}"/>
            <rect x="11.5" y="34" width="13" height="10" rx="3" fill="${bodyFill}" stroke="${strokeColor}" stroke-width="1.8"/>
            <rect x="15" y="43" width="6" height="6" rx="3" fill="${strokeColor}"/>
        </svg>`;
    }

    if (type === 'txopela') {
        return `<svg viewBox="0 0 40 52" width="26" height="34" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:${shadow};">
            <rect x="16" y="4" width="8" height="9" rx="3.5" fill="${strokeColor}"/>
            <path d="M10 15C10 10.5 14 8 20 8C26 8 30 10.5 30 15V37C30 42 26 45 20 45C14 45 10 42 10 37V15Z" fill="${bodyFill}" stroke="${strokeColor}" stroke-width="2"/>
            <path d="M13 17C13 14.5 16 13 20 13C24 13 27 14.5 27 17V24H13V17Z" fill="${cabinFill}"/>
            <rect x="13" y="27" width="14" height="12" rx="3" fill="${isHighlighted ? '#0d9f56' : '#e5e7eb'}"/>
        </svg>`;
    }

    if (type === 'carga') {
        return `<svg viewBox="0 0 44 64" width="28" height="40" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:${shadow};">
            <rect x="8" y="6" width="28" height="52" rx="7" fill="${bodyFill}" stroke="${strokeColor}" stroke-width="2"/>
            <path d="M11 13C11 10.5 14 9 22 9C30 9 33 10.5 33 13V20H11V13Z" fill="${cabinFill}"/>
            <rect x="11" y="25" width="22" height="29" rx="3" fill="${isHighlighted ? '#0cb860' : '#f1f5f2'}" stroke="${strokeColor}" stroke-width="1.3"/>
            <line x1="15" y1="29" x2="15" y2="50" stroke="${strokeColor}" stroke-opacity="0.22" stroke-width="1.5"/>
            <line x1="22" y1="29" x2="22" y2="50" stroke="${strokeColor}" stroke-opacity="0.22" stroke-width="1.5"/>
            <line x1="29" y1="29" x2="29" y2="50" stroke="${strokeColor}" stroke-opacity="0.22" stroke-width="1.5"/>
        </svg>`;
    }

    // Default: sleek top-down sedan (drive)
    return `<svg viewBox="0 0 44 68" width="26" height="40" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:${shadow};">
        <rect x="8" y="6" width="28" height="56" rx="11" fill="${bodyFill}" stroke="${strokeColor}" stroke-width="2"/>
        <path d="M12.5 22C12.5 18 16 15.5 22 15.5C28 15.5 31.5 18 31.5 22L30 30H14L12.5 22Z" fill="${cabinFill}"/>
        <rect x="14" y="30" width="16" height="13" rx="3" fill="${bodyFill}" stroke="${strokeColor}" stroke-width="1.2"/>
        <path d="M14 43H30L29 50C28.5 52 25.5 53 22 53C18.5 53 15.5 52 15 50L14 43Z" fill="${cabinFill}"/>
        <rect x="5" y="22" width="3" height="5" rx="1.5" fill="${bodyFill}" stroke="${strokeColor}" stroke-width="1.2"/>
        <rect x="36" y="22" width="3" height="5" rx="1.5" fill="${bodyFill}" stroke="${strokeColor}" stroke-width="1.2"/>
    </svg>`;
}

const VehicleMarker: React.FC<VehicleMarkerProps> = ({
    position,
    bearing,
    type = 'drive',
    visualState = 'idle',
    showThinkingDots = false,
    etaText = null,
}) => {
    const markerRef = useRef<L.Marker | null>(null);
    const animStateRef = useRef<{
        lat: number;
        lng: number;
        bearing: number;
    }>({
        lat: position[0],
        lng: position[1],
        bearing,
    });
    const [initialPos] = useState<[number, number]>(position);

    const icon = useMemo(() => {
        const vehicleSvg = buildVehicleSvg(type, visualState);
        const showPill = showThinkingDots || Boolean(etaText);
        const pillHtml = showPill
            ? `<div style="
                position: absolute;
                left: 50%;
                top: -26px;
                transform: translateX(-50%);
                background: #ffffff;
                border: 1px solid rgba(16, 27, 13, 0.14);
                border-radius: 9999px;
                padding: 3px 8px;
                display: inline-flex;
                align-items: center;
                gap: 5px;
                white-space: nowrap;
                box-shadow: 0 4px 12px rgba(16, 27, 13, 0.16);
                z-index: 20;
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

        return L.divIcon({
            className: 'vehicle-marker-icon bg-transparent',
            html: `
                <div style="position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;">
                    ${pillHtml}
                    <div class="elift-vehicle-rotor" style="transform: rotate(${bearing}deg); transition: transform 0.25s linear; display:flex; align-items:center; justify-content:center;">
                        ${vehicleSvg}
                    </div>
                </div>
            `,
            iconSize: [44, 44],
            iconAnchor: [22, 22],
        });
    }, [type, visualState, showThinkingDots, etaText, bearing]);

    useEffect(() => {
        const marker = markerRef.current;
        if (!marker) {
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
        if (!hasMoved) {
            animStateRef.current.bearing = bearing;
            return;
        }

        const durationMs = 650;
        const startTime = performance.now();
        let rafId = 0;

        const step = (now: number) => {
            const elapsed = Math.min(1, (now - startTime) / durationMs);
            const eased = 1 - Math.pow(1 - elapsed, 3);

            const lat = startLat + (targetLat - startLat) * eased;
            const lng = startLng + (targetLng - startLng) * eased;
            const rot = startBearing + (targetBearing - startBearing) * eased;

            animStateRef.current = { lat, lng, bearing: rot };
            marker.setLatLng([lat, lng]);

            const el = marker.getElement();
            const rotor = el?.querySelector('.elift-vehicle-rotor') as HTMLElement | null;
            if (rotor) {
                rotor.style.transform = `rotate(${rot}deg)`;
            }

            if (elapsed < 1) {
                rafId = requestAnimationFrame(step);
            } else {
                animStateRef.current = { lat: targetLat, lng: targetLng, bearing };
            }
        };

        rafId = requestAnimationFrame(step);
        return () => cancelAnimationFrame(rafId);
    }, [position, bearing]);

    return (
        <Marker
            position={initialPos}
            icon={icon}
            ref={markerRef}
            zIndexOffset={visualState === 'idle' ? 90 : 220}
        />
    );
};

export default VehicleMarker;
