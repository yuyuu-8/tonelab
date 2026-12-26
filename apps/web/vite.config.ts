/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { diagnostics } from './diagnostics-plugin';

export default defineConfig({
  plugins: [
    react(),
    diagnostics(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Tonelab — Mandarin tones & reading',
        short_name: 'Tonelab',
        description: 'See your Mandarin tones, read at your HSK level, review with FSRS.',
        lang: 'ru',
        theme_color: '#14161a',
        background_color: '#14161a',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2}', 'audio/syllables/ma[1-4].mp3'],
        // The dictionary is too big to download up front. File names carry a content hash.
        runtimeCaching: [
          {
            urlPattern: /\/assets\/[^/]+\.(txt|json)$/,
            handler: 'CacheFirst',
            options: { cacheName: 'dictionary', expiration: { maxEntries: 200 } },
          },
          {
            // Players ask for a range even when the whole file is stored.
            urlPattern: /\/audio\/.+\.mp3$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'audio',
              rangeRequests: true,
              expiration: { maxEntries: 1000 },
            },
          },
        ],
      },
    }),
  ],
  worker: { format: 'es' },
  server: {
    port: 5173, // The API compares Origin with Host, so the proxy must keep the page's own host.
    proxy: {
      '/api': { target: process.env.API_URL ?? 'http://localhost:3000', changeOrigin: false },
    },
  },
  // Playwright specs live in e2e/ and run separately.
  test: { include: ['src/**/*.test.{ts,tsx}'] },
});
