import React, { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  ShoppingCart,
  Receipt,
  Package,
  Truck,
  BarChart3,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  Activity,
  History,
  Stethoscope,
  FlaskConical,
  ScanLine,
  Scissors,
  Baby,
  Wind,
  Wallet,
  Handshake,
  KeyRound,
  CheckCircle2,
  RefreshCw,
  Wifi,
  WifiOff,
  Download,
} from 'lucide-react';
import {
  apiRequest,
  getToken,
  setToken,
  isFirebaseCloudMode,
  hasModuleAccess,
  type AuthUser,
  type ClinicInfo,
  type ModuleItem,
} from './lib/api';
import {
  subscribeCloudSync,
  subscribeCloudDataChange,
  subscribeOfflineDataProgress,
  prewarmOfflineOnBoot,
} from './lib/firebaseEngine';
import {
  APP_BUILD_VERSION,
  forceAppUpdateNow,
  isNetworkReachable,
  isUserEditingForm,
  startLiveVersionWatcher,
  subscribeNetworkReachability,
  subscribeOfflineReady,
} from './lib/liveUpdater';

const CACHED_SESSION_KEY = 'manzar_erp_cached_session_v1';

function readCachedSession(): { user: AuthUser; modules: ModuleItem[]; clinic: ClinicInfo } | null {
  try {
    const raw = localStorage.getItem(CACHED_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.user?.id && parsed?.clinic) return parsed;
  } catch {
    // ignore
  }
  return null;
}

function saveCachedSession(data: { user: AuthUser; modules: ModuleItem[]; clinic: ClinicInfo } | null) {
  try {
    if (data) localStorage.setItem(CACHED_SESSION_KEY, JSON.stringify(data));
    else localStorage.removeItem(CACHED_SESSION_KEY);
  } catch {
    // ignore
  }
}
import { applyThemeDom, getSavedTheme } from './themes';
import { DisplayModeButton } from './components/DisplayModeButton';
import { PrintProvider } from './lib/printContext';
import { LoginView } from './components/LoginView';
import { DashboardView } from './components/DashboardView';
import { PosView } from './components/PosView';
import { TodaySoldView } from './components/TodaySoldView';
import { StockView } from './components/StockView';
import { PurchasesView } from './components/PurchasesView';
import { ReportsView } from './components/ReportsView';
import { OwnerControlView } from './components/OwnerControlView';
import { PrintStudioModal } from './components/PrintStudioModal';
import { PatientHistoryView } from './components/PatientHistoryView';
import { ClinicDepartmentView } from './components/ClinicDepartmentView';
import { UdhaarView } from './components/UdhaarView';
import { ExpensesProfitView } from './components/ExpensesProfitView';

class ModuleErrorBoundary extends React.Component<
  { activeKey: string; children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { activeKey: string; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Module failed to load.' };
  }
  componentDidUpdate(prevProps: { activeKey: string }) {
    if (prevProps.activeKey !== this.props.activeKey && this.state.hasError) {
      this.setState({ hasError: false, message: '' });
    }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="surface rounded-2xl p-6 text-center space-y-3">
          <div className="text-sm font-extrabold text-red-600">Module load karne mein masla aaya</div>
          <div className="text-xs text-secondary-c">{this.state.message}</div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-accent px-4 py-2 rounded-xl text-xs font-bold"
          >
            Refresh App
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const [theme, setTheme] = useState<string>(() => getSavedTheme());
  const [user, setUser] = useState<AuthUser | null>(null);
  const [modules, setModules] = useState<ModuleItem[]>([]);
  const [clinic, setClinic] = useState<ClinicInfo | null>(null);
  const [booting, setBooting] = useState(true);
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [stockFilter, setStockFilter] = useState<string>('ALL');
  const [selectedPatientId, setSelectedPatientId] = useState<number | null>(null);
  const [autoOpenAddMed, setAutoOpenAddMed] = useState(false);
  const [autoOpenNewStaff, setAutoOpenNewStaff] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showChangePass, setShowChangePass] = useState(false);
  const [passForm, setPassForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [passError, setPassError] = useState('');
  const [passSuccess, setPassSuccess] = useState('');
  const [passSaving, setPassSaving] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() => isNetworkReachable());
  const [offlineReady, setOfflineReady] = useState(false);
  const [offlineCols, setOfflineCols] = useState({ cachedCols: 0, totalCols: 21, ready: false });
  const [reconnectedToast, setReconnectedToast] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [pendingSync, setPendingSync] = useState(0);
  const [updateAvailable, setUpdateAvailable] = useState<string | null>(null);
  const [liveSyncRev, setLiveSyncRev] = useState(0);
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const wasOfflineRef = useRef<boolean>(!isNetworkReachable());
  const themeSaveTimer = useRef<number | null>(null);
  const mainScrollRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const unsubVer = startLiveVersionWatcher((nextVer) => setUpdateAvailable(nextVer));
    const unsubSw = subscribeOfflineReady(setOfflineReady);
    if (isFirebaseCloudMode()) {
      prewarmOfflineOnBoot();
    }
    const unsubProg = isFirebaseCloudMode() ? subscribeOfflineDataProgress(setOfflineCols) : () => {};
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => {
      unsubVer();
      unsubSw();
      unsubProg();
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, []);

  useEffect(() => {
    if (!isFirebaseCloudMode()) return;
    const unsubPending = subscribeCloudSync(setPendingSync);
    const unsubData = subscribeCloudDataChange((colName) => {
      if (colName === 'settings') {
        apiRequest<{ clinic: ClinicInfo }>('/api/auth/me')
          .then((res) => {
            if (res?.clinic) setClinic(res.clinic);
          })
          .catch(() => {});
      }
      // Refresh active screen smoothly when remote Laptop/Mobile data updates (never interrupt typing or POS cart!)
      if (activeTabRef.current !== 'pos' && !isUserEditingForm()) {
        setLiveSyncRev((r) => r + 1);
      }
    });
    return () => {
      unsubPending();
      unsubData();
    };
  }, []);

  useEffect(() => {
    mainScrollRef.current?.scrollTo({ top: 0 });
  }, [activeTab]);

  useEffect(() => {
    let reconnectTimer: number | null = null;
    const unsubNet = subscribeNetworkReachability((online) => {
      if (online) {
        setIsOnline(true);
        if (wasOfflineRef.current) {
          wasOfflineRef.current = false;
          setReconnectedToast(true);
          reconnectTimer = window.setTimeout(() => setReconnectedToast(false), 6000);
        }
      } else {
        wasOfflineRef.current = true;
        setIsOnline(false);
        setReconnectedToast(false);
      }
    });
    return () => {
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      unsubNet();
    };
  }, []);

  useEffect(() => {
    applyThemeDom(theme);
  }, [theme]);

  // Restore active session on refresh (INSTANT offline-first hydration + live cloud verification!)
  useEffect(() => {
    const token = getToken();
    if (!token) {
      saveCachedSession(null);
      setBooting(false);
      return;
    }
    const cached = readCachedSession();
    if (cached) {
      setUser(cached.user);
      setModules(cached.modules || []);
      setClinic(cached.clinic);
      if (cached.user.preferredTheme) {
        setTheme(cached.user.preferredTheme);
        applyThemeDom(cached.user.preferredTheme);
      }
      setBooting(false);
    }
    apiRequest<{ user: AuthUser; modules: ModuleItem[]; clinic: ClinicInfo }>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        setModules(res.modules);
        setClinic(res.clinic);
        saveCachedSession(res);
        if (res.user.preferredTheme) {
          setTheme(res.user.preferredTheme);
          applyThemeDom(res.user.preferredTheme);
        }
      })
      .catch((err) => {
        // When offline or dead Wi-Fi, keep the cached logged-in session intact so the clinic never stops!
        if (!isNetworkReachable() && cached) return;
        const msg = String(err?.message || '');
        if (/Authentication required|Invalid session|inactive|deactivated/i.test(msg) || !cached) {
          setToken('');
          saveCachedSession(null);
          setUser(null);
        }
      })
      .finally(() => setBooting(false));
  }, []);

  // Inactivity Auto-Logout (Throttled to max once per 15s)
  useEffect(() => {
    if (!user) return;
    const mins = clinic?.autoLogoutMinutes || 30;
    let timer = window.setTimeout(() => handleLogout(), mins * 60 * 1000);
    let lastReset = Date.now();
    const reset = () => {
      const now = Date.now();
      if (now - lastReset < 15000) return;
      lastReset = now;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => handleLogout(), mins * 60 * 1000);
    };
    window.addEventListener('mousemove', reset, { passive: true });
    window.addEventListener('keydown', reset, { passive: true });
    window.addEventListener('click', reset, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('mousemove', reset);
      window.removeEventListener('keydown', reset);
      window.removeEventListener('click', reset);
    };
  }, [user, clinic]);

  const handleThemeChange = (newTheme: string) => {
    document.documentElement.classList.add('theme-switching');
    window.setTimeout(() => document.documentElement.classList.remove('theme-switching'), 240);
    setTheme(newTheme);
    applyThemeDom(newTheme);
    if (themeSaveTimer.current) window.clearTimeout(themeSaveTimer.current);
    if (user) {
      themeSaveTimer.current = window.setTimeout(() => {
        apiRequest('/api/auth/theme', { method: 'PATCH', body: { theme: newTheme } }).catch(() => {});
      }, 600);
    }
  };

  const handleLogout = () => {
    setToken('');
    saveCachedSession(null);
    setUser(null);
    setActiveTab('dashboard');
  };

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      setInstallPrompt(null);
    } catch {
      // ignore
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassError('');
    setPassSuccess('');
    if (passForm.newPassword.length < 6) {
      setPassError('New password kam az kam 6 characters ka hona chahiye.');
      return;
    }
    if (passForm.newPassword !== passForm.confirmPassword) {
      setPassError('New Password aur Confirm Password match nahi kar rahe.');
      return;
    }
    setPassSaving(true);
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: {
          currentPassword: passForm.currentPassword,
          newPassword: passForm.newPassword,
        },
      });
      setPassSuccess('Password kamyabi se tabdeel ho gaya! Agli dafa naye password se login karein.');
      setPassForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err: any) {
      setPassError(err.message || 'Password change failed.');
    } finally {
      setPassSaving(false);
    }
  };

  const handleNavigate = (tab: string, filter?: string) => {
    if (tab === 'stock') {
      if (filter === 'OPEN_ADD') {
        setStockFilter('ALL');
        setAutoOpenAddMed(true);
      } else {
        setStockFilter(filter || 'ALL');
      }
    }
    if (tab === 'owner' && filter === 'OPEN_NEW_STAFF') {
      setAutoOpenNewStaff(true);
    }
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const handleOpenPatientHistory = (patientId: number) => {
    setSelectedPatientId(patientId);
    setActiveTab('patients');
    setMobileMenuOpen(false);
  };

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center text-secondary-c text-sm">
        Loading Manzar Clinic ERP...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        theme={theme}
        onThemeChange={handleThemeChange}
        onLoginSuccess={(data) => {
          setUser(data.user);
          setModules(data.modules);
          setClinic(data.clinic);
          saveCachedSession(data);
          if (data.user.preferredTheme) {
            setTheme(data.user.preferredTheme);
            applyThemeDom(data.user.preferredTheme);
          }
        }}
      />
    );
  }

  const allNavItems = [
    { id: 'dashboard', mod: 'DASHBOARD', label: 'Owner Dashboard', icon: LayoutDashboard, section: 'OVERVIEW' },
    { id: 'patients', mod: 'PATIENTS', label: 'Patient History (A–Z)', icon: History, section: 'OVERVIEW' },

    { id: 'opd', mod: 'OPD', label: 'OPD Management', icon: Stethoscope, section: 'CLINIC & MATERNITY' },
    { id: 'lab', mod: 'LAB', label: 'Laboratory Tests', icon: FlaskConical, section: 'CLINIC & MATERNITY' },
    { id: 'ultrasound', mod: 'ULTRASOUND', label: 'Ultrasound Scans', icon: ScanLine, section: 'CLINIC & MATERNITY' },
    { id: 'operation', mod: 'OPERATION', label: 'Operation / Surgery', icon: Scissors, section: 'CLINIC & MATERNITY' },
    { id: 'svd', mod: 'SVD', label: 'Normal Delivery (SVD)', icon: Baby, section: 'CLINIC & MATERNITY' },
    { id: 'nebulization', mod: 'NEBULIZATION', label: 'Nebulization', icon: Wind, section: 'CLINIC & MATERNITY' },

    { id: 'pos', mod: 'POS', label: 'Pharmacy POS Sale', icon: ShoppingCart, section: 'PHARMACY MODULE' },
    { id: 'today-sold', mod: 'TODAY_SOLD', label: "Today's Sold Medicines", icon: Receipt, section: 'PHARMACY MODULE' },
    { id: 'stock', mod: 'STOCK', label: 'Available Medicine Stock', icon: Package, section: 'PHARMACY MODULE' },
    { id: 'purchases', mod: 'PURCHASES', label: 'Purchases & Suppliers', icon: Truck, section: 'PHARMACY MODULE' },

    { id: 'udhaar', mod: 'UDHAAR', label: 'Credit / Udhaar Khata', icon: Wallet, section: 'FINANCE & CONTROL' },
    { id: 'expenses', mod: 'EXPENSES', label: 'Expenses & Partner Profit', icon: Handshake, section: 'FINANCE & CONTROL' },
    { id: 'reports', mod: 'REPORTS', label: 'Reports & Cash Closing', icon: BarChart3, section: 'FINANCE & CONTROL' },
    { id: 'owner', mod: 'OWNER', label: 'Staff Logins & Owner Audit', icon: ShieldCheck, section: 'FINANCE & CONTROL' },
  ];

  const navItems = allNavItems.filter((item) => hasModuleAccess(user, item.mod));
  const sections = ['OVERVIEW', 'CLINIC & MATERNITY', 'PHARMACY MODULE', 'FINANCE & CONTROL'];

  const SidebarContent = (
    <div className="flex flex-col h-full min-h-0 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
      <div className="flex items-center gap-2.5 pb-2.5 border-b border-white/10 shrink-0">
        <img
          src="/owner-profile.jpg"
          alt="Dr. Manzar — Owner"
          className="w-10 h-10 rounded-full object-cover ring-2 ring-white/50 shadow-md shrink-0 bg-white"
        />
        <div className="min-w-0">
          <div className="text-sm font-extrabold text-white truncate">Manzar Clinic</div>
          <div className="text-[11px] opacity-75 truncate">&amp; Maternity Home</div>
        </div>
      </div>

      <div className="mt-2 px-2 py-1.5 rounded-xl bg-white/5 text-[11px] flex items-center gap-2 shrink-0">
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            !isOnline ? 'bg-amber-400' : pendingSync > 0 ? 'bg-sky-400 animate-ping' : 'bg-emerald-400 animate-pulse'
          }`}
        />
        <span className="truncate">
          {isFirebaseCloudMode()
            ? !isOnline
              ? pendingSync > 0
                ? `Offline Mode · ${pendingSync} Queued`
                : 'Offline Mode · Working Local'
              : pendingSync > 0
              ? `Syncing ${pendingSync} to Cloud...`
              : offlineReady && offlineCols.ready
              ? '100% Offline Ready (21/21)'
              : `Caching Offline (${offlineCols.cachedCols}/${offlineCols.totalCols})...`
            : 'Local SQLite WAL · Offline Ready'}
        </span>
      </div>

      <nav
        className="mt-2 flex-1 min-h-0 space-y-2 overflow-y-auto overscroll-contain pr-1 pb-6"
        style={{ WebkitOverflowScrolling: 'touch' }}
        aria-label="Main Navigation"
      >
        {sections.map((sec) => {
          const items = navItems.filter((n) => n.section === sec);
          if (items.length === 0) return null;
          return (
            <div key={sec}>
              <div className="text-[10px] font-bold uppercase tracking-wider opacity-55 px-2.5 mb-0.5">
                {sec}
              </div>
              <div className="space-y-0.5">
                {items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                    aria-current={activeTab === item.id ? 'page' : undefined}
                  >
                    <item.icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Logged-in Staff Profile + Logout */}
      <div className="pt-2 mt-1.5 border-t border-white/10 space-y-1 shrink-0">
        <div className="px-2 flex items-center gap-2.5">
          {user.role === 'OWNER' ? (
            <img
              src="/owner-profile.jpg"
              alt={user.fullName}
              className="w-9 h-9 rounded-full object-cover ring-2 ring-emerald-400/70 shrink-0 bg-white"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center text-xs font-extrabold text-white shrink-0">
              {user.fullName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">{user.fullName}</div>
            <div className="text-[11px] opacity-70 truncate">{user.role} · @{user.username}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setPassError('');
            setPassSuccess('');
            setPassForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
            setShowChangePass(true);
            setMobileMenuOpen(false);
          }}
          className="nav-item text-sky-200 hover:text-white hover:bg-white/10"
        >
          <KeyRound className="w-4 h-4" />
          <span>Change My Password</span>
        </button>
        {installPrompt && (
          <button
            type="button"
            onClick={handleInstallApp}
            className="nav-item bg-emerald-500/20 text-emerald-200 hover:text-white hover:bg-emerald-500/35"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span className="truncate">Install Offline App</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => forceAppUpdateNow()}
          className="nav-item text-emerald-300 hover:text-white hover:bg-emerald-500/20"
          title="Clear mobile cache and sync latest app build"
        >
          <RefreshCw className="w-4 h-4 shrink-0" />
          <span className="truncate flex-1">Sync &amp; Update App</span>
          <span className="text-[9px] font-mono opacity-65 shrink-0">
            {APP_BUILD_VERSION === 'dev' ? 'DEV' : `v${APP_BUILD_VERSION.slice(4, 12)}`}
          </span>
        </button>
        <button
          type="button"
          onClick={handleLogout}
          className="nav-item text-rose-300 hover:text-white hover:bg-rose-500/20"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <PrintProvider
      clinic={clinic}
      userRole={user.role}
      onClinicUpdated={(next) => setClinic((prev) => (prev ? { ...prev, ...next } : prev))}
    >
      <div className="h-dvh w-full flex overflow-hidden">
        {/* Desktop Sidebar — Fixed Viewport Height */}
        <aside className="hidden lg:flex lg:flex-col w-56 xl:w-60 shrink-0 sidebar-bg h-full overflow-hidden">
          {SidebarContent}
        </aside>

        {/* Mobile / Tablet Drawer Sidebar */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex h-dvh">
            <aside
              data-testid="mobile-nav-drawer"
              className="w-[290px] max-w-[85vw] sidebar-bg h-full flex flex-col shadow-2xl relative overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="absolute top-3 right-3 text-white/80 hover:text-white p-1.5 rounded-lg bg-white/10 z-20"
                aria-label="Close Menu"
              >
                <X className="w-5 h-5" />
              </button>
              {SidebarContent}
            </aside>
            <div className="flex-1 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
          </div>
        )}

        {/* Main Content Area — Locked Header + Independent Scrollable Workspace */}
        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
          <header
            className="surface shrink-0 z-30 px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 sm:gap-3"
            style={{ borderBottomWidth: '2px', borderBottomColor: 'var(--accent)' }}
          >
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden surface-2 p-2 rounded-xl text-primary-c shrink-0"
                aria-label="Open Navigation Menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <img
                src="/owner-profile.jpg"
                alt="Manzar General Clinic & Maternity Home"
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full object-cover ring-2 shrink-0 bg-white shadow-sm"
                style={{ '--tw-ring-color': 'var(--accent)' } as React.CSSProperties}
              />
              <div className="min-w-0">
                <h1 className="text-xs sm:text-base font-extrabold text-primary-c truncate">
                  <span className="sm:hidden">Manzar Clinic ERP</span>
                  <span className="hidden sm:inline">{clinic?.name || 'Manzar General Clinic & Maternity Home'}</span>
                </h1>
                <div className="text-[10px] sm:text-[11px] text-muted-c truncate">
                  {clinic?.address || 'Ahmedpur Sial'} <span className="hidden sm:inline">· Complete Clinic, Maternity &amp; Pharmacy ERP</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <span
                data-testid="network-sync-badge"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-xl text-[10px] sm:text-[11px] font-bold border ${
                  !isOnline
                    ? 'bg-amber-500/15 text-amber-700 border-amber-500/40'
                    : pendingSync > 0
                    ? 'bg-sky-500/15 text-sky-700 border-sky-500/40'
                    : 'bg-emerald-500/15 text-emerald-700 border-emerald-500/35'
                }`}
                title={
                  !isOnline
                    ? 'Offline Mode Active — All entries saved locally and will auto-sync when internet returns'
                    : pendingSync > 0
                    ? `Syncing ${pendingSync} offline change(s) to Cloud Firestore`
                    : 'Online & Offline Ready — Connected to Cloud Firestore'
                }
              >
                {!isOnline ? (
                  <>
                    <WifiOff className="w-3.5 h-3.5 shrink-0" />
                    <span>{pendingSync > 0 ? `Offline (${pendingSync})` : 'Offline'}</span>
                  </>
                ) : pendingSync > 0 ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
                    <span>Syncing</span>
                  </>
                ) : (
                  <>
                    <Wifi className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">
                      {offlineReady && (!isFirebaseCloudMode() || offlineCols.ready)
                        ? 'Online · Offline Ready'
                        : isFirebaseCloudMode()
                        ? `Caching (${offlineCols.cachedCols}/${offlineCols.totalCols})`
                        : 'Online'}
                    </span>
                    <span className="sm:hidden">
                      {offlineReady && (!isFirebaseCloudMode() || offlineCols.ready)
                        ? 'Ready'
                        : isFirebaseCloudMode()
                        ? `${offlineCols.cachedCols}/${offlineCols.totalCols}`
                        : 'Online'}
                    </span>
                  </>
                )}
              </span>
              <DisplayModeButton theme={theme} onThemeChange={handleThemeChange} />
            </div>
          </header>

          {!isOnline && (
            <div
              data-testid="offline-mode-banner"
              className="shrink-0 bg-amber-500 text-slate-950 px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] sm:text-xs font-bold shadow-sm"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <WifiOff className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  Offline Mode Active — POS, Stock, OPD, Lab, USG, Surgery, SVD, Udhaar &amp; Print 100% chal rahe hain. Internet aate hi auto-sync hoga!
                </span>
              </span>
              {pendingSync > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-slate-950/15 text-[10px] font-extrabold shrink-0">
                  {pendingSync} Saved Local
                </span>
              )}
            </div>
          )}

          {isOnline && reconnectedToast && (
            <div
              data-testid="reconnected-sync-banner"
              className="shrink-0 bg-emerald-600 text-white px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] sm:text-xs font-bold shadow-sm"
            >
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {pendingSync > 0
                    ? `Internet wapas aa gaya — ${pendingSync} offline record(s) Cloud par auto-sync ho rahe hain...`
                    : 'Internet wapas aa gaya — Saara offline data Cloud Firestore par kamyabi se sync ho gaya!'}
                </span>
              </span>
            </div>
          )}

          {updateAvailable && isOnline && (
            <div className="shrink-0 bg-emerald-600 text-white px-3 py-2 flex items-center justify-between gap-2 text-xs font-bold shadow">
              <span className="truncate">Naya Clinic ERP Update live aa gaya hai — abhi update karein!</span>
              <button
                type="button"
                onClick={() => forceAppUpdateNow(updateAvailable)}
                className="px-3 py-1 rounded-lg bg-white text-emerald-700 font-extrabold shrink-0 inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Update Now
              </button>
            </div>
          )}

          <main
            ref={mainScrollRef}
            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-2.5 sm:p-4"
          >
            <div
              className={`max-w-[1600px] w-full mx-auto ${
                activeTab === 'pos' ? 'lg:h-full' : ''
              }`}
            >
              <ModuleErrorBoundary activeKey={`${activeTab}-${liveSyncRev}`}>
                {activeTab === 'dashboard' && (
                  <DashboardView
                    key={`dash-${liveSyncRev}`}
                    user={user}
                    modules={modules}
                    onNavigate={handleNavigate}
                    onOpenPatientHistory={handleOpenPatientHistory}
                  />
                )}
                {activeTab === 'pos' && <PosView user={user} onNavigate={handleNavigate} />}
                {activeTab === 'today-sold' && <TodaySoldView key={`sold-${liveSyncRev}`} user={user} />}
                {activeTab === 'stock' && (
                  <StockView
                    key={`stock-${liveSyncRev}`}
                    user={user}
                    initialFilter={stockFilter}
                    autoOpenAdd={autoOpenAddMed}
                    onAutoOpenConsumed={() => setAutoOpenAddMed(false)}
                  />
                )}
                {activeTab === 'patients' && (
                  <PatientHistoryView key={`pat-${liveSyncRev}`} user={user} initialPatientId={selectedPatientId} />
                )}
                {activeTab === 'opd' && (
                  <ClinicDepartmentView key={`opd-${liveSyncRev}`} user={user} department="OPD" onOpenPatientHistory={handleOpenPatientHistory} />
                )}
                {activeTab === 'lab' && (
                  <ClinicDepartmentView key={`lab-${liveSyncRev}`} user={user} department="LAB" onOpenPatientHistory={handleOpenPatientHistory} />
                )}
                {activeTab === 'ultrasound' && (
                  <ClinicDepartmentView key={`usg-${liveSyncRev}`} user={user} department="ULTRASOUND" onOpenPatientHistory={handleOpenPatientHistory} />
                )}
                {activeTab === 'operation' && (
                  <ClinicDepartmentView key={`ot-${liveSyncRev}`} user={user} department="OPERATION" onOpenPatientHistory={handleOpenPatientHistory} />
                )}
                {activeTab === 'svd' && (
                  <ClinicDepartmentView key={`svd-${liveSyncRev}`} user={user} department="SVD" onOpenPatientHistory={handleOpenPatientHistory} />
                )}
                {activeTab === 'nebulization' && (
                  <ClinicDepartmentView key={`neb-${liveSyncRev}`} user={user} department="NEBULIZATION" onOpenPatientHistory={handleOpenPatientHistory} />
                )}
                {activeTab === 'udhaar' && (
                  <UdhaarView key={`udh-${liveSyncRev}`} user={user} onOpenPatientHistory={handleOpenPatientHistory} />
                )}
                {activeTab === 'expenses' && (
                  <ExpensesProfitView key={`exp-${liveSyncRev}`} user={user} />
                )}
                {activeTab === 'purchases' && <PurchasesView key={`pur-${liveSyncRev}`} user={user} />}
                {activeTab === 'reports' && <ReportsView key={`rep-${liveSyncRev}`} user={user} />}
                {activeTab === 'owner' && user.role === 'OWNER' && (
                  <OwnerControlView
                    key={`own-${liveSyncRev}`}
                    modules={modules}
                    autoOpenNewStaff={autoOpenNewStaff}
                    onAutoOpenConsumed={() => setAutoOpenNewStaff(false)}
                  />
                )}
              </ModuleErrorBoundary>
            </div>
          </main>
        </div>
      </div>

      <PrintStudioModal
        clinic={clinic}
        userRole={user.role}
        staffName={user.fullName}
        onClinicSaved={(next) => setClinic((prev) => (prev ? { ...prev, ...next } : prev))}
      />

      {/* Self Change Password Modal (Works for Owner, Business Partner & Every Staff!) */}
      {showChangePass && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-3">
          <form onSubmit={handleChangeOwnPassword} className="surface rounded-2xl w-full max-w-md p-5 space-y-3.5 shadow-2xl text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 accent-text" />
                <h3 className="text-base font-extrabold text-primary-c">Change My Password</h3>
              </div>
              <button type="button" onClick={() => setShowChangePass(false)} className="p-1 rounded-lg border border-c">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] text-secondary-c">
              Logged in as <strong>{user.fullName}</strong> (<span className="font-mono">@{user.username}</span>). Purana password likhein aur naya secret password set karein.
            </p>
            {passError && (
              <div role="alert" className="p-2.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-600 font-bold">
                {passError}
              </div>
            )}
            {passSuccess && (
              <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{passSuccess}</span>
              </div>
            )}
            <div className="space-y-2.5">
              <div>
                <label className="block font-semibold text-secondary-c mb-1">Current (Purana) Password *</label>
                <input
                  type="password"
                  required
                  value={passForm.currentPassword}
                  onChange={(e) => setPassForm({ ...passForm, currentPassword: e.target.value })}
                  placeholder="Enter current password"
                  className="input-field"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary-c mb-1">New (Naya) Password * (Min 6 chars)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={passForm.newPassword}
                  onChange={(e) => setPassForm({ ...passForm, newPassword: e.target.value })}
                  placeholder="Enter new strong password"
                  className="input-field"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary-c mb-1">Confirm New Password *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={passForm.confirmPassword}
                  onChange={(e) => setPassForm({ ...passForm, confirmPassword: e.target.value })}
                  placeholder="Re-enter new password"
                  className="input-field"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowChangePass(false)} className="surface-2 px-4 py-2 rounded-xl font-bold">
                Close
              </button>
              <button type="submit" disabled={passSaving} className="btn-accent px-5 py-2 rounded-xl font-bold">
                {passSaving ? 'Saving...' : 'Update My Password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </PrintProvider>
  );
}

export default App;
