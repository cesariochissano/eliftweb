import { getMapTileConfig } from './mapbox.service.ts';

export type RouteVisualMode = 'trip' | 'offer' | 'pickup' | 'arrived';

export interface MapLibreLayerLike {
    id: string;
    type: string;
    source?: string;
    'source-layer'?: string;
    minzoom?: number;
    maxzoom?: number;
    layout?: Record<string, unknown>;
    paint?: Record<string, unknown>;
    filter?: unknown;
    [key: string]: unknown;
}

export interface MapLibreStyleLike {
    version: number;
    name?: string;
    sources: Record<string, Record<string, unknown>>;
    layers: MapLibreLayerLike[];
    glyphs?: string;
    sprite?: string;
    [key: string]: unknown;
}

export interface RouteLayerVisualSpec {
    shadowColor: string;
    shadowWidth: number;
    casingColor: string;
    casingWidth: number;
    coreGradient: unknown[];
    coreColor: string;
    coreWidth: number;
    dashArray?: number[];
}

export const OPENFREEMAP_POSITRON_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
export const OPENFREEMAP_PLANET_SOURCE_URL = 'https://tiles.openfreemap.org/planet';

const STYLE_SESSION_CACHE_KEY = 'elift_vector_style_v1';
let cachedVectorStyle: MapLibreStyleLike | null = null;

function readEnvValue(key: string): string {
    const raw = (import.meta as { env?: Record<string, unknown> }).env?.[key];
    return typeof raw === 'string' ? raw.trim() : '';
}

export function isWebGLSupported(): boolean {
    if (typeof document === 'undefined') return false;
    try {
        const canvas = document.createElement('canvas');
        return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
    } catch {
        return false;
    }
}

export function findFirstSymbolLayerId(layers: MapLibreLayerLike[]): string | undefined {
    const found = layers.find(
        (layer) => layer.type === 'symbol' && Boolean(layer.layout && 'text-field' in layer.layout)
    );
    return found?.id;
}

export function applyEliftLightThemeToStyle(rawStyle: MapLibreStyleLike): MapLibreStyleLike {
    const cloned = JSON.parse(JSON.stringify(rawStyle)) as MapLibreStyleLike;
    cloned.name = 'eLift Light 3D';

    const layersWithoutCustomBuildings = (cloned.layers || []).filter(
        (l) => l.id !== 'elift-3d-buildings'
    );

    const styledLayers = layersWithoutCustomBuildings.map((layer) => {
        const idLower = (layer.id || '').toLowerCase();
        const paint = { ...(layer.paint || {}) };

        if (layer.type === 'background') {
            paint['background-color'] = '#f4f6f3';
        } else if (layer.type === 'fill') {
            if (/(park|green|forest|wood|grass|cemetery|recreation)/.test(idLower)) {
                paint['fill-color'] = '#dcf3e5';
            } else if (/(water|ocean|river|lake)/.test(idLower)) {
                paint['fill-color'] = '#d7eaf9';
            } else if (/(building)/.test(idLower)) {
                paint['fill-color'] = '#e7ece7';
                paint['fill-outline-color'] = '#d8e0d8';
            } else if (/(residential|suburb|urban|industrial|commercial)/.test(idLower)) {
                paint['fill-color'] = '#eef1ed';
            }
        } else if (layer.type === 'line') {
            if (/(water|waterway|river)/.test(idLower)) {
                paint['line-color'] = '#c7e3f7';
            } else if (/(casing)/.test(idLower) && /(road|highway|street|motorway|trunk|primary|secondary)/.test(idLower)) {
                paint['line-color'] = '#dce2dc';
            } else if (/(motorway|trunk|primary)/.test(idLower) && !/(casing|label)/.test(idLower)) {
                paint['line-color'] = '#ffffff';
            } else if (/(secondary|tertiary|street|road|minor|service|residential)/.test(idLower) && !/(casing|rail|path|label)/.test(idLower)) {
                paint['line-color'] = '#ffffff';
            }
        } else if (layer.type === 'symbol') {
            if (paint['text-color']) {
                paint['text-color'] = /(water|ocean)/.test(idLower) ? '#557b96' : '#1f2b22';
            }
            if (paint['text-halo-color']) {
                paint['text-halo-color'] = 'rgba(255, 255, 255, 0.92)';
            }
        }

        return { ...layer, paint };
    });

    const sources = { ...(cloned.sources || {}) };
    let vectorSourceName = Object.keys(sources).find((key) => sources[key]?.type === 'vector');
    if (!vectorSourceName) {
        vectorSourceName = 'openfreemap';
        sources[vectorSourceName] = {
            type: 'vector',
            url: OPENFREEMAP_PLANET_SOURCE_URL,
        };
    }

    const buildingsLayer: MapLibreLayerLike = {
        id: 'elift-3d-buildings',
        source: vectorSourceName,
        'source-layer': 'building',
        type: 'fill-extrusion',
        minzoom: 14.5,
        paint: {
            'fill-extrusion-color': [
                'interpolate',
                ['linear'],
                ['coalesce', ['get', 'render_height'], 10],
                0,
                '#e6ece7',
                35,
                '#d7e0d8',
                100,
                '#c5d1c7',
            ],
            'fill-extrusion-height': ['coalesce', ['get', 'render_height'], ['get', 'height'], 8],
            'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], ['get', 'min_height'], 0],
            'fill-extrusion-opacity': [
                'interpolate',
                ['linear'],
                ['zoom'],
                14.5,
                0,
                15.3,
                0.82,
            ],
        },
    };

    const firstSymbolId = findFirstSymbolLayerId(styledLayers);
    const insertIdx = firstSymbolId
        ? styledLayers.findIndex((l) => l.id === firstSymbolId)
        : styledLayers.length;

    const finalLayers = [
        ...styledLayers.slice(0, insertIdx),
        buildingsLayer,
        ...styledLayers.slice(insertIdx),
    ];

    return {
        ...cloned,
        sources,
        layers: finalLayers,
    };
}

export function buildRasterFallbackStyle(explicitTileUrl?: string): MapLibreStyleLike {
    const config = getMapTileConfig(explicitTileUrl ? { explicitTileUrl } : undefined);
    const tileUrls = config.url.includes('{s}')
        ? [
            config.url.replace('{s}', 'a'),
            config.url.replace('{s}', 'b'),
            config.url.replace('{s}', 'c'),
        ]
        : [config.url];

    return {
        version: 8,
        name: 'eLift Light Raster Fallback',
        sources: {
            'elift-raster-tiles': {
                type: 'raster',
                tiles: tileUrls,
                tileSize: 256,
                attribution: config.attribution,
                maxzoom: 19,
            },
        },
        layers: [
            {
                id: 'elift-raster-background',
                type: 'background',
                paint: { 'background-color': '#f4f6f3' },
            },
            {
                id: 'elift-raster-layer',
                type: 'raster',
                source: 'elift-raster-tiles',
                paint: {
                    'raster-saturation': config.isCustomTiles ? -0.08 : -0.55,
                    'raster-contrast': config.isCustomTiles ? 0.02 : -0.04,
                    'raster-brightness-min': config.isCustomTiles ? 0 : 0.04,
                },
            },
        ],
    };
}

export async function loadEliftMapStyle(): Promise<MapLibreStyleLike> {
    const explicitMapboxStyleUrl = readEnvValue('VITE_MAPBOX_STYLE_URL');
    const mapboxToken = readEnvValue('VITE_MAPBOX_ACCESS_TOKEN');

    if (explicitMapboxStyleUrl && mapboxToken.startsWith('pk.')) {
        const cleanPath = explicitMapboxStyleUrl.replace('mapbox://styles/', '');
        const styleHttpUrl = `https://api.mapbox.com/styles/v1/${cleanPath}?access_token=${encodeURIComponent(mapboxToken)}`;
        try {
            const resp = await fetch(styleHttpUrl);
            if (resp.ok) {
                return (await resp.json()) as MapLibreStyleLike;
            }
        } catch {
            // Fall through to OpenFreeMap / Raster fallback
        }
    }

    if (cachedVectorStyle) {
        return cachedVectorStyle;
    }

    if (typeof sessionStorage !== 'undefined') {
        try {
            const stored = sessionStorage.getItem(STYLE_SESSION_CACHE_KEY);
            if (stored) {
                const parsed = JSON.parse(stored) as MapLibreStyleLike;
                if (parsed && parsed.version === 8 && Array.isArray(parsed.layers)) {
                    cachedVectorStyle = parsed;
                    return parsed;
                }
            }
        } catch {
            // Ignore malformed or blocked storage entries.
        }
    }

    const controller = new AbortController();
    const timeoutId = globalThis.setTimeout(() => controller.abort(), 3500);
    try {
        const resp = await fetch(OPENFREEMAP_POSITRON_STYLE_URL, { signal: controller.signal });
        if (resp.ok) {
            const raw = (await resp.json()) as MapLibreStyleLike;
            const themed = applyEliftLightThemeToStyle(raw);
            cachedVectorStyle = themed;
            if (typeof sessionStorage !== 'undefined') {
                try {
                    sessionStorage.setItem(STYLE_SESSION_CACHE_KEY, JSON.stringify(themed));
                } catch {
                    // Ignore quota errors in private mode.
                }
            }
            return themed;
        }
    } catch {
        // Fall through to raster fallback
    } finally {
        globalThis.clearTimeout(timeoutId);
    }

    return buildRasterFallbackStyle();
}

export function getRoutePaintSpec(mode: RouteVisualMode): RouteLayerVisualSpec {
    if (mode === 'offer') {
        return {
            shadowColor: 'transparent',
            shadowWidth: 0,
            casingColor: '#0b7a40',
            casingWidth: 6,
            coreGradient: ['literal', '#10d772'],
            coreColor: '#10d772',
            coreWidth: 4,
            dashArray: [2, 2],
        };
    }

    if (mode === 'pickup') {
        return {
            shadowColor: 'transparent',
            shadowWidth: 0,
            casingColor: '#0b7a40',
            casingWidth: 6.5,
            coreGradient: ['literal', '#10d772'],
            coreColor: '#10d772',
            coreWidth: 4.5,
        };
    }

    return {
        shadowColor: 'transparent',
        shadowWidth: 0,
        casingColor: '#0b7a40',
        casingWidth: 7,
        coreGradient: ['literal', '#10d772'],
        coreColor: '#10d772',
        coreWidth: 5,
    };
}
