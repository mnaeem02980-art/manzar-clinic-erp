import { firebaseApiRequest, firebaseTriggerDownload } from './firebaseEngine';

export type UserRole = 'OWNER' | 'PARTNER' | 'PHARMACIST' | 'PURCHASE_STAFF' | 'RECEPTION_CLINIC';

export type ClinicDepartment =
  | 'OPD'
  | 'LAB'
  | 'ULTRASOUND'
  | 'OPERATION'
  | 'SVD'
  | 'NEBULIZATION';

export type ExpenseDepartment =
  | 'PHARMACY'
  | ClinicDepartment
  | 'GENERAL_CLINIC';

export const ALL_MODULE_PERMISSIONS: Array<{ code: string; label: string; group: string }> = [
  { code: 'DASHBOARD', label: 'Main Owner Dashboard', group: 'Overview' },
  { code: 'PATIENTS', label: 'Patient History Timeline', group: 'Overview' },
  { code: 'OPD', label: 'OPD Management', group: 'Clinic & Maternity' },
  { code: 'LAB', label: 'Laboratory Management', group: 'Clinic & Maternity' },
  { code: 'ULTRASOUND', label: 'Ultrasound Management', group: 'Clinic & Maternity' },
  { code: 'OPERATION', label: 'Operation / Surgery', group: 'Clinic & Maternity' },
  { code: 'SVD', label: 'Normal Delivery (SVD)', group: 'Clinic & Maternity' },
  { code: 'NEBULIZATION', label: 'Nebulization', group: 'Clinic & Maternity' },
  { code: 'POS', label: 'Pharmacy POS Sale', group: 'Pharmacy' },
  { code: 'TODAY_SOLD', label: "Today's Sold Medicines", group: 'Pharmacy' },
  { code: 'STOCK', label: 'Available Medicine Stock', group: 'Pharmacy' },
  { code: 'PURCHASES', label: 'Purchases & Suppliers', group: 'Pharmacy' },
  { code: 'UDHAAR', label: 'Credit / Udhaar Khata', group: 'Finance' },
  { code: 'EXPENSES', label: 'Expenses & Partner Profit', group: 'Finance' },
  { code: 'REPORTS', label: 'Pharmacy Reports & Cash', group: 'Finance' },
];

export const ROLE_DEFAULT_MODULES: Record<UserRole, string[]> = {
  OWNER: ALL_MODULE_PERMISSIONS.map((m) => m.code).concat(['OWNER']),
  PARTNER: [
    'DASHBOARD',
    'PATIENTS',
    'OPD',
    'LAB',
    'ULTRASOUND',
    'OPERATION',
    'SVD',
    'NEBULIZATION',
    'POS',
    'TODAY_SOLD',
    'STOCK',
    'PURCHASES',
    'UDHAAR',
    'EXPENSES',
    'REPORTS',
  ],
  RECEPTION_CLINIC: ['DASHBOARD', 'PATIENTS', 'OPD', 'LAB', 'ULTRASOUND', 'OPERATION', 'SVD', 'NEBULIZATION', 'UDHAAR'],
  PHARMACIST: ['DASHBOARD', 'PATIENTS', 'POS', 'TODAY_SOLD', 'STOCK', 'REPORTS'],
  PURCHASE_STAFF: ['DASHBOARD', 'STOCK', 'PURCHASES', 'POS', 'TODAY_SOLD', 'REPORTS'],
};

export interface AuthUser {
  id: number;
  branchId: number;
  username: string;
  fullName: string;
  role: UserRole;
  preferredTheme: string;
  maxDiscountPct: number;
  allowedModules?: string[];
  canViewCnic?: boolean;
}

export function hasModuleAccess(user: AuthUser | null, moduleCode: string): boolean {
  if (!user) return false;
  if (user.role === 'OWNER') return true;
  if (moduleCode === 'OWNER') return false;
  if (Array.isArray(user.allowedModules) && user.allowedModules.length > 0) {
    return user.allowedModules.includes(moduleCode);
  }
  return (ROLE_DEFAULT_MODULES[user.role] || []).includes(moduleCode);
}

export function canUserViewCnic(user: AuthUser | null): boolean {
  if (!user) return false;
  if (user.role === 'OWNER' || user.role === 'PARTNER') return true;
  return Boolean(user.canViewCnic);
}

export function maskCnicDisplay(cnic: string | undefined | null, allowFull: boolean): string {
  const clean = String(cnic || '').trim();
  if (!clean) return '—';
  if (allowFull) return clean;
  if (clean.length <= 4) return '****';
  return `*****-*******-${clean.slice(-1)}`;
}

export interface ClinicInfo {
  name: string;
  subtitle: string;
  address: string;
  phone: string;
  pharmacyLicenseNo: string;
  nearExpiryDays: number;
  autoLogoutMinutes: number;
  receiptFooter: string;
  partnerName?: string;
  ownerSharePct?: number;
  partnerSharePct?: number;
}

export interface ModuleItem {
  code: string;
  name: string;
  phase: number;
  description: string;
  is_enabled: number;
}

const TOKEN_KEY = 'manzar_erp_token';

export function isFirebaseCloudMode(): boolean {
  if (import.meta.env.VITE_DEPLOY_MODE === 'sqlite') return false;
  if (import.meta.env.VITE_DEPLOY_MODE === 'firebase') return true;
  if (typeof window !== 'undefined') {
    const h = window.location.hostname;
    if (h && h !== 'localhost' && h !== '127.0.0.1') return true;
  }
  return false;
}

export function getToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setToken(token: string): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore
  }
}

const localGetCache = new Map<string, { ts: number; data: any }>();

export async function apiRequest<T = any>(
  url: string,
  options: { method?: string; body?: unknown; isFormData?: boolean } = {}
): Promise<T> {
  const token = getToken();
  const method = (options.method || 'GET').toUpperCase();

  if (isFirebaseCloudMode()) {
    return (await firebaseApiRequest(url, options, token)) as T;
  }

  // Invalidate local GET cache on any write so data stays 100% consistent
  if (method !== 'GET') {
    localGetCache.clear();
  } else {
    const hit = localGetCache.get(`${token}:${url}`);
    if (hit && Date.now() - hit.ts < 8000) {
      return hit.data as T;
    }
  }

  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (!options.isFormData && options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    method,
    headers,
    body: options.isFormData
      ? (options.body as FormData)
      : options.body !== undefined
      ? JSON.stringify(options.body)
      : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const msg = typeof data === 'object' && data?.error ? data.error : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  if (method === 'GET') {
    localGetCache.set(`${token}:${url}`, { ts: Date.now(), data });
  }
  return data as T;
}

export function buildAuthDownloadUrl(path: string): string {
  const token = getToken();
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}token=${encodeURIComponent(token)}`;
}

// Unified Download Handler: uses browser jsPDF/XLSX in Firebase Cloud Mode, or Express streams on Localhost!
export async function triggerDownload(path: string): Promise<void> {
  if (isFirebaseCloudMode()) {
    await firebaseTriggerDownload(path, getToken());
    return;
  }
  window.open(buildAuthDownloadUrl(path), '_blank', 'noopener,noreferrer');
}

export function fmtRs(val: number | undefined | null): string {
  const num = Number(val || 0);
  return `Rs. ${num.toLocaleString('en-PK', { maximumFractionDigits: 2 })}`;
}
