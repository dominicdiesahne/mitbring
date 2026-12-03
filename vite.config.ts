import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// base muss zum Repo-Namen passen, sonst fehlen auf GitHub Pages CSS und JS.
export default defineConfig({
  base: '/mitbring/',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      devOptions: { enabled: false },
      manifest: {
        name: 'Mitbring',
        short_name: 'Mitbring',
        description: 'Gemeinsam einkaufen: einer geht, alle bestellen.',
        lang: 'de-AT',
        theme_color: '#15803d',
        background_color: '#f8faf7',
        display: 'standalone',
        start_url: '/mitbring/',
        scope: '/mitbring/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { environment: 'node' },
})
