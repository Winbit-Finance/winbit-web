import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// i18n.js y main.js viven en public/ y se sirven tal cual (no pasan por el
// bundle). Para que después de un deploy el navegador o Cloudflare no sigan
// sirviendo la versión vieja junto al HTML nuevo, cada <script> que los carga
// recibe ?v=<hash del contenido>: si el archivo cambia, cambia la URL.
const LEGACY_SCRIPTS = ['i18n.js', 'main.js'];

function versionLegacyScripts() {
  const hashOf = (name) =>
    createHash('sha256')
      .update(readFileSync(fileURLToPath(new URL(`./public/${name}`, import.meta.url))))
      .digest('hex')
      .slice(0, 10);
  return {
    name: 'winbit-version-legacy-scripts',
    transformIndexHtml(html) {
      // <script src="i18n.js"> o <script src="/i18n.js"> (páginas en subcarpetas).
      return html.replace(
        /(<script[^>]*\ssrc=")(\/?)([\w-]+\.js)(")/g,
        (match, pre, slash, name, post) =>
          LEGACY_SCRIPTS.includes(name) ? `${pre}${slash}${name}?v=${hashOf(name)}${post}` : match,
      );
    },
  };
}

export default defineConfig({
  // Important: the app is served under the /app route (BrowserRouter basename),
  // but static assets are served from the Hosting root (/assets, /manifest, /sw.js).
  // Keeping Vite base as "/" avoids generating /app/assets/* URLs that would 404 and be rewritten to HTML.
  base: '/',
  plugins: [
    react(),
    versionLegacyScripts(),
    VitePWA({
      // La raíz es la landing estática: ya no necesita service worker. Los
      // visitantes que todavía tienen el SW de cuando la raíz era la app React
      // siguen viendo ese build viejo; este sw.js se desregistra solo y borra
      // sus cachés. Quitar cuando haya pasado tiempo suficiente.
      selfDestroying: true,
      registerType: 'autoUpdate',
      // Workaround: avoid terser/minify issues during Workbox SW generation on some Node/tooling combos.
      // This keeps SW readable and prevents "unfinished hook action(s) (terser) renderChunk" build failures.
      minify: false,
      includeAssets: ['favicon.ico', 'robots.txt', 'apple-touch-icon.png'],
      manifest: {
        name: 'Winbit',
        short_name: 'Winbit',
        description: 'Gestión activa de capital en USD',
        lang: 'es',
        theme_color: '#0d0f0e',
        background_color: '#0d0f0e',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/icon-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
        ],
      },
      workbox: {
        // Make sure PWA clients pick up new deployments quickly (avoid stale UI/i18n bundles).
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/__\//],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'google-fonts-stylesheets',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              cacheableResponse: {
                statuses: [0, 200],
              },
              expiration: {
                maxEntries: 30,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
            },
          },
        ],
      },
    }),
  ],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
    testTimeout: 15000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      thresholds: {
        lines: 97,
        statements: 97,
      },
      exclude: [
        'node_modules/',
        'src/test/',
        '*.config.js',
        '.eslintrc.cjs',
        '.prettierrc.cjs',
        'dist/',
        'src/main.jsx', // Entry point; tested via App integration
        'src/services/firebase.js', // Firebase SDK init; tested via integration
      ],
    },
  },
});
