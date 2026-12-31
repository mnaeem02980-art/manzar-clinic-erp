import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { registerOfflineServiceWorker } from './lib/liveUpdater';

// Register Offline-First Service Worker so the full ERP boots & works even with 0% internet!
registerOfflineServiceWorker();

// Self-healing guard: if a mobile tab was left open across a new Firebase deploy
// and tries to load an outdated lazy asset (like PDF/Excel exporter), cleanly reload once (only when online!).
function autoReloadOnStaleAsset(errMsg: string) {
  if (!navigator.onLine) return;
  if (!/Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError/i.test(errMsg)) {
    return;
  }
  try {
    const key = 'manzar_erp_chunk_reloaded_at';
    const last = Number(sessionStorage.getItem(key) || '0');
    if (Date.now() - last > 15000) {
      sessionStorage.setItem(key, String(Date.now()));
      window.location.reload();
    }
  } catch {
    window.location.reload();
  }
}

window.addEventListener('vite:preloadError', (event: any) => {
  event?.preventDefault?.();
  autoReloadOnStaleAsset('Failed to fetch dynamically imported module');
});

window.addEventListener('unhandledrejection', (event) => {
  const msg = String((event?.reason && (event.reason.message || event.reason)) || '');
  autoReloadOnStaleAsset(msg);
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
