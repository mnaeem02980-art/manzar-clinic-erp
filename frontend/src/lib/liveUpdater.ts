export const APP_BUILD_VERSION: string =
  typeof __APP_BUILD_VERSION__ !== 'undefined' ? __APP_BUILD_VERSION__ : 'dev';

let swReadyFlag = false;
const swReadyListeners = new Set<(ready: boolean) => void>();

let reachableFlag: boolean = typeof navigator !== 'undefined' ? navigator.onLine : true;
const reachabilityListeners = new Set<(online: boolean) => void>();

export function isNetworkReachable(): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  return reachableFlag;
}

export function setNetworkReachable(online: boolean): void {
  const next = typeof navigator !== 'undefined' && !navigator.onLine ? false : online;
  if (next === reachableFlag) return;
  reachableFlag = next;
  for (const cb of reachabilityListeners) cb(next);
}

export function subscribeNetworkReachability(cb: (online: boolean) => void): () => void {
  reachabilityListeners.add(cb);
  cb(isNetworkReachable());
  return () => {
    reachabilityListeners.delete(cb);
  };
}

export function subscribeOfflineReady(cb: (ready: boolean) => void): () => void {
  swReadyListeners.add(cb);
  cb(swReadyFlag);
  return () => {
    swReadyListeners.delete(cb);
  };
}

function setSwReady(v: boolean) {
  swReadyFlag = v;
  for (const cb of swReadyListeners) cb(v);
}

/**
 * Real internet reachability probe (detects dead Wi-Fi / router with no internet
 * even when browser reports navigator.onLine === true!).
 */
export async function probeRealInternet(): Promise<boolean> {
  if (typeof window === 'undefined') return true;
  if (!navigator.onLine) {
    setNetworkReachable(false);
    return false;
  }
  if (APP_BUILD_VERSION === 'dev') {
    setNetworkReachable(true);
    return true;
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 2200);
  try {
    const res = await fetch(`/version.json?p=${Date.now()}`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    const ok = res.ok;
    setNetworkReachable(ok);
    return ok;
  } catch {
    window.clearTimeout(timer);
    setNetworkReachable(false);
    return false;
  }
}

export function registerOfflineServiceWorker(): void {
  if (typeof window === 'undefined') return;

  // Request Persistent Storage so Android/Chrome NEVER evicts offline clinic IndexedDB data!
  if (navigator.storage && typeof navigator.storage.persist === 'function') {
    navigator.storage.persist().catch(() => {});
  }

  // Keep reachability listener synced with browser online/offline events immediately
  window.addEventListener('offline', () => setNetworkReachable(false));
  window.addEventListener('online', () => {
    setNetworkReachable(true);
    probeRealInternet().catch(() => {});
  });

  if (!('serviceWorker' in navigator)) return;
  if (
    window.location.protocol !== 'https:' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    return;
  }
  // In Vite dev mode, skip SW so HMR stays clean
  if (APP_BUILD_VERSION === 'dev') return;

  // REGISTER IMMEDIATELY (and hook into early inline registration from index.html!)
  const querySwCacheStatus = (worker?: ServiceWorker | null) => {
    try {
      const target = worker || navigator.serviceWorker.controller;
      if (target) {
        target.postMessage({ type: 'GET_OFFLINE_STATUS' });
      }
    } catch {
      // ignore
    }
  };

  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'OFFLINE_CACHE_STATUS') {
      setSwReady(Boolean(event.data.ready));
    }
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    querySwCacheStatus(navigator.serviceWorker.controller);
  });

  // Also verify Cache Storage directly on boot (handles returning offline opens immediately!)
  if ('caches' in window) {
    window.caches
      .open(`manzar-erp-offline-${APP_BUILD_VERSION}`)
      .then((c) => c.keys())
      .then((keys) => {
        if (keys.length >= 9) setSwReady(true);
      })
      .catch(() => {});
  }

  navigator.serviceWorker
    .register('/sw.js', { scope: '/', updateViaCache: 'none' })
    .then((reg) => {
      if (reg.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      if (reg.active) {
        querySwCacheStatus(reg.active);
      }
      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed') {
            installing.postMessage({ type: 'SKIP_WAITING' });
          } else if (installing.state === 'activated') {
            querySwCacheStatus(installing);
          }
        });
      });
      window.addEventListener('online', () => {
        reg.update().catch(() => {});
        querySwCacheStatus(reg.active);
      });
    })
    .catch(() => {
      // Ignore if browser restricts SW (e.g. private iframe)
    });

  navigator.serviceWorker.ready
    .then((reg) => querySwCacheStatus(reg.active))
    .catch(() => {});
}

export function cleanUpdateQueryParam(): void {
  if (typeof window === 'undefined') return;
  try {
    const u = new URL(window.location.href);
    if (u.searchParams.has('_v')) {
      u.searchParams.delete('_v');
      window.history.replaceState({}, '', u.pathname + u.search + u.hash);
    }
  } catch {
    // ignore
  }
}

export async function forceAppUpdateNow(targetVersion?: string): Promise<void> {
  if (typeof window === 'undefined') return;
  // NEVER wipe offline cache when device is offline or internet is unreachable!
  const online = await probeRealInternet();
  if (!online) {
    window.location.reload();
    return;
  }
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      if (reg) {
        await reg.update().catch(() => {});
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
      }
    }
  } catch {
    // ignore
  }
  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(
        keys
          .filter((k) => !targetVersion || !k.endsWith(targetVersion))
          .map((k) => window.caches.delete(k))
      );
    }
  } catch {
    // ignore
  }
  const stamp = targetVersion || String(Date.now());
  try {
    const u = new URL(window.location.href);
    u.searchParams.set('_v', stamp);
    window.location.replace(u.toString());
  } catch {
    window.location.reload();
  }
}

export function isUserEditingForm(): boolean {
  if (typeof document === 'undefined') return false;
  if (document.querySelector('.fixed.inset-0')) return true;
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function startLiveVersionWatcher(onUpdateAvailable: (nextVersion: string) => void): () => void {
  if (typeof window === 'undefined' || APP_BUILD_VERSION === 'dev') {
    return () => {};
  }
  cleanUpdateQueryParam();

  let disposed = false;
  let updateTriggered = false;

  const check = async () => {
    if (disposed || updateTriggered) return;
    if (!navigator.onLine) {
      setNetworkReachable(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2200);
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      if (!res.ok) {
        setNetworkReachable(false);
        return;
      }
      setNetworkReachable(true);
      const data = await res.json();
      const serverVer = String(data?.version || '').trim();
      if (!serverVer || serverVer === APP_BUILD_VERSION) return;

      const loopKey = 'manzar_erp_last_auto_ver';
      const lastTried = sessionStorage.getItem(loopKey);
      updateTriggered = true;
      onUpdateAvailable(serverVer);

      if (lastTried !== serverVer && !isUserEditingForm()) {
        sessionStorage.setItem(loopKey, serverVer);
        window.setTimeout(() => {
          if (!disposed && !isUserEditingForm()) {
            forceAppUpdateNow(serverVer);
          }
        }, 900);
      }
    } catch {
      window.clearTimeout(timer);
      // Dead Wi-Fi or offline — flip reachability immediately!
      setNetworkReachable(false);
    }
  };

  const onVisible = () => {
    if (document.visibilityState === 'visible') check();
  };
  const onPageShow = (e: PageTransitionEvent) => {
    if (e.persisted) check();
  };

  // Probe immediately at 400ms (detects dead Wi-Fi fast!) and periodically every 30s
  const initTimer = window.setTimeout(check, 400);
  const pollTimer = window.setInterval(() => {
    if (document.visibilityState === 'visible') check();
  }, 30000);

  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('pageshow', onPageShow);
  window.addEventListener('focus', check);
  window.addEventListener('online', check);

  return () => {
    disposed = true;
    window.clearTimeout(initTimer);
    window.clearInterval(pollTimer);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('pageshow', onPageShow);
    window.removeEventListener('focus', check);
    window.removeEventListener('online', check);
  };
}
