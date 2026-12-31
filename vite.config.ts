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
  // Stage 1 (Install, <150ms): ONLY '/' + '/index.html' -> instant skipWaiting() + clients.claim()!
  // Stage 2 (Activate background): CRITICAL boot JS/CSS/icons, then EXTRA heavy PDF/Excel exporters.
  // Broadcasts truthful OFFLINE_CACHE_STATUS only when ALL critical files are verified in Cache Storage!
  const isExtra = (u: string) =>
    /\/assets\/(jspdf|browserExports|html2canvas|purify|index\.es-)/i.test(u);
  const shellUrls = ['/', '/index.html'];
  const criticalUrls = ['/', ...precacheUrls.filter((u) => !isExtra(u))];
  const extraUrls = precacheUrls.filter(isExtra);

  return `// Manzar General Clinic & Maternity Home — Instant 0.5s Offline-First Service Worker (${version})
const CACHE_NAME = 'manzar-erp-offline-${version}';
const FONT_CACHE = 'manzar-erp-fonts-v1';
const SHELL_URLS = ${JSON.stringify(shellUrls)};
const CRITICAL_URLS = ${JSON.stringify(criticalUrls, null, 2)};
const EXTRA_URLS = ${JSON.stringify(extraUrls, null, 2)};

async function computeCacheStatus() {
  const cache = await caches.open(CACHE_NAME);
  let cached = 0;
  for (const url of CRITICAL_URLS) {
    const hit = await cache.match(url);
    if (hit) cached++;
  }
  return {
    type: 'OFFLINE_CACHE_STATUS',
    version: '${version}',
    cached,
    total: CRITICAL_URLS.length,
    ready: cached >= CRITICAL_URLS.length,
  };
}

async function broadcastCacheStatus() {
  try {
    const status = await computeCacheStatus();
    const list = await self.clients.matchAll({ includeUncontrolled: true });
    for (const client of list) {
      client.postMessage(status);
    }
    return status;
  } catch {
    return null;
  }
}

async function warmCacheUrls(urls) {
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(
    urls.map(async (url) => {
      try {
        const hit = await cache.match(url);
        if (hit) return;
        const isHtml = url === '/' || url === '/index.html' || url === '/manifest.webmanifest';
        await cache.add(new Request(url, isHtml ? { cache: 'no-cache' } : {}));
      } catch {
        // retry silently on next online visit
      }
    })
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    warmCacheUrls(SHELL_URLS).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith('manzar-erp-offline-') && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
      // Cache all critical boot assets right after claiming page, then notify UI truthfully!
      warmCacheUrls(CRITICAL_URLS)
        .then(() => broadcastCacheStatus())
        .then(() => warmCacheUrls(EXTRA_URLS))
        .catch(() => {});
    })()
  );
});

self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (event.data.type === 'GET_OFFLINE_STATUS') {
    computeCacheStatus()
      .then((status) => {
        if (event.source && 'postMessage' in event.source) {
          event.source.postMessage(status);
        } else {
          broadcastCacheStatus();
        }
        if (!status.ready) {
          warmCacheUrls(CRITICAL_URLS)
            .then(() => broadcastCacheStatus())
            .catch(() => {});
        }
      })
      .catch(() => {});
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

  // Navigation requests (opening or refreshing app):
  // Instant offline shell when offline; Network-First with fast 1.8s dead-Wi-Fi timeout when online!
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        if (self.navigator && self.navigator.onLine === false) {
          const offlineShell = (await cache.match('/index.html')) || (await cache.match('/'));
          if (offlineShell) return offlineShell;
        }
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 1800);
          const fresh = await fetch(req, { signal: controller.signal });
          clearTimeout(timer);
          if (fresh && fresh.ok) {
            cache.put('/index.html', fresh.clone()).catch(() => {});
            cache.put('/', fresh.clone()).catch(() => {});
            return fresh;
          }
        } catch {
          // Offline or dead Wi-Fi — serve cached app shell immediately!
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
      const cached = (await cache.match(req)) || (await cache.match(req, { ignoreSearch: true }));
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
