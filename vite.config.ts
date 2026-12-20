import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import axios from 'axios'
import { VitePWA } from 'vite-plugin-pwa'

const BOT_AGENTS = ['whatsapp', 'telegrambot', 'twitterbot', 'facebookexternalhit', 'linkedinbot', 'slackbot', 'googlebot'];

function isBot(ua: string) {
  const lower = ua.toLowerCase();
  return BOT_AGENTS.some(b => lower.includes(b));
}

function esc(text: string) {
  return (text || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const PHP_BACKEND = env.PHP_BACKEND_URL || 'https://restapi-stasht.wd-projects.online';
  const API_BASE    = `${PHP_BACKEND}/api/react`;
  // One build time per build: stamped into the bundle (__APP_BUILD_TIME__) and written to dist/version.json, so an
  // open window can tell a newer build has been deployed (components/AppUpdatePrompt.tsx).
  const BUILD_TIME  = new Date().toISOString();

  return {
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['Icon.svg', 'pwa-icon-192.png', 'pwa-icon-512.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Stasht Studio',
        short_name: 'Stasht Studio',
        description: 'Capture and share your campaigns with Stasht',
        theme_color: '#6C60FF',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/',
        start_url: '/',
        id: '/',
        // Links to Studio (e.g. the lead email's "Open conversation" → /leads?lead=N) open in the installed app
        // (Chrome/Edge desktop) and reuse its open window without reloading it — utils/appLaunch.ts routes to the lead.
        launch_handler: { client_mode: ['focus-existing', 'auto'] },
        handle_links: 'preferred',
        icons: [
          {
            src: 'pwa-icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: 'pwa-icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: 'pwa-icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      },
      devOptions: {
        enabled: true,
        type: 'module',
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 1 * 1024 * 1024,
        navigateFallback: 'index.html',
        // /q/<code>: printed QR codes, answered by the server (nginx → the web API's redirect), never by the cached SPA.
        navigateFallbackDenylist: [/^\/api/, /^\/s\//, /^\/q\//, /^\/widget-embed\.html/],
        globIgnores: ['**/widget-embed.html'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/stasht-data\.s3\.us-east-2\.amazonaws\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              // v4: v3 may hold opaque (status 0) copies from plain <img> loads, which fail the CORS colour read.
              cacheName: 's3-media-cache-v4',
              expiration: {
                maxEntries: 100,
                maxAgeSeconds: 60 * 60 * 24 * 7
              },
              // Only real CORS responses (200). Opaque (0) responses can't be read for the avatar colour, so they aren't cached.
              cacheableResponse: { statuses: [200] }
            }
          }
        ]
      }
    }),
    {
      // dist/version.json: { buildTime } — must be served uncached (see components/AppUpdatePrompt.tsx).
      name: 'stasht-version-json',
      apply: 'build',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ buildTime: BUILD_TIME }) });
      },
    },
    {
      name: 'share-link-og-handler',
      configureServer(server) {
        server.middlewares.use(async (req: any, res: any, next: any) => {
          const match = (req.url || '').match(/^\/s\/([a-zA-Z0-9_-]+)/);
          if (!match) return next();

          const token = match[1];
          const ua = req.headers['user-agent'] || '';

          if (isBot(ua)) {
            try {
              const apiResp = await axios.get(`${API_BASE}/share-qr/info/${token}`);
              const data = apiResp.data?.data || apiResp.data;
              const title       = esc(data?.title || 'Shared Campaign');
              const description = esc(data?.description || 'You have been invited to join a campaign on Stasht.');
              const image       = data?.last_update_img || data?.thumbnail || '';
              const pageUrl     = `http://localhost:5173/s/${token}`;

              const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${pageUrl}" />
  <meta property="og:title" content="${title} - Stasht Campaign" />
  <meta property="og:description" content="${description}" />
  ${image ? `<meta property="og:image" content="${image}" />\n  <meta property="og:image:width" content="1200" />\n  <meta property="og:image:height" content="630" />` : ''}
  <meta property="og:site_name" content="Stasht" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${title} - Stasht Campaign" />
  <meta name="twitter:description" content="${description}" />
  ${image ? `<meta name="twitter:image" content="${image}" />` : ''}
  <title>${title} - Stasht</title>
</head>
<body><p>Loading...</p></body>
</html>`;
              res.setHeader('Content-Type', 'text/html');
              return res.end(html);
            } catch {
              return next();
            }
          }

          // Regular user → redirect to PHP join page
          res.statusCode = 302;
          res.setHeader('Location', `${PHP_BACKEND}/s/${token}`);
          return res.end();
        });
      }
    }
  ],
  // Stamped into every build so the profile menu can show which build a user is
  // actually running — no manual bump needed, it's always the real build time.
  define: {
    __APP_BUILD_TIME__: JSON.stringify(BUILD_TIME),
  },
  esbuild: {
    logOverride: { 'this-is-undefined-in-esm': 'silent' },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./"),
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    minify: 'esbuild',
    chunkSizeWarningLimit: 10000,
    rollupOptions: {
      maxParallelFileOps: 1,
      output: {
        generatedCode: { compact: true },
        manualChunks(id) {
          // Keep react family strictly together
          if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/') || id.includes('node_modules/scheduler')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'vendor-lucide';
          }
          if (id.includes('node_modules/@radix-ui')) {
            return 'vendor-radix';
          }
          if (id.includes('node_modules/@stripe')) {
            return 'vendor-stripe';
          }
          if (id.includes('node_modules/jszip')) {
            return 'vendor-jszip';
          }
          // HEIC → JPEG decoder (~3 MB, utils/uploadFiles): its own chunk, loaded only when a HEIC photo is picked.
          if (id.includes('node_modules/heic-to')) {
            return 'vendor-heic';
          }
          if (id.includes('node_modules')) {
            return 'vendor-misc';
          }
          // Isolate the two largest pages as their own chunks
          if (id.includes('pages/MemoryDetailsPage')) {
            return 'page-memory-details';
          }
          if (id.includes('pages/MediaPage')) {
            return 'page-media';
          }
          if (id.includes('pages/UsersPage')) {
            return 'page-users';
          }
          if (id.includes('pages/PublishedMemoryPage') || id.includes('pages/PublishedAuthorMemoryPage')) {
            return 'page-published';
          }
          if (id.includes('pages/')) {
            return 'pages-misc';
          }
        }
      }
    }
  },
  preview: {
    port: 4175,
    strictPort: true
  },
  server: mode === 'development' ? {
    // 5173 is the port registered with Google OAuth / the admin-portal SSO
    // handoff; PORT lets a harness/tooling run a second instance elsewhere
    // (OTP login works on any port).
    port: Number(process.env.PORT) || 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: PHP_BACKEND,
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Origin, X-Requested-With, Content-Type, Accept, Authorization'
        }
      },
      '/sso-api': {
        target: 'https://mobile-api.stasht.com/',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path.replace(/^\/sso-api/, '/public/api'),
      },
      '/s3-proxy': {
        target: 'https://stasht-data.s3.us-east-2.amazonaws.com',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/s3-proxy/, ''),
      }
    }
  } : {}
  };
})
