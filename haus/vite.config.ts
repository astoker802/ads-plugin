import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'
import { VitePWA } from 'vite-plugin-pwa'

const api = 'http://localhost:' + (process.env.PORT || 3000)
// Demonstração (npm run build:demo): site estático em que o servidor roda no navegador, com dados de exemplo.
const demo = process.env.VITE_DEMO === '1'
const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))
const demoAlias = [
  { find: /^\.\/driver\.ts$/, replacement: here('./demo/driver.ts') },
  { find: /^\.\/lib\/auth\.ts$/, replacement: here('./demo/auth.ts') },
  { find: /^\.\/lib\/ai\.ts$/, replacement: here('./demo/ai.ts') },
  { find: 'node:crypto', replacement: here('./demo/shims/crypto.ts') },
  { find: 'node:fs', replacement: here('./demo/shims/fs.ts') },
  { find: 'node:path', replacement: here('./demo/shims/path.ts') },
]

export default defineConfig({
  base: demo ? './' : '/',
  define: { __DEMO__: JSON.stringify(demo) },
  resolve: { alias: demo ? demoAlias : [] },
  build: { outDir: demo ? 'dist-demo' : 'dist', target: 'es2022' },
  plugins: [
    react(),
    tailwindcss(),
    !demo && VitePWA({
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
        background_color: '#0a0a0c',
        theme_color: '#0a0a0c',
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
