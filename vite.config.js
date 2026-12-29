import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// PWA: la app se puede instalar en la pantalla de inicio (en el iPhone: Compartir →
// «Agregar a inicio»), abre sin la barra de Safari y carga sin conexión.
// Guía completa, límites de iOS y cómo desactivarla: docs/pwa/GUIA-PWA.md
export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        // Las librerías (React, Supabase) casi nunca cambian: en archivos aparte, cada versión nueva de la app
        // solo vuelve a descargar tu código y no estas librerías, y el navegador las reutiliza de la caché.
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          supabase: ['@supabase/supabase-js'],
        },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      // 'prompt': la versión nueva NO se aplica sola (podría cortar algo que estés
      // escribiendo); se avisa con un cartel y se actualiza cuando vos tocás «Actualizar».
      registerType: 'prompt',
      injectRegister: false, // el registro lo hace src/pwa/registro.js
      // Para sacar el service worker de todos los dispositivos si algo saliera mal:
      // poné selfDestroying: true, volvé a desplegar, y después sacalo.
      // selfDestroying: true,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        // El `id` identifica a la app instalada: NO lo cambies después de que alguien la instaló.
        id: '/',
        name: 'Mi Biblioteca',
        short_name: 'Biblioteca',
        description: 'Tu biblioteca personal: catálogo, préstamos y seguimiento de lecturas.',
        lang: 'es',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#fbf8f2', // --crema: es el color de la pantalla de arranque
        theme_color: '#2f5d62', // --petroleo
        categories: ['books', 'lifestyle', 'productivity'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Se guarda TODA la app (incluidas las páginas que se cargan bajo demanda, como el
        // Reading Tracker), así abre sin conexión. Los datos NUNCA se cachean: las consultas
        // a Supabase no pasan por la caché, siempre van a la red.
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        navigateFallback: 'index.html', // cualquier ruta (/lecturas/...) abre la app sin conexión
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          { urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i, handler: 'StaleWhileRevalidate', options: { cacheName: 'fuentes-css' } },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: { cacheName: 'fuentes-archivos', expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
})
