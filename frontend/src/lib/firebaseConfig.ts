import { initializeApp } from 'firebase/app';
import {
  CACHE_SIZE_UNLIMITED,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyAC1NRzW6ZRO8VrQHADBGmr1AzZ_nixmp8',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'manzar-clinic-erp-pk.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'manzar-clinic-erp-pk',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'manzar-clinic-erp-pk.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '663139376535',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:663139376535:web:394c83f6c3fcdcca8138d2',
};

let dbSingleton: Firestore | null = null;

export function getFirestoreDb(): Firestore {
  if (dbSingleton) return dbSingleton;
  const app = initializeApp(firebaseConfig);
  try {
    // Unlimited local IndexedDB cache (instead of default 40 MB) so high-volume
    // offline clinic & pharmacy records NEVER get evicted!
    dbSingleton = initializeFirestore(app, {
      localCache: persistentLocalCache({
        cacheSizeBytes: CACHE_SIZE_UNLIMITED,
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    // Fallback if browser disables IndexedDB (e.g. strict private browsing)
    dbSingleton = initializeFirestore(app, {});
  }
  return dbSingleton;
}
