import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { localAccessProfilesPlugin } from './scripts/localAccessProfilesPlugin.mjs';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    localAccessProfilesPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Spill The Beans',
        short_name: 'Spill The Beans',
        description:
          'Unified finance dashboard, CookSafe HACCP fridge temperature log, and staff food hygiene & safety manual for Spill The Beans (Battlefield & Shawlands).',
        theme_color: '#17231E',
        background_color: '#F2F6F4',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        icons: [
          {
            src: '/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
  ],
  server: {
    host: true,
    port: 5173,
  },
});
