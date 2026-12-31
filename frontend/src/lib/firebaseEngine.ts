import {
  collection,
  doc,
  getDoc,
  getDocFromCache,
  getDocs,
  getDocsFromCache,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  type DocumentReference,
  type Firestore,
} from 'firebase/firestore';
import { getFirestoreDb } from './firebaseConfig';
import type { AuthUser, UserRole } from './api';
import { ensurePhase2FirestoreSeeded, handleFirebaseClinicAndPatientRoute } from './firebaseClinicEngine';
import { isNetworkReachable } from './liveUpdater';

const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;
const ALLOWED_THEMES = [
  'teal',
  'sage',
  'paper',
  'sky',
  'sand',
  'navy',
  'indigo',
  'obsidian',
  'slatedark',
  'forestdark',
];

function getPktIsoNow(): string {
  const d = new Date(Date.now() + PKT_OFFSET_MS);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(
    d.getUTCHours()
  )}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}+05:00`;
}

function getPktToday(): string {
  return getPktIsoNow().slice(0, 10);
}

function getPktDateOffset(daysDelta: number): string {
  const d = new Date(Date.now() + PKT_OFFSET_MS + daysDelta * 86400000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function addDaysToYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function normalizeMedicineKey(parts: {
  name: string;
  strength?: string;
  dosageForm?: string;
  companyId: number;
}): string {
  const norm = (s = '') => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return `${norm(parts.name)}|${norm(parts.strength)}|${norm(parts.dosageForm)}|${parts.companyId}`;
}

function formatQtyHuman(
  qtyBase: number,
  baseUnit: string,
  stripUnit: string,
  boxUnit: string,
  ups: number,
  spb: number
): string {
  if (qtyBase <= 0) return `0 ${baseUnit}`;
  const upb = Math.max(1, ups * spb);
  if (ups <= 1 && spb <= 1) return `${qtyBase} ${baseUnit}`;
  if (ups <= 1) {
    const boxes = Math.floor(qtyBase / spb);
    const rem = qtyBase % spb;
    if (boxes > 0 && rem > 0) return `${boxes} ${boxUnit}, ${rem} ${baseUnit}`;
    if (boxes > 0) return `${boxes} ${boxUnit} (${qtyBase} ${baseUnit})`;
    return `${qtyBase} ${baseUnit}`;
  }
  const boxes = Math.floor(qtyBase / upb);
  const remBox = qtyBase % upb;
  const strips = Math.floor(remBox / ups);
  const base = remBox % ups;
  const parts: string[] = [];
  if (boxes > 0) parts.push(`${boxes} ${boxUnit}`);
  if (strips > 0) parts.push(`${strips} ${stripUnit}`);
  if (base > 0) parts.push(`${base} ${baseUnit}`);
  return parts.join(', ') || `${qtyBase} ${baseUnit}`;
}

async function sha256Hex(input: string): Promise<string> {
  const buf = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPasswordWeb(password: string, salt?: string): Promise<string> {
  const s = salt || Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  const h = await sha256Hex(`manzar-erp-salt:${s}:${password}`);
  return `sha256$${s}$${h}`;
}

async function verifyPasswordWeb(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'sha256') return false;
  const check = await hashPasswordWeb(password, parts[1]);
  return check === stored;
}

// ============================================================
// ULTRA-FAST REAL-TIME LIVE-SYNCED IN-MEMORY FIRESTORE STORE
// Eliminates redundant remote Firestore reads across tab switches,
// searches, filters & charts. Local IndexedDB warms in <15ms,
// onSnapshot keeps RAM 100% live-synced with Cloud Firestore!
// ============================================================
const colCache = new Map<string, any[]>();
const colPromises = new Map<string, Promise<any[]>>();
const localCommitWaiters = new Set<() => void>();
let clinicSettingsCache: Record<string, any> | null = null;
let clinicSettingsPromise: Promise<Record<string, any>> | null = null;
let prewarmStarted = false;

function flushLocalCommitWaiters() {
  if (localCommitWaiters.size === 0) return;
  const cbs = Array.from(localCommitWaiters);
  localCommitWaiters.clear();
  for (const cb of cbs) cb();
}

function waitForLocalSnapshotFlush(maxWaitMs = 450): Promise<void> {
  return new Promise<void>((resolve) => {
    let done = false;
    let settleTimer: number | null = null;
    const finishNow = () => {
      if (done) return;
      done = true;
      localCommitWaiters.delete(onSnap);
      if (settleTimer) window.clearTimeout(settleTimer);
      window.clearTimeout(hardTimer);
      resolve();
    };
    const onSnap = () => {
      // Debounce 55ms across multi-collection writeBatch (e.g. medicine + batch + movement + audit)
      if (settleTimer) window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(finishNow, 55);
    };
    localCommitWaiters.add(onSnap);
    const hardTimer = window.setTimeout(finishNow, maxWaitMs);
  });
}

export function getCloudCacheStats(): { collectionsCached: number; totalDocsCached: number; pendingCollections: number } {
  let totalDocsCached = 0;
  for (const arr of colCache.values()) totalDocsCached += arr.length;
  return {
    collectionsCached: colCache.size,
    totalDocsCached,
    pendingCollections: getTotalPendingSync(),
  };
}

const cloudDataListeners = new Set<(colName: string) => void>();
let cloudChangeTimer: ReturnType<typeof setTimeout> | null = null;
let lastChangedCol = '';

export function subscribeCloudDataChange(cb: (colName: string) => void): () => void {
  cloudDataListeners.add(cb);
  return () => {
    cloudDataListeners.delete(cb);
  };
}

function emitCloudDataChange(colName: string) {
  if (cloudDataListeners.size === 0) return;
  lastChangedCol = colName;
  if (cloudChangeTimer) clearTimeout(cloudChangeTimer);
  cloudChangeTimer = setTimeout(() => {
    const c = lastChangedCol;
    for (const cb of cloudDataListeners) cb(c);
  }, 450);
}

const ALL_CLINIC_COLLECTIONS = [
  'modules',
  'users',
  'medicines',
  'batches',
  'companies',
  'suppliers',
  'patients',
  'invoices',
  'sale_items',
  'purchases',
  'purchase_items',
  'payments',
  'supplier_payments',
  'held_bills',
  'approval_requests',
  'daily_closings',
  'stock_audits',
  'stock_movements',
  'audit_logs',
  'clinic_records',
  'clinic_expenses',
] as const;

const offlineProgressListeners = new Set<(info: { cachedCols: number; totalCols: number; ready: boolean }) => void>();

function emitOfflineProgress() {
  const cachedCols = ALL_CLINIC_COLLECTIONS.filter((c) => colCache.has(c)).length;
  const totalCols = ALL_CLINIC_COLLECTIONS.length;
  const info = { cachedCols, totalCols, ready: cachedCols >= totalCols };
  for (const cb of offlineProgressListeners) cb(info);
}

export function subscribeOfflineDataProgress(
  cb: (info: { cachedCols: number; totalCols: number; ready: boolean }) => void
): () => void {
  offlineProgressListeners.add(cb);
  const cachedCols = ALL_CLINIC_COLLECTIONS.filter((c) => colCache.has(c)).length;
  cb({ cachedCols, totalCols: ALL_CLINIC_COLLECTIONS.length, ready: cachedCols >= ALL_CLINIC_COLLECTIONS.length });
  return () => {
    offlineProgressListeners.delete(cb);
  };
}

/**
 * Call right on app boot (even on the Login screen!) so users, settings, modules,
 * and clinic collections start warming into Unlimited IndexedDB immediately.
 */
export function prewarmOfflineOnBoot(): void {
  try {
    const db = getFirestoreDb();
    getClinicSettings(db).catch(() => {});
    prewarmClinicStore(db);
  } catch {
    // ignore
  }
}

async function getAllDocs<T = Record<string, any>>(db: Firestore, colName: string): Promise<T[]> {
  const cached = colCache.get(colName);
  if (cached) return cached as T[];

  const inflight = colPromises.get(colName);
  if (inflight) return (await inflight) as T[];

  const p = new Promise<any[]>((resolve, reject) => {
    let resolved = false;
    const resolveOnce = (rows: any[]) => {
      if (resolved) return;
      resolved = true;
      window.clearTimeout(fallbackTimer);
      colPromises.delete(colName);
      colCache.set(colName, rows);
      emitOfflineProgress();
      resolve(rows);
    };

    // Dead-Wi-Fi / Offline safety net: never hang more than 2.5s waiting on an empty/unreachable collection!
    const fallbackTimer = window.setTimeout(() => {
      if (resolved) return;
      getDocsFromCache(collection(db, colName))
        .then((s) => resolveOnce(s.docs.map((d) => ({ ...d.data() }))))
        .catch(() => resolveOnce([]));
    }, 2500);

    onSnapshot(
      collection(db, colName),
      { includeMetadataChanges: true },
      (snap) => {
        const rows = snap.docs.map((d) => ({ ...d.data() }));
        colCache.set(colName, rows);
        if (snap.metadata.hasPendingWrites) {
          colPendingWrites.add(colName);
          flushLocalCommitWaiters();
        } else {
          colPendingWrites.delete(colName);
        }
        emitSyncState();
        if (!resolved) {
          resolveOnce(rows);
        } else if (!snap.metadata.hasPendingWrites && !snap.metadata.fromCache) {
          // Live remote update from another device (Laptop <-> Mobile)!
          emitCloudDataChange(colName);
        }
      },
      () => {
        colPromises.delete(colName);
        if (!resolved) {
          const offlineFallback = !isNetworkReachable()
            ? getDocsFromCache(collection(db, colName))
            : getDocs(collection(db, colName)).catch(() => getDocsFromCache(collection(db, colName)));
          offlineFallback
            .then((s) => resolveOnce(s.docs.map((d) => ({ ...d.data() }))))
            .catch((err) => {
              if (!resolved) {
                window.clearTimeout(fallbackTimer);
                reject(err);
              }
            });
        }
      }
    );
  });

  colPromises.set(colName, p);
  return (await p) as T[];
}

function prewarmClinicStore(db: Firestore) {
  if (prewarmStarted) return;
  prewarmStarted = true;
  // All 21 collections multiplex over Firestore's single HTTP/2 stream in parallel!
  for (const c of ALL_CLINIC_COLLECTIONS) {
    getAllDocs(db, c).catch(() => {});
  }
}

let pendingSyncCount = 0;
const colPendingWrites = new Set<string>();
const syncListeners = new Set<(pending: number) => void>();

function getTotalPendingSync(): number {
  return Math.max(pendingSyncCount, colPendingWrites.size);
}

function emitSyncState() {
  const total = getTotalPendingSync();
  for (const cb of syncListeners) cb(total);
}

export function subscribeCloudSync(cb: (pending: number) => void): () => void {
  syncListeners.add(cb);
  cb(getTotalPendingSync());
  return () => {
    syncListeners.delete(cb);
  };
}

function notifySync(delta: number) {
  pendingSyncCount = Math.max(0, pendingSyncCount + delta);
  emitSyncState();
}

/**
 * Offline-First Non-Blocking Single Write Helper:
 * Writes locally into Firestore IndexedDB immediately (~5-25ms) AND waits briefly for
 * the local onSnapshot cache flush so the very next load() sees Added/Edited/Deleted
 * records IMMEDIATELY — even at 0% internet — and auto-syncs when internet returns!
 */
function writeFast(op: Promise<unknown>): Promise<void> {
  notifySync(1);
  const p = op
    .catch((err) => {
      console.error('Cloud Firestore sync error:', err);
    })
    .finally(() => {
      notifySync(-1);
    });
  if (!isNetworkReachable()) {
    return waitForLocalSnapshotFlush(450);
  }
  return Promise.race([
    p.then(() => undefined),
    waitForLocalSnapshotFlush(350),
  ]);
}

/**
 * Offline-First Document Read Helper:
 * When offline OR dead Wi-Fi, reads directly from IndexedDB local cache (<3ms, zero hang!).
 * When online, checks local cache first and falls back to Cloud Firestore server with 3s cap.
 */
async function getDocOfflineSafe(ref: DocumentReference) {
  if (!isNetworkReachable()) {
    return getDocFromCache(ref);
  }
  try {
    const cached = await getDocFromCache(ref);
    if (cached.exists()) return cached;
  } catch {
    // Not in local cache yet — fetch from Cloud Firestore
  }
  return Promise.race([
    getDoc(ref),
    new Promise<never>((_, rej) =>
      window.setTimeout(() => rej(new Error('Offline cache miss (network unreachable).')), 3000)
    ),
  ]).catch(() => getDocFromCache(ref));
}

/**
 * Instant Offline-First Atomic Commit:
 * Firestore persistentLocalCache writes the ENTIRE batch atomically to IndexedDB
 * and updates all live onSnapshot RAM caches in ~5ms.
 * Waiting up to 120ms catches fast servers while preventing Pakistan->US 1-4s RTT freezes!
 */
function commitFast(wb: ReturnType<typeof writeBatch>): Promise<void> {
  return writeFast(wb.commit());
}

let lastGenId = 0;
function makeFastId(): number {
  const base = Date.now() * 100 + Math.floor(Math.random() * 100);
  lastGenId = base > lastGenId ? base : lastGenId + 1;
  return lastGenId;
}

function nextSequentialCode(rows: any[], field: string, prefix: string): string {
  let maxN = rows.length;
  for (const r of rows) {
    const val = String(r[field] || '');
    const m = val.match(/(\d+)$/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxN) maxN = n;
    }
  }
  return `${prefix}-${String(maxN + 1).padStart(6, '0')}`;
}

function buildAuditRecord(entry: {
  user?: AuthUser | null;
  actorName?: string;
  actorRole?: string;
  module: string;
  action: string;
  entityType: string;
  entityId?: string | number;
  summary: string;
  before?: unknown;
  after?: unknown;
}) {
  const id = makeFastId();
  return {
    id,
    data: {
      id,
      branch_id: 1,
      user_id: entry.user?.id ?? null,
      actor_name: entry.actorName ?? entry.user?.fullName ?? 'System',
      actor_role: entry.actorRole ?? entry.user?.role ?? 'SYSTEM',
      module: entry.module,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId !== undefined ? String(entry.entityId) : '',
      summary: entry.summary,
      before_json: entry.before !== undefined ? JSON.stringify(entry.before) : null,
      after_json: entry.after !== undefined ? JSON.stringify(entry.after) : null,
      ip_address: 'Cloud-Web',
      created_at: getPktIsoNow(),
    },
  };
}

async function addAudit(
  db: Firestore,
  entry: {
    user?: AuthUser | null;
    actorName?: string;
    actorRole?: string;
    module: string;
    action: string;
    entityType: string;
    entityId?: string | number;
    summary: string;
    before?: unknown;
    after?: unknown;
  }
) {
  const rec = buildAuditRecord(entry);
  await writeFast(setDoc(doc(db, 'audit_logs', String(rec.id)), rec.data));
}

let seedPromise: Promise<void> | null = null;
let seededDone = false;

async function ensureSeeded(db: Firestore): Promise<void> {
  if (seededDone) return;
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    const markerRef = doc(db, 'settings', 'clinic');
    // Check IndexedDB cache first (<5ms on repeat visits!), then server on brand-new device
    try {
      const cachedMarker = await getDocFromCache(markerRef);
      if (cachedMarker.exists() && cachedMarker.data()?.seeded === true) {
        clinicSettingsCache = cachedMarker.data() as Record<string, any>;
        seededDone = true;
        // Keep clinic settings live-synced in background
        onSnapshot(markerRef, (s) => {
          if (s.exists()) {
            clinicSettingsCache = s.data() as Record<string, any>;
            if (!s.metadata.hasPendingWrites && !s.metadata.fromCache) {
              emitCloudDataChange('settings');
            }
          }
        });
        return;
      }
    } catch {
      // Cold browser cache — check if device is offline or dead Wi-Fi before hitting server
      if (!isNetworkReachable()) {
        try {
          const cachedUsers = await getDocsFromCache(collection(db, 'users'));
          if (!cachedUsers.empty) {
            seededDone = true;
            return;
          }
        } catch {
          // ignore
        }
        seedPromise = null;
        throw new Error(
          'Internet band hai: Pehli dafa is device par ERP kholne ke liye 1 martaba internet zaroori hai. Ek dafa online open hone ke baad poora ERP offline bhi chalega.'
        );
      }
    }
    let marker: any = null;
    try {
      marker = await Promise.race([
        getDoc(markerRef),
        new Promise<never>((_, rej) => window.setTimeout(() => rej(new Error('timeout')), 3500)),
      ]);
    } catch {
      const cachedUsers = await getDocsFromCache(collection(db, 'users')).catch(() => null);
      if (cachedUsers && !cachedUsers.empty) {
        seededDone = true;
        return;
      }
      seedPromise = null;
      throw new Error(
        'Internet signal nahi aa raha: Pehli dafa is device par sync ke liye internet zaroori hai.'
      );
    }
    if (marker.exists() && marker.data()?.seeded === true) {
      clinicSettingsCache = marker.data() as Record<string, any>;
      seededDone = true;
      onSnapshot(markerRef, (s) => {
        if (s.exists()) {
          clinicSettingsCache = s.data() as Record<string, any>;
          if (!s.metadata.hasPendingWrites && !s.metadata.fromCache) {
            emitCloudDataChange('settings');
          }
        }
      });
      return;
    }

    const now = getPktIsoNow();
    const today = getPktToday();
    const batch = writeBatch(db);

    // 1. Settings
    batch.set(markerRef, {
      seeded: true,
      clinic_name: 'Manzar General Clinic & Maternity Home',
      clinic_subtitle: 'Medical ERP — Core + Pharmacy Module',
      clinic_address: 'Main Bazar, Ahmedpur Sial, Dist. Jhang',
      clinic_phone: '0300-1234567',
      pharmacy_license_no: 'DRAP-JHG-0412',
      near_expiry_days: 90,
      auto_logout_minutes: 30,
      receipt_footer: 'Shukriya! Dawa doctor ke mashware se istemal karein. Khuli dawa wapas nahi hogi.',
      default_theme: 'teal',
    });

    // 2. Modules
    const mods = [
      { code: 'PHARMACY', name: 'Pharmacy Management & POS', phase: 1, description: 'Medicine master, FEFO batches, POS, Today Sold, Purchases, Audit, Reports', is_enabled: 1, enabled_at: now },
      { code: 'OPD', name: 'OPD & Doctor Consultations', phase: 3, description: 'Token queue, doctor prescriptions, follow-up alerts (Future Phase)', is_enabled: 0, enabled_at: null },
      { code: 'LAB', name: 'Laboratory Billing & Reports', phase: 4, description: 'Lab tests, results, PDF slips, separate lab P&L (Future Phase)', is_enabled: 0, enabled_at: null },
      { code: 'MATERNITY', name: 'Maternity & Delivery Home', phase: 5, description: 'Delivery packages, ward charges, post-op follow-ups (Future Phase)', is_enabled: 0, enabled_at: null },
    ];
    for (const m of mods) batch.set(doc(db, 'modules', m.code), m);

    // 3. Individual Staff Users (NO shared logins)
    const ownerPass = await hashPasswordWeb('Owner@123');
    const bilalPass = await hashPasswordWeb('Bilal@123');
    const ahmedPass = await hashPasswordWeb('Ahmed@123');

    const users = [
      { id: 1, branch_id: 1, username: 'owner', full_name: 'Dr. Manzar (Owner)', role: 'OWNER', phone: '0300-1234567', password_hash: ownerPass, preferred_theme: 'teal', max_discount_pct: 100, is_active: 1, failed_attempts: 0, locked_until: null, created_at: now, updated_at: now },
      { id: 2, branch_id: 1, username: 'bilal', full_name: 'Bilal (Pharmacy Staff)', role: 'PHARMACIST', phone: '0301-7654321', password_hash: bilalPass, preferred_theme: 'sage', max_discount_pct: 5, is_active: 1, failed_attempts: 0, locked_until: null, created_at: now, updated_at: now },
      { id: 3, branch_id: 1, username: 'ahmed', full_name: 'Ahmed (Purchase Staff)', role: 'PURCHASE_STAFF', phone: '0345-9988776', password_hash: ahmedPass, preferred_theme: 'sky', max_discount_pct: 0, is_active: 1, failed_attempts: 0, locked_until: null, created_at: now, updated_at: now },
    ];
    for (const u of users) batch.set(doc(db, 'users', String(u.id)), u);

    // 4. Companies
    const comps = [
      [1, 'GSK Pakistan', 'GSK'],
      [2, 'Getz Pharma', 'GTZ'],
      [3, 'Searle Pakistan', 'SRL'],
      [4, 'Sami Pharmaceuticals', 'SAM'],
      [5, 'Abbott Laboratories', 'ABT'],
      [6, 'Hilton Pharma', 'HLT'],
      [7, 'Martin Dow', 'MDW'],
      [8, 'Sanofi Aventis', 'SNF'],
      [9, 'B. Braun / Surgical', 'SRG'],
    ] as const;
    for (const [id, name, short_code] of comps) {
      batch.set(doc(db, 'companies', String(id)), { id, branch_id: 1, name, short_code, is_active: 1 });
    }

    // 5. Suppliers
    const sups = [
      { id: 1, branch_id: 1, name: 'Muller & Phipps Pakistan', contact_person: 'Tariq Mahmood', phone: '0300-8811223', address: 'Jhang Road Distribution Hub', balance_payable: 14500, is_active: 1 },
      { id: 2, branch_id: 1, name: 'Sami Pharma Distributors', contact_person: 'Rashid Ali', phone: '0321-4455667', address: 'Multan Main Depot', balance_payable: 6200, is_active: 1 },
      { id: 3, branch_id: 1, name: 'UDL Medical Distribution', contact_person: 'Kamran Khan', phone: '0333-5566778', address: 'Faisalabad Medical Market', balance_payable: 0, is_active: 1 },
      { id: 4, branch_id: 1, name: 'Al-Shifa Surgical Depot', contact_person: 'Imran Siddiqui', phone: '0302-9900112', address: 'Lahore Surgical Bazar', balance_payable: 3500, is_active: 1 },
    ];
    for (const s of sups) batch.set(doc(db, 'suppliers', String(s.id)), s);

    // 6. Patients
    const pats = [
      { id: 1, branch_id: 1, patient_code: 'PT-1001', full_name: 'Muhammad Ali', phone: '0300-1234567', gender: 'Male', age: 34, balance_due: 0, notes: 'Regular OPD & Pharmacy patient', is_active: 1, created_at: now },
      { id: 2, branch_id: 1, patient_code: 'PT-1002', full_name: 'Fatima Bibi', phone: '0301-7654321', gender: 'Female', age: 27, balance_due: 450, notes: 'Maternity follow-up — Rs. 450 udhaar balance', is_active: 1, created_at: now },
      { id: 3, branch_id: 1, patient_code: 'PT-1003', full_name: 'Usman Ghani', phone: '0345-9988776', gender: 'Male', age: 42, balance_due: 0, notes: 'Hypertension regular prescriptions', is_active: 1, created_at: now },
      { id: 4, branch_id: 1, patient_code: 'PT-1004', full_name: 'Zainab Bibi', phone: '0301-7654321', gender: 'Female', age: 5, balance_due: 0, notes: 'Daughter of Fatima Bibi (shared family phone)', is_active: 1, created_at: now },
    ];
    for (const p of pats) batch.set(doc(db, 'patients', String(p.id)), p);

    // 7. Medicines + Batches + Opening Ledger
    const seedMeds = [
      { id: 1, name: 'Augmentin 625mg', generic_name: 'Co-Amoxiclav', strength: '625mg', dosage_form: 'Tablet', category: 'MEDICINE', company_id: 1, base_unit: 'Tablet', strip_unit: 'Strip', box_unit: 'Box', units_per_strip: 6, strips_per_box: 2, min_stock_level: 36, rack_no: 'A-01', is_controlled: 0, is_fridge_item: 0, batches: [{ id: 1, batch_no: 'AUG-26A', days: 55, qty: 24, buy: 42, sell: 55, sup: 1 }, { id: 2, batch_no: 'AUG-27B', days: 320, qty: 120, buy: 43, sell: 56, sup: 1 }] },
      { id: 2, name: 'Brufen Syrup 120ml', generic_name: 'Ibuprofen', strength: '100mg/5ml', dosage_form: 'Syrup', category: 'MEDICINE', company_id: 5, base_unit: 'Bottle', strip_unit: 'Bottle', box_unit: 'Carton', units_per_strip: 1, strips_per_box: 12, min_stock_level: 10, rack_no: 'B-03', is_controlled: 0, is_fridge_item: 0, batches: [{ id: 3, batch_no: 'BRF-55', days: 290, qty: 32, buy: 95, sell: 135, sup: 1 }] },
      { id: 3, name: 'Calpol 6+ Syrup', generic_name: 'Paracetamol', strength: '250mg/5ml', dosage_form: 'Syrup', category: 'MEDICINE', company_id: 1, base_unit: 'Bottle', strip_unit: 'Bottle', box_unit: 'Carton', units_per_strip: 1, strips_per_box: 12, min_stock_level: 10, rack_no: 'C-01', is_controlled: 0, is_fridge_item: 0, batches: [{ id: 4, batch_no: 'CLP-12', days: 45, qty: 5, buy: 110, sell: 150, sup: 1 }] },
      { id: 4, name: 'Ceftriaxone 1g Injection', generic_name: 'Ceftriaxone Sodium', strength: '1g', dosage_form: 'Injection', category: 'MEDICINE', company_id: 4, base_unit: 'Vial', strip_unit: 'Vial', box_unit: 'Box', units_per_strip: 1, strips_per_box: 10, min_stock_level: 10, rack_no: 'C-04', is_controlled: 0, is_fridge_item: 0, batches: [{ id: 5, batch_no: 'CEF-08', days: 38, qty: 6, buy: 180, sell: 250, sup: 2 }, { id: 6, batch_no: 'CEF-OLD', days: -15, qty: 4, buy: 175, sell: 240, sup: 2 }] },
      { id: 5, name: 'Disposable Syringe 5cc', generic_name: 'Sterile 5ml Syringe', strength: '5cc', dosage_form: 'Piece', category: 'SURGICAL', company_id: 9, base_unit: 'Piece', strip_unit: 'Pack', box_unit: 'Box', units_per_strip: 10, strips_per_box: 10, min_stock_level: 50, rack_no: 'S-01', is_controlled: 0, is_fridge_item: 0, batches: [{ id: 7, batch_no: 'SYR-901', days: 540, qty: 350, buy: 14, sell: 25, sup: 4 }] },
      { id: 6, name: 'Flagyl 400mg', generic_name: 'Metronidazole', strength: '400mg', dosage_form: 'Tablet', category: 'MEDICINE', company_id: 8, base_unit: 'Tablet', strip_unit: 'Strip', box_unit: 'Box', units_per_strip: 10, strips_per_box: 20, min_stock_level: 50, rack_no: 'F-02', is_controlled: 0, is_fridge_item: 0, batches: [{ id: 8, batch_no: 'FLG-101', days: 400, qty: 0, buy: 3.5, sell: 5, sup: 3 }] },
      { id: 7, name: 'IV Cannula 22G', generic_name: 'Venflon Cannula', strength: '22G Blue', dosage_form: 'Piece', category: 'SURGICAL', company_id: 9, base_unit: 'Piece', strip_unit: 'Piece', box_unit: 'Box', units_per_strip: 1, strips_per_box: 50, min_stock_level: 15, rack_no: 'S-02', is_controlled: 0, is_fridge_item: 0, batches: [{ id: 9, batch_no: 'CAN-22B', days: 480, qty: 45, buy: 75, sell: 120, sup: 4 }] },
      { id: 8, name: 'Lexotanil 3mg', generic_name: 'Bromazepam', strength: '3mg', dosage_form: 'Tablet', category: 'MEDICINE', company_id: 7, base_unit: 'Tablet', strip_unit: 'Strip', box_unit: 'Box', units_per_strip: 10, strips_per_box: 3, min_stock_level: 20, rack_no: 'CTRL-1', is_controlled: 1, is_fridge_item: 0, batches: [{ id: 10, batch_no: 'LEX-03A', days: 260, qty: 60, buy: 12, sell: 18, sup: 3 }] },
      { id: 9, name: 'Oxytocin 5 IU Injection', generic_name: 'Oxytocin (Cold Chain)', strength: '5 IU/ml', dosage_form: 'Injection', category: 'MEDICINE', company_id: 6, base_unit: 'Ampoule', strip_unit: 'Ampoule', box_unit: 'Box', units_per_strip: 1, strips_per_box: 10, min_stock_level: 10, rack_no: 'FRIDGE-1', is_controlled: 0, is_fridge_item: 1, batches: [{ id: 11, batch_no: 'OXY-77F', days: 210, qty: 30, buy: 48, sell: 75, sup: 2 }] },
      { id: 10, name: 'Panadol 500mg', generic_name: 'Paracetamol', strength: '500mg', dosage_form: 'Tablet', category: 'MEDICINE', company_id: 1, base_unit: 'Tablet', strip_unit: 'Strip', box_unit: 'Box', units_per_strip: 10, strips_per_box: 20, min_stock_level: 100, rack_no: 'P-01', is_controlled: 0, is_fridge_item: 0, batches: [{ id: 12, batch_no: 'PAN-A', days: 60, qty: 50, buy: 2.2, sell: 3.0, sup: 1 }, { id: 13, batch_no: 'PAN-B', days: 300, qty: 1500, buy: 2.3, sell: 3.2, sup: 1 }] },
      { id: 11, name: 'Risek 40mg', generic_name: 'Omeprazole', strength: '40mg', dosage_form: 'Capsule', category: 'MEDICINE', company_id: 2, base_unit: 'Capsule', strip_unit: 'Strip', box_unit: 'Box', units_per_strip: 7, strips_per_box: 2, min_stock_level: 28, rack_no: 'R-02', is_controlled: 0, is_fridge_item: 0, batches: [{ id: 14, batch_no: 'RSK-19', days: 250, qty: 280, buy: 20.5, sell: 28.0, sup: 1 }] },
      { id: 12, name: 'Zestril 10mg', generic_name: 'Lisinopril', strength: '10mg', dosage_form: 'Tablet', category: 'MEDICINE', company_id: 3, base_unit: 'Tablet', strip_unit: 'Strip', box_unit: 'Box', units_per_strip: 14, strips_per_box: 2, min_stock_level: 28, rack_no: 'Z-01', is_controlled: 0, is_fridge_item: 0, batches: [{ id: 15, batch_no: 'ZST-41', days: 340, qty: 140, buy: 14.0, sell: 20.0, sup: 3 }] },
    ];

    let movId = 0;
    for (const m of seedMeds) {
      const { batches: bs, ...medCore } = m;
      batch.set(doc(db, 'medicines', String(m.id)), {
        ...medCore,
        branch_id: 1,
        barcode: '',
        is_active: 1,
        normalized_key: normalizeMedicineKey({ name: m.name, strength: m.strength, dosageForm: m.dosage_form, companyId: m.company_id }),
        created_by: 3,
        created_at: now,
        updated_at: now,
      });
      for (const b of bs) {
        const exp = getPktDateOffset(b.days);
        batch.set(doc(db, 'batches', String(b.id)), {
          id: b.id,
          branch_id: 1,
          medicine_id: m.id,
          batch_no: b.batch_no,
          expiry_date: exp,
          qty_base: b.qty,
          purchase_price_base: b.buy,
          sale_price_base: b.sell,
          supplier_id: b.sup,
          is_active: 1,
          created_by: 3,
          created_at: now,
          updated_at: now,
        });
        if (b.qty > 0) {
          movId++;
          batch.set(doc(db, 'stock_movements', String(movId)), {
            id: movId,
            branch_id: 1,
            medicine_id: m.id,
            batch_id: b.id,
            movement_type: 'OPENING',
            qty_delta_base: b.qty,
            balance_after_base: b.qty,
            unit_cost_base: b.buy,
            ref_type: 'OPENING',
            ref_id: 'INIT',
            reason: 'Initial clinic opening stock',
            created_by: 3,
            created_at: now,
          });
        }
      }
    }

    // 8. Sample Purchase
    batch.set(doc(db, 'purchases', '1'), {
      id: 1,
      branch_id: 1,
      purchase_no: 'PUR-2026-000001',
      supplier_invoice_no: 'MP-88421',
      supplier_id: 1,
      purchase_date: today,
      subtotal: 10250,
      trade_discount_amount: 250,
      net_total: 10000,
      paid_amount: 6000,
      due_amount: 4000,
      payment_status: 'PARTIAL',
      notes: 'Routine weekly stock replenishment (10+1 scheme)',
      created_by: 3,
      created_at: now,
    });
    batch.set(doc(db, 'purchase_items', '1'), {
      id: 1,
      purchase_id: 1,
      medicine_id: 10,
      batch_id: 13,
      batch_no: 'PAN-B',
      expiry_date: getPktDateOffset(300),
      unit_type: 'BOX',
      qty_paid_units: 10,
      bonus_units: 1,
      qty_base_total: 2200,
      cost_per_unit: 460,
      trade_discount_pct: 0,
      effective_cost_base: 2.09,
      sale_price_base: 3.2,
      line_total: 4600,
    });

    // 9. Sample Sales (Past 5 days + Today's sales)
    const compLookup = Object.fromEntries(comps.map(([id, name]) => [id, name]));
    const medLookup = Object.fromEntries(seedMeds.map((m) => [m.name, m]));

    let invId = 0;
    let siId = 0;
    let payId = 0;

    const addSeedSale = (
      daysAgo: number,
      staffId: number,
      patientId: number | null,
      custName: string,
      custPhone: string,
      items: Array<{ med: string; qtyBase: number; unit: 'BASE' | 'STRIP' | 'BOX'; qtyIn: number }>,
      paidRatio = 1
    ) => {
      invId++;
      const sDate = getPktDateOffset(-daysAgo);
      const sTime = `${sDate}T11:${String(10 + invId).padStart(2, '0')}:00+05:00`;
      const invNo = `PH-2026-${String(invId).padStart(6, '0')}`;
      let subtotal = 0;
      let totalCost = 0;

      for (const it of items) {
        const m = medLookup[it.med];
        const b = m.batches[0];
        const lt = roundMoney(it.qtyBase * b.sell);
        const lc = roundMoney(it.qtyBase * b.buy);
        subtotal = roundMoney(subtotal + lt);
        totalCost = roundMoney(totalCost + lc);
        siId++;
        batch.set(doc(db, 'sale_items', String(siId)), {
          id: siId,
          invoice_id: invId,
          medicine_id: m.id,
          medicine_name_snapshot: m.name,
          company_name_snapshot: compLookup[m.company_id],
          batch_id: b.id,
          batch_no_snapshot: b.batch_no,
          expiry_date_snapshot: getPktDateOffset(b.days),
          sell_unit: it.unit,
          qty_input: it.qtyIn,
          qty_base: it.qtyBase,
          unit_sale_price: roundMoney(lt / it.qtyIn),
          sale_price_base: b.sell,
          cost_price_base: b.buy,
          line_total: lt,
          line_cost: lc,
          line_profit: roundMoney(lt - lc),
          returned_qty_base: 0,
        });
      }
      const paid = roundMoney(subtotal * paidRatio);
      const due = roundMoney(subtotal - paid);
      batch.set(doc(db, 'invoices', String(invId)), {
        id: invId,
        branch_id: 1,
        invoice_no: invNo,
        module: 'PHARMACY',
        sale_type: 'RETAIL',
        sale_date: sDate,
        patient_id: patientId,
        customer_name: custName,
        customer_phone: custPhone,
        subtotal,
        discount_pct: 0,
        discount_amount: 0,
        tax_amount: 0,
        net_total: subtotal,
        total_cost: totalCost,
        total_profit: roundMoney(subtotal - totalCost),
        paid_amount: paid,
        due_amount: due,
        payment_status: due <= 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID',
        payment_method: 'CASH',
        notes: '',
        created_by: staffId,
        created_at: sTime,
      });
      if (paid > 0) {
        payId++;
        batch.set(doc(db, 'payments', String(payId)), {
          id: payId,
          branch_id: 1,
          invoice_id: invId,
          patient_id: patientId,
          amount: paid,
          method: 'CASH',
          direction: 'IN',
          payment_date: sDate,
          reference_note: `Payment for ${invNo}`,
          created_by: staffId,
          created_at: sTime,
        });
      }
    };

    addSeedSale(5, 2, 1, 'Muhammad Ali', '0300-1234567', [
      { med: 'Augmentin 625mg', qtyBase: 12, unit: 'STRIP', qtyIn: 2 },
      { med: 'Panadol 500mg', qtyBase: 20, unit: 'STRIP', qtyIn: 2 },
    ]);
    addSeedSale(4, 2, 3, 'Usman Ghani', '0345-9988776', [
      { med: 'Zestril 10mg', qtyBase: 28, unit: 'STRIP', qtyIn: 2 },
      { med: 'Risek 40mg', qtyBase: 14, unit: 'STRIP', qtyIn: 2 },
    ]);
    addSeedSale(3, 1, null, 'Walk-in Customer', '', [
      { med: 'Brufen Syrup 120ml', qtyBase: 2, unit: 'BASE', qtyIn: 2 },
      { med: 'Flagyl 400mg', qtyBase: 30, unit: 'STRIP', qtyIn: 3 },
    ]);
    addSeedSale(2, 2, 2, 'Fatima Bibi', '0301-7654321', [
      { med: 'Ceftriaxone 1g Injection', qtyBase: 3, unit: 'BASE', qtyIn: 3 },
      { med: 'Disposable Syringe 5cc', qtyBase: 5, unit: 'BASE', qtyIn: 5 },
    ]);
    addSeedSale(1, 2, null, 'Haji Akram', '0304-5511223', [
      { med: 'Risek 40mg', qtyBase: 21, unit: 'STRIP', qtyIn: 3 },
      { med: 'Panadol 500mg', qtyBase: 30, unit: 'STRIP', qtyIn: 3 },
    ]);
    addSeedSale(0, 2, 1, 'Muhammad Ali', '0300-1234567', [
      { med: 'Panadol 500mg', qtyBase: 20, unit: 'STRIP', qtyIn: 2 },
      { med: 'Augmentin 625mg', qtyBase: 6, unit: 'STRIP', qtyIn: 1 },
    ]);
    addSeedSale(0, 2, 2, 'Fatima Bibi', '0301-7654321', [
      { med: 'Calpol 6+ Syrup', qtyBase: 1, unit: 'BASE', qtyIn: 1 },
      { med: 'Risek 40mg', qtyBase: 14, unit: 'STRIP', qtyIn: 2 },
      { med: 'Disposable Syringe 5cc', qtyBase: 4, unit: 'BASE', qtyIn: 4 },
    ], 0.7);
    addSeedSale(0, 1, 3, 'Usman Ghani', '0345-9988776', [
      { med: 'Zestril 10mg', qtyBase: 14, unit: 'STRIP', qtyIn: 1 },
      { med: 'Brufen Syrup 120ml', qtyBase: 1, unit: 'BASE', qtyIn: 1 },
    ]);

    // 10. Pending Approval Sample
    batch.set(doc(db, 'approval_requests', '1'), {
      id: 1,
      branch_id: 1,
      request_type: 'STOCK_ADJUSTMENT',
      status: 'PENDING',
      entity_type: 'BATCH',
      entity_id: 12,
      summary: 'Adjust Panadol 500mg (Batch PAN-A): -10 Tablets (1 damaged strip)',
      reason: '1 strip torn during shelf arrangement',
      payload_json: JSON.stringify({ batchId: 12, medicineId: 10, qtyDeltaBase: -10 }),
      requested_by: 2,
      requested_at: now,
      reviewed_by: null,
      reviewed_at: null,
      review_note: '',
    });

    // 11. Initial Immutable Audit Logs
    const audits = [
      { id: 1, user_id: 1, actor_name: 'Dr. Manzar (Owner)', actor_role: 'OWNER', module: 'CORE', action: 'SYSTEM_INIT', entity_type: 'BRANCH', entity_id: '1', summary: 'Initialized Manzar Clinic ERP on Google Cloud Firestore (Phase 1: Core + Pharmacy)', before_json: null, after_json: JSON.stringify({ modules: ['PHARMACY'], cloud: 'Firestore' }) },
      { id: 2, user_id: 3, actor_name: 'Ahmed (Purchase Staff)', actor_role: 'PURCHASE_STAFF', module: 'PHARMACY', action: 'PURCHASE_CREATE', entity_type: 'PURCHASE', entity_id: '1', summary: 'Recorded Purchase Invoice PUR-2026-000001 (Muller & Phipps Pakistan, Rs. 10,000)', before_json: null, after_json: JSON.stringify({ purchaseNo: 'PUR-2026-000001', netTotal: 10000 }) },
      { id: 3, user_id: 2, actor_name: 'Bilal (Pharmacy Staff)', actor_role: 'PHARMACIST', module: 'PHARMACY', action: 'APPROVAL_REQUEST', entity_type: 'BATCH', entity_id: '12', summary: 'Requested stock adjustment (-10 Tablets) on Panadol 500mg Batch PAN-A', before_json: JSON.stringify({ qty_base: 50 }), after_json: JSON.stringify({ requested_qty_base: 40 }) },
    ];
    for (const a of audits) {
      batch.set(doc(db, 'audit_logs', String(a.id)), { ...a, branch_id: 1, ip_address: 'Cloud-Init', created_at: now });
    }

    // 12. Counters
    const counters: Record<string, number> = {
      users: 3,
      companies: 9,
      suppliers: 4,
      patients: 4,
      medicines: 12,
      batches: 15,
      stock_movements: movId,
      purchases: 1,
      purchase_items: 1,
      supplier_payments: 0,
      invoices: invId,
      sale_items: siId,
      payments: payId,
      held_bills: 0,
      approval_requests: 1,
      stock_audits: 0,
      daily_closings: 0,
      audit_logs: 3,
    };
    for (const [k, v] of Object.entries(counters)) {
      batch.set(doc(db, 'counters', k), { value: v });
    }

    await batch.commit();
    seededDone = true;
  })();
  return seedPromise;
}

function parseSessionToken(token: string): number | null {
  if (!token || !token.startsWith('fb_sess_')) return null;
  const parts = token.split('_');
  const uid = Number(parts[2]);
  return Number.isFinite(uid) && uid > 0 ? uid : null;
}

async function getCurrentUser(db: Firestore, token: string): Promise<AuthUser> {
  const uid = parseSessionToken(token);
  if (!uid) throw new Error('Authentication required. Please log in.');
  const users = await getAllDocs(db, 'users');
  const u = users.find((x) => Number(x.id) === uid);
  if (!u) throw new Error('Invalid session. Please log in again.');
  if (!u.is_active) throw new Error('Account is inactive or deactivated. Contact Owner.');
  return {
    id: u.id,
    branchId: u.branch_id || 1,
    username: u.username,
    fullName: u.full_name,
    role: u.role as UserRole,
    preferredTheme: u.preferred_theme || 'teal',
    maxDiscountPct: Number(u.max_discount_pct ?? 5),
    allowedModules: Array.isArray(u.allowed_modules) ? u.allowed_modules : [],
    canViewCnic: u.role === 'OWNER' || u.role === 'PARTNER' || Boolean(u.can_view_cnic),
  };
}

function assertRole(user: AuthUser, roles: UserRole[]) {
  if (!roles.includes(user.role)) {
    throw new Error(`Access denied. Required role: ${roles.join(' or ')}. Your role: ${user.role}.`);
  }
}

async function getClinicSettings(db: Firestore) {
  let s = clinicSettingsCache;
  if (!s) {
    if (!clinicSettingsPromise) {
      clinicSettingsPromise = new Promise<Record<string, any>>((resolve) => {
        let done = false;
        const finish = (d: Record<string, any>) => {
          if (done) return;
          done = true;
          window.clearTimeout(timer);
          resolve(d);
        };
        const timer = window.setTimeout(() => {
          getDocFromCache(doc(db, 'settings', 'clinic'))
            .then((snap) => finish((snap.data() || clinicSettingsCache || {}) as Record<string, any>))
            .catch(() => finish(clinicSettingsCache || {}));
        }, 2500);
        onSnapshot(
          doc(db, 'settings', 'clinic'),
          (snap) => {
            const d = (snap.data() || {}) as Record<string, any>;
            clinicSettingsCache = d;
            finish(d);
          },
          () => {
            finish(clinicSettingsCache || {});
          }
        );
      });
    }
    s = await clinicSettingsPromise;
  }
  return {
    clinic_name: s.clinic_name || 'Manzar General Clinic & Maternity Home',
    clinic_subtitle: s.clinic_subtitle || 'Medical ERP — Core + Pharmacy',
    clinic_address: s.clinic_address || 'Main Bazar, Ahmedpur Sial',
    clinic_phone: s.clinic_phone || '0300-1234567',
    pharmacy_license_no: s.pharmacy_license_no || 'DRAP-JHG-0412',
    near_expiry_days: Number(s.near_expiry_days || 90),
    auto_logout_minutes: Number(s.auto_logout_minutes || 30),
    receipt_footer: s.receipt_footer || 'Shukriya!',
    default_theme: s.default_theme || 'teal',
    partner_name: s.partner_name || 'Dr. Tariq (Business Partner)',
    owner_share_pct: Number(s.owner_share_pct ?? 50),
    partner_share_pct: Number(s.partner_share_pct ?? 50),
  };
}

function resolveDateRange(period: string, fromQ?: string | null, toQ?: string | null) {
  const today = getPktToday();
  const p = (period || 'daily').toLowerCase();
  if (p === 'custom' && fromQ && toQ) return { from: fromQ, to: toQ, label: `${fromQ} to ${toQ}` };
  if (p === 'weekly') return { from: getPktDateOffset(-6), to: today, label: 'Last 7 Days (Weekly)' };
  if (p === 'monthly') return { from: `${today.slice(0, 7)}-01`, to: today, label: `This Month (${today.slice(0, 7)})` };
  if (p === 'yearly') return { from: `${today.slice(0, 4)}-01-01`, to: today, label: `Year ${today.slice(0, 4)}` };
  const single = fromQ || today;
  return { from: single, to: single, label: single === today ? `Today (${today})` : single };
}

async function buildMedicinesResponse(db: Firestore, user: AuthUser, params: URLSearchParams) {
  const canSeeCost = user.role === 'OWNER' || user.role === 'PARTNER' || user.role === 'PURCHASE_STAFF';
  const q = (params.get('q') || '').trim().toLowerCase();
  const filter = (params.get('filter') || 'ALL').toUpperCase();
  const sort = (params.get('sort') || 'NAME_AZ').toUpperCase();
  const today = getPktToday();
  const settings = await getClinicSettings(db);
  const nearCutoff = addDaysToYmd(today, settings.near_expiry_days);

  const [meds, batches, companies, suppliers, users] = await Promise.all([
    getAllDocs(db, 'medicines'),
    getAllDocs(db, 'batches'),
    getAllDocs(db, 'companies'),
    getAllDocs(db, 'suppliers'),
    getAllDocs(db, 'users'),
  ]);

  const compMap = new Map(companies.map((c) => [c.id, c]));
  const supMap = new Map(suppliers.map((s) => [s.id, s]));
  const userMap = new Map(users.map((u) => [u.id, u]));

  const matchesSearch = (m: any) => {
    if (!q) return true;
    const comp = compMap.get(m.company_id);
    return (
      String(m.name || '').toLowerCase().includes(q) ||
      String(m.generic_name || '').toLowerCase().includes(q) ||
      String(comp?.name || '').toLowerCase().includes(q) ||
      String(m.rack_no || '').toLowerCase().includes(q) ||
      String(m.barcode || '').toLowerCase().includes(q)
    );
  };

  const deletedMedsAll = meds.filter((m) => m.is_active === 0 && !m.merged_into_id);
  const activeMedsAll = meds.filter((m) => m.is_active !== 0);
  const activeMeds = (filter === 'DELETED' ? deletedMedsAll : activeMedsAll).filter(matchesSearch);

  const batchesByMed = new Map<number, any[]>();
  for (const b of batches.filter((x) => x.is_active !== 0)) {
    const isExpired = b.expiry_date <= today;
    const isNear = !isExpired && b.expiry_date <= nearCutoff;
    const item: Record<string, any> = {
      id: b.id,
      medicine_id: b.medicine_id,
      batch_no: b.batch_no,
      expiry_date: b.expiry_date,
      qty_base: b.qty_base,
      sale_price_base: b.sale_price_base,
      supplier_id: b.supplier_id,
      supplier_name: supMap.get(b.supplier_id)?.name || '',
      entered_by_name: userMap.get(b.created_by)?.full_name || '',
      created_at: b.created_at,
      is_expired: isExpired,
      is_near_expiry: isNear,
    };
    if (canSeeCost) item.purchase_price_base = b.purchase_price_base;
    const arr = batchesByMed.get(b.medicine_id) || [];
    arr.push(item);
    batchesByMed.set(b.medicine_id, arr);
  }

  let items = activeMeds.map((m) => {
    const comp = compMap.get(m.company_id);
    const bs = (batchesByMed.get(m.id) || []).sort((a, b) => a.expiry_date.localeCompare(b.expiry_date) || a.id - b.id);
    const usable = bs.filter((b) => !b.is_expired && b.qty_base > 0);
    const expired = bs.filter((b) => b.is_expired && b.qty_base > 0);
    const near = bs.filter((b) => b.is_near_expiry && b.qty_base > 0);
    const totalUsable = usable.reduce((s, b) => s + b.qty_base, 0);
    const totalExpired = expired.reduce((s, b) => s + b.qty_base, 0);
    const fefo = usable[0] || bs[0] || null;
    const saleBase = fefo ? fefo.sale_price_base : 0;

    const out: Record<string, any> = {
      ...m,
      company_name: comp?.name || 'General',
      company_code: comp?.short_code || '',
      entered_by_name: userMap.get(m.created_by)?.full_name || '',
      entry_date: m.entry_date || String(m.created_at || '').slice(0, 10),
      is_controlled: Boolean(m.is_controlled),
      is_fridge_item: Boolean(m.is_fridge_item),
      is_active: Boolean(m.is_active),
      total_qty_base: totalUsable,
      expired_qty_base: totalExpired,
      qty_human: formatQtyHuman(totalUsable, m.base_unit, m.strip_unit, m.box_unit, m.units_per_strip, m.strips_per_box),
      next_expiry: usable[0]?.expiry_date || bs[0]?.expiry_date || null,
      fefo_batch_no: fefo?.batch_no || null,
      sale_price_base: saleBase,
      sale_price_strip: roundMoney(saleBase * m.units_per_strip),
      sale_price_box: roundMoney(saleBase * m.units_per_strip * m.strips_per_box),
      is_out_of_stock: totalUsable <= 0,
      is_low_stock: totalUsable > 0 && totalUsable <= m.min_stock_level,
      has_near_expiry: near.length > 0,
      has_expired: expired.length > 0,
      batch_count: bs.length,
      batches: bs,
    };
    if (canSeeCost) out.purchase_price_base = fefo?.purchase_price_base ?? 0;
    return out;
  });

  const isDel = filter === 'DELETED';
  const counts = {
    all: activeMedsAll.length,
    available: isDel ? 0 : items.filter((i) => !i.is_out_of_stock).length,
    low: isDel ? 0 : items.filter((i) => i.is_low_stock).length,
    out: isDel ? 0 : items.filter((i) => i.is_out_of_stock).length,
    nearExpiry: isDel ? 0 : items.filter((i) => i.has_near_expiry).length,
    expired: isDel ? 0 : items.filter((i) => i.has_expired).length,
    fridge: isDel ? 0 : items.filter((i) => i.is_fridge_item).length,
    controlled: isDel ? 0 : items.filter((i) => i.is_controlled).length,
    surgical: isDel ? 0 : items.filter((i) => i.category === 'SURGICAL').length,
    deleted: deletedMedsAll.length,
  };

  if (filter === 'AVAILABLE') items = items.filter((i) => !i.is_out_of_stock);
  else if (filter === 'LOW') items = items.filter((i) => i.is_low_stock);
  else if (filter === 'OUT') items = items.filter((i) => i.is_out_of_stock);
  else if (filter === 'NEAR_EXPIRY') items = items.filter((i) => i.has_near_expiry);
  else if (filter === 'EXPIRED') items = items.filter((i) => i.has_expired);
  else if (filter === 'FRIDGE') items = items.filter((i) => i.is_fridge_item);
  else if (filter === 'CONTROLLED') items = items.filter((i) => i.is_controlled);
  else if (filter === 'SURGICAL') items = items.filter((i) => i.category === 'SURGICAL');

  if (sort === 'DATE_DESC') items.sort((a, b) => String(b.entry_date || b.created_at || '').localeCompare(String(a.entry_date || a.created_at || '')) || b.id - a.id);
  else if (sort === 'QTY_ASC') items.sort((a, b) => a.total_qty_base - b.total_qty_base || a.name.localeCompare(b.name));
  else if (sort === 'QTY_DESC') items.sort((a, b) => b.total_qty_base - a.total_qty_base || a.name.localeCompare(b.name));
  else if (sort === 'EXPIRY_ASC') items.sort((a, b) => (a.next_expiry || '9999-12-31').localeCompare(b.next_expiry || '9999-12-31'));
  else if (sort === 'COMPANY_AZ') items.sort((a, b) => a.company_name.localeCompare(b.company_name) || a.name.localeCompare(b.name));
  else items.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

  return { medicines: items, counts, nearExpiryDays: settings.near_expiry_days, today };
}

async function buildTodaySoldResponse(db: Firestore, params: URLSearchParams) {
  const targetDate = (params.get('date') || '').trim() || getPktToday();
  const q = (params.get('q') || '').trim().toLowerCase();

  const [invoices, saleItems, meds, users] = await Promise.all([
    getAllDocs(db, 'invoices'),
    getAllDocs(db, 'sale_items'),
    getAllDocs(db, 'medicines'),
    getAllDocs(db, 'users'),
  ]);
  const medMap = new Map(meds.map((m) => [m.id, m]));
  const userMap = new Map(users.map((u) => [u.id, u.full_name]));
  const validInvs = invoices.filter(
    (i) => i.module === 'PHARMACY' && i.sale_type === 'RETAIL' && i.payment_status !== 'CANCELLED' && i.sale_date === targetDate
  );
  const validInvMap = new Map(validInvs.map((i) => [i.id, i]));

  const grouped = new Map<string, any>();
  for (const si of saleItems) {
    const parentInv = validInvMap.get(si.invoice_id);
    if (!parentInv) continue;
    const netQty = si.qty_base - (si.returned_qty_base || 0);
    if (netQty <= 0) continue;
    if (q && !String(si.medicine_name_snapshot).toLowerCase().includes(q) && !String(si.company_name_snapshot).toLowerCase().includes(q)) {
      continue;
    }
    const key = `${si.medicine_id}|${si.medicine_name_snapshot}`;
    const m = medMap.get(si.medicine_id);
    const ratio = si.qty_base > 0 ? netQty / si.qty_base : 0;
    const amt = roundMoney(si.line_total * ratio);
    const cur = grouped.get(key) || {
      medicine_id: si.medicine_id,
      medicine_name: si.medicine_name_snapshot,
      company_name: si.company_name_snapshot || '',
      base_unit: m?.base_unit || 'Unit',
      strip_unit: m?.strip_unit || 'Strip',
      box_unit: m?.box_unit || 'Box',
      units_per_strip: m?.units_per_strip || 1,
      strips_per_box: m?.strips_per_box || 1,
      qty_sold_base: 0,
      priceSum: 0,
      priceCount: 0,
      total_amount: 0,
      invs: new Set<number>(),
      staffSet: new Set<string>(),
    };
    cur.qty_sold_base += netQty;
    cur.priceSum += si.sale_price_base;
    cur.priceCount += 1;
    cur.total_amount = roundMoney(cur.total_amount + amt);
    cur.invs.add(si.invoice_id);
    const sName = userMap.get(parentInv.created_by);
    if (sName) cur.staffSet.add(sName);
    grouped.set(key, cur);
  }

  const medicines = Array.from(grouped.values())
    .map((g) => {
      const avgPrice = g.priceCount > 0 ? roundMoney(g.priceSum / g.priceCount) : 0;
      const soldByStaff = Array.from(g.staffSet) as string[];
      return {
        medicine_id: g.medicine_id,
        medicine_name: g.medicine_name,
        company_name: g.company_name,
        base_unit: g.base_unit,
        qty_sold_base: g.qty_sold_base,
        qty_display: formatQtyHuman(g.qty_sold_base, g.base_unit, g.strip_unit, g.box_unit, g.units_per_strip, g.strips_per_box),
        sale_price_base: avgPrice,
        sale_price_strip: roundMoney(avgPrice * g.units_per_strip),
        total_amount: g.total_amount,
        invoice_count: g.invs.size,
        sold_by_staff: soldByStaff,
        sold_by_names: soldByStaff.join(', '),
      };
    })
    .sort((a, b) => a.medicine_name.localeCompare(b.medicine_name, undefined, { sensitivity: 'base' }));

  const totalQtySoldBase = medicines.reduce((s, m) => s + m.qty_sold_base, 0);
  return {
    date: targetDate,
    isToday: targetDate === getPktToday(),
    medicines,
    summary: {
      distinctMedicinesSold: medicines.length,
      totalQtySoldBase,
      grossItemsTotal: roundMoney(medicines.reduce((s, m) => s + m.total_amount, 0)),
      totalDailySalesAmount: roundMoney(validInvs.reduce((s, i) => s + i.net_total, 0)),
      totalDiscounts: roundMoney(validInvs.reduce((s, i) => s + (i.discount_amount || 0), 0)),
      totalCollected: roundMoney(validInvs.reduce((s, i) => s + (i.paid_amount || 0), 0)),
      totalUdhaar: roundMoney(validInvs.reduce((s, i) => s + (i.due_amount || 0), 0)),
      totalInvoices: validInvs.length,
    },
  };
}

// ============================================================
// Main Cloud Firestore Request Dispatcher (Matches Backend API 1:1)
// ============================================================
export async function firebaseApiRequest(
  rawUrl: string,
  options: { method?: string; body?: any; isFormData?: boolean },
  token: string
): Promise<any> {
  const db = getFirestoreDb();
  await ensureSeeded(db);
  const clinicHelpers = {
    getAllDocs,
    getClinicSettings,
    commitFast,
    makeFastId,
    getPktIsoNow,
    getPktToday,
    getPktDateOffset,
    roundMoney,
    hashPasswordWeb,
    buildAuditRecord,
    assertRole,
  };
  await ensurePhase2FirestoreSeeded(db, clinicHelpers);

  const method = (options.method || 'GET').toUpperCase();
  const parsed = new URL(rawUrl, 'http://localhost');
  const pathname = parsed.pathname;
  const qp = parsed.searchParams;
  const body = options.body || {};

  // ---- AUTH ----
  if (pathname === '/api/auth/login' && method === 'POST') {
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!username || !password) throw new Error('Username and password are required.');

    const [users, modules, settings] = await Promise.all([
      getAllDocs(db, 'users'),
      getAllDocs(db, 'modules'),
      getClinicSettings(db),
    ]);
    const u = users.find((x) => String(x.username || '').toLowerCase() === username);
    if (!u) {
      addAudit(db, {
        actorName: username,
        actorRole: 'UNKNOWN',
        module: 'CORE',
        action: 'LOGIN_FAILED',
        entityType: 'AUTH',
        summary: `Failed login attempt for unknown username "${username}"`,
      }).catch(() => {});
      throw new Error('Invalid username or password.');
    }
    if (!u.is_active) throw new Error('Your account has been deactivated by the Owner.');
    if (u.locked_until && new Date(u.locked_until).getTime() > Date.now()) {
      const mins = Math.ceil((new Date(u.locked_until).getTime() - Date.now()) / 60000);
      throw new Error(`Account temporarily locked due to 5 failed attempts. Try again in ${mins} minute(s).`);
    }

    const ok = await verifyPasswordWeb(password, u.password_hash);
    if (!ok) {
      const attempts = (u.failed_attempts || 0) + 1;
      const lockUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
      const wb = writeBatch(db);
      wb.update(doc(db, 'users', String(u.id)), { failed_attempts: attempts, locked_until: lockUntil });
      const aud = buildAuditRecord({
        actorName: u.full_name,
        actorRole: u.role,
        module: 'CORE',
        action: lockUntil ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED',
        entityType: 'USER',
        entityId: u.id,
        summary: lockUntil ? `Account locked after 5 failed attempts` : `Failed login attempt (${attempts}/5)`,
      });
      wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
      await commitFast(wb);
      throw new Error(
        lockUntil
          ? 'Account locked for 15 minutes after 5 failed attempts.'
          : `Invalid username or password. (${5 - attempts} attempt(s) remaining)`
      );
    }

    const authUser: AuthUser = {
      id: u.id,
      branchId: u.branch_id || 1,
      username: u.username,
      fullName: u.full_name,
      role: u.role,
      preferredTheme: u.preferred_theme || 'teal',
      maxDiscountPct: Number(u.max_discount_pct ?? 5),
      allowedModules: Array.isArray(u.allowed_modules) ? u.allowed_modules : [],
      canViewCnic: u.role === 'OWNER' || u.role === 'PARTNER' || Boolean(u.can_view_cnic),
    };

    // Single atomic batch for login timestamp + audit log (parallel with background store warm-up!)
    const wb = writeBatch(db);
    wb.update(doc(db, 'users', String(u.id)), {
      failed_attempts: 0,
      locked_until: null,
      last_login_at: getPktIsoNow(),
    });
    const loginAud = buildAuditRecord({
      user: authUser,
      module: 'CORE',
      action: 'LOGIN_SUCCESS',
      entityType: 'USER',
      entityId: u.id,
      summary: `${u.full_name} logged in (Cloud ERP)`,
    });
    wb.set(doc(db, 'audit_logs', String(loginAud.id)), loginAud.data);
    prewarmClinicStore(db);
    await commitFast(wb);

    modules.sort((a, b) => a.phase - b.phase);

    return {
      token: `fb_sess_${u.id}_${Date.now()}`,
      user: authUser,
      modules,
      clinic: {
        name: settings.clinic_name,
        subtitle: settings.clinic_subtitle,
        address: settings.clinic_address,
        phone: settings.clinic_phone,
        pharmacyLicenseNo: settings.pharmacy_license_no,
        nearExpiryDays: settings.near_expiry_days,
        autoLogoutMinutes: settings.auto_logout_minutes,
        receiptFooter: settings.receipt_footer,
        partnerName: settings.partner_name,
        ownerSharePct: settings.owner_share_pct,
        partnerSharePct: settings.partner_share_pct,
      },
    };
  }

  // All other routes require Auth
  const user = await getCurrentUser(db, token);

  // Delegate Phase 2 Clinic & Unified Patient History/Udhaar routes cleanly
  if (pathname.startsWith('/api/clinic/') || pathname.startsWith('/api/core/patients')) {
    const clinicRes = await handleFirebaseClinicAndPatientRoute(db, pathname, method, qp, body, user, clinicHelpers);
    if (clinicRes.handled) return clinicRes.data;
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    prewarmClinicStore(db);
    const [modules, settings] = await Promise.all([getAllDocs(db, 'modules'), getClinicSettings(db)]);
    modules.sort((a, b) => a.phase - b.phase);
    return {
      user,
      modules,
      clinic: {
        name: settings.clinic_name,
        subtitle: settings.clinic_subtitle,
        address: settings.clinic_address,
        phone: settings.clinic_phone,
        pharmacyLicenseNo: settings.pharmacy_license_no,
        nearExpiryDays: settings.near_expiry_days,
        autoLogoutMinutes: settings.auto_logout_minutes,
        receiptFooter: settings.receipt_footer,
        partnerName: settings.partner_name,
        ownerSharePct: settings.owner_share_pct,
        partnerSharePct: settings.partner_share_pct,
      },
    };
  }

  if (pathname === '/api/auth/theme' && method === 'PATCH') {
    const th = String(body.theme || '');
    if (!ALLOWED_THEMES.includes(th)) throw new Error('Invalid theme selected.');
    const prev = user.preferredTheme;
    const wb = writeBatch(db);
    wb.update(doc(db, 'users', String(user.id)), { preferred_theme: th, updated_at: getPktIsoNow() });
    const aud = buildAuditRecord({
      user,
      module: 'CORE',
      action: 'THEME_UPDATE',
      entityType: 'USER',
      entityId: user.id,
      summary: `Changed UI color theme from "${prev}" to "${th}"`,
      before: { preferred_theme: prev },
      after: { preferred_theme: th },
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await commitFast(wb);
    return { theme: th, ok: true };
  }

  if (pathname === '/api/auth/change-password' && method === 'POST') {
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');
    if (!currentPassword || newPassword.length < 6) {
      throw new Error('Current password and new password (min 6 characters) are required.');
    }
    const users = await getAllDocs(db, 'users');
    const me = users.find((x) => Number(x.id) === user.id);
    if (!me) throw new Error('Account not found.');
    const ok = await verifyPasswordWeb(currentPassword, me.password_hash);
    if (!ok) throw new Error('Current password is incorrect.');

    const wb = writeBatch(db);
    wb.update(doc(db, 'users', String(user.id)), {
      password_hash: await hashPasswordWeb(newPassword),
      failed_attempts: 0,
      locked_until: null,
      updated_at: getPktIsoNow(),
    });
    const aud = buildAuditRecord({
      user,
      module: 'CORE',
      action: 'PASSWORD_CHANGE',
      entityType: 'USER',
      entityId: user.id,
      summary: `${user.fullName} changed their own account password`,
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await commitFast(wb);
    return { ok: true };
  }

  // ---- CORE USERS, SETTINGS, AUDIT, PATIENTS ----
  if (pathname === '/api/core/users' && method === 'GET') {
    assertRole(user, ['OWNER']);
    const users = (await getAllDocs(db, 'users')).sort((a, b) => a.id - b.id);
    return {
      users: users.map(({ password_hash: _, ...rest }) => ({
        ...rest,
        allowed_modules_list: Array.isArray(rest.allowed_modules) ? rest.allowed_modules : [],
        can_view_cnic: rest.role === 'OWNER' || rest.role === 'PARTNER' ? 1 : Number(rest.can_view_cnic || 0),
      })),
    };
  }

  if (pathname === '/api/core/users' && method === 'POST') {
    assertRole(user, ['OWNER']);
    const username = String(body.username || '').trim().toLowerCase();
    const fullName = String(body.fullName || '').trim();
    const password = String(body.password || '');
    const role = body.role as UserRole;
    if (!username || !fullName || password.length < 6) throw new Error('Username, full name, and password (min 6 chars) required.');
    const users = await getAllDocs(db, 'users');
    if (users.some((u) => String(u.username).toLowerCase() === username)) {
      throw new Error(`Username "${username}" already exists.`);
    }
    const id = makeFastId();
    const now = getPktIsoNow();
    const allowedModules = Array.isArray(body.allowedModules) ? body.allowedModules : [];
    const canViewCnic =
      body.canViewCnic !== undefined
        ? body.canViewCnic
          ? 1
          : 0
        : role === 'OWNER' || role === 'PARTNER' || role === 'RECEPTION_CLINIC'
        ? 1
        : 0;
    const wb = writeBatch(db);
    wb.set(doc(db, 'users', String(id)), {
      id,
      branch_id: 1,
      username,
      full_name: fullName,
      role,
      phone: String(body.phone || '').trim(),
      password_hash: await hashPasswordWeb(password),
      preferred_theme: 'teal',
      max_discount_pct: Number(body.maxDiscountPct) || 0,
      allowed_modules: allowedModules,
      can_view_cnic: canViewCnic,
      is_active: 1,
      failed_attempts: 0,
      locked_until: null,
      created_by: user.id,
      created_at: now,
      updated_at: now,
    });
    const aud = buildAuditRecord({
      user,
      module: 'CORE',
      action: 'STAFF_CREATE',
      entityType: 'USER',
      entityId: id,
      summary: `Created account "${username}" (${fullName}, Role: ${role})`,
      after: { username, fullName, role, allowedModules, canViewCnic: Boolean(canViewCnic) },
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await commitFast(wb);
    return { id, username, fullName, role };
  }

  const userPatch = pathname.match(/^\/api\/core\/users\/(\d+)$/);
  if (userPatch && method === 'PATCH') {
    assertRole(user, ['OWNER']);
    const id = Number(userPatch[1]);
    const ref = doc(db, 'users', String(id));
    const existing = (await getAllDocs(db, 'users')).find((x) => Number(x.id) === id);
    if (!existing) throw new Error('Staff account not found.');
    if (id === user.id && body.isActive === false) throw new Error('Owner cannot deactivate their own account.');
    const updates: Record<string, any> = { updated_at: getPktIsoNow() };
    if (body.isActive !== undefined) updates.is_active = body.isActive ? 1 : 0;
    if (body.fullName !== undefined) updates.full_name = String(body.fullName).trim();
    if (body.role !== undefined) updates.role = body.role;
    if (body.phone !== undefined) updates.phone = String(body.phone).trim();
    if (body.maxDiscountPct !== undefined) updates.max_discount_pct = Number(body.maxDiscountPct);
    if (body.allowedModules !== undefined) updates.allowed_modules = Array.isArray(body.allowedModules) ? body.allowedModules : [];
    if (body.canViewCnic !== undefined) updates.can_view_cnic = body.canViewCnic ? 1 : 0;
    if (body.unlock) {
      updates.failed_attempts = 0;
      updates.locked_until = null;
    }
    if (body.newPassword && String(body.newPassword).length >= 6) {
      updates.password_hash = await hashPasswordWeb(String(body.newPassword));
    }
    const wb = writeBatch(db);
    wb.update(ref, updates);
    const aud = buildAuditRecord({
      user,
      module: 'CORE',
      action: body.isActive !== undefined ? (body.isActive ? 'STAFF_ACTIVATE' : 'STAFF_DEACTIVATE') : 'STAFF_UPDATE',
      entityType: 'USER',
      entityId: id,
      summary: `Updated staff account "${existing.username}"`,
      before: { is_active: existing.is_active, role: existing.role },
      after: updates,
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await commitFast(wb);
    return { ok: true };
  }

  if (pathname === '/api/core/settings' && method === 'GET') {
    return getClinicSettings(db);
  }

  if (pathname === '/api/core/settings' && method === 'PUT') {
    assertRole(user, ['OWNER']);
    const prev = await getClinicSettings(db);
    const nextSettings = { ...prev, ...body, seeded: true };
    clinicSettingsCache = nextSettings;
    const wb = writeBatch(db);
    wb.set(doc(db, 'settings', 'clinic'), nextSettings, { merge: true });
    const aud = buildAuditRecord({
      user,
      module: 'CORE',
      action: 'SETTINGS_UPDATE',
      entityType: 'SETTINGS',
      entityId: 1,
      summary: 'Updated clinic settings',
      before: prev,
      after: body,
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await commitFast(wb);
    return { ok: true };
  }

  if (pathname === '/api/core/audit' && method === 'GET') {
    assertRole(user, ['OWNER']);
    const uid = qp.get('userId');
    let logs = await getAllDocs(db, 'audit_logs');
    if (uid && uid !== 'ALL') logs = logs.filter((l) => Number(l.user_id) === Number(uid));
    logs = [...logs].sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
    return { logs: logs.slice(0, Number(qp.get('limit')) || 120) };
  }

  if (pathname === '/api/core/patients' && method === 'GET') {
    const q = (qp.get('q') || '').trim().toLowerCase();
    let pats = (await getAllDocs(db, 'patients')).filter((p) => p.is_active !== 0);
    if (q) {
      pats = pats.filter(
        (p) =>
          String(p.full_name).toLowerCase().includes(q) ||
          String(p.phone || '').includes(q) ||
          String(p.patient_code || '').toLowerCase().includes(q)
      );
    }
    pats.sort((a, b) => (b.balance_due || 0) - (a.balance_due || 0) || a.full_name.localeCompare(b.full_name));
    return { patients: pats };
  }

  const collectDueMatch = pathname.match(/^\/api\/core\/patients\/(\d+)\/collect-due$/);
  if (collectDueMatch && method === 'POST') {
    const id = Number(collectDueMatch[1]);
    const payAmt = roundMoney(Number(body.amount));
    if (!payAmt || payAmt <= 0) throw new Error('Valid positive payment amount required.');
    const patRef = doc(db, 'patients', String(id));
    const patSnap = await getDocOfflineSafe(patRef);
    if (!patSnap.exists()) throw new Error('Customer not found.');
    const pat = patSnap.data() as any;
    if (payAmt > roundMoney(pat.balance_due) + 0.01) {
      throw new Error(`Payment Rs. ${payAmt} exceeds customer Udhaar balance Rs. ${pat.balance_due}.`);
    }
    const newBal = Math.max(0, roundMoney(pat.balance_due - payAmt));
    const now = getPktIsoNow();
    const wb = writeBatch(db);
    wb.update(patRef, { balance_due: newBal, updated_at: now });

    // Apply FIFO to open invoices in the SAME atomic batch
    let remaining = payAmt;
    const invs = (await getAllDocs(db, 'invoices'))
      .filter((i) => i.patient_id === id && i.due_amount > 0 && ['PARTIAL', 'UNPAID'].includes(i.payment_status))
      .sort((a, b) => a.id - b.id);
    for (const inv of invs) {
      if (remaining <= 0) break;
      const apply = roundMoney(Math.min(remaining, inv.due_amount));
      const nextPaid = roundMoney(inv.paid_amount + apply);
      const nextDue = Math.max(0, roundMoney(inv.due_amount - apply));
      wb.update(doc(db, 'invoices', String(inv.id)), {
        paid_amount: nextPaid,
        due_amount: nextDue,
        payment_status: nextDue <= 0 ? 'PAID' : 'PARTIAL',
      });
      remaining = roundMoney(remaining - apply);
    }

    const payId = makeFastId();
    wb.set(doc(db, 'payments', String(payId)), {
      id: payId,
      branch_id: 1,
      invoice_id: null,
      patient_id: id,
      amount: payAmt,
      method: String(body.method || 'CASH'),
      direction: 'IN',
      payment_date: getPktToday(),
      reference_note: `Udhaar collection from ${pat.full_name}`,
      created_by: user.id,
      created_at: now,
    });
    const aud = buildAuditRecord({
      user,
      module: 'PHARMACY',
      action: 'UDHAAR_COLLECTION',
      entityType: 'PATIENT',
      entityId: id,
      summary: `Collected Rs. ${payAmt} Udhaar from ${pat.full_name} (Remaining: Rs. ${newBal})`,
      before: { balance_due: pat.balance_due },
      after: { balance_due: newBal, collected: payAmt },
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await commitFast(wb);
    return { previousBalance: pat.balance_due, collected: payAmt, newBalance: newBal };
  }

  // ---- PHARMACY COMPANIES & MEDICINES ----
  if (pathname === '/api/pharmacy/companies' && method === 'GET') {
    const companies = (await getAllDocs(db, 'companies'))
      .filter((c) => c.is_active !== 0)
      .sort((a, b) => a.name.localeCompare(b.name));
    return { companies };
  }

  if (pathname === '/api/pharmacy/companies' && method === 'POST') {
    const name = String(body.name || '').trim();
    if (!name) throw new Error('Company name required.');
    const existing = await getAllDocs(db, 'companies');
    if (existing.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      throw new Error(`Company "${name}" already exists.`);
    }
    const id = makeFastId();
    await writeFast(setDoc(doc(db, 'companies', String(id)), {
      id,
      branch_id: 1,
      name,
      short_code: String(body.shortCode || name.slice(0, 3)).toUpperCase(),
      is_active: 1,
    }));
    return { id, name };
  }

  if (pathname === '/api/pharmacy/medicines' && method === 'GET') {
    return buildMedicinesResponse(db, user, qp);
  }

  if (pathname === '/api/pharmacy/medicines/similar' && method === 'GET') {
    const q = (qp.get('q') || '').trim().toLowerCase();
    if (q.length < 2) return { similar: [] };
    const [meds, comps] = await Promise.all([getAllDocs(db, 'medicines'), getAllDocs(db, 'companies')]);
    const compMap = new Map(comps.map((c) => [c.id, c.name]));
    const similar = meds
      .filter((m) => m.is_active !== 0 && (m.name.toLowerCase().includes(q) || String(m.generic_name || '').toLowerCase().includes(q)))
      .slice(0, 8)
      .map((m) => ({ id: m.id, name: m.name, strength: m.strength, dosage_form: m.dosage_form, company_name: compMap.get(m.company_id) || '' }));
    return { similar };
  }

  if (pathname === '/api/pharmacy/medicines' && method === 'POST') {
    const name = String(body.name || '').trim();
    const companyId = Number(body.companyId);
    if (!name || !companyId) throw new Error('Medicine name and Company are required.');
    const normKey = normalizeMedicineKey({ name, strength: body.strength, dosageForm: body.dosageForm, companyId });
    const meds = await getAllDocs(db, 'medicines');
    const dup = meds.find((m) => m.normalized_key === normKey && m.is_active !== 0);
    if (dup) throw new Error(`Duplicate medicine blocked: "${dup.name}" already exists. Add a new batch instead.`);

    const medId = makeFastId();
    const now = getPktIsoNow();
    const today = getPktToday();
    const wb = writeBatch(db);

    wb.set(doc(db, 'medicines', String(medId)), {
      id: medId,
      branch_id: 1,
      name,
      generic_name: String(body.genericName || '').trim(),
      strength: String(body.strength || '').trim(),
      dosage_form: String(body.dosageForm || 'Tablet').trim(),
      category: ['MEDICINE', 'SURGICAL', 'OTHER'].includes(body.category) ? body.category : 'MEDICINE',
      company_id: companyId,
      normalized_key: normKey,
      base_unit: String(body.baseUnit || 'Tablet').trim(),
      strip_unit: String(body.stripUnit || 'Strip').trim(),
      box_unit: String(body.boxUnit || 'Box').trim(),
      units_per_strip: Math.max(1, Number(body.unitsPerStrip) || 1),
      strips_per_box: Math.max(1, Number(body.stripsPerBox) || 1),
      min_stock_level: Math.max(0, Number(body.minStockLevel) || 20),
      rack_no: String(body.rackNo || '').trim(),
      barcode: String(body.barcode || '').trim(),
      is_controlled: body.isControlled ? 1 : 0,
      is_fridge_item: body.isFridgeItem ? 1 : 0,
      is_active: 1,
      entry_date: String(body.entryDate || '').trim() || today,
      created_by: user.id,
      created_at: now,
      updated_at: now,
    });

    let batchId: number | null = null;
    let savedBatchNo: string | null = null;
    const ib = body.initialBatch;
    const hasOpeningStock =
      ib &&
      (String(ib.batchNo || '').trim() !== '' ||
        Number(ib.qtyBase || 0) > 0 ||
        Number(ib.salePriceBase || 0) > 0);

    if (hasOpeningStock) {
      const expDate = String(ib.expiryDate || '').trim() || addDaysToYmd(today, 365);
      if (expDate <= today) throw new Error('Expiry date must be in the future (cannot add already expired batch).');
      const qtyBase = Math.max(0, Math.round(Number(ib.qtyBase) || 0));
      const buy = Math.max(0, roundMoney(Number(ib.purchasePriceBase) || 0));
      const sell = Math.max(0, roundMoney(Number(ib.salePriceBase) || 0));
      savedBatchNo = String(ib.batchNo || '').trim() || `OPEN-${today.replace(/-/g, '').slice(2)}`;
      batchId = makeFastId();

      wb.set(doc(db, 'batches', String(batchId)), {
        id: batchId,
        branch_id: 1,
        medicine_id: medId,
        batch_no: savedBatchNo,
        expiry_date: expDate,
        qty_base: qtyBase,
        purchase_price_base: buy,
        sale_price_base: sell,
        supplier_id: null,
        is_active: 1,
        created_by: user.id,
        created_at: now,
        updated_at: now,
      });

      if (qtyBase > 0) {
        const movId = makeFastId();
        wb.set(doc(db, 'stock_movements', String(movId)), {
          id: movId,
          branch_id: 1,
          medicine_id: medId,
          batch_id: batchId,
          movement_type: 'OPENING',
          qty_delta_base: qtyBase,
          balance_after_base: qtyBase,
          unit_cost_base: buy,
          ref_type: 'MEDICINE_CREATE',
          ref_id: String(medId),
          reason: 'Opening stock entry',
          created_by: user.id,
          created_at: now,
        });
      }
    }

    const audId = makeFastId();
    wb.set(doc(db, 'audit_logs', String(audId)), {
      id: audId,
      branch_id: 1,
      user_id: user.id,
      actor_name: user.fullName,
      actor_role: user.role,
      module: 'PHARMACY',
      action: 'MEDICINE_CREATE',
      entity_type: 'MEDICINE',
      entity_id: String(medId),
      summary: `Added new medicine "${name}"${savedBatchNo ? ` (Batch ${savedBatchNo}, Qty ${Number(ib?.qtyBase) || 0})` : ''}`,
      before_json: null,
      after_json: JSON.stringify({ id: medId, name, batchId, batchNo: savedBatchNo }),
      ip_address: 'Cloud-Web',
      created_at: now,
    });

    await commitFast(wb);
    return { id: medId, batchId, batchNo: savedBatchNo };
  }

  // Edit, Soft-Delete (Archive), and Recover Medicine (PATCH /api/pharmacy/medicines/:id)
  const medPatchMatch = pathname.match(/^\/api\/pharmacy\/medicines\/(\d+)$/);
  if (medPatchMatch && method === 'PATCH') {
    const id = Number(medPatchMatch[1]);
    const ref = doc(db, 'medicines', String(id));
    const allMeds = await getAllDocs(db, 'medicines');
    const existing = allMeds.find((m) => Number(m.id) === id);
    if (!existing) throw new Error('Medicine not found.');

    if (body.isActive !== undefined && user.role !== 'OWNER') {
      throw new Error('Only Owner can delete or recover a medicine. Staff cannot remove records.');
    }

    const name = body.name !== undefined ? String(body.name).trim() : existing.name;
    const genericName = body.genericName !== undefined ? String(body.genericName).trim() : existing.generic_name;
    const strength = body.strength !== undefined ? String(body.strength).trim() : existing.strength;
    const dosageForm = body.dosageForm !== undefined ? String(body.dosageForm).trim() : existing.dosage_form;
    const category =
      body.category !== undefined && ['MEDICINE', 'SURGICAL', 'OTHER'].includes(body.category)
        ? body.category
        : existing.category || 'MEDICINE';
    const companyId = body.companyId !== undefined ? Number(body.companyId) : existing.company_id;
    const baseUnit = body.baseUnit !== undefined ? String(body.baseUnit).trim() || existing.base_unit : existing.base_unit;
    const stripUnit = body.stripUnit !== undefined ? String(body.stripUnit).trim() || existing.strip_unit : existing.strip_unit;
    const boxUnit = body.boxUnit !== undefined ? String(body.boxUnit).trim() || existing.box_unit : existing.box_unit;
    const unitsPerStrip = body.unitsPerStrip !== undefined ? Math.max(1, Number(body.unitsPerStrip) || 1) : existing.units_per_strip;
    const stripsPerBox = body.stripsPerBox !== undefined ? Math.max(1, Number(body.stripsPerBox) || 1) : existing.strips_per_box;
    const minStockLevel = body.minStockLevel !== undefined ? Math.max(0, Number(body.minStockLevel)) : existing.min_stock_level;
    const rackNo = body.rackNo !== undefined ? String(body.rackNo).trim() : existing.rack_no;
    const barcode = body.barcode !== undefined ? String(body.barcode).trim() : existing.barcode || '';
    const isControlled = body.isControlled !== undefined ? (body.isControlled ? 1 : 0) : existing.is_controlled;
    const isFridgeItem = body.isFridgeItem !== undefined ? (body.isFridgeItem ? 1 : 0) : existing.is_fridge_item;
    const isActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : existing.is_active;
    const normKey = normalizeMedicineKey({ name, strength, dosageForm, companyId });

    const conflict = allMeds.find((m) => m.id !== id && m.normalized_key === normKey && m.is_active !== 0);
    if (conflict && isActive === 1) {
      throw new Error(`Another active medicine "${conflict.name}" already matches this name, strength, form, and company.`);
    }

    const now = getPktIsoNow();
    const wb = writeBatch(db);
    wb.update(ref, {
      name,
      generic_name: genericName,
      strength,
      dosage_form: dosageForm,
      category,
      company_id: companyId,
      normalized_key: normKey,
      base_unit: baseUnit,
      strip_unit: stripUnit,
      box_unit: boxUnit,
      units_per_strip: unitsPerStrip,
      strips_per_box: stripsPerBox,
      min_stock_level: minStockLevel,
      rack_no: rackNo,
      barcode,
      is_controlled: isControlled,
      is_fridge_item: isFridgeItem,
      is_active: isActive,
      deleted_at: isActive === 0 ? now : null,
      deleted_by: isActive === 0 ? user.fullName : null,
      updated_at: now,
    });

    const action =
      isActive !== existing.is_active
        ? isActive === 0
          ? 'MEDICINE_SOFT_DELETE'
          : 'MEDICINE_RECOVER'
        : 'MEDICINE_UPDATE';

    const audId = makeFastId();
    wb.set(doc(db, 'audit_logs', String(audId)), {
      id: audId,
      branch_id: 1,
      user_id: user.id,
      actor_name: user.fullName,
      actor_role: user.role,
      module: 'PHARMACY',
      action,
      entity_type: 'MEDICINE',
      entity_id: String(id),
      summary:
        action === 'MEDICINE_SOFT_DELETE'
          ? `Moved medicine "${name}" to Deleted / Recover bin (sales history preserved)`
          : action === 'MEDICINE_RECOVER'
          ? `Recovered medicine "${name}" back to Available Stock`
          : `Edited medicine "${name}"`,
      before_json: JSON.stringify({ name: existing.name, rack_no: existing.rack_no, min_stock_level: existing.min_stock_level, is_active: existing.is_active }),
      after_json: JSON.stringify({ name, rack_no: rackNo, min_stock_level: minStockLevel, is_active: isActive }),
      ip_address: 'Cloud-Web',
      created_at: now,
    });

    await commitFast(wb);
    return { ok: true, is_active: isActive };
  }

  const addBatchMatch = pathname.match(/^\/api\/pharmacy\/medicines\/(\d+)\/batches$/);
  if (addBatchMatch && method === 'POST') {
    const medId = Number(addBatchMatch[1]);
    const [allMedsForBatch, allB] = await Promise.all([getAllDocs(db, 'medicines'), getAllDocs(db, 'batches')]);
    const med = allMedsForBatch.find((m) => Number(m.id) === medId);
    if (!med) throw new Error('Medicine not found.');
    const cleanBatch = String(body.batchNo || '').trim();
    const exp = String(body.expiryDate || '').trim();
    if (!cleanBatch || !exp) throw new Error('Batch number and expiry date required.');
    if (exp <= getPktToday()) throw new Error('Expiry date must be in the future.');

    if (allB.some((b) => b.medicine_id === medId && String(b.batch_no).toLowerCase() === cleanBatch.toLowerCase())) {
      throw new Error(`Batch "${cleanBatch}" already exists for ${med.name}.`);
    }

    const batchId = makeFastId();
    const qty = Math.max(0, Math.round(Number(body.qtyBase) || 0));
    const buy = Math.max(0, roundMoney(Number(body.purchasePriceBase) || 0));
    const sell = Math.max(0, roundMoney(Number(body.salePriceBase) || 0));
    const now = getPktIsoNow();
    const wb = writeBatch(db);

    wb.set(doc(db, 'batches', String(batchId)), {
      id: batchId,
      branch_id: 1,
      medicine_id: medId,
      batch_no: cleanBatch,
      expiry_date: exp,
      qty_base: qty,
      purchase_price_base: buy,
      sale_price_base: sell,
      supplier_id: null,
      is_active: 1,
      created_by: user.id,
      created_at: now,
      updated_at: now,
    });
    if (qty > 0) {
      const movId = makeFastId();
      wb.set(doc(db, 'stock_movements', String(movId)), {
        id: movId,
        branch_id: 1,
        medicine_id: medId,
        batch_id: batchId,
        movement_type: 'OPENING',
        qty_delta_base: qty,
        balance_after_base: qty,
        unit_cost_base: buy,
        ref_type: 'BATCH_CREATE',
        ref_id: String(batchId),
        reason: 'Manual batch addition',
        created_by: user.id,
        created_at: now,
      });
    }
    const audId = makeFastId();
    wb.set(doc(db, 'audit_logs', String(audId)), {
      id: audId,
      branch_id: 1,
      user_id: user.id,
      actor_name: user.fullName,
      actor_role: user.role,
      module: 'PHARMACY',
      action: 'BATCH_CREATE',
      entity_type: 'BATCH',
      entity_id: String(batchId),
      summary: `Added Batch ${cleanBatch} (Exp ${exp}, Qty ${qty}) to ${med.name}`,
      before_json: null,
      after_json: JSON.stringify({ batchNo: cleanBatch, qtyBase: qty, salePriceBase: sell }),
      ip_address: 'Cloud-Web',
      created_at: now,
    });
    await commitFast(wb);
    return { id: batchId };
  }

  const priceBatchMatch = pathname.match(/^\/api\/pharmacy\/batches\/(\d+)\/price$/);
  if (priceBatchMatch && method === 'PATCH') {
    const id = Number(priceBatchMatch[1]);
    const ref = doc(db, 'batches', String(id));
    const snap = await getDocOfflineSafe(ref);
    if (!snap.exists()) throw new Error('Batch not found.');
    const batch = snap.data() as any;
    const nextSale = roundMoney(Number(body.salePriceBase));
    if (!nextSale || nextSale <= 0) throw new Error('Sale price must be > 0.');
    if (nextSale < batch.sale_price_base && user.role !== 'OWNER') {
      throw new Error('Only Owner can decrease a batch sale price.');
    }
    const wb = writeBatch(db);
    wb.update(ref, { sale_price_base: nextSale, updated_at: getPktIsoNow() });
    const aud = buildAuditRecord({
      user,
      module: 'PHARMACY',
      action: 'PRICE_UPDATE',
      entityType: 'BATCH',
      entityId: id,
      summary: `Updated Batch ${batch.batch_no} sale price: ${batch.sale_price_base} -> ${nextSale}`,
      before: { sale_price_base: batch.sale_price_base },
      after: { sale_price_base: nextSale },
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await commitFast(wb);
    return {
      ok: true,
      warning: nextSale < batch.purchase_price_base ? 'Warning: Sale price is lower than purchase cost.' : null,
    };
  }

  if (pathname === '/api/pharmacy/medicines/merge' && method === 'POST') {
    assertRole(user, ['OWNER']);
    const srcId = Number(body.sourceMedicineId);
    const tgtId = Number(body.targetMedicineId);
    if (!srcId || !tgtId || srcId === tgtId) throw new Error('Select two different medicines.');
    const [allM, allB] = await Promise.all([getAllDocs(db, 'medicines'), getAllDocs(db, 'batches')]);
    const src = allM.find((x) => Number(x.id) === srcId);
    const tgt = allM.find((x) => Number(x.id) === tgtId);
    if (!src || !tgt) throw new Error('Medicine not found.');
    const now = getPktIsoNow();
    const wb = writeBatch(db);
    let movedBatches = 0;
    for (const b of allB.filter((x) => x.medicine_id === srcId)) {
      wb.update(doc(db, 'batches', String(b.id)), { medicine_id: tgtId, updated_at: now });
      movedBatches++;
    }
    wb.update(doc(db, 'medicines', String(srcId)), { is_active: 0, merged_into_id: tgtId, updated_at: now });
    const aud = buildAuditRecord({
      user,
      module: 'PHARMACY',
      action: 'MEDICINE_MERGE',
      entityType: 'MEDICINE',
      entityId: tgtId,
      summary: `Merged "${src.name}" into "${tgt.name}" (${movedBatches} batches moved)`,
      before: { source: src.name },
      after: { target: tgt.name, movedBatches },
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await commitFast(wb);
    return { ok: true, movedBatches, mergedFrom: src.name, mergedInto: tgt.name };
  }

  if (pathname === '/api/pharmacy/medicines/import-excel' && method === 'POST') {
    assertRole(user, ['OWNER', 'PURCHASE_STAFF']);
    const file = (options.body as FormData)?.get('file') as File | null;
    if (!file) throw new Error('Please upload an .xlsx file.');
    const { parseOpeningStockWorkbook } = await import('./browserExports');
    const rows = parseOpeningStockWorkbook(await file.arrayBuffer());
    const [companiesRaw, medsRaw, batches] = await Promise.all([
      getAllDocs(db, 'companies'),
      getAllDocs(db, 'medicines'),
      getAllDocs(db, 'batches'),
    ]);
    const companies = [...companiesRaw];
    const meds = [...medsRaw];
    const now = getPktIsoNow();
    const today = getPktToday();
    let createdMeds = 0;
    let createdBatches = 0;
    let updatedBatches = 0;

    let wb = writeBatch(db);
    let opCount = 0;
    const flushBatch = async () => {
      if (opCount > 0) {
        await commitFast(wb);
        wb = writeBatch(db);
        opCount = 0;
      }
    };

    for (const r of rows) {
      let comp = companies.find((c) => c.name.toLowerCase() === r.companyName.toLowerCase());
      if (!comp) {
        const cid = makeFastId();
        comp = { id: cid, branch_id: 1, name: r.companyName, short_code: r.companyName.slice(0, 3).toUpperCase(), is_active: 1 };
        wb.set(doc(db, 'companies', String(cid)), comp);
        opCount++;
        companies.push(comp);
      }
      const normKey = normalizeMedicineKey({ name: r.name, strength: r.strength, dosageForm: r.form, companyId: comp.id });
      let med = meds.find((m) => m.normalized_key === normKey);
      if (!med) {
        const mid = makeFastId();
        med = {
          id: mid,
          branch_id: 1,
          name: r.name,
          generic_name: r.generic,
          strength: r.strength,
          dosage_form: r.form,
          category: 'MEDICINE',
          company_id: comp.id,
          normalized_key: normKey,
          base_unit: r.baseUnit,
          strip_unit: 'Strip',
          box_unit: 'Box',
          units_per_strip: r.ups,
          strips_per_box: r.spb,
          min_stock_level: r.minLevel,
          rack_no: r.rack,
          barcode: '',
          is_controlled: 0,
          is_fridge_item: 0,
          is_active: 1,
          created_by: user.id,
          created_at: now,
          updated_at: now,
        };
        wb.set(doc(db, 'medicines', String(mid)), med);
        opCount++;
        meds.push(med);
        createdMeds++;
      }
      if (r.batchNo && r.expiryDate && r.expiryDate > today) {
        const exB = batches.find((b) => b.medicine_id === med!.id && String(b.batch_no).toLowerCase() === r.batchNo.toLowerCase());
        if (exB) {
          wb.update(doc(db, 'batches', String(exB.id)), {
            qty_base: exB.qty_base + r.qtyBase,
            purchase_price_base: r.buyBase > 0 ? r.buyBase : exB.purchase_price_base,
            sale_price_base: r.sellBase > 0 ? r.sellBase : exB.sale_price_base,
            updated_at: now,
          });
          opCount++;
          updatedBatches++;
        } else {
          const bid = makeFastId();
          wb.set(doc(db, 'batches', String(bid)), {
            id: bid,
            branch_id: 1,
            medicine_id: med.id,
            batch_no: r.batchNo,
            expiry_date: r.expiryDate,
            qty_base: r.qtyBase,
            purchase_price_base: r.buyBase,
            sale_price_base: r.sellBase,
            supplier_id: null,
            is_active: 1,
            created_by: user.id,
            created_at: now,
            updated_at: now,
          });
          opCount++;
          createdBatches++;
        }
      }
      if (opCount >= 400) await flushBatch();
    }
    const aud = buildAuditRecord({
      user,
      module: 'PHARMACY',
      action: 'EXCEL_IMPORT',
      entityType: 'STOCK',
      summary: `Excel import: ${createdMeds} medicines, ${createdBatches} new batches, ${updatedBatches} updated`,
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    opCount++;
    await flushBatch();
    return { ok: true, createdMeds, createdBatches, updatedBatches, errors: [] };
  }

  if (pathname === '/api/pharmacy/stock-movements' && method === 'GET') {
    const medId = qp.get('medicineId') ? Number(qp.get('medicineId')) : null;
    const [movs, meds, batches, users] = await Promise.all([
      getAllDocs(db, 'stock_movements'),
      getAllDocs(db, 'medicines'),
      getAllDocs(db, 'batches'),
      getAllDocs(db, 'users'),
    ]);
    const medMap = new Map(meds.map((m) => [m.id, m]));
    const batchMap = new Map(batches.map((b) => [b.id, b]));
    const userMap = new Map(users.map((u) => [u.id, u]));
    const filtered = movs
      .filter((m) => !medId || m.medicine_id === medId)
      .sort((a, b) => b.id - a.id)
      .slice(0, 120)
      .map((m) => ({
        ...m,
        medicine_name: medMap.get(m.medicine_id)?.name || '',
        base_unit: medMap.get(m.medicine_id)?.base_unit || '',
        batch_no: batchMap.get(m.batch_id)?.batch_no || '',
        staff_name: userMap.get(m.created_by)?.full_name || '',
      }));
    return { movements: filtered };
  }

  if (pathname === '/api/pharmacy/stock-audits' && method === 'POST') {
    const items = body.items || [];
    const batches = await getAllDocs(db, 'batches');
    const batchMap = new Map(batches.map((b) => [b.id, b]));
    let mismatchCount = 0;
    for (const it of items) {
      const b = batchMap.get(Number(it.batchId));
      if (b && Number(it.physicalQtyBase) !== b.qty_base) mismatchCount++;
    }
    const auditId = makeFastId();
    const wb = writeBatch(db);
    wb.set(doc(db, 'stock_audits', String(auditId)), {
      id: auditId,
      branch_id: 1,
      audit_date: getPktToday(),
      notes: String(body.notes || ''),
      total_items_checked: items.length,
      mismatch_count: mismatchCount,
      items,
      created_by: user.id,
      created_at: getPktIsoNow(),
    });
    const aud = buildAuditRecord({
      user,
      module: 'PHARMACY',
      action: 'STOCK_AUDIT',
      entityType: 'STOCK_AUDIT',
      entityId: auditId,
      summary: `Physical stock audit: ${items.length} checked, ${mismatchCount} mismatches`,
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await commitFast(wb);
    return { auditId, totalChecked: items.length, mismatchCount };
  }

  // ---- PURCHASES & SUPPLIERS ----
  if (pathname === '/api/pharmacy/suppliers' && method === 'GET') {
    const [sups, purchases] = await Promise.all([getAllDocs(db, 'suppliers'), getAllDocs(db, 'purchases')]);
    const purStats = new Map<number, { count: number; total: number }>();
    for (const p of purchases) {
      const sid = Number(p.supplier_id);
      const cur = purStats.get(sid) || { count: 0, total: 0 };
      cur.count += 1;
      cur.total += Number(p.net_total || 0);
      purStats.set(sid, cur);
    }
    return {
      suppliers: sups
        .filter((s) => s.is_active !== 0)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((s) => {
          const st = purStats.get(Number(s.id));
          return {
            ...s,
            purchase_count: st?.count || 0,
            total_purchased: roundMoney(st?.total || 0),
          };
        }),
    };
  }

  if (pathname === '/api/pharmacy/suppliers' && method === 'POST') {
    assertRole(user, ['OWNER', 'PURCHASE_STAFF']);
    const name = String(body.name || '').trim();
    if (!name) throw new Error('Supplier name required.');
    const id = makeFastId();
    const wb = writeBatch(db);
    wb.set(doc(db, 'suppliers', String(id)), {
      id,
      branch_id: 1,
      name,
      contact_person: String(body.contactPerson || '').trim(),
      phone: String(body.phone || '').trim(),
      address: String(body.address || '').trim(),
      balance_payable: 0,
      is_active: 1,
      created_by: user.id,
    });
    const aud = buildAuditRecord({ user, module: 'PHARMACY', action: 'SUPPLIER_CREATE', entityType: 'SUPPLIER', entityId: id, summary: `Added supplier "${name}"` });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await commitFast(wb);
    return { id, name };
  }

  const supIdMatch = pathname.match(/^\/api\/pharmacy\/suppliers\/(\d+)$/);
  if (supIdMatch && method === 'PATCH') {
    assertRole(user, ['OWNER', 'PURCHASE_STAFF']);
    const id = Number(supIdMatch[1]);
    const sups = await getAllDocs(db, 'suppliers');
    const existing = sups.find((s) => Number(s.id) === id);
    if (!existing) throw new Error('Supplier not found.');
    const updates = {
      name: body.name !== undefined ? String(body.name).trim() : existing.name,
      contact_person: body.contactPerson !== undefined ? String(body.contactPerson).trim() : existing.contact_person || '',
      phone: body.phone !== undefined ? String(body.phone).trim() : existing.phone || '',
      address: body.address !== undefined ? String(body.address).trim() : existing.address || '',
    };
    if (!updates.name) throw new Error('Supplier name cannot be empty.');
    const wb = writeBatch(db);
    wb.update(doc(db, 'suppliers', String(id)), updates);
    const aud = buildAuditRecord({
      user,
      module: 'PHARMACY',
      action: 'SUPPLIER_UPDATE',
      entityType: 'SUPPLIER',
      entityId: id,
      summary: `Updated supplier "${updates.name}"`,
      before: { name: existing.name, phone: existing.phone },
      after: updates,
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await commitFast(wb);
    return { ok: true };
  }

  if (supIdMatch && method === 'DELETE') {
    assertRole(user, ['OWNER']);
    const id = Number(supIdMatch[1]);
    const sups = await getAllDocs(db, 'suppliers');
    const existing = sups.find((s) => Number(s.id) === id);
    if (!existing) throw new Error('Supplier not found.');
    if (Number(existing.balance_payable || 0) > 0) {
      throw new Error(`Cannot remove supplier "${existing.name}" while payable balance Rs. ${existing.balance_payable} is pending.`);
    }
    const wb = writeBatch(db);
    wb.update(doc(db, 'suppliers', String(id)), { is_active: 0 });
    const aud = buildAuditRecord({
      user,
      module: 'PHARMACY',
      action: 'SUPPLIER_SOFT_DELETE',
      entityType: 'SUPPLIER',
      entityId: id,
      summary: `Archived supplier "${existing.name}"`,
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await commitFast(wb);
    return { ok: true };
  }

  const supLedgerMatch = pathname.match(/^\/api\/pharmacy\/suppliers\/(\d+)\/ledger$/);
  if (supLedgerMatch && method === 'GET') {
    const id = Number(supLedgerMatch[1]);
    const [sups, purchases, payments, users] = await Promise.all([
      getAllDocs(db, 'suppliers'),
      getAllDocs(db, 'purchases'),
      getAllDocs(db, 'supplier_payments'),
      getAllDocs(db, 'users'),
    ]);
    const sup = sups.find((x) => Number(x.id) === id);
    if (!sup) throw new Error('Supplier not found.');
    const userMap = new Map(users.map((u) => [u.id, u.full_name]));
    return {
      supplier: sup,
      purchases: purchases.filter((p) => p.supplier_id === id).sort((a, b) => b.id - a.id),
      payments: payments
        .filter((p) => p.supplier_id === id)
        .sort((a, b) => b.id - a.id)
        .map((p) => ({ ...p, entered_by_name: userMap.get(p.created_by) || '' })),
    };
  }

  const supPayMatch = pathname.match(/^\/api\/pharmacy\/suppliers\/(\d+)\/payments$/);
  if (supPayMatch && method === 'POST') {
    assertRole(user, ['OWNER', 'PURCHASE_STAFF']);
    const id = Number(supPayMatch[1]);
    const amt = roundMoney(Number(body.amount));
    if (!amt || amt <= 0) throw new Error('Valid amount required.');
    const ref = doc(db, 'suppliers', String(id));
    const sup = (await getAllDocs(db, 'suppliers')).find((x) => Number(x.id) === id);
    if (!sup) throw new Error('Supplier not found.');
    const nextPay = Math.max(0, roundMoney(sup.balance_payable - amt));
    const spId = makeFastId();
    const wb = writeBatch(db);
    wb.update(ref, { balance_payable: nextPay });
    wb.set(doc(db, 'supplier_payments', String(spId)), {
      id: spId,
      branch_id: 1,
      supplier_id: id,
      amount: amt,
      method: String(body.method || 'CASH'),
      payment_date: getPktToday(),
      reference_note: String(body.referenceNote || ''),
      created_by: user.id,
      created_at: getPktIsoNow(),
    });
    const aud = buildAuditRecord({
      user,
      module: 'PHARMACY',
      action: 'SUPPLIER_PAYMENT',
      entityType: 'SUPPLIER',
      entityId: id,
      summary: `Paid Rs. ${amt} to supplier ${sup.name}`,
      before: { balance_payable: sup.balance_payable },
      after: { balance_payable: nextPay },
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await commitFast(wb);
    return { ok: true, newPayable: nextPay };
  }

  if (pathname === '/api/pharmacy/purchases' && method === 'GET') {
    const [purchases, pItems, sups, meds, users] = await Promise.all([
      getAllDocs(db, 'purchases'),
      getAllDocs(db, 'purchase_items'),
      getAllDocs(db, 'suppliers'),
      getAllDocs(db, 'medicines'),
      getAllDocs(db, 'users'),
    ]);
    const supMap = new Map(sups.map((s) => [s.id, s.name]));
    const medMap = new Map(meds.map((m) => [m.id, m]));
    const userMap = new Map(users.map((u) => [u.id, u.full_name]));
    const itemsByPur = new Map<number, any[]>();
    for (const x of pItems) {
      const pid = Number(x.purchase_id);
      const arr = itemsByPur.get(pid) || [];
      arr.push({ ...x, medicine_name: medMap.get(x.medicine_id)?.name || '' });
      itemsByPur.set(pid, arr);
    }
    return {
      purchases: [...purchases]
        .sort((a, b) => b.id - a.id)
        .slice(0, 200)
        .map((p) => {
          const its = itemsByPur.get(Number(p.id)) || [];
          return {
            ...p,
            supplier_name: supMap.get(p.supplier_id) || '',
            entered_by_name: userMap.get(p.created_by) || '',
            item_count: its.length,
            items: its,
          };
        }),
    };
  }

  if (pathname === '/api/pharmacy/purchases' && method === 'POST') {
    const items = body.items || [];
    if (!body.supplierId || items.length === 0) throw new Error('Supplier and at least one item required.');
    const [sups, meds, batches, existingPurchases] = await Promise.all([
      getAllDocs(db, 'suppliers'),
      getAllDocs(db, 'medicines'),
      getAllDocs(db, 'batches'),
      getAllDocs(db, 'purchases'),
    ]);
    const sup = sups.find((x) => Number(x.id) === Number(body.supplierId));
    if (!sup) throw new Error('Supplier not found.');
    const supRef = doc(db, 'suppliers', String(sup.id));

    const medMap = new Map(meds.map((m) => [m.id, m]));
    const today = getPktToday();
    const now = getPktIsoNow();
    const purId = makeFastId();
    const purchaseNo = nextSequentialCode(existingPurchases, 'purchase_no', `PUR-${today.slice(0, 4)}`);

    let subtotal = 0;
    let totalDisc = 0;
    const resolvedLines: any[] = [];

    for (const raw of items) {
      const m = medMap.get(Number(raw.medicineId));
      if (!m) throw new Error('Medicine not found.');
      const exp = String(raw.expiryDate || '').trim();
      const bNo = String(raw.batchNo || '').trim();
      if (!bNo || !exp || exp <= today) throw new Error(`Valid non-expired batch and expiry required for ${m.name}.`);
      const mult = raw.unitType === 'BOX' ? m.units_per_strip * m.strips_per_box : raw.unitType === 'STRIP' ? m.units_per_strip : 1;
      const paidBase = Math.round(Number(raw.qtyPaidUnits) * mult);
      const bonusBase = Math.round((Number(raw.bonusUnits) || 0) * mult);
      const totalBase = paidBase + bonusBase;
      const gross = roundMoney(Number(raw.qtyPaidUnits) * Number(raw.costPerUnit));
      const disc = roundMoney((gross * (Number(raw.tradeDiscountPct) || 0)) / 100);
      const lineTotal = roundMoney(gross - disc);
      const effCost = totalBase > 0 ? roundMoney(lineTotal / totalBase) : 0;
      subtotal = roundMoney(subtotal + gross);
      totalDisc = roundMoney(totalDisc + disc);
      resolvedLines.push({ m, bNo, exp, raw, paidBase, bonusBase, totalBase, lineTotal, effCost });
    }

    const netTotal = roundMoney(subtotal - totalDisc);
    const paid = Math.min(netTotal, Math.max(0, roundMoney(Number(body.paidAmount) || 0)));
    const due = roundMoney(netTotal - paid);

    // SINGLE ATOMIC WRITE BATCH (reduces 20+ sequential RTTs down to 1!)
    const wb = writeBatch(db);
    wb.set(doc(db, 'purchases', String(purId)), {
      id: purId,
      branch_id: 1,
      purchase_no: purchaseNo,
      supplier_invoice_no: String(body.supplierInvoiceNo || ''),
      supplier_id: sup.id,
      purchase_date: today,
      subtotal,
      trade_discount_amount: totalDisc,
      net_total: netTotal,
      paid_amount: paid,
      due_amount: due,
      payment_status: due <= 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID',
      notes: String(body.notes || ''),
      created_by: user.id,
      created_at: now,
    });

    for (const ln of resolvedLines) {
      const existingB = batches.find((b) => b.medicine_id === ln.m.id && String(b.batch_no).toLowerCase() === ln.bNo.toLowerCase());
      let batchId: number;
      let balAfter: number;
      if (existingB) {
        batchId = existingB.id;
        balAfter = existingB.qty_base + ln.totalBase;
        wb.update(doc(db, 'batches', String(batchId)), {
          qty_base: balAfter,
          purchase_price_base: ln.effCost,
          sale_price_base: roundMoney(Number(ln.raw.salePriceBase) || ln.effCost * 1.25),
          expiry_date: ln.exp,
          updated_at: now,
        });
      } else {
        batchId = makeFastId();
        balAfter = ln.totalBase;
        wb.set(doc(db, 'batches', String(batchId)), {
          id: batchId,
          branch_id: 1,
          medicine_id: ln.m.id,
          batch_no: ln.bNo,
          expiry_date: ln.exp,
          qty_base: balAfter,
          purchase_price_base: ln.effCost,
          sale_price_base: roundMoney(Number(ln.raw.salePriceBase) || ln.effCost * 1.25),
          supplier_id: sup.id,
          is_active: 1,
          created_by: user.id,
          created_at: now,
          updated_at: now,
        });
      }

      const piId = makeFastId();
      wb.set(doc(db, 'purchase_items', String(piId)), {
        id: piId,
        purchase_id: purId,
        medicine_id: ln.m.id,
        batch_id: batchId,
        batch_no: ln.bNo,
        expiry_date: ln.exp,
        unit_type: ln.raw.unitType || 'BOX',
        qty_paid_units: Number(ln.raw.qtyPaidUnits),
        bonus_units: Number(ln.raw.bonusUnits) || 0,
        qty_base_total: ln.totalBase,
        cost_per_unit: Number(ln.raw.costPerUnit),
        trade_discount_pct: Number(ln.raw.tradeDiscountPct) || 0,
        effective_cost_base: ln.effCost,
        sale_price_base: roundMoney(Number(ln.raw.salePriceBase) || ln.effCost * 1.25),
        line_total: ln.lineTotal,
      });

      const mId = makeFastId();
      wb.set(doc(db, 'stock_movements', String(mId)), {
        id: mId,
        branch_id: 1,
        medicine_id: ln.m.id,
        batch_id: batchId,
        movement_type: 'PURCHASE',
        qty_delta_base: ln.paidBase,
        balance_after_base: balAfter - ln.bonusBase,
        unit_cost_base: ln.effCost,
        ref_type: 'PURCHASE',
        ref_id: purchaseNo,
        reason: `Purchased from ${sup.name}`,
        created_by: user.id,
        created_at: now,
      });
      if (ln.bonusBase > 0) {
        const bMovId = makeFastId();
        wb.set(doc(db, 'stock_movements', String(bMovId)), {
          id: bMovId,
          branch_id: 1,
          medicine_id: ln.m.id,
          batch_id: batchId,
          movement_type: 'BONUS',
          qty_delta_base: ln.bonusBase,
          balance_after_base: balAfter,
          unit_cost_base: 0,
          ref_type: 'PURCHASE',
          ref_id: purchaseNo,
          reason: `Distributor bonus (${ln.raw.bonusUnits} ${ln.raw.unitType})`,
          created_by: user.id,
          created_at: now,
        });
      }
    }

    if (due > 0) wb.update(supRef, { balance_payable: roundMoney(sup.balance_payable + due) });
    const purAud = buildAuditRecord({
      user,
      module: 'PHARMACY',
      action: 'PURCHASE_CREATE',
      entityType: 'PURCHASE',
      entityId: purId,
      summary: `Purchase ${purchaseNo} from ${sup.name}: Net Rs. ${netTotal} (Paid Rs. ${paid}, Due Rs. ${due})`,
    });
    wb.set(doc(db, 'audit_logs', String(purAud.id)), purAud.data);
    await commitFast(wb);
    return { id: purId, purchaseNo, netTotal, paidAmount: paid, dueAmount: due };
  }

  // ---- POS SALES (INSTANT OFFLINE-FIRST ATOMIC BATCH FEFO ENGINE — <150ms!) ----
  if (pathname === '/api/pharmacy/sales' && method === 'POST') {
    const items = body.items || [];
    if (!Array.isArray(items) || items.length === 0) throw new Error('Cart is empty.');
    const isInternal = body.saleType === 'INTERNAL_USE';
    const today = getPktToday();
    const now = getPktIsoNow();

    const [allMeds, allComps, allBatches, allPats, existingInvs] = await Promise.all([
      getAllDocs(db, 'medicines'),
      getAllDocs(db, 'companies'),
      getAllDocs(db, 'batches'),
      getAllDocs(db, 'patients'),
      getAllDocs(db, 'invoices'),
    ]);
    const medMap = new Map(allMeds.map((m) => [m.id, m]));
    const compMap = new Map(allComps.map((c) => [c.id, c.name]));

    let resolvedPatientId: number | null = body.patientId ? Number(body.patientId) : null;
    let resolvedCustName = String(body.customerName || 'Walk-in Customer').trim() || 'Walk-in Customer';
    let resolvedCustPhone = String(body.customerPhone || '').trim();
    let existingPatRecord: any = null;
    let newPatientPayload: Record<string, any> | null = null;

    if (resolvedPatientId) {
      const p = allPats.find((x) => x.id === resolvedPatientId);
      if (p) {
        existingPatRecord = p;
        resolvedCustName = p.full_name;
        resolvedCustPhone = p.phone;
      } else {
        resolvedPatientId = null;
      }
    } else if (!isInternal && resolvedCustName !== 'Walk-in Customer' && resolvedCustPhone) {
      const ex = allPats.find((x) => x.phone === resolvedCustPhone && x.full_name.toLowerCase() === resolvedCustName.toLowerCase());
      if (ex) {
        existingPatRecord = ex;
        resolvedPatientId = ex.id;
      } else {
        resolvedPatientId = makeFastId();
        newPatientPayload = {
          id: resolvedPatientId,
          branch_id: 1,
          patient_code: `PT-${1000 + allPats.length + 1}`,
          full_name: resolvedCustName,
          phone: resolvedCustPhone,
          gender: 'Unspecified',
          age: null,
          balance_due: 0,
          notes: '',
          is_active: 1,
          created_by: user.id,
          created_at: now,
        };
      }
    }

    const liveBatches = new Map<number, any>();
    for (const b of allBatches) {
      if (b.is_active !== 0) liveBatches.set(b.id, { ...b });
    }

    const invId = makeFastId();
    const invoiceNo = nextSequentialCode(existingInvs, 'invoice_no', `${isInternal ? 'INT' : 'PH'}-${today.slice(0, 4)}`);
    const wb = writeBatch(db);

    const lines: any[] = [];
    let subtotal = 0;
    let totalCost = 0;

    for (const raw of items) {
      const med = medMap.get(Number(raw.medicineId));
      if (!med || med.is_active === 0) throw new Error('Medicine not found or inactive.');
      const sellUnit: 'BASE' | 'STRIP' | 'BOX' = ['BASE', 'STRIP', 'BOX'].includes(raw.sellUnit) ? raw.sellUnit : 'STRIP';
      const mult = sellUnit === 'BOX' ? med.units_per_strip * med.strips_per_box : sellUnit === 'STRIP' ? med.units_per_strip : 1;
      const reqBase = Math.round(Number(raw.qtyInput ?? raw.qty) * mult);
      if (!reqBase || reqBase <= 0) throw new Error(`Invalid quantity for ${med.name}.`);

      const fefo = Array.from(liveBatches.values())
        .filter((b) => b.medicine_id === med.id && b.qty_base > 0 && b.expiry_date > today)
        .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date) || a.id - b.id);

      const avail = fefo.reduce((s, b) => s + b.qty_base, 0);
      if (avail < reqBase) {
        const expQty = Array.from(liveBatches.values())
          .filter((b) => b.medicine_id === med.id && b.qty_base > 0 && b.expiry_date <= today)
          .reduce((s, b) => s + b.qty_base, 0);
        throw new Error(
          `Insufficient non-expired stock for ${med.name}. Requested: ${reqBase}, Available: ${avail}${
            expQty > 0 ? ` (${expQty} expired stock is blocked from sale)` : ''
          }.`
        );
      }

      let rem = reqBase;
      for (const b of fefo) {
        if (rem <= 0) break;
        const take = Math.min(b.qty_base, rem);
        b.qty_base -= take;
        wb.update(doc(db, 'batches', String(b.id)), { qty_base: b.qty_base, updated_at: now });

        const spBase = isInternal ? 0 : b.sale_price_base;
        const lineTotal = isInternal ? 0 : roundMoney(take * spBase);
        const lineCost = roundMoney(take * b.purchase_price_base);
        subtotal = roundMoney(subtotal + lineTotal);
        totalCost = roundMoney(totalCost + lineCost);

        lines.push({
          medicineId: med.id,
          medicineName: med.name,
          companyName: compMap.get(med.company_id) || '',
          batchId: b.id,
          batchNo: b.batch_no,
          expiryDate: b.expiry_date,
          sellUnit,
          qtyInput: roundMoney(take / mult),
          qtyBase: take,
          unitSalePrice: isInternal ? 0 : roundMoney(spBase * mult),
          salePriceBase: spBase,
          costPriceBase: b.purchase_price_base,
          lineTotal,
          lineCost,
          lineProfit: isInternal ? 0 : roundMoney(lineTotal - lineCost),
          balanceAfterBase: b.qty_base,
        });
        rem -= take;
      }
    }

    const discPct = isInternal ? 0 : Math.min(100, Math.max(0, Number(body.discountPct) || 0));
    if (!isInternal && discPct > user.maxDiscountPct + 0.01) {
      throw new Error(`Discount ${discPct}% exceeds your limit of ${user.maxDiscountPct}%.`);
    }
    const discAmt = isInternal ? 0 : roundMoney((subtotal * discPct) / 100);
    const netTotal = isInternal ? 0 : Math.max(0, roundMoney(subtotal - discAmt));
    const paid = isInternal
      ? 0
      : body.paidAmount !== undefined
      ? Math.min(netTotal, Math.max(0, roundMoney(Number(body.paidAmount))))
      : netTotal;
    const due = isInternal ? 0 : roundMoney(netTotal - paid);

    if (!isInternal && due > 0 && !resolvedPatientId) {
      throw new Error('Customer name and mobile number are required for Udhaar / Partial payment.');
    }

    const payStatus = isInternal ? 'INTERNAL' : due <= 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID';
    const totalProfit = isInternal ? 0 : roundMoney(netTotal - totalCost);

    if (newPatientPayload && resolvedPatientId) {
      wb.set(doc(db, 'patients', String(resolvedPatientId)), {
        ...newPatientPayload,
        balance_due: !isInternal && due > 0 ? due : 0,
      });
    } else if (!isInternal && due > 0 && resolvedPatientId && existingPatRecord) {
      wb.update(doc(db, 'patients', String(resolvedPatientId)), {
        balance_due: roundMoney((existingPatRecord.balance_due || 0) + due),
        updated_at: now,
      });
    }

    wb.set(doc(db, 'invoices', String(invId)), {
      id: invId,
      branch_id: 1,
      invoice_no: invoiceNo,
      module: 'PHARMACY',
      sale_type: isInternal ? 'INTERNAL_USE' : 'RETAIL',
      sale_date: today,
      patient_id: resolvedPatientId,
      customer_name: resolvedCustName,
      customer_phone: resolvedCustPhone,
      subtotal,
      discount_pct: discPct,
      discount_amount: discAmt,
      tax_amount: 0,
      net_total: netTotal,
      total_cost: totalCost,
      total_profit: totalProfit,
      paid_amount: paid,
      due_amount: due,
      payment_status: payStatus,
      payment_method: isInternal ? 'INTERNAL' : String(body.paymentMethod || 'CASH'),
      notes: String(body.notes || ''),
      created_by: user.id,
      created_at: now,
    });

    for (const l of lines) {
      const siId = makeFastId();
      wb.set(doc(db, 'sale_items', String(siId)), {
        id: siId,
        invoice_id: invId,
        medicine_id: l.medicineId,
        medicine_name_snapshot: l.medicineName,
        company_name_snapshot: l.companyName,
        batch_id: l.batchId,
        batch_no_snapshot: l.batchNo,
        expiry_date_snapshot: l.expiryDate,
        sell_unit: l.sellUnit,
        qty_input: l.qtyInput,
        qty_base: l.qtyBase,
        unit_sale_price: l.unitSalePrice,
        sale_price_base: l.salePriceBase,
        cost_price_base: l.costPriceBase,
        line_total: l.lineTotal,
        line_cost: l.lineCost,
        line_profit: l.lineProfit,
        returned_qty_base: 0,
      });

      const movId = makeFastId();
      wb.set(doc(db, 'stock_movements', String(movId)), {
        id: movId,
        branch_id: 1,
        medicine_id: l.medicineId,
        batch_id: l.batchId,
        movement_type: isInternal ? 'INTERNAL_USE' : 'SALE',
        qty_delta_base: -l.qtyBase,
        balance_after_base: l.balanceAfterBase,
        unit_cost_base: l.costPriceBase,
        ref_type: 'INVOICE',
        ref_id: invoiceNo,
        reason: isInternal ? `Clinic internal use (${body.notes || 'OPD'})` : `POS Sale to ${resolvedCustName}`,
        created_by: user.id,
        created_at: now,
      });
    }

    if (!isInternal && paid > 0) {
      const payId = makeFastId();
      wb.set(doc(db, 'payments', String(payId)), {
        id: payId,
        branch_id: 1,
        invoice_id: invId,
        patient_id: resolvedPatientId,
        amount: paid,
        method: String(body.paymentMethod || 'CASH'),
        direction: 'IN',
        payment_date: today,
        reference_note: `Sale ${invoiceNo}`,
        created_by: user.id,
        created_at: now,
      });
    }

    const saleAud = buildAuditRecord({
      user,
      module: 'PHARMACY',
      action: isInternal ? 'INTERNAL_USE_ENTRY' : 'SALE_CREATE',
      entityType: 'INVOICE',
      entityId: invId,
      summary: isInternal
        ? `Clinic Internal Use ${invoiceNo}`
        : `Completed Sale ${invoiceNo} (${resolvedCustName}): Net Rs. ${netTotal}, Paid Rs. ${paid}, Due Rs. ${due}`,
      after: { invoiceNo, netTotal, batchesUsed: lines.map((l) => `${l.medicineName}[${l.batchNo}]:${l.qtyBase}`) },
    });
    wb.set(doc(db, 'audit_logs', String(saleAud.id)), saleAud.data);

    await commitFast(wb);

    return {
      id: invId,
      invoiceNo,
      saleDate: today,
      saleType: isInternal ? 'INTERNAL_USE' : 'RETAIL',
      customerName: resolvedCustName,
      customerPhone: resolvedCustPhone,
      subtotal,
      discountPct: discPct,
      discountAmount: discAmt,
      netTotal,
      paidAmount: paid,
      dueAmount: due,
      paymentStatus: payStatus,
      paymentMethod: isInternal ? 'INTERNAL' : String(body.paymentMethod || 'CASH'),
      createdAt: now,
      staffName: user.fullName,
      items: lines,
    };
  }

  if (pathname === '/api/pharmacy/sales/today-sold' && method === 'GET') {
    return buildTodaySoldResponse(db, qp);
  }

  if (pathname === '/api/pharmacy/sales' && method === 'GET') {
    const from = qp.get('from');
    const to = qp.get('to');
    const [invs, users] = await Promise.all([getAllDocs(db, 'invoices'), getAllDocs(db, 'users')]);
    const userMap = new Map(users.map((u) => [u.id, u.full_name]));
    const isOwner = user.role === 'OWNER';
    let list = invs.filter((i) => i.module === 'PHARMACY');
    if (from) list = list.filter((i) => i.sale_date >= from);
    if (to) list = list.filter((i) => i.sale_date <= to);
    list.sort((a, b) => b.id - a.id);
    return {
      invoices: list.slice(0, 100).map((i) => {
        const out: Record<string, any> = { ...i, staff_name: userMap.get(i.created_by) || '' };
        if (!isOwner) {
          delete out.total_cost;
          delete out.total_profit;
        }
        return out;
      }),
    };
  }

  const singleSaleMatch = pathname.match(/^\/api\/pharmacy\/sales\/(\d+)$/);
  if (singleSaleMatch && method === 'GET') {
    const id = Number(singleSaleMatch[1]);
    const [invs, items, users] = await Promise.all([
      getAllDocs(db, 'invoices'),
      getAllDocs(db, 'sale_items'),
      getAllDocs(db, 'users'),
    ]);
    const inv = invs.find((x) => Number(x.id) === id);
    if (!inv) throw new Error('Invoice not found.');
    const staffName = users.find((u) => u.id === inv.created_by)?.full_name || '';
    return {
      invoice: { ...inv, staff_name: staffName },
      items: items
        .filter((x) => x.invoice_id === id)
        .sort((a, b) => a.id - b.id)
        .map((x) => ({
          ...x,
          medicine_name: x.medicine_name_snapshot,
          company_name: x.company_name_snapshot,
          batch_no: x.batch_no_snapshot,
          expiry_date: x.expiry_date_snapshot,
        })),
    };
  }

  // ---- HELD BILLS ----
  if (pathname === '/api/pharmacy/held-bills' && method === 'GET') {
    const bills = (await getAllDocs(db, 'held_bills')).sort((a, b) => b.id - a.id);
    return { heldBills: bills };
  }
  if (pathname === '/api/pharmacy/held-bills' && method === 'POST') {
    const id = makeFastId();
    const now = getPktIsoNow();
    const label = String(body.label || body.customerName || `Hold ${now.slice(11, 16)}`).trim();
    await writeFast(setDoc(doc(db, 'held_bills', String(id)), {
      id,
      branch_id: 1,
      label,
      customer_name: String(body.customerName || ''),
      customer_phone: String(body.customerPhone || ''),
      payload_json: JSON.stringify(body.payload || {}),
      created_by: user.id,
      created_at: now,
    }));
    return { id, label };
  }
  const delHoldMatch = pathname.match(/^\/api\/pharmacy\/held-bills\/(\d+)$/);
  if (delHoldMatch && method === 'DELETE') {
    await writeFast(deleteDoc(doc(db, 'held_bills', delHoldMatch[1])));
    return { ok: true };
  }

  // ---- OWNER APPROVALS ----
  if (pathname === '/api/pharmacy/approvals' && method === 'GET') {
    const [approvals, users] = await Promise.all([getAllDocs(db, 'approval_requests'), getAllDocs(db, 'users')]);
    const userMap = new Map(users.map((u) => [u.id, u.full_name]));
    let list = approvals;
    if (user.role !== 'OWNER') list = list.filter((a) => a.requested_by === user.id);
    list.sort((a, b) => (a.status === 'PENDING' ? -1 : 1) - (b.status === 'PENDING' ? -1 : 1) || b.id - a.id);
    return {
      approvals: list.map((a) => ({
        ...a,
        requested_by_name: userMap.get(a.requested_by) || '',
        reviewed_by_name: a.reviewed_by ? userMap.get(a.reviewed_by) || '' : null,
      })),
    };
  }

  const executeCloudApproval = async (row: any) => {
    const payload = JSON.parse(row.payload_json || '{}');
    const now = getPktIsoNow();
    const today = getPktToday();

    if (['STOCK_ADJUSTMENT', 'SUPPLIER_RETURN', 'EXPIRED_WRITE_OFF'].includes(row.request_type)) {
      const bid = Number(payload.batchId || row.entity_id);
      const bRef = doc(db, 'batches', String(bid));
      const bSnap = await getDocOfflineSafe(bRef);
      if (!bSnap.exists()) throw new Error('Batch not found.');
      const batch = bSnap.data() as any;
      let delta = Math.round(Number(payload.qtyDeltaBase) || 0);
      if (row.request_type !== 'STOCK_ADJUSTMENT') delta = -Math.abs(delta || Number(payload.qtyRemoveBase) || batch.qty_base);
      const nextQty = batch.qty_base + delta;
      if (nextQty < 0) throw new Error(`Cannot reduce stock below 0 (Current: ${batch.qty_base}).`);
      const wb = writeBatch(db);
      wb.update(bRef, { qty_base: nextQty, updated_at: now });
      const movId = makeFastId();
      wb.set(doc(db, 'stock_movements', String(movId)), {
        id: movId,
        branch_id: 1,
        medicine_id: batch.medicine_id,
        batch_id: bid,
        movement_type: row.request_type === 'STOCK_ADJUSTMENT' ? 'ADJUSTMENT' : row.request_type,
        qty_delta_base: delta,
        balance_after_base: nextQty,
        unit_cost_base: batch.purchase_price_base,
        ref_type: 'APPROVAL',
        ref_id: `APR-${row.id}`,
        reason: row.reason,
        created_by: user.id,
        created_at: now,
      });
      const aud = buildAuditRecord({
        user,
        module: 'PHARMACY',
        action: row.request_type,
        entityType: 'BATCH',
        entityId: bid,
        summary: `${row.request_type} approved on Batch ${batch.batch_no}: ${batch.qty_base} -> ${nextQty} (${row.reason})`,
        before: { qty_base: batch.qty_base },
        after: { qty_base: nextQty },
      });
      wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
      await commitFast(wb);
      return { batchId: bid, newQty: nextQty };
    }

    if (row.request_type === 'CUSTOMER_RETURN') {
      const invId = Number(payload.invoiceId || row.entity_id);
      const siId = Number(payload.saleItemId);
      const retQty = Math.round(Number(payload.returnQtyBase) || 0);
      const [invSnap, siSnap] = await Promise.all([getDocOfflineSafe(doc(db, 'invoices', String(invId))), getDocOfflineSafe(doc(db, 'sale_items', String(siId)))]);
      if (!invSnap.exists() || !siSnap.exists()) throw new Error('Invoice or item not found.');
      const inv = invSnap.data() as any;
      const item = siSnap.data() as any;
      if (retQty <= 0 || retQty > item.qty_base - (item.returned_qty_base || 0)) throw new Error('Invalid return quantity.');

      const bRef = doc(db, 'batches', String(item.batch_id));
      const bSnap = await getDocOfflineSafe(bRef);
      const batch = bSnap.data() as any;
      const nextBQty = batch.qty_base + retQty;
      const ratio = retQty / item.qty_base;
      const refund = roundMoney(item.line_total * ratio);
      const reduceDue = roundMoney(Math.min(inv.due_amount, refund));
      const cashRef = roundMoney(refund - reduceDue);

      const wb = writeBatch(db);
      wb.update(bRef, { qty_base: nextBQty, updated_at: now });
      wb.update(doc(db, 'sale_items', String(siId)), { returned_qty_base: (item.returned_qty_base || 0) + retQty });
      wb.update(doc(db, 'invoices', String(invId)), {
        net_total: Math.max(0, roundMoney(inv.net_total - refund)),
        paid_amount: Math.max(0, roundMoney(inv.paid_amount - cashRef)),
        due_amount: Math.max(0, roundMoney(inv.due_amount - reduceDue)),
      });
      if (reduceDue > 0 && inv.patient_id) {
        const pRef = doc(db, 'patients', String(inv.patient_id));
        const p = (await getDocOfflineSafe(pRef)).data() as any;
        if (p) wb.update(pRef, { balance_due: Math.max(0, roundMoney(p.balance_due - reduceDue)) });
      }
      if (cashRef > 0) {
        const pId = makeFastId();
        wb.set(doc(db, 'payments', String(pId)), {
          id: pId,
          branch_id: 1,
          invoice_id: invId,
          patient_id: inv.patient_id,
          amount: cashRef,
          method: 'CASH',
          direction: 'REFUND',
          payment_date: today,
          reference_note: `Customer return (${inv.invoice_no})`,
          created_by: user.id,
          created_at: now,
        });
      }
      const movId = makeFastId();
      wb.set(doc(db, 'stock_movements', String(movId)), {
        id: movId,
        branch_id: 1,
        medicine_id: item.medicine_id,
        batch_id: item.batch_id,
        movement_type: 'CUSTOMER_RETURN',
        qty_delta_base: retQty,
        balance_after_base: nextBQty,
        unit_cost_base: item.cost_price_base,
        ref_type: 'INVOICE',
        ref_id: inv.invoice_no,
        reason: row.reason,
        created_by: user.id,
        created_at: now,
      });
      const aud = buildAuditRecord({
        user,
        module: 'PHARMACY',
        action: 'CUSTOMER_RETURN',
        entityType: 'INVOICE',
        entityId: invId,
        summary: `Customer return approved on ${inv.invoice_no} (+${retQty} restored to ${item.batch_no_snapshot})`,
      });
      wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
      await commitFast(wb);
      return { restoredQty: retQty, refund };
    }

    if (row.request_type === 'SALE_CANCEL') {
      const invId = Number(payload.invoiceId || row.entity_id);
      const invRef = doc(db, 'invoices', String(invId));
      const invSnap = await getDocOfflineSafe(invRef);
      if (!invSnap.exists()) throw new Error('Invoice not found.');
      const inv = invSnap.data() as any;
      if (inv.payment_status === 'CANCELLED') throw new Error('Already cancelled.');

      const [allSaleItems, allBatches] = await Promise.all([getAllDocs(db, 'sale_items'), getAllDocs(db, 'batches')]);
      const allItems = allSaleItems.filter((x) => x.invoice_id === invId);
      const batchQty = new Map<number, number>(allBatches.map((b) => [b.id, b.qty_base]));
      const wb = writeBatch(db);

      for (const item of allItems) {
        const restore = item.qty_base - (item.returned_qty_base || 0);
        if (restore <= 0) continue;
        const nextBQty = (batchQty.get(item.batch_id) || 0) + restore;
        batchQty.set(item.batch_id, nextBQty);
        wb.update(doc(db, 'batches', String(item.batch_id)), { qty_base: nextBQty, updated_at: now });
        wb.update(doc(db, 'sale_items', String(item.id)), { returned_qty_base: item.qty_base });
        const movId = makeFastId();
        wb.set(doc(db, 'stock_movements', String(movId)), {
          id: movId,
          branch_id: 1,
          medicine_id: item.medicine_id,
          batch_id: item.batch_id,
          movement_type: 'SALE_CANCEL',
          qty_delta_base: restore,
          balance_after_base: nextBQty,
          unit_cost_base: item.cost_price_base,
          ref_type: 'INVOICE',
          ref_id: inv.invoice_no,
          reason: row.reason,
          created_by: user.id,
          created_at: now,
        });
      }
      if (inv.due_amount > 0 && inv.patient_id) {
        const pRef = doc(db, 'patients', String(inv.patient_id));
        const p = (await getDocOfflineSafe(pRef)).data() as any;
        if (p) wb.update(pRef, { balance_due: Math.max(0, roundMoney(p.balance_due - inv.due_amount)) });
      }
      if (inv.paid_amount > 0) {
        const pId = makeFastId();
        wb.set(doc(db, 'payments', String(pId)), {
          id: pId,
          branch_id: 1,
          invoice_id: invId,
          patient_id: inv.patient_id,
          amount: inv.paid_amount,
          method: 'CASH',
          direction: 'REFUND',
          payment_date: today,
          reference_note: `Cancelled ${inv.invoice_no}`,
          created_by: user.id,
          created_at: now,
        });
      }
      wb.update(invRef, { payment_status: 'CANCELLED', cancelled_at: now, cancelled_by: user.id, due_amount: 0 });
      const aud = buildAuditRecord({
        user,
        module: 'PHARMACY',
        action: 'SALE_CANCEL',
        entityType: 'INVOICE',
        entityId: invId,
        summary: `Cancelled invoice ${inv.invoice_no} — stock restored to original batches (${row.reason})`,
      });
      wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
      await commitFast(wb);
      return { status: 'CANCELLED' };
    }
    return {};
  };

  if (pathname === '/api/pharmacy/approvals' && method === 'POST') {
    const id = makeFastId();
    const now = getPktIsoNow();
    const isOwner = user.role === 'OWNER';
    const row = {
      id,
      branch_id: 1,
      request_type: body.requestType,
      status: isOwner ? 'APPROVED' : 'PENDING',
      entity_type: body.entityType || 'RECORD',
      entity_id: Number(body.entityId),
      summary: String(body.summary || ''),
      reason: String(body.reason || '').trim(),
      payload_json: JSON.stringify(body.payload || {}),
      requested_by: user.id,
      requested_at: now,
      reviewed_by: isOwner ? user.id : null,
      reviewed_at: isOwner ? now : null,
      review_note: isOwner ? 'Auto-approved by Owner' : '',
    };
    if (!row.reason) throw new Error('Mandatory reason is required.');
    if (isOwner) {
      await writeFast(setDoc(doc(db, 'approval_requests', String(id)), row));
      const result = await executeCloudApproval(row);
      return { id, status: 'APPROVED', executed: true, result };
    }
    const wb = writeBatch(db);
    wb.set(doc(db, 'approval_requests', String(id)), row);
    const aud = buildAuditRecord({
      user,
      module: 'PHARMACY',
      action: 'APPROVAL_REQUEST',
      entityType: row.entity_type,
      entityId: row.entity_id,
      summary: `Submitted ${row.request_type} for Owner approval: ${row.summary}`,
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await commitFast(wb);
    return { id, status: 'PENDING', executed: false };
  }

  const decideMatch = pathname.match(/^\/api\/pharmacy\/approvals\/(\d+)\/decide$/);
  if (decideMatch && method === 'POST') {
    assertRole(user, ['OWNER']);
    const id = Number(decideMatch[1]);
    const ref = doc(db, 'approval_requests', String(id));
    const snap = await getDocOfflineSafe(ref);
    if (!snap.exists()) throw new Error('Approval not found.');
    const row = snap.data() as any;
    if (row.status !== 'PENDING') throw new Error(`Already ${row.status}.`);
    const decision = String(body.decision || '').toUpperCase();
    let result = null;
    if (decision === 'APPROVED') result = await executeCloudApproval(row);
    else {
      await addAudit(db, {
        user,
        module: 'PHARMACY',
        action: 'APPROVAL_REJECTED',
        entityType: row.entity_type,
        entityId: row.entity_id,
        summary: `Rejected ${row.request_type} #${id}: ${row.summary}`,
      });
    }
    await writeFast(updateDoc(ref, { status: decision, reviewed_by: user.id, reviewed_at: getPktIsoNow(), review_note: String(body.reviewNote || '') }));
    return { ok: true, status: decision, result };
  }

  // ---- REPORTS, DASHBOARD, CASH CLOSING, CONTROLLED ----
  if (pathname === '/api/pharmacy/reports/dashboard' && method === 'GET') {
    const today = getPktToday();
    const yesterday = getPktDateOffset(-1);
    const monthStart = `${today.slice(0, 7)}-01`;
    const isOwner = user.role === 'OWNER' || user.role === 'PARTNER';
    const [invs, saleItems, purchases, pats, approvals, users, audits, stockData] = await Promise.all([
      getAllDocs(db, 'invoices'),
      getAllDocs(db, 'sale_items'),
      getAllDocs(db, 'purchases'),
      getAllDocs(db, 'patients'),
      getAllDocs(db, 'approval_requests'),
      getAllDocs(db, 'users'),
      getAllDocs(db, 'audit_logs'),
      buildMedicinesResponse(db, user, new URLSearchParams()),
    ]);

    const retail = invs.filter((i) => i.module === 'PHARMACY' && i.sale_type === 'RETAIL' && i.payment_status !== 'CANCELLED');
    const todayInvs = retail.filter((i) => i.sale_date === today);
    const yestInvs = retail.filter((i) => i.sale_date === yesterday);
    const monthInvs = retail.filter((i) => i.sale_date >= monthStart && i.sale_date <= today);
    const todayPur = purchases.filter((p) => p.purchase_date === today);

    const trend = [];
    for (let i = 6; i >= 0; i--) {
      const d = getPktDateOffset(-i);
      const ds = retail.filter((x) => x.sale_date === d);
      const pt: any = { date: d, label: d.slice(5), sales: roundMoney(ds.reduce((s, x) => s + x.net_total, 0)), invoices: ds.length };
      if (isOwner) pt.profit = roundMoney(ds.reduce((s, x) => s + (x.total_profit || 0), 0));
      trend.push(pt);
    }

    const weekStart = getPktDateOffset(-6);
    const weekIds = new Set(retail.filter((i) => i.sale_date >= weekStart && i.sale_date <= today).map((i) => i.id));
    const topMap = new Map<string, any>();
    for (const si of saleItems) {
      if (!weekIds.has(si.invoice_id)) continue;
      const qty = si.qty_base - (si.returned_qty_base || 0);
      if (qty <= 0) continue;
      const k = si.medicine_name_snapshot;
      const c = topMap.get(k) || { medicine_id: si.medicine_id, medicine_name: k, company_name: si.company_name_snapshot, qty_sold_base: 0, revenue: 0 };
      c.qty_sold_base += qty;
      c.revenue = roundMoney(c.revenue + si.line_total);
      topMap.set(k, c);
    }
    const topMedicines = Array.from(topMap.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 6);

    const meds = stockData.medicines;
    const allMedsRaw = await getAllDocs(db, 'medicines');

    const staffSummary = isOwner
      ? users
          .filter((u) => u.is_active !== 0)
          .sort((a, b) => a.id - b.id)
          .map((u) => {
            const uInvs = todayInvs.filter((i) => i.created_by === u.id);
            return {
              id: u.id,
              full_name: u.full_name,
              role: u.role,
              username: u.username,
              sales_count: uInvs.length,
              sales_amount: roundMoney(uInvs.reduce((s, i) => s + i.net_total, 0)),
              purchase_entries_count: todayPur.filter((p) => p.created_by === u.id).length,
              new_medicines_count: allMedsRaw.filter((m) => m.created_by === u.id && String(m.created_at || '').startsWith(today)).length,
              total_activities_today: audits.filter((a) => a.user_id === u.id && String(a.created_at || '').startsWith(today)).length,
            };
          })
      : [];

    const kpis: Record<string, any> = {
      today,
      todaySales: roundMoney(todayInvs.reduce((s, i) => s + i.net_total, 0)),
      yesterdaySales: roundMoney(yestInvs.reduce((s, i) => s + i.net_total, 0)),
      todayInvoices: todayInvs.length,
      todayCashCollected: roundMoney(todayInvs.reduce((s, i) => s + (i.paid_amount || 0), 0)),
      todayUdhaar: roundMoney(todayInvs.reduce((s, i) => s + (i.due_amount || 0), 0)),
      monthlySales: roundMoney(monthInvs.reduce((s, i) => s + i.net_total, 0)),
      monthlyInvoices: monthInvs.length,
      todayPurchase: roundMoney(todayPur.reduce((s, p) => s + p.net_total, 0)),
      todayPurchaseCount: todayPur.length,
      totalUdhaarReceivable: roundMoney(pats.reduce((s, p) => s + (p.balance_due || 0), 0)),
      udhaarCustomersCount: pats.filter((p) => (p.balance_due || 0) > 0).length,
      pendingApprovalsCount: approvals.filter((a) => a.status === 'PENDING').length,
      lowStockCount: stockData.counts.low,
      outOfStockCount: stockData.counts.out,
      nearExpiryCount: stockData.counts.nearExpiry,
      expiredCount: stockData.counts.expired,
      totalActiveMedicines: stockData.counts.all,
    };
    if (isOwner) {
      kpis.todayProfit = roundMoney(todayInvs.reduce((s, i) => s + (i.total_profit || 0), 0));
      kpis.monthlyProfit = roundMoney(monthInvs.reduce((s, i) => s + (i.total_profit || 0), 0));
    }

    return {
      kpis,
      trend,
      topMedicines,
      alerts: {
        lowStock: meds.filter((m) => m.is_low_stock).slice(0, 6).map((m) => ({ id: m.id, name: m.name, usable_qty: m.total_qty_base, base_unit: m.base_unit })),
        outOfStock: meds.filter((m) => m.is_out_of_stock).slice(0, 6).map((m) => ({ id: m.id, name: m.name })),
        nearExpiry: meds.filter((m) => m.has_near_expiry).slice(0, 6).map((m) => ({ id: m.id, name: m.name, next_expiry: m.next_expiry })),
        expired: meds.filter((m) => m.has_expired).slice(0, 6).map((m) => ({ id: m.id, name: m.name, expired_qty: m.expired_qty_base })),
      },
      staffSummary,
    };
  }

  if (pathname === '/api/pharmacy/reports/sales' && method === 'GET') {
    const range = resolveDateRange(qp.get('period') || 'daily', qp.get('from'), qp.get('to'));
    const isOwner = user.role === 'OWNER' || user.role === 'PARTNER';
    const [invs, saleItems, users] = await Promise.all([
      getAllDocs(db, 'invoices'),
      getAllDocs(db, 'sale_items'),
      getAllDocs(db, 'users'),
    ]);
    const userMap = new Map(users.map((u) => [u.id, u]));
    const filtered = invs.filter(
      (i) => i.module === 'PHARMACY' && i.sale_type === 'RETAIL' && i.payment_status !== 'CANCELLED' && i.sale_date >= range.from && i.sale_date <= range.to
    );
    const invIds = new Set(filtered.map((i) => i.id));

    const medMap = new Map<string, any>();
    for (const si of saleItems) {
      if (!invIds.has(si.invoice_id)) continue;
      const qty = si.qty_base - (si.returned_qty_base || 0);
      if (qty <= 0) continue;
      const ratio = qty / si.qty_base;
      const k = `${si.medicine_id}|${si.medicine_name_snapshot}`;
      const c = medMap.get(k) || { medicine_id: si.medicine_id, medicine_name: si.medicine_name_snapshot, company_name: si.company_name_snapshot, qty_sold_base: 0, total_sales: 0, total_cost: 0, total_profit: 0 };
      c.qty_sold_base += qty;
      c.total_sales = roundMoney(c.total_sales + si.line_total * ratio);
      c.total_cost = roundMoney(c.total_cost + si.line_cost * ratio);
      c.total_profit = roundMoney(c.total_profit + si.line_profit * ratio);
      medMap.set(k, c);
    }

    const staffMap = new Map<number, any>();
    for (const inv of filtered) {
      const u = userMap.get(inv.created_by);
      const c = staffMap.get(inv.created_by) || { staff_id: inv.created_by, staff_name: u?.full_name || '', role: u?.role || '', invoice_count: 0, net_sales: 0, collected: 0, udhaar: 0 };
      c.invoice_count++;
      c.net_sales = roundMoney(c.net_sales + inv.net_total);
      c.collected = roundMoney(c.collected + (inv.paid_amount || 0));
      c.udhaar = roundMoney(c.udhaar + (inv.due_amount || 0));
      staffMap.set(inv.created_by, c);
    }

    const netSales = roundMoney(filtered.reduce((s, i) => s + i.net_total, 0));
    const totalCost = roundMoney(filtered.reduce((s, i) => s + (i.total_cost || 0), 0));
    const totalProfit = roundMoney(filtered.reduce((s, i) => s + (i.total_profit || 0), 0));

    const summary: Record<string, any> = {
      totalInvoices: filtered.length,
      grossSales: roundMoney(filtered.reduce((s, i) => s + i.subtotal, 0)),
      totalDiscounts: roundMoney(filtered.reduce((s, i) => s + (i.discount_amount || 0), 0)),
      netSales,
      totalCollected: roundMoney(filtered.reduce((s, i) => s + (i.paid_amount || 0), 0)),
      totalUdhaar: roundMoney(filtered.reduce((s, i) => s + (i.due_amount || 0), 0)),
    };
    if (isOwner) {
      summary.totalCost = totalCost;
      summary.totalProfit = totalProfit;
      summary.marginPct = netSales > 0 ? roundMoney((totalProfit / netSales) * 100) : 0;
    }

    return {
      range,
      summary,
      medicineWise: Array.from(medMap.values())
        .sort((a, b) => b.total_sales - a.total_sales)
        .map((m) => (isOwner ? m : { medicine_id: m.medicine_id, medicine_name: m.medicine_name, company_name: m.company_name, qty_sold_base: m.qty_sold_base, total_sales: m.total_sales })),
      staffWise: Array.from(staffMap.values()).sort((a, b) => b.net_sales - a.net_sales),
      dailyBreakdown: [],
    };
  }

  if (pathname === '/api/pharmacy/reports/controlled' && method === 'GET') {
    const [invs, sis, meds, users] = await Promise.all([
      getAllDocs(db, 'invoices'),
      getAllDocs(db, 'sale_items'),
      getAllDocs(db, 'medicines'),
      getAllDocs(db, 'users'),
    ]);
    const ctrlIds = new Set(meds.filter((m) => m.is_controlled).map((m) => m.id));
    const invMap = new Map(invs.map((i) => [i.id, i]));
    const userMap = new Map(users.map((u) => [u.id, u.full_name]));
    const records = sis
      .filter((s) => {
        const inv = invMap.get(s.invoice_id);
        return Boolean(inv && ctrlIds.has(s.medicine_id) && inv.payment_status !== 'CANCELLED');
      })
      .map((s) => {
        const inv = invMap.get(s.invoice_id)!;
        return {
          sale_date: inv.sale_date || '',
          invoice_no: inv.invoice_no || '',
          customer_name: inv.customer_name || 'Walk-in Customer',
          customer_phone: inv.customer_phone || '',
          medicine_name: s.medicine_name_snapshot || '',
          batch_no: s.batch_no_snapshot || '',
          qty_input: s.qty_input || 0,
          sell_unit: s.sell_unit || 'BASE',
          staff_name: userMap.get(inv.created_by) || '',
        };
      });
    return { records };
  }

  if (pathname === '/api/pharmacy/reports/cash-closing' && method === 'GET') {
    const targetDate = qp.get('date') || getPktToday();
    const [invs, pays, closings, users] = await Promise.all([
      getAllDocs(db, 'invoices'),
      getAllDocs(db, 'payments'),
      getAllDocs(db, 'daily_closings'),
      getAllDocs(db, 'users'),
    ]);
    const userMap = new Map(users.map((u) => [u.id, u.full_name]));
    const myInvs = invs.filter(
      (i) => i.created_by === user.id && i.sale_date === targetDate && i.sale_type === 'RETAIL' && i.payment_status !== 'CANCELLED'
    );
    const cashSales = roundMoney(myInvs.filter((i) => i.payment_method === 'CASH').reduce((s, i) => s + (i.paid_amount || 0), 0));
    const dueCollections = roundMoney(
      pays.filter((p) => p.created_by === user.id && p.payment_date === targetDate && !p.invoice_id && p.direction === 'IN' && p.method === 'CASH').reduce((s, p) => s + p.amount, 0)
    );
    const refundsTotal = roundMoney(
      pays.filter((p) => p.created_by === user.id && p.payment_date === targetDate && p.direction === 'REFUND' && p.method === 'CASH').reduce((s, p) => s + p.amount, 0)
    );
    const expectedCash = roundMoney(cashSales + dueCollections - refundsTotal);

    return {
      date: targetDate,
      staffId: user.id,
      preview: {
        totalSales: roundMoney(myInvs.reduce((s, i) => s + i.net_total, 0)),
        cashSales,
        udhaarSales: roundMoney(myInvs.reduce((s, i) => s + (i.due_amount || 0), 0)),
        dueCollections,
        refundsTotal,
        expectedCash,
      },
      history: closings
        .filter((c) => user.role === 'OWNER' || c.staff_id === user.id)
        .sort((a, b) => b.id - a.id)
        .map((c) => ({ ...c, staff_name: userMap.get(c.staff_id) || '', verified_by_name: c.verified_by ? userMap.get(c.verified_by) : null })),
    };
  }

  if (pathname === '/api/pharmacy/reports/cash-closing' && method === 'POST') {
    const previewRes = await firebaseApiRequest(`/api/pharmacy/reports/cash-closing?date=${body.closingDate || getPktToday()}`, { method: 'GET' }, token);
    const p = previewRes.preview;
    const counted = roundMoney(Number(body.countedCash));
    const variance = roundMoney(counted - p.expectedCash);
    const id = makeFastId();
    const now = getPktIsoNow();
    const isOwner = user.role === 'OWNER';
    const wb = writeBatch(db);
    wb.set(doc(db, 'daily_closings', String(id)), {
      id,
      branch_id: 1,
      closing_date: body.closingDate || getPktToday(),
      shift_name: body.shiftName || 'Full Day',
      staff_id: user.id,
      total_sales: p.totalSales,
      cash_sales: p.cashSales,
      udhaar_sales: p.udhaarSales,
      due_collections: p.dueCollections,
      refunds_total: p.refundsTotal,
      expected_cash: p.expectedCash,
      counted_cash: counted,
      variance,
      notes: String(body.notes || ''),
      verified_by: isOwner ? user.id : null,
      verified_at: isOwner ? now : null,
      created_at: now,
    });
    const aud = buildAuditRecord({
      user,
      module: 'PHARMACY',
      action: 'CASH_CLOSING',
      entityType: 'DAILY_CLOSING',
      entityId: id,
      summary: `Cash closing submitted: Expected Rs. ${p.expectedCash}, Counted Rs. ${counted}, Variance Rs. ${variance}`,
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await commitFast(wb);
    return { id, expectedCash: p.expectedCash, countedCash: counted, variance };
  }

  const verifyClosingMatch = pathname.match(/^\/api\/pharmacy\/reports\/cash-closing\/(\d+)\/verify$/);
  if (verifyClosingMatch && method === 'PATCH') {
    assertRole(user, ['OWNER']);
    await writeFast(updateDoc(doc(db, 'daily_closings', verifyClosingMatch[1]), { verified_by: user.id, verified_at: getPktIsoNow() }));
    return { ok: true };
  }

  throw new Error(`Unsupported Cloud ERP route: ${method} ${pathname}`);
}

// ============================================================
// Browser Downloads Handler for Cloud Firebase Mode (Excel / PDF / Invoices / Backup)
// ============================================================
export async function firebaseTriggerDownload(rawUrl: string, token: string): Promise<void> {
  const db = getFirestoreDb();
  await ensureSeeded(db);
  const user = await getCurrentUser(db, token);
  const parsed = new URL(rawUrl, 'http://localhost');
  const pathname = parsed.pathname;
  const qp = parsed.searchParams;
  const clinic = await getClinicSettings(db);
  // Lazy-load heavy xlsx & jsPDF libraries ONLY when user actually clicks Download/Export!
  const {
    downloadJsonBackup,
    downloadOpeningStockTemplate,
    exportRowsToExcel,
    generateInvoicePdf,
    generateTableReportPdf,
  } = await import('./browserExports');

  if (pathname === '/api/pharmacy/medicines/template.xlsx') {
    downloadOpeningStockTemplate();
    return;
  }

  if (pathname === '/api/core/backup/json' || pathname === '/api/core/backup/sqlite') {
    assertRole(user, ['OWNER']);
    const cols = ['companies', 'suppliers', 'patients', 'clinic_records', 'clinic_expenses', 'medicines', 'batches', 'purchases', 'invoices', 'sale_items', 'payments', 'stock_movements', 'approval_requests', 'daily_closings', 'audit_logs'];
    const tables: Record<string, any[]> = {};
    for (const c of cols) tables[c] = await getAllDocs(db, c);
    await addAudit(db, { user, module: 'CORE', action: 'BACKUP_DOWNLOAD', entityType: 'DATABASE', summary: 'Downloaded full Cloud Firestore ERP JSON backup (Phase 1 + Phase 2)' });
    downloadJsonBackup({ exportedAt: getPktIsoNow(), exportedBy: user.fullName, erpVersion: '2.0.0-cloud', tables }, getPktToday());
    return;
  }

  const invPdfMatch = pathname.match(/^\/api\/pharmacy\/sales\/(\d+)\/pdf$/);
  if (invPdfMatch) {
    const format = qp.get('format') === 'a4' ? 'a4' : 'thermal';
    const detail = await firebaseApiRequest(`/api/pharmacy/sales/${invPdfMatch[1]}`, { method: 'GET' }, token);
    generateInvoicePdf(detail.invoice, detail.items, clinic, format);
    return;
  }

  if (pathname === '/api/pharmacy/reports/export/excel') {
    const type = (qp.get('type') || 'sales').toLowerCase();
    if (type === 'stock') {
      const data = await buildMedicinesResponse(db, user, new URLSearchParams());
      const isOwner = user.role === 'OWNER';
      const headers = ['Medicine (A-Z)', 'Generic', 'Company', 'Rack', 'Qty (Base)', 'Readable Stock', 'Sale Price', ...(isOwner ? ['Buy Price'] : []), 'Next Expiry', 'Status'];
      const rows = data.medicines.map((m: any) => [
        m.name, m.generic_name, m.company_name, m.rack_no, m.total_qty_base, m.qty_human, m.sale_price_base,
        ...(isOwner ? [m.purchase_price_base] : []), m.next_expiry || 'N/A', m.is_out_of_stock ? 'OUT' : m.is_low_stock ? 'LOW' : 'OK',
      ]);
      exportRowsToExcel('Available Stock A-Z', `manzar-stock-${getPktToday()}.xlsx`, headers, rows);
      return;
    }
    if (type === 'today-sold') {
      const data = await buildTodaySoldResponse(db, qp);
      const headers = ['Medicine Name', 'Company', 'Qty Sold (Base)', 'Readable Qty', 'Avg Sale Price', 'Total Amount (Rs.)'];
      const rows = data.medicines.map((m: any) => [m.medicine_name, m.company_name, m.qty_sold_base, m.qty_display, m.sale_price_base, m.total_amount]);
      rows.push(['TOTAL', '', data.summary.totalQtySoldBase, '', '', data.summary.totalDailySalesAmount]);
      exportRowsToExcel("Today's Sold", `manzar-sold-${data.date}.xlsx`, headers, rows);
      return;
    }
    const rep = await firebaseApiRequest(`/api/pharmacy/reports/sales?${qp.toString()}`, { method: 'GET' }, token);
    const headers = ['Medicine', 'Company', 'Qty Sold (Base)', 'Total Sales (Rs.)', ...(user.role === 'OWNER' ? ['Total Profit (Rs.)'] : [])];
    const rows = rep.medicineWise.map((m: any) => [m.medicine_name, m.company_name, m.qty_sold_base, m.total_sales, ...(user.role === 'OWNER' ? [m.total_profit] : [])]);
    exportRowsToExcel('Sales Report', `manzar-sales-${rep.range.from}-to-${rep.range.to}.xlsx`, headers, rows);
    return;
  }

  if (pathname === '/api/pharmacy/reports/export/pdf') {
    const type = (qp.get('type') || 'sales').toLowerCase();
    if (type === 'today-sold') {
      const data = await buildTodaySoldResponse(db, qp);
      generateTableReportPdf(
        `TODAY'S SOLD MEDICINES — ${data.date}`,
        `Generated by ${user.fullName} at ${getPktIsoNow()}`,
        clinic,
        ['Medicine', 'Company', 'Qty Sold', 'Avg Rate', 'Total (Rs.)'],
        data.medicines.map((m: any) => [m.medicine_name, m.company_name, `${m.qty_sold_base} ${m.base_unit}`, `Rs.${m.sale_price_base}`, `Rs.${m.total_amount}`]),
        `Total Qty: ${data.summary.totalQtySoldBase} | Total Daily Sales: Rs. ${data.summary.totalDailySalesAmount}`,
        `manzar-today-sold-${data.date}.pdf`
      );
      return;
    }
    if (type === 'stock') {
      const data = await buildMedicinesResponse(db, user, new URLSearchParams());
      generateTableReportPdf(
        `AVAILABLE MEDICINE STOCK (A-Z) — ${getPktToday()}`,
        `Generated by ${user.fullName}`,
        clinic,
        ['Medicine (A-Z)', 'Company', 'Available', 'Next Expiry', 'Status'],
        data.medicines.map((m: any) => [m.name, m.company_name, m.qty_human, m.next_expiry || '-', m.is_out_of_stock ? 'OUT' : m.is_low_stock ? 'LOW' : 'OK']),
        `Total Active Medicines: ${data.counts.all} | Low: ${data.counts.low} | Out: ${data.counts.out}`,
        `manzar-stock-${getPktToday()}.pdf`
      );
      return;
    }
    const rep = await firebaseApiRequest(`/api/pharmacy/reports/sales?${qp.toString()}`, { method: 'GET' }, token);
    generateTableReportPdf(
      `PHARMACY SALES REPORT — ${rep.range.label}`,
      `Generated by ${user.fullName} | Invoices: ${rep.summary.totalInvoices}`,
      clinic,
      ['Medicine', 'Company', 'Qty (Base)', 'Net Sales', ...(user.role === 'OWNER' ? ['Profit'] : [])],
      rep.medicineWise.map((m: any) => [m.medicine_name, m.company_name, m.qty_sold_base, `Rs.${m.total_sales}`, ...(user.role === 'OWNER' ? [`Rs.${m.total_profit}`] : [])]),
      `Net Sales: Rs. ${rep.summary.netSales}${user.role === 'OWNER' ? ` | Net Profit: Rs. ${rep.summary.totalProfit}` : ''}`,
      `manzar-sales-report-${getPktToday()}.pdf`
    );
  }
}
