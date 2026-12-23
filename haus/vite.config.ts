import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

const api = 'http://localhost:' + (process.env.PORT || 3000)

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Haus - Gestão',
        short_name: 'Haus',
        description: 'Gestão completa da Haus: ordens de servico, agenda, estoque e financeiro.',
        lang: 'pt-BR',
        start_url: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#f6f5f1',
        theme_color: '#16181d',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Novo check-in', url: '/checkin' },
          { name: 'Agenda', url: '/agenda' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//, /^\/webhooks\//, /^\/calendar\.ics/],
        runtimeCaching: [{ urlPattern: /^\/uploads\//, handler: 'CacheFirst', options: { cacheName: 'fotos', expiration: { maxEntries: 300 } } }],
      },
    }),
  ],
  server: { host: true, proxy: { '/api': api, '/uploads': api, '/webhooks': api, '/calendar.ics': api } },
})
