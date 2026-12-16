import { GeoService } from './geo.service.ts';

export type ManeuverKind =
    | 'depart'
    | 'left'
    | 'right'
    | 'straight'
    | 'roundabout'
    | 'uturn'
    | 'arrive';

export interface NavigationStep {
    index: number;
    instruction: string;
    streetName: string;
    distanceMeters: number;
    durationSeconds: number;
    maneuverKind: ManeuverKind;
    location: { lat: number; lng: number };
}

export interface TurnByTurnRoute {
    coords: [number, number][];
    steps: NavigationStep[];
    totalDistanceMeters: number;
    totalDurationSeconds: number;
    source: 'osrm' | 'fallback';
}

export interface NavigationProgress {
    currentStep: NavigationStep | null;
    nextStep: NavigationStep | null;
    distanceToNextManeuverMeters: number;
    remainingDistanceKm: number;
    remainingMinutes: number;
    isOffRoute: boolean;
}

interface OsrmRawStep {
    distance?: number;
    duration?: number;
    name?: string;
    maneuver?: {
        type?: string;
        modifier?: string;
        exit?: number;
        location?: [number, number];
    };
}

function classifyManeuver(type?: string, modifier?: string): ManeuverKind {
    if (type === 'depart') return 'depart';
    if (type === 'arrive') return 'arrive';
    if (type === 'roundabout' || type === 'rotary' || type === 'exit roundabout' || type === 'exit rotary') {
        return 'roundabout';
    }
    if (modifier === 'uturn' || type === 'uturn') return 'uturn';
    if (modifier === 'left' || modifier === 'sharp left' || modifier === 'slight left') return 'left';
    if (modifier === 'right' || modifier === 'sharp right' || modifier === 'slight right') return 'right';
    return 'straight';
}

export function formatPortugueseManeuver(params: {
    type?: string;
    modifier?: string;
    exit?: number;
    streetName?: string;
    targetLabel?: 'recolha' | 'destino';
}): string {
    const street = params.streetName?.trim() || '';
    const streetSuffix = street ? ` em ${street}` : '';
    const kind = classifyManeuver(params.type, params.modifier);

    if (kind === 'depart') {
        return street ? `Siga por ${street}` : 'Inicie o percurso indicado';
    }
    if (kind === 'arrive') {
        return params.targetLabel === 'recolha'
            ? 'Chegou ao ponto de recolha'
            : 'Chegou ao destino final';
    }
    if (kind === 'roundabout') {
        const exitText = typeof params.exit === 'number' && params.exit > 0 ? ` e saia na ${params.exit}.ª saída` : '';
        return `Entre na rotunda${exitText}${streetSuffix}`;
    }
    if (kind === 'uturn') {
        return `Faça inversão de marcha${streetSuffix}`;
    }
    if (kind === 'left') {
        if (params.modifier === 'slight left') return `Mantenha-se à esquerda${streetSuffix}`;
        if (params.modifier === 'sharp left') return `Vire acentuadamente à esquerda${streetSuffix}`;
        return `Vire à esquerda${streetSuffix}`;
    }
    if (kind === 'right') {
        if (params.modifier === 'slight right') return `Mantenha-se à direita${streetSuffix}`;
        if (params.modifier === 'sharp right') return `Vire acentuadamente à direita${streetSuffix}`;
        return `Vire à direita${streetSuffix}`;
    }

    return street ? `Continue em frente pela ${street}` : 'Siga em frente';
}

export function parseOsrmRouteResponse(
    rawRoute: {
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: [number, number][] };
        legs?: Array<{ steps?: OsrmRawStep[] }>;
    },
    targetLabel: 'recolha' | 'destino' = 'destino'
): TurnByTurnRoute {
    const coords: [number, number][] = Array.isArray(rawRoute.geometry?.coordinates)
        ? rawRoute.geometry.coordinates
            .filter((c): c is [number, number] => Array.isArray(c) && c.length >= 2)
            .map((c) => [c[1], c[0]])
        : [];

    const rawSteps: OsrmRawStep[] = Array.isArray(rawRoute.legs)
        ? rawRoute.legs.flatMap((leg) => (Array.isArray(leg.steps) ? leg.steps : []))
        : [];

    const steps: NavigationStep[] = rawSteps
        .map((step, idx): NavigationStep | null => {
            const loc = step.maneuver?.location;
            if (!loc || loc.length < 2) return null;
            const lat = Number(loc[1]);
            const lng = Number(loc[0]);
            if (!GeoService.isValidCoordinates(lat, lng)) return null;

            const streetName = typeof step.name === 'string' ? step.name.trim() : '';
            const type = step.maneuver?.type;
            const modifier = step.maneuver?.modifier;
            const kind = classifyManeuver(type, modifier);

            return {
                index: idx,
                instruction: formatPortugueseManeuver({
                    type,
                    modifier,
                    exit: step.maneuver?.exit,
                    streetName,
                    targetLabel,
                }),
                streetName,
                distanceMeters: Math.max(0, Math.round(Number(step.distance) || 0)),
                durationSeconds: Math.max(0, Math.round(Number(step.duration) || 0)),
                maneuverKind: kind,
                location: { lat, lng },
            };
        })
        .filter((step): step is NavigationStep => step !== null);

    return {
        coords,
        steps,
        totalDistanceMeters: Math.max(0, Math.round(Number(rawRoute.distance) || 0)),
        totalDurationSeconds: Math.max(0, Math.round(Number(rawRoute.duration) || 0)),
        source: 'osrm',
    };
}

export function computeNavigationProgress(
    route: TurnByTurnRoute,
    driverPos: { lat: number; lng: number } | null | undefined,
    targetLabel: 'recolha' | 'destino' = 'destino'
): NavigationProgress {
    const totalKm = Number(Math.max(0.1, route.totalDistanceMeters / 1000).toFixed(1));
    const totalMin = Math.max(1, Math.round(route.totalDurationSeconds / 60));

    if (!driverPos || !GeoService.isValidCoordinates(driverPos.lat, driverPos.lng) || route.steps.length === 0) {
        return {
            currentStep: route.steps[0] ?? null,
            nextStep: route.steps[1] ?? route.steps[0] ?? null,
            distanceToNextManeuverMeters: route.steps[0]?.distanceMeters ?? route.totalDistanceMeters,
            remainingDistanceKm: totalKm,
            remainingMinutes: totalMin,
            isOffRoute: false,
        };
    }

    // Check minimum distance to route polyline for off-route rerouting (> 75m)
    let minRouteDistMeters = Infinity;
    if (route.coords.length > 0) {
        for (const pt of route.coords) {
            const distM = GeoService.calculateHaversineKm(driverPos.lat, driverPos.lng, pt[0], pt[1]) * 1000;
            if (distM < minRouteDistMeters) minRouteDistMeters = distM;
        }
    }
    const isOffRoute = Number.isFinite(minRouteDistMeters) && minRouteDistMeters > 75;

    // Locate closest maneuver point and choose upcoming maneuver cleanly
    let closestStepIdx = 0;
    let closestStepDistMeters = Infinity;
    for (let i = 0; i < route.steps.length; i++) {
        const s = route.steps[i];
        const dM = GeoService.calculateHaversineKm(driverPos.lat, driverPos.lng, s.location.lat, s.location.lng) * 1000;
        if (dM < closestStepDistMeters) {
            closestStepDistMeters = dM;
            closestStepIdx = i;
        }
    }

    const upcomingIndex = closestStepDistMeters < 35 && closestStepIdx + 1 < route.steps.length
        ? closestStepIdx + 1
        : closestStepIdx;

    const currentStep = route.steps[upcomingIndex] ?? route.steps[0];
    const nextStep = route.steps[Math.min(route.steps.length - 1, upcomingIndex + 1)] ?? currentStep;

    const distanceToNextManeuverMeters = Math.round(
        GeoService.calculateHaversineKm(
            driverPos.lat,
            driverPos.lng,
            nextStep.location.lat,
            nextStep.location.lng
        ) * 1000
    );

    const remainingSteps = route.steps.slice(upcomingIndex);
    const remainingMeters = remainingSteps.reduce((acc, s) => acc + s.distanceMeters, 0);
    const remainingSec = remainingSteps.reduce((acc, s) => acc + s.durationSeconds, 0);

    const finalDest = route.coords.length > 0
        ? route.coords[route.coords.length - 1]
        : [route.steps[route.steps.length - 1].location.lat, route.steps[route.steps.length - 1].location.lng];
    const directToEndKm = GeoService.calculateHaversineKm(driverPos.lat, driverPos.lng, finalDest[0], finalDest[1]);

    const effectiveKm = remainingMeters > 0
        ? Math.max(0.1, Number((remainingMeters / 1000).toFixed(1)))
        : Math.max(0.1, Number(directToEndKm.toFixed(1)));
    const effectiveMin = remainingSec > 0
        ? Math.max(1, Math.round(remainingSec / 60))
        : Math.max(1, Math.round((directToEndKm / 26) * 60));

    if (route.steps.length === 1 && currentStep.maneuverKind === 'arrive') {
        return {
            currentStep: {
                ...currentStep,
                instruction: formatPortugueseManeuver({ type: 'arrive', targetLabel }),
            },
            nextStep: currentStep,
            distanceToNextManeuverMeters,
            remainingDistanceKm: effectiveKm,
            remainingMinutes: effectiveMin,
            isOffRoute,
        };
    }

    return {
        currentStep,
        nextStep,
        distanceToNextManeuverMeters,
        remainingDistanceKm: effectiveKm,
        remainingMinutes: effectiveMin,
        isOffRoute,
    };
}

export async function fetchTurnByTurnRoute(params: {
    start: { lat: number; lng: number };
    end: { lat: number; lng: number };
    waypoints?: Array<{ lat: number; lng: number }>;
    targetLabel?: 'recolha' | 'destino';
    signal?: AbortSignal;
}): Promise<TurnByTurnRoute> {
    const { start, end, waypoints = [], targetLabel = 'destino', signal } = params;
    const allPoints = [start, ...waypoints, end].filter((pt) =>
        GeoService.isValidCoordinates(pt.lat, pt.lng)
    );

    const fallbackCoords: [number, number][] = allPoints.map((pt) => [pt.lat, pt.lng]);
    const straightKm = allPoints.length >= 2
        ? GeoService.calculateHaversineKm(start.lat, start.lng, end.lat, end.lng)
        : 0.5;
    const fallbackRoute: TurnByTurnRoute = {
        coords: fallbackCoords,
        steps: [
            {
                index: 0,
                instruction: targetLabel === 'recolha'
                    ? 'Siga em direcção ao ponto de recolha'
                    : 'Siga em direcção ao destino',
                streetName: '',
                distanceMeters: Math.round(straightKm * 1000),
                durationSeconds: Math.max(60, Math.round((straightKm / 25) * 3600)),
                maneuverKind: 'straight',
                location: end,
            },
        ],
        totalDistanceMeters: Math.round(straightKm * 1000),
        totalDurationSeconds: Math.max(60, Math.round((straightKm / 25) * 3600)),
        source: 'fallback',
    };

    if (allPoints.length < 2) return fallbackRoute;

    const coordsPath = allPoints.map((pt) => `${pt.lng},${pt.lat}`).join(';');
    const url = `https://router.project-osrm.org/route/v1/driving/${coordsPath}?overview=full&geometries=geojson&steps=true`;

    try {
        const response = await fetch(url, { signal });
        if (!response.ok) return fallbackRoute;
        const data = await response.json();
        const rawRoute = data?.routes?.[0];
        if (!rawRoute) return fallbackRoute;
        const parsed = parseOsrmRouteResponse(rawRoute, targetLabel);
        if (parsed.coords.length < 2) return fallbackRoute;
        return parsed;
    } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') throw error;
        return fallbackRoute;
    }
}
