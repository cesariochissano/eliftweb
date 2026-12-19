import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      includeAssets: [
        'favicon.svg',
        'brand/*.svg',
        'icons/*.png',
        'assets/pins/*.png',
        'assets/vehicles/*.png',
      ],
      manifest: {
        id: '/',
        name: 'eLift | Mobilidade Inteligente',
        short_name: 'eLift',
        description: 'Mobilidade Urbana Inteligente em Moçambique. Peça Lift Drive, Txopela, Bike ou Carga.',
        theme_color: '#000000',
        background_color: '#000000',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        prefer_related_applications: false,
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        lang: 'pt-MZ',
        categories: ['travel', 'navigation', 'transportation'],
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        shortcuts: [
          {
            name: 'Pedir Viagem',
            short_name: 'Viajar',
            description: 'Abrir o painel de passageiro e pedir Lift',
            url: '/home',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Painel Motorista',
            short_name: 'Motorista',
            description: 'Entrar em turno no eLift Driver',
            url: '/driver/dashboard',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
          },
        ],
      },
      injectManifest: {
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
});
