/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

declare module 'maplibre-gl/dist/maplibre-gl-worker.mjs' {
  const MapLibreWorkerClass: new (workerScope: unknown) => unknown;
  export default MapLibreWorkerClass;
}
