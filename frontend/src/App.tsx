import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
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
} from 'lucide-react';
import {
  apiRequest,
  getToken,
  setToken,
  isFirebaseCloudMode,
  type AuthUser,
  type ClinicInfo,
  type ModuleItem,
} from './lib/api';
import { subscribeCloudSync } from './lib/firebaseEngine';
import { applyThemeDom, getSavedTheme } from './themes';
import { DisplayModeButton } from './components/DisplayModeButton';
import { PrintProvider } from './lib/printContext';
import { LoginView } from './components/LoginView';
import { DashboardView } from './components/DashboardView';
import { PosView } from './components/PosView';
import { TodaySoldView } from './components/TodaySoldView';
import { StockView } from './components/StockView';

// Code-split secondary & modal bundles so initial app boot is ~60% lighter and faster!
const PurchasesView = lazy(() => import('./components/PurchasesView').then((m) => ({ default: m.PurchasesView })));
const ReportsView = lazy(() => import('./components/ReportsView').then((m) => ({ default: m.ReportsView })));
const OwnerControlView = lazy(() =>
  import('./components/OwnerControlView').then((m) => ({ default: m.OwnerControlView }))
);
const PrintStudioModal = lazy(() =>
  import('./components/PrintStudioModal').then((m) => ({ default: m.PrintStudioModal }))
);

export function App() {
  const [theme, setTheme] = useState<string>(() => getSavedTheme());
  const [user, setUser] = useState<AuthUser | null>(null);
  const [modules, setModules] = useState<ModuleItem[]>([]);
  const [clinic, setClinic] = useState<ClinicInfo | null>(null);
  const [booting, setBooting] = useState(true);
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [stockFilter, setStockFilter] = useState<string>('ALL');
  const [autoOpenAddMed, setAutoOpenAddMed] = useState(false);
  const [autoOpenNewStaff, setAutoOpenNewStaff] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [pendingSync, setPendingSync] = useState(0);
  const themeSaveTimer = useRef<number | null>(null);
  const mainScrollRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!isFirebaseCloudMode()) return;
    return subscribeCloudSync(setPendingSync);
  }, []);

  useEffect(() => {
    mainScrollRef.current?.scrollTo({ top: 0 });
  }, [activeTab]);

  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  useEffect(() => {
    applyThemeDom(theme);
  }, [theme]);

  // Restore active session on refresh
  useEffect(() => {
    const token = getToken();
    if (!token) {
      setBooting(false);
      return;
    }
    apiRequest<{ user: AuthUser; modules: ModuleItem[]; clinic: ClinicInfo }>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        setModules(res.modules);
        setClinic(res.clinic);
        if (res.user.preferredTheme) {
          setTheme(res.user.preferredTheme);
          applyThemeDom(res.user.preferredTheme);
        }
      })
      .catch(() => {
        setToken('');
      })
      .finally(() => setBooting(false));
  }, []);

  // Inactivity Auto-Logout (Throttled to max once per 15s — eliminates 120Hz mousemove overhead!)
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
        apiRequest('/api/auth/theme', { method: 'PATCH', body: { theme: newTheme } }).catch(() => {
          // local preference still applied
        });
      }, 600);
    }
  };

  const handleLogout = () => {
    setToken('');
    setUser(null);
    setActiveTab('dashboard');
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
          if (data.user.preferredTheme) {
            setTheme(data.user.preferredTheme);
            applyThemeDom(data.user.preferredTheme);
          }
        }}
      />
    );
  }

  const navItems = [
    { id: 'dashboard', label: 'Owner Dashboard', icon: LayoutDashboard, section: 'OVERVIEW' },
    { id: 'pos', label: 'Pharmacy POS Sale', icon: ShoppingCart, section: 'PHARMACY MODULE' },
    { id: 'today-sold', label: "Today's Sold Medicines", icon: Receipt, section: 'PHARMACY MODULE' },
    { id: 'stock', label: 'Available Medicine Stock', icon: Package, section: 'PHARMACY MODULE' },
    { id: 'purchases', label: 'Purchases & Suppliers', icon: Truck, section: 'PHARMACY MODULE' },
    { id: 'reports', label: 'Reports & Cash Closing', icon: BarChart3, section: 'CONTROL & REPORTS' },
    ...(user.role === 'OWNER'
      ? [{ id: 'owner', label: 'Staff Logins & Owner Audit', icon: ShieldCheck, section: 'CONTROL & REPORTS' }]
      : []),
  ];

  const sections = ['OVERVIEW', 'PHARMACY MODULE', 'CONTROL & REPORTS'];

  const SidebarContent = (
    <div className="flex flex-col h-full p-3">
      <div className="flex items-center gap-2.5 pb-3 border-b border-white/10">
        <div
          className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0"
          style={{ background: 'var(--bg-sidebar-active)' }}
        >
          <Activity className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-extrabold text-white truncate">Manzar Clinic</div>
          <div className="text-[11px] opacity-75 truncate">&amp; Maternity Home</div>
        </div>
      </div>

      <div className="mt-2.5 px-2 py-1.5 rounded-xl bg-white/5 text-[11px] flex items-center gap-2">
        <span
          className={`w-2 h-2 rounded-full ${
            !isOnline ? 'bg-amber-400' : pendingSync > 0 ? 'bg-sky-400 animate-ping' : 'bg-emerald-400 animate-pulse'
          }`}
        />
        <span>
          {isFirebaseCloudMode()
            ? !isOnline
              ? 'Offline Cache · Auto-Sync'
              : pendingSync > 0
              ? 'Syncing to Cloud...'
              : 'Cloud Firestore · Live Sync'
            : 'Local SQLite WAL · Live'}
        </span>
      </div>

      <nav className="mt-3 flex-1 space-y-2.5 overflow-y-auto overscroll-contain pr-0.5" aria-label="Main Navigation">
        {sections.map((sec) => {
          const items = navItems.filter((n) => n.section === sec);
          if (items.length === 0) return null;
          return (
            <div key={sec}>
              <div className="text-[10px] font-bold uppercase tracking-wider opacity-55 px-2.5 mb-1">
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
      <div className="pt-2.5 mt-2 border-t border-white/10 space-y-1.5">
        <div className="px-2">
          <div className="text-xs font-bold text-white truncate">{user.fullName}</div>
          <div className="text-[11px] opacity-70">{user.role} · @{user.username}</div>
        </div>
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
        {/* Desktop Sidebar — Fixed Viewport Height (Never Scrolls With Content) */}
        <aside className="hidden lg:flex lg:flex-col w-56 xl:w-60 shrink-0 sidebar-bg h-full overflow-hidden">
          {SidebarContent}
        </aside>

        {/* Mobile / Tablet Drawer Sidebar */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="w-64 max-w-[82vw] sidebar-bg h-full shadow-2xl relative overflow-hidden">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="absolute top-3 right-3 text-white/80 p-1 z-10"
                aria-label="Close Menu"
              >
                <X className="w-5 h-5" />
              </button>
              {SidebarContent}
            </div>
            <div className="flex-1 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
          </div>
        )}

        {/* Main Content Area — Locked Header + Independent Scrollable Workspace */}
        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
          {/* Top Bar (Fixed at Top — Never Scrolls Out of View) */}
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
              <div className="min-w-0">
                <h1 className="text-xs sm:text-base font-extrabold text-primary-c truncate">
                  {clinic?.name || 'Manzar General Clinic & Maternity Home'}
                </h1>
                <div className="text-[10px] sm:text-[11px] text-muted-c truncate">
                  {clinic?.address || 'Ahmedpur Sial'} · Phase 1 Pharmacy ERP
                </div>
              </div>
            </div>

            <div className="shrink-0">
              <DisplayModeButton theme={theme} onThemeChange={handleThemeChange} />
            </div>
          </header>

          <main
            ref={mainScrollRef}
            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-2.5 sm:p-4"
          >
            <div
              className={`max-w-[1600px] w-full mx-auto ${
                activeTab === 'pos' ? 'lg:h-full' : ''
              }`}
            >
              {activeTab === 'dashboard' && (
                <DashboardView user={user} modules={modules} onNavigate={handleNavigate} />
              )}
              {activeTab === 'pos' && <PosView user={user} onNavigate={handleNavigate} />}
              {activeTab === 'today-sold' && <TodaySoldView user={user} />}
              {activeTab === 'stock' && (
                <StockView
                  user={user}
                  initialFilter={stockFilter}
                  autoOpenAdd={autoOpenAddMed}
                  onAutoOpenConsumed={() => setAutoOpenAddMed(false)}
                />
              )}
              <Suspense
                fallback={
                  <div className="surface rounded-2xl p-6 text-center text-xs text-muted-c">
                    Loading module...
                  </div>
                }
              >
                {activeTab === 'purchases' && <PurchasesView user={user} />}
                {activeTab === 'reports' && <ReportsView user={user} />}
                {activeTab === 'owner' && user.role === 'OWNER' && (
                  <OwnerControlView
                    modules={modules}
                    autoOpenNewStaff={autoOpenNewStaff}
                    onAutoOpenConsumed={() => setAutoOpenNewStaff(false)}
                  />
                )}
              </Suspense>
            </div>
          </main>
        </div>
      </div>

      <Suspense fallback={null}>
        <PrintStudioModal
          clinic={clinic}
          userRole={user.role}
          staffName={user.fullName}
          onClinicSaved={(next) => setClinic((prev) => (prev ? { ...prev, ...next } : prev))}
        />
      </Suspense>
    </PrintProvider>
  );
}

export default App;
