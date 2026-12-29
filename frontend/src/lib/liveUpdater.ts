export const APP_BUILD_VERSION: string =
  typeof __APP_BUILD_VERSION__ !== 'undefined' ? __APP_BUILD_VERSION__ : 'dev';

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
  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    }
  } catch {
    // ignore
  }
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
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
