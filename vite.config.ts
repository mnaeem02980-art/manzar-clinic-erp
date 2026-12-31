import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

const BUILD_VERSION = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const OUT_DIR = path.resolve(__dirname, 'dist');

function collectPrecacheUrls(dir: string, baseDir: string): string[] {
  const urls: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      urls.push(...collectPrecacheUrls(full, baseDir));
    } else {
      const rel = '/' + path.relative(baseDir, full).replace(/\\/g, '/');
      if (rel === '/version.json' || rel === '/sw.js') continue;
      urls.push(rel);
    }
  }
  return urls;
}

function buildOfflineServiceWorker(version: string, precacheUrls: string[]): string {
  return `// Manzar General Clinic & Maternity Home — Offline-First Service Worker (${version})
const CACHE_NAME = 'manzar-erp-offline-${version}';
const FONT_CACHE = 'manzar-erp-fonts-v1';
const PRECACHE_URLS = ${JSON.stringify(['/', ...precacheUrls], null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        PRECACHE_URLS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('manzar-erp-offline-') && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never intercept Firestore / Firebase API traffic or live version probe
  if (
    url.hostname.includes('firestore.googleapis.com') ||
    url.hostname.includes('firebase') ||
    url.hostname.includes('identitytoolkit') ||
    url.pathname === '/version.json' ||
    url.pathname === '/sw.js' ||
    url.pathname.startsWith('/api/')
  ) {
    return;
  }

  // Google Fonts: Stale-While-Revalidate (works offline once cached, never blocks offline)
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.open(FONT_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          const netFetch = fetch(req)
            .then((res) => {
              if (res && res.ok) cache.put(req, res.clone());
              return res;
            })
            .catch(() => cached || new Response('', { status: 200 }));
          return cached || netFetch;
        })
      )
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Navigation requests (opening or refreshing app): Network-First with fast 2.5s timeout -> Instant Offline Shell!
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 2500);
          const fresh = await fetch(req, { signal: controller.signal });
          clearTimeout(timer);
          if (fresh && fresh.ok) {
            cache.put('/index.html', fresh.clone()).catch(() => {});
            return fresh;
          }
        } catch {
          // Offline or slow network — serve cached app shell immediately!
        }
        return (
          (await cache.match('/index.html')) ||
          (await cache.match('/')) ||
          new Response('Offline cache warming up — please connect once to cache app.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain' },
          })
        );
      })()
    );
    return;
  }

  // Same-origin static assets (JS, CSS, images, manifest): Cache-First -> Network & Cache
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok) {
          cache.put(req, fresh.clone()).catch(() => {});
        }
        return fresh;
      } catch {
        return new Response('', { status: 504 });
      }
    })
  );
});
`;
}

export default defineConfig({
  root: path.resolve(__dirname, 'frontend'),
  define: {
    __APP_BUILD_VERSION__: JSON.stringify(BUILD_VERSION),
  },
  plugins: [
    react(),
    {
      name: 'write-version-and-offline-sw',
      closeBundle() {
        if (fs.existsSync(OUT_DIR)) {
          fs.writeFileSync(
            path.join(OUT_DIR, 'version.json'),
            JSON.stringify({ version: BUILD_VERSION, builtAt: new Date().toISOString() }, null, 2),
            'utf8'
          );
          const precacheUrls = collectPrecacheUrls(OUT_DIR, OUT_DIR);
          fs.writeFileSync(
            path.join(OUT_DIR, 'sw.js'),
            buildOfflineServiceWorker(BUILD_VERSION, precacheUrls),
            'utf8'
          );
        }
      },
    },
  ],
  build: {
    outDir: OUT_DIR,
    emptyOutDir: true,
    chunkSizeWarningLimit: 750,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('commonjsHelpers') || id.includes('node_modules/react') || id.includes('node_modules/scheduler')) {
            return 'react-vendor';
          }
          if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
            return 'firebase';
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'icons';
          }
        },
      },
    },
  },
  server: {
    port: 5175,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4100',
        changeOrigin: true,
      },
    },
  },
});
