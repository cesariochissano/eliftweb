// Dedicated Vite worker entry bundling MapLibre GL v6's WebGL tile/GeoJSON worker.
// MapLibre declares sideEffects excluding dist/*.mjs, so referencing the exported class keeps it in the bundle.
import MapLibreWorkerClass from 'maplibre-gl/dist/maplibre-gl-worker.mjs';

if (typeof self !== 'undefined') {
    const scope = self as unknown as { worker?: unknown };
    if (!scope.worker && typeof MapLibreWorkerClass === 'function') {
        scope.worker = new MapLibreWorkerClass(self);
    }
}

export default MapLibreWorkerClass;
