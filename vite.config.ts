import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Caminhos relativos: funciona em GitHub Pages (subpasta), Netlify e Cloudflare Pages.
  base: './',
  build: { target: 'es2022' },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['tatu-mark.png', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'TatuNotes — Meus materiais',
        short_name: 'TatuNotes',
        description: 'Repositório local e notas dos materiais da faculdade.',
        lang: 'pt-BR',
        theme_color: '#F5F0E6',
        background_color: '#F5F0E6',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,mjs}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: 'index.html',
      },
    }),
  ],
});
