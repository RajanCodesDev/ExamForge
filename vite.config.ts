import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Dev needs inline scripts (React refresh preamble) and the HMR websocket.
 * Production is locked to self-hosted scripts; inline styles remain allowed because
 * Recharts and Radix set style attributes at runtime. Network connections are limited to
 * HTTPS (plus loopback model servers) so the bring-your-own-key generator can reach the
 * provider chosen by the learner; script, frame, and object sources stay locked down.
 */
function cspPlugin(isDev: boolean): Plugin {
  const policy = [
    "default-src 'self'",
    isDev ? "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'" : "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "media-src 'self' data: blob:",
    isDev
      ? "connect-src 'self' ws: http://localhost:* http://127.0.0.1:* https:"
      : "connect-src 'self' https: http://localhost:* http://127.0.0.1:*",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    // frame-ancestors cannot be enforced from a meta element; hosting layers must
    // send it (or X-Frame-Options) as an HTTP header.
  ].join('; ');

  return {
    name: 'examforge-csp',
    transformIndexHtml(html) {
      return html.replace(
        '<!-- CSP -->',
        `<meta http-equiv="Content-Security-Policy" content="${policy}" />`,
      );
    },
  };
}

export default defineConfig(({ mode }) => {
  const isDev = mode === 'development';
  const isElectron = process.env.ELECTRON === '1';
  const isCapacitor = process.env.CAPACITOR === '1';
  const isNativeShell = isElectron || isCapacitor;

  return {
    plugins: [
      react(),
      cspPlugin(isDev),
      // Electron loads index.html over file:// and Capacitor serves assets from the
      // native bundle; service workers add no value there. Building without the PWA
      // plugin keeps those bundles clean while the web build precaches the entire app.
      ...(isNativeShell
        ? []
        : [
            VitePWA({
              registerType: 'autoUpdate',
              injectRegister: 'auto',
              includeAssets: [
                'favicon.svg',
                'icons/icon-192.png',
                'icons/icon-512.png',
                'icons/icon-maskable-512.png',
              ],
              manifest: {
                name: 'ExamForge — Cross-Device Examination Platform',
                short_name: 'ExamForge',
                description:
                  'Cross-device examination platform with cloud-synced profiles, timed tests, analytics, and review.',
                theme_color: '#0f172a',
                background_color: '#f8fafc',
                display: 'standalone',
                orientation: 'any',
                start_url: './',
                icons: [
                  {
                    src: 'icons/icon-192.png',
                    sizes: '192x192',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: 'icons/icon-512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: 'icons/icon-maskable-512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'maskable',
                  },
                ],
              },
              workbox: {
                globPatterns: ['**/*.{js,css,html,svg,png,woff2,wasm}'],
                navigateFallback: 'index.html',
                maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
                cleanupOutdatedCaches: true,
                clientsClaim: true,
                skipWaiting: true,
                runtimeCaching: [
                  {
                    urlPattern: /^https:\/\/fonts\./i,
                    handler: 'CacheFirst',
                    options: {
                      cacheName: 'examforge-fonts',
                      expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
                    },
                  },
                  {
                    urlPattern: /\.(?:png|jpg|jpeg|svg|webp)$/i,
                    handler: 'CacheFirst',
                    options: {
                      cacheName: 'examforge-images',
                      expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 30 },
                    },
                  },
                ],
              },
              devOptions: { enabled: false },
            }),
          ]),
    ],
    base: isNativeShell ? './' : '/',
    resolve: {
      alias: { '@': path.resolve(import.meta.dirname, 'src') },
    },
    server: {
      port: 5173,
      strictPort: true,
    },
    build: {
      outDir: 'dist',
      target: 'es2022',
      sourcemap: true,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('recharts') || id.includes('d3-')) return 'charts';
            if (id.includes('katex')) return 'katex';
            if (id.includes('highlight.js')) return 'highlight';
            if (id.includes('react-markdown') || id.includes('remark-') || id.includes('rehype-')) {
              return 'markdown';
            }
            if (id.includes('react')) return 'react';
            return undefined;
          },
        },
      },
    },
    define: {
      __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.1.0'),
    },
  };
});
