export const APP_BUILD_VERSION: string =
  typeof __APP_BUILD_VERSION__ !== 'undefined' ? __APP_BUILD_VERSION__ : 'dev';

let swReadyFlag = false;
const swReadyListeners = new Set<(ready: boolean) => void>();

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

export function registerOfflineServiceWorker(): void {
  if (typeof window === 'undefined') return;

  // Request Persistent Storage so Android/Chrome NEVER evicts offline clinic IndexedDB data!
  if (navigator.storage && typeof navigator.storage.persist === 'function') {
    navigator.storage.persist().catch(() => {});
  }

  if (!('serviceWorker' in navigator)) return;
  if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
    return;
  }
  // In Vite dev mode, skip SW so HMR stays clean
  if (APP_BUILD_VERSION === 'dev') return;

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        if (reg.active) setSwReady(true);
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' || installing.state === 'activated') {
              setSwReady(true);
              if (navigator.serviceWorker.controller) {
                installing.postMessage({ type: 'SKIP_WAITING' });
              }
            }
          });
        });
        // Check for SW updates whenever internet returns
        window.addEventListener('online', () => {
          reg.update().catch(() => {});
        });
      })
      .catch(() => {
        // Ignore if browser restricts SW (e.g. private iframe)
      });
  });

  navigator.serviceWorker.ready
    .then(() => setSwReady(true))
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
  // NEVER wipe offline cache when the device is currently offline!
  if (!navigator.onLine) {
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
      // Keep the newly installing SW cache if it matches targetVersion; delete older caches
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
    if (disposed || updateTriggered || !navigator.onLine) return;
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!res.ok) return;
      const data = await res.json();
      const serverVer = String(data?.version || '').trim();
      if (!serverVer || serverVer === APP_BUILD_VERSION) return;

      // Prevent reload loop if a proxy temporarily serves stale HTML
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
      // offline or transient network hiccup — ignore cleanly
    }
  };

  const onVisible = () => {
    if (document.visibilityState === 'visible') check();
  };
  const onPageShow = (e: PageTransitionEvent) => {
    if (e.persisted) check();
  };

  const initTimer = window.setTimeout(check, 1500);
  const pollTimer = window.setInterval(() => {
    if (document.visibilityState === 'visible') check();
  }, 45000);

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
