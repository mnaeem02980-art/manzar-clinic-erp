import React, { useEffect, useState } from 'react';
import {
  TrendingUp,
  ShoppingCart,
  Package,
  AlertTriangle,
  Clock,
  Receipt,
  Truck,
  Users,
  CheckSquare,
  Lock,
  Layers,
  RefreshCw,
  Printer,
  Plus,
  UserPlus,
  Search,
  History,
  Stethoscope,
  FlaskConical,
  ScanLine,
  Scissors,
  Baby,
  Wind,
  Wallet,
  Handshake,
  Palette,
  Zap,
  ArrowUpRight,
} from 'lucide-react';
import { apiRequest, fmtRs, hasModuleAccess, type AuthUser, type ModuleItem } from '../lib/api';
import { usePrintStudio } from '../lib/printContext';
import { DEPT_META } from '../lib/clinicMeta';

interface Props {
  user: AuthUser;
  modules: ModuleItem[];
  onNavigate: (tab: string, stockFilter?: string) => void;
  onOpenPatientHistory?: (patientId: number) => void;
}

const DEPT_TAB_MAP: Record<string, { tab: string; module: string; icon: React.ComponentType<any>; color: string }> = {
  PHARMACY: { tab: 'pos', module: 'POS', icon: ShoppingCart, color: 'text-emerald-600 bg-emerald-500/15' },
  OPD: { tab: 'opd', module: 'OPD', icon: Stethoscope, color: 'text-teal-600 bg-teal-500/15' },
  LAB: { tab: 'lab', module: 'LAB', icon: FlaskConical, color: 'text-violet-600 bg-violet-500/15' },
  ULTRASOUND: { tab: 'ultrasound', module: 'ULTRASOUND', icon: ScanLine, color: 'text-sky-600 bg-sky-500/15' },
  OPERATION: { tab: 'operation', module: 'OPERATION', icon: Scissors, color: 'text-rose-600 bg-rose-500/15' },
  SVD: { tab: 'svd', module: 'SVD', icon: Baby, color: 'text-pink-600 bg-pink-500/15' },
  NEBULIZATION: { tab: 'nebulization', module: 'NEBULIZATION', icon: Wind, color: 'text-cyan-600 bg-cyan-500/15' },
};

type ShortcutColorMode = 'executive' | 'glass' | 'neon' | 'pastel';

interface ShortcutTheme {
  grad: string;
  accentHex: string;
  glowHex: string;
  softBg: string;
  softBorder: string;
  softText: string;
  neonBg: string;
}

const SHORTCUT_THEMES: Record<string, ShortcutTheme> = {
  cobalt: {
    grad: 'linear-gradient(135deg, #1E3A8A 0%, #2563EB 60%, #3B82F6 100%)',
    accentHex: '#2563EB',
    glowHex: 'rgba(37, 99, 235, 0.34)',
    softBg: 'rgba(37, 99, 235, 0.11)',
    softBorder: 'rgba(37, 99, 235, 0.36)',
    softText: '#1D4ED8',
    neonBg: 'radial-gradient(circle at 85% 15%, rgba(59,130,246,0.28), #0B1221 70%)',
  },
  teal: {
    grad: 'linear-gradient(135deg, #115E59 0%, #0D9488 60%, #14B8A6 100%)',
    accentHex: '#0D9488',
    glowHex: 'rgba(13, 148, 136, 0.34)',
    softBg: 'rgba(13, 148, 136, 0.11)',
    softBorder: 'rgba(13, 148, 136, 0.36)',
    softText: '#0F766E',
    neonBg: 'radial-gradient(circle at 85% 15%, rgba(20,184,166,0.28), #0B1221 70%)',
  },
  violet: {
    grad: 'linear-gradient(135deg, #4C1D95 0%, #7C3AED 60%, #9333EA 100%)',
    accentHex: '#7C3AED',
    glowHex: 'rgba(124, 58, 237, 0.34)',
    softBg: 'rgba(124, 58, 237, 0.11)',
    softBorder: 'rgba(124, 58, 237, 0.36)',
    softText: '#6D28D9',
    neonBg: 'radial-gradient(circle at 85% 15%, rgba(168,85,247,0.28), #0B1221 70%)',
  },
  sky: {
    grad: 'linear-gradient(135deg, #075985 0%, #0284C7 60%, #38BDF8 100%)',
    accentHex: '#0284C7',
    glowHex: 'rgba(2, 132, 199, 0.34)',
    softBg: 'rgba(2, 132, 199, 0.11)',
    softBorder: 'rgba(2, 132, 199, 0.36)',
    softText: '#0369A1',
    neonBg: 'radial-gradient(circle at 85% 15%, rgba(56,189,248,0.28), #0B1221 70%)',
  },
  crimson: {
    grad: 'linear-gradient(135deg, #881337 0%, #DC2626 60%, #F43F5E 100%)',
    accentHex: '#DC2626',
    glowHex: 'rgba(220, 38, 38, 0.34)',
    softBg: 'rgba(220, 38, 38, 0.11)',
    softBorder: 'rgba(220, 38, 38, 0.36)',
    softText: '#B91C1C',
    neonBg: 'radial-gradient(circle at 85% 15%, rgba(244,63,94,0.28), #0B1221 70%)',
  },
  magenta: {
    grad: 'linear-gradient(135deg, #831843 0%, #DB2777 60%, #F472B6 100%)',
    accentHex: '#DB2777',
    glowHex: 'rgba(219, 39, 119, 0.34)',
    softBg: 'rgba(219, 39, 119, 0.11)',
    softBorder: 'rgba(219, 39, 119, 0.36)',
    softText: '#BE185D',
    neonBg: 'radial-gradient(circle at 85% 15%, rgba(236,72,153,0.28), #0B1221 70%)',
  },
  amberGold: {
    grad: 'linear-gradient(135deg, #92400E 0%, #D97706 60%, #F59E0B 100%)',
    accentHex: '#D97706',
    glowHex: 'rgba(217, 119, 6, 0.34)',
    softBg: 'rgba(217, 119, 6, 0.12)',
    softBorder: 'rgba(217, 119, 6, 0.38)',
    softText: '#B45309',
    neonBg: 'radial-gradient(circle at 85% 15%, rgba(245,158,11,0.28), #0B1221 70%)',
  },
  leafGreen: {
    grad: 'linear-gradient(135deg, #14532D 0%, #16A34A 60%, #22C55E 100%)',
    accentHex: '#16A34A',
    glowHex: 'rgba(22, 163, 74, 0.34)',
    softBg: 'rgba(22, 163, 74, 0.11)',
    softBorder: 'rgba(22, 163, 74, 0.36)',
    softText: '#15803D',
    neonBg: 'radial-gradient(circle at 85% 15%, rgba(34,197,94,0.28), #0B1221 70%)',
  },
  oceanAqua: {
    grad: 'linear-gradient(135deg, #164E63 0%, #0891B2 60%, #06B6D4 100%)',
    accentHex: '#0891B2',
    glowHex: 'rgba(8, 145, 178, 0.34)',
    softBg: 'rgba(8, 145, 178, 0.11)',
    softBorder: 'rgba(8, 145, 178, 0.36)',
    softText: '#0E7490',
    neonBg: 'radial-gradient(circle at 85% 15%, rgba(6,182,212,0.28), #0B1221 70%)',
  },
  terracotta: {
    grad: 'linear-gradient(135deg, #7C2D12 0%, #EA580C 60%, #F97316 100%)',
    accentHex: '#EA580C',
    glowHex: 'rgba(234, 88, 12, 0.34)',
    softBg: 'rgba(234, 88, 12, 0.11)',
    softBorder: 'rgba(234, 88, 12, 0.36)',
    softText: '#C2410C',
    neonBg: 'radial-gradient(circle at 85% 15%, rgba(249,115,22,0.28), #0B1221 70%)',
  },
  royalPlum: {
    grad: 'linear-gradient(135deg, #581C87 0%, #A21CAF 60%, #C026D3 100%)',
    accentHex: '#A21CAF',
    glowHex: 'rgba(162, 28, 175, 0.34)',
    softBg: 'rgba(162, 28, 175, 0.11)',
    softBorder: 'rgba(162, 28, 175, 0.36)',
    softText: '#86198F',
    neonBg: 'radial-gradient(circle at 85% 15%, rgba(192,38,211,0.28), #0B1221 70%)',
  },
  graphite: {
    grad: 'linear-gradient(135deg, #0F172A 0%, #334155 65%, #475569 100%)',
    accentHex: '#334155',
    glowHex: 'rgba(51, 65, 85, 0.34)',
    softBg: 'rgba(51, 65, 85, 0.11)',
    softBorder: 'rgba(71, 85, 105, 0.36)',
    softText: '#334155',
    neonBg: 'radial-gradient(circle at 85% 15%, rgba(148,163,184,0.25), #0B1221 70%)',
  },
};

const SHORTCUT_MODES: Array<{ id: ShortcutColorMode; label: string }> = [
  { id: 'executive', label: 'Executive' },
  { id: 'glass', label: 'Glass Pro' },
  { id: 'neon', label: 'Neon' },
  { id: 'pastel', label: 'Pastel' },
];

function fmtShortRs(val: number): string {
  const n = Math.round(Number(val || 0));
  if (n >= 1000000) return `Rs.${(n / 1000000).toFixed(1)}M`;
  if (n >= 10000) return `Rs.${(n / 1000).toFixed(1)}k`;
  return `Rs.${n.toLocaleString()}`;
}

export const DashboardView: React.FC<Props> = ({ user, modules, onNavigate, onOpenPatientHistory }) => {
  const [data, setData] = useState<any>(null);
  const [clinicData, setClinicData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [quickPatQuery, setQuickPatQuery] = useState('');
  const [quickPatMatches, setQuickPatMatches] = useState<any[]>([]);
  const [shortcutMode, setShortcutMode] = useState<ShortcutColorMode>(() => {
    try {
      const saved = localStorage.getItem('manzar_shortcut_color_mode_v2') as ShortcutColorMode | null;
      if (saved && ['executive', 'glass', 'neon', 'pastel'].includes(saved)) return saved;
    } catch {
      // ignore
    }
    return 'executive';
  });
  const { openPrintStudio } = usePrintStudio();

  const changeShortcutMode = (mode: ShortcutColorMode) => {
    setShortcutMode(mode);
    try {
      localStorage.setItem('manzar_shortcut_color_mode_v2', mode);
    } catch {
      // ignore
    }
  };

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [pharmRes, clinRes] = await Promise.all([
        apiRequest('/api/pharmacy/reports/dashboard'),
        apiRequest('/api/clinic/dashboard').catch(() => null),
      ]);
      setData(pharmRes);
      setClinicData(clinRes);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // Global Quick Patient Search directly on Main Owner Dashboard
  useEffect(() => {
    const q = quickPatQuery.trim();
    if (q.length < 2) {
      setQuickPatMatches([]);
      return;
    }
    const t = window.setTimeout(() => {
      apiRequest(`/api/core/patients?q=${encodeURIComponent(q)}`)
        .then((res) => setQuickPatMatches((res.patients || []).slice(0, 6)))
        .catch(() => setQuickPatMatches([]));
    }, 180);
    return () => window.clearTimeout(t);
  }, [quickPatQuery]);

  if (loading && !data) {
    return <div className="p-8 text-center text-secondary-c">Loading live clinic metrics...</div>;
  }
  if (error) {
    return <div className="p-6 surface rounded-2xl text-red-600">{error}</div>;
  }

  const { kpis, trend, topMedicines, alerts, staffSummary } = data;
  const maxTrend = Math.max(100, ...trend.map((t: any) => t.sales));
  const isOwner = user.role === 'OWNER';
  const canSeeProfit = user.role === 'OWNER' || user.role === 'PARTNER';
  const ov = clinicData?.overview;
  const deptCards = clinicData?.departmentCards || [];
  const deptByCode: Record<string, any> = {};
  for (const d of deptCards) deptByCode[d.code] = d;

  const quickShortcuts: Array<{
    key: string;
    label: string;
    subtitle: string;
    badge: string;
    tab: string;
    filter?: string;
    mod?: string;
    ownerOnly?: boolean;
    icon: React.ComponentType<any>;
    color: keyof typeof SHORTCUT_THEMES;
  }> = [
    {
      key: 'add-med',
      label: 'Add Medicine',
      subtitle: 'Quick Stock',
      badge: `${kpis.totalActiveMedicines || 0} Items`,
      tab: 'stock',
      filter: 'OPEN_ADD',
      mod: 'STOCK',
      icon: Plus,
      color: 'cobalt',
    },
    {
      key: 'opd',
      label: 'OPD Visit',
      subtitle: 'Outpatient Rx',
      badge: `${deptByCode.OPD?.todayCount || 0} Today`,
      tab: 'opd',
      mod: 'OPD',
      icon: Stethoscope,
      color: 'teal',
    },
    {
      key: 'lab',
      label: 'Lab Tests',
      subtitle: 'Pathology',
      badge: `${deptByCode.LAB?.todayCount || 0} Today`,
      tab: 'lab',
      mod: 'LAB',
      icon: FlaskConical,
      color: 'violet',
    },
    {
      key: 'usg',
      label: 'Ultrasound',
      subtitle: 'USG Scans',
      badge: `${deptByCode.ULTRASOUND?.todayCount || 0} Today`,
      tab: 'ultrasound',
      mod: 'ULTRASOUND',
      icon: ScanLine,
      color: 'sky',
    },
    {
      key: 'ot',
      label: 'Surgery / OT',
      subtitle: 'Operations',
      badge: `${deptByCode.OPERATION?.todayCount || 0} Today`,
      tab: 'operation',
      mod: 'OPERATION',
      icon: Scissors,
      color: 'crimson',
    },
    {
      key: 'svd',
      label: 'Delivery (SVD)',
      subtitle: 'Maternity',
      badge: `${deptByCode.SVD?.todayCount || 0} Today`,
      tab: 'svd',
      mod: 'SVD',
      icon: Baby,
      color: 'magenta',
    },
    {
      key: 'neb',
      label: 'Nebulization',
      subtitle: 'Respiratory',
      badge: `${deptByCode.NEBULIZATION?.todayCount || 0} Today`,
      tab: 'nebulization',
      mod: 'NEBULIZATION',
      icon: Wind,
      color: 'amberGold',
    },
    {
      key: 'pos',
      label: 'New POS Sale',
      subtitle: 'Fast Counter',
      badge: fmtShortRs(kpis.todaySales),
      tab: 'pos',
      mod: 'POS',
      icon: ShoppingCart,
      color: 'leafGreen',
    },
    {
      key: 'hist',
      label: 'Patient History',
      subtitle: 'Full Timeline',
      badge: `${ov?.totalRegisteredPatients || 0} Pts`,
      tab: 'patients',
      mod: 'PATIENTS',
      icon: History,
      color: 'oceanAqua',
    },
    {
      key: 'udhaar',
      label: 'Udhaar Khata',
      subtitle: 'Credit Ledger',
      badge: fmtShortRs(ov ? ov.totalOutstandingUdhaar : kpis.totalUdhaarReceivable),
      tab: 'udhaar',
      mod: 'UDHAAR',
      icon: Wallet,
      color: 'terracotta',
    },
    {
      key: 'exp',
      label: 'Expenses',
      subtitle: 'Profit & Split',
      badge: fmtShortRs(ov?.totalMonthlyExpenses || 0),
      tab: 'expenses',
      mod: 'EXPENSES',
      icon: Handshake,
      color: 'royalPlum',
    },
    {
      key: 'staff',
      label: 'Staff Login',
      subtitle: 'Access & Audit',
      badge: kpis.pendingApprovalsCount > 0 ? `${kpis.pendingApprovalsCount} Req` : 'Owner',
      tab: 'owner',
      filter: 'OPEN_NEW_STAFF',
      ownerOnly: true,
      icon: UserPlus,
      color: 'graphite',
    },
  ].filter((s) => (s.ownerOnly ? isOwner : !s.mod || hasModuleAccess(user, s.mod)));

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* FRONT-TOP 1-Click Executive Multi-Color Command Launcher (12 Distinct Colors · Live Metrics · 4 Pro Modes) */}
      <div
        className="surface rounded-2xl p-3.5 sm:p-4 shadow-sm"
        data-testid="quick-access-front-launcher"
        data-shortcut-mode={shortcutMode}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2.5">
            <span
              className="w-8 h-8 rounded-xl text-white inline-flex items-center justify-center shadow-md shrink-0"
              style={{ background: 'linear-gradient(135deg, #2563EB 0%, #0D9488 100%)' }}
            >
              <Zap className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-xs sm:text-sm font-extrabold text-primary-c leading-tight tracking-tight">
                Quick Access Command Center
              </h2>
              <p className="text-[10px] sm:text-[11px] text-muted-c leading-tight">
                12 distinct department modules · Live metrics &amp; 1-tap launch
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 surface-2 p-1 rounded-xl" role="group" aria-label="Shortcut Color Mode">
            <Palette className="w-3.5 h-3.5 text-muted-c ml-1.5 mr-0.5 shrink-0" />
            {SHORTCUT_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => changeShortcutMode(m.id)}
                className={`px-2 py-1 rounded-lg text-[10px] sm:text-[11px] font-bold transition-all ${
                  shortcutMode === m.id
                    ? 'btn-accent shadow-sm'
                    : 'text-secondary-c hover:text-primary-c'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-2.5">
          {quickShortcuts.map((s) => {
            const th = SHORTCUT_THEMES[s.color];

            const cardStyle: React.CSSProperties =
              shortcutMode === 'executive'
                ? {
                    background: th.grad,
                    boxShadow: `0 6px 18px -6px ${th.glowHex}, inset 0 1px 0 rgba(255,255,255,0.28)`,
                  }
                : shortcutMode === 'glass'
                ? {
                    borderTopWidth: '3px',
                    borderTopColor: th.accentHex,
                    boxShadow: `0 4px 14px -6px ${th.glowHex}`,
                  }
                : shortcutMode === 'neon'
                ? {
                    background: th.neonBg,
                    border: `1.5px solid ${th.accentHex}`,
                    boxShadow: `0 0 16px -4px ${th.glowHex}`,
                  }
                : {
                    background: th.softBg,
                    border: `1px solid ${th.softBorder}`,
                  };

            const iconStyle: React.CSSProperties =
              shortcutMode === 'executive'
                ? {
                    background: 'rgba(255,255,255,0.20)',
                    border: '1px solid rgba(255,255,255,0.32)',
                    color: '#ffffff',
                  }
                : shortcutMode === 'neon'
                ? {
                    background: th.softBg,
                    border: `1px solid ${th.accentHex}`,
                    color: '#ffffff',
                    boxShadow: `0 0 12px ${th.glowHex}`,
                  }
                : {
                    background: th.grad,
                    color: '#ffffff',
                    boxShadow: `0 4px 10px -2px ${th.glowHex}`,
                  };

            const isDarkCard = shortcutMode === 'executive' || shortcutMode === 'neon';

            return (
              <button
                key={s.key}
                type="button"
                onClick={() => onNavigate(s.tab, s.filter)}
                style={cardStyle}
                className={`group relative overflow-hidden rounded-2xl p-2.5 sm:p-3 text-left flex flex-col justify-between gap-2 transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.98] ${
                  shortcutMode === 'glass' ? 'surface border border-c' : ''
                }`}
              >
                {/* Ambient Luxury Top-Right Shimmer Orb */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-5 -right-5 w-16 h-16 rounded-full opacity-25 transition-transform duration-300 group-hover:scale-125"
                  style={{
                    background: isDarkCard
                      ? 'radial-gradient(circle, rgba(255,255,255,0.85) 0%, transparent 70%)'
                      : `radial-gradient(circle, ${th.accentHex} 0%, transparent 70%)`,
                  }}
                />

                {/* Top Row: Frosted Icon Pod + Live Metric Pill */}
                <div className="relative z-10 flex items-center justify-between gap-1 w-full">
                  <span
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl inline-flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105"
                    style={iconStyle}
                  >
                    <s.icon className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                  </span>
                  <span
                    className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-full text-[9.5px] font-extrabold tracking-tight truncate max-w-[78px]"
                    style={
                      isDarkCard
                        ? {
                            background: 'rgba(255,255,255,0.18)',
                            color: '#ffffff',
                            border: '1px solid rgba(255,255,255,0.22)',
                          }
                        : {
                            background: th.softBg,
                            color: th.accentHex,
                            border: `1px solid ${th.softBorder}`,
                          }
                    }
                  >
                    {s.badge}
                  </span>
                </div>

                {/* Bottom Row: Title + Subtitle / Mobile Live Metric */}
                <div className="relative z-10 w-full">
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[11px] sm:text-xs font-extrabold leading-tight truncate ${
                        isDarkCard ? 'text-white' : 'text-primary-c'
                      }`}
                    >
                      {s.label}
                    </span>
                    <ArrowUpRight
                      className={`hidden sm:block w-3.5 h-3.5 shrink-0 opacity-60 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100 ${
                        isDarkCard ? 'text-white' : 'text-muted-c'
                      }`}
                    />
                  </div>
                  <div
                    className={`text-[9.5px] sm:text-[10px] font-semibold leading-tight mt-0.5 truncate ${
                      isDarkCard ? 'text-white/80' : 'text-muted-c'
                    }`}
                  >
                    <span className="sm:hidden">{s.badge}</span>
                    <span className="hidden sm:inline">{s.subtitle}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Owner & Partner Combined Hero Banner */}
      <div className="hero-banner rounded-2xl p-5 sm:p-6 shadow-md">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3.5 sm:gap-4">
            <img
              src="/owner-profile.jpg"
              alt="Dr. Manzar — Owner"
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover ring-3 ring-white/50 shadow-lg shrink-0 bg-white"
            />
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-white/80">
                Live Pharmacy Overview &amp; Complete Clinic Dashboard · {kpis.today} (Asia/Karachi)
              </div>
              <div className="text-3xl sm:text-4xl font-extrabold mt-1">
                {fmtRs(ov ? ov.totalDailyCollection : kpis.todaySales)}
              </div>
              <div className="text-xs text-white/85 mt-1.5 flex flex-wrap gap-2.5">
                <span>All 7 Depts Daily Collection</span>
                <span>·</span>
                <span>{ov ? `${ov.todayTotalVisits} Total Visits/Bills Today` : `${kpis.todayInvoices} Invoice(s)`}</span>
                <span>·</span>
                <span>Pharmacy Today: {fmtRs(kpis.todaySales)}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <div className="bg-white/15 backdrop-blur rounded-xl px-3.5 py-2.5 min-w-[130px]">
              <div className="text-[11px] text-white/80">Monthly Collection</div>
              <div className="text-lg font-extrabold">{fmtRs(ov ? ov.totalMonthlyCollection : kpis.monthlySales)}</div>
              <div className="text-[10px] text-white/75">{ov ? `${ov.monthTotalVisits} records` : `${kpis.monthlyInvoices} bills`}</div>
            </div>

            {canSeeProfit && (
              <div className="bg-white/15 backdrop-blur rounded-xl px-3.5 py-2.5 min-w-[140px]">
                <div className="text-[11px] text-white/80">Monthly Net Profit</div>
                <div className="text-lg font-extrabold">{fmtRs(ov ? ov.totalMonthlyNetProfit : kpis.monthlyProfit)}</div>
                <div className="text-[10px] text-white/75">
                  {clinicData?.partnerSplit
                    ? `Split ${clinicData.partnerSplit.ownerSharePct}/${clinicData.partnerSplit.partnerSharePct}%`
                    : 'After cost & expenses'}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => onNavigate('udhaar')}
              className="bg-white/15 hover:bg-white/25 backdrop-blur rounded-xl px-3.5 py-2.5 min-w-[130px] text-left"
            >
              <div className="text-[11px] text-white/80">Total Udhaar Due</div>
              <div className="text-lg font-extrabold">{fmtRs(ov ? ov.totalOutstandingUdhaar : kpis.totalUdhaarReceivable)}</div>
              <div className="text-[10px] text-white/75">{ov ? ov.udhaarDebtorsCount : kpis.udhaarCustomersCount} account(s) →</div>
            </button>

            <button
              type="button"
              onClick={() =>
                openPrintStudio({
                  title: `MANZAR CLINIC COMPLETE DAILY & MONTHLY SUMMARY — ${kpis.today}`,
                  subtitle: 'All 7 Departments Income, Expenses, Net Profit & Outstanding Udhaar',
                  defaultFormat: 'a4-landscape',
                  filename: `clinic-complete-summary-${kpis.today}`,
                  meta: [
                    { label: 'Report Date', value: kpis.today },
                    { label: 'Daily Total Collection', value: fmtRs(ov?.totalDailyCollection ?? kpis.todaySales) },
                    { label: 'Monthly Total Collection', value: fmtRs(ov?.totalMonthlyCollection ?? kpis.monthlySales) },
                    ...(canSeeProfit ? [{ label: 'Monthly Net Profit', value: fmtRs(ov?.totalMonthlyNetProfit ?? kpis.monthlyProfit) }] : []),
                    { label: 'Total Outstanding Udhaar', value: fmtRs(ov?.totalOutstandingUdhaar ?? kpis.totalUdhaarReceivable) },
                  ],
                  headers: ['Department', 'Today Visits', 'Today Collection', 'Monthly Visits', 'Monthly Collection', ...(canSeeProfit ? ['Monthly Expenses', 'Monthly Net Profit'] : [])],
                  rows: deptCards.map((d: any) => [
                    d.name,
                    String(d.todayCount),
                    fmtRs(d.todayCollected),
                    String(d.monthCount),
                    fmtRs(d.monthCollected),
                    ...(canSeeProfit ? [fmtRs(d.monthExpense), fmtRs(d.monthNetProfit)] : []),
                  ]),
                  summaryLines: [
                    { label: 'TOTAL DAILY COLLECTION', value: fmtRs(ov?.totalDailyCollection ?? kpis.todaySales), bold: true },
                    { label: 'TOTAL MONTHLY COLLECTION', value: fmtRs(ov?.totalMonthlyCollection ?? kpis.monthlySales), bold: true },
                    ...(canSeeProfit ? [{ label: 'COMBINED MONTHLY NET PROFIT', value: fmtRs(ov?.totalMonthlyNetProfit ?? kpis.monthlyProfit), bold: true }] : []),
                  ],
                })
              }
              className="bg-white/15 hover:bg-white/25 rounded-xl px-3 py-2 text-xs font-semibold flex items-center gap-1.5 self-start"
              title="Edit & Print Daily Summary"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Summary
            </button>
            <button
              type="button"
              onClick={load}
              className="bg-white/15 hover:bg-white/25 rounded-xl px-3 py-2 text-xs font-semibold flex items-center gap-1.5 self-start"
              title="Refresh live data"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Global Quick Patient History Search Right on Main Dashboard */}
      {hasModuleAccess(user, 'PATIENTS') && (
        <div className="surface rounded-2xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 accent-text" />
              <h3 className="text-sm font-extrabold text-primary-c">
                Instant Patient History Search (Mobile Number / Name / CNIC)
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('patients')}
              className="text-xs font-bold accent-text hover:underline"
            >
              Open Full Patient Directory ({ov?.totalRegisteredPatients || 0}) →
            </button>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-muted-c absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={quickPatQuery}
              onChange={(e) => setQuickPatQuery(e.target.value)}
              placeholder="Mareez ka mobile number ya naam likhein (e.g. 0301-9876543, Imran, Amina) — OPD, Lab, USG, Surgery, SVD, Pharmacy timeline foran khulegi..."
              aria-label="Quick Patient History Search"
              className="input-field pl-10"
            />
            {quickPatMatches.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 z-30 surface rounded-xl shadow-xl border border-c divide-y divide-c">
                {quickPatMatches.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setQuickPatQuery('');
                      setQuickPatMatches([]);
                      if (onOpenPatientHistory) onOpenPatientHistory(p.id);
                      else onNavigate('patients');
                    }}
                    className="w-full text-left px-4 py-2.5 hover:bg-black/5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-extrabold text-primary-c">{p.full_name}</span>
                      <span className="ml-2 font-mono text-secondary-c">{p.phone || 'No phone'}</span>
                      <span className="ml-2 text-muted-c">({p.patient_code})</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-700 font-bold text-[10px]">
                        {p.visit_count || 0} Visit(s)
                      </span>
                      {Number(p.balance_due || 0) > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-red-500/15 text-red-600 font-bold text-[10px]">
                          Due {fmtRs(p.balance_due)}
                        </span>
                      )}
                      <span className="accent-text font-bold">Open Timeline →</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ALL 7 CLINIC & MATERNITY DEPARTMENTS — LIVE SEPARATE INCOME & COUNTS */}
      {deptCards.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-c">
              All 7 Departments Live Performance (Daily &amp; Monthly Income Separately)
            </h3>
            {canSeeProfit && (
              <button
                type="button"
                onClick={() => onNavigate('expenses')}
                className="text-xs font-bold text-emerald-600 hover:underline flex items-center gap-1"
              >
                <Handshake className="w-3.5 h-3.5" />
                Combined Financial &amp; Partner Profit Split →
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
            {deptCards.map((d: any) => {
              const cfg = DEPT_TAB_MAP[d.code];
              const Icon = cfg?.icon || Layers;
              const allowed = hasModuleAccess(user, cfg?.module || d.code);
              return (
                <button
                  key={d.code}
                  type="button"
                  disabled={!allowed}
                  onClick={() => allowed && onNavigate(cfg.tab)}
                  className={`surface rounded-2xl p-3.5 text-left transition-transform ${
                    allowed ? 'hover:scale-[1.015] cursor-pointer' : 'opacity-60 cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold text-secondary-c truncate">{DEPT_META[d.code]?.short || d.code}</span>
                    <span className={`w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 ${cfg?.color || 'accent-soft'}`}>
                      <Icon className="w-3.5 h-3.5" />
                    </span>
                  </div>
                  <div className="text-base font-extrabold text-primary-c mt-1.5">{fmtRs(d.monthCollected)}</div>
                  <div className="text-[10px] text-muted-c">Month · {d.monthCount} rec(s)</div>
                  <div className="mt-1.5 pt-1.5 border-t border-c flex items-center justify-between text-[10px]">
                    <span className="text-secondary-c">Today: <strong>{d.todayCount}</strong></span>
                    <span className="font-bold text-emerald-600">{fmtRs(d.todayCollected)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Owner + Partner Monthly Settlement Strip */}
      {canSeeProfit && clinicData?.partnerSplit && (
        <div className="surface rounded-2xl p-4 grid grid-cols-1 md:grid-cols-4 gap-3 items-center">
          <div>
            <div className="text-[11px] font-bold uppercase text-muted-c">Monthly Combined Expenses</div>
            <div className="text-lg font-extrabold text-red-600">{fmtRs(ov?.totalMonthlyExpenses)}</div>
            <div className="text-[11px] text-secondary-c">Across all clinic departments</div>
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase text-muted-c">Combined Net Profit</div>
            <div className="text-lg font-extrabold text-emerald-600">{fmtRs(ov?.totalMonthlyNetProfit)}</div>
            <div className="text-[11px] text-secondary-c">Income minus Med Cost &amp; Expenses</div>
          </div>
          <div className="surface-2 rounded-xl px-3.5 py-2.5">
            <div className="text-[11px] font-bold text-teal-700">
              Dr. Manzar ({clinicData.partnerSplit.ownerSharePct}%)
            </div>
            <div className="text-base font-extrabold text-primary-c">{fmtRs(clinicData.partnerSplit.ownerShareAmount)}</div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('expenses')}
            className="surface-2 rounded-xl px-3.5 py-2.5 text-left hover:border-current transition-colors"
          >
            <div className="text-[11px] font-bold text-indigo-700">
              {clinicData.partnerSplit.partnerName} ({clinicData.partnerSplit.partnerSharePct}%) →
            </div>
            <div className="text-base font-extrabold text-primary-c">{fmtRs(clinicData.partnerSplit.partnerShareAmount)}</div>
          </button>
        </div>
      )}

      {/* Pharmacy & Operations Alert KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <button
          type="button"
          onClick={() => onNavigate('purchases')}
          className="surface rounded-2xl p-4 text-left hover:scale-[1.01] transition-transform"
        >
          <div className="flex items-center justify-between text-xs text-muted-c">
            <span>Today&apos;s Purchase</span>
            <Truck className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-xl font-extrabold text-primary-c mt-1">{fmtRs(kpis.todayPurchase)}</div>
          <div className="text-xs text-secondary-c mt-0.5">{kpis.todayPurchaseCount} supplier bill(s)</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('stock', 'LOW')}
          className="surface rounded-2xl p-4 text-left hover:scale-[1.01] transition-transform"
        >
          <div className="flex items-center justify-between text-xs text-muted-c">
            <span>Low / Out Stock</span>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl font-extrabold text-amber-600 mt-1">
            {kpis.lowStockCount} Low · {kpis.outOfStockCount} Out
          </div>
          <div className="text-xs text-secondary-c mt-0.5">{kpis.totalActiveMedicines} active items</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('stock', 'NEAR_EXPIRY')}
          className="surface rounded-2xl p-4 text-left hover:scale-[1.01] transition-transform"
        >
          <div className="flex items-center justify-between text-xs text-muted-c">
            <span>Expiry Alerts (FEFO)</span>
            <Clock className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-xl font-extrabold text-rose-600 mt-1">
            {kpis.nearExpiryCount} Near · {kpis.expiredCount} Exp
          </div>
          <div className="text-xs text-secondary-c mt-0.5">Expired blocked at POS</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('udhaar')}
          className="surface rounded-2xl p-4 text-left hover:scale-[1.01] transition-transform"
        >
          <div className="flex items-center justify-between text-xs text-muted-c">
            <span>Udhaar Receivable</span>
            <Wallet className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl font-extrabold text-red-600 mt-1">
            {fmtRs(ov ? ov.totalOutstandingUdhaar : kpis.totalUdhaarReceivable)}
          </div>
          <div className="text-xs text-secondary-c mt-0.5">
            {ov ? ov.udhaarDebtorsCount : kpis.udhaarCustomersCount} account(s)
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(isOwner ? 'owner' : 'reports')}
          className="surface rounded-2xl p-4 text-left hover:scale-[1.01] transition-transform col-span-2 lg:col-span-1"
        >
          <div className="flex items-center justify-between text-xs text-muted-c">
            <span>Pending Approvals</span>
            <CheckSquare className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-xl font-extrabold text-primary-c mt-1">
            {kpis.pendingApprovalsCount} Request(s)
          </div>
          <div className="text-xs text-secondary-c mt-0.5">Returns / Adjustments</div>
        </button>
      </div>

      {/* Recent Clinic Visits + 7-Day Trend + Top Medicines */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="surface rounded-2xl p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-primary-c">7-Day Pharmacy Sales Trend</h3>
              <p className="text-xs text-muted-c">Live database totals (zero hardcoded multipliers)</p>
            </div>
            <span className="badge-accent text-xs font-semibold px-2.5 py-1 rounded-full">Live DB</span>
          </div>
          <div className="grid grid-cols-7 gap-2 items-end h-44 pt-4">
            {trend.map((pt: any) => {
              const pct = Math.max(6, Math.round((pt.sales / maxTrend) * 100));
              return (
                <div key={pt.date} className="flex flex-col items-center gap-1.5 h-full justify-end">
                  <div className="text-[10px] font-semibold text-secondary-c truncate max-w-full">
                    {pt.sales > 0 ? Math.round(pt.sales) : '0'}
                  </div>
                  <div className="w-full max-w-[38px] bg-black/5 dark:bg-white/5 rounded-t-lg h-full flex items-end overflow-hidden">
                    <div
                      className="w-full rounded-t-lg transition-all"
                      style={{ height: `${pct}%`, background: 'var(--accent)' }}
                      title={`${pt.date}: ${fmtRs(pt.sales)} (${pt.invoices} invoices)`}
                    />
                  </div>
                  <div className="text-[10px] text-muted-c font-medium">{pt.label}</div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="surface rounded-2xl p-5">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-bold text-primary-c">Recent Clinic &amp; Maternity Visits</h3>
            <button type="button" onClick={() => onNavigate('patients')} className="text-[11px] font-bold accent-text hover:underline">
              Patients →
            </button>
          </div>
          <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
            {(clinicData?.recentClinic || []).length === 0 ? (
              <div className="text-xs text-muted-c py-6 text-center">No clinic visits yet.</div>
            ) : (
              clinicData.recentClinic.slice(0, 6).map((r: any) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onOpenPatientHistory?.(r.patient_id)}
                  className="w-full text-left surface-2 rounded-xl px-3 py-2 flex items-center justify-between gap-2 hover:border-current transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full ${DEPT_META[r.department]?.bg || 'accent-soft'}`}>
                        {DEPT_META[r.department]?.short || r.department}
                      </span>
                      <span className="text-xs font-bold text-primary-c truncate">{r.patient_name}</span>
                    </div>
                    <div className="text-[10px] text-muted-c truncate mt-0.5">{r.title}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-extrabold text-emerald-600">{fmtRs(r.paid_amount)}</div>
                    {r.due_amount > 0 && <div className="text-[10px] font-bold text-red-600">Due {fmtRs(r.due_amount)}</div>}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Owner Daily Staff Summary */}
      {isOwner && (
        <div className="surface rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold text-primary-c">
                Owner Daily Staff Summary ({kpis.today})
              </h3>
              <p className="text-xs text-muted-c">
                Aaj kis staff ne kitni Sales, kitni Purchase Entries, aur kitni nayi Medicines add kin
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('owner')}
              className="text-xs font-semibold hover:underline"
              style={{ color: 'var(--accent)' }}
            >
              Open Full Audit Trail →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-c text-muted-c text-left">
                  <th className="py-2 pr-3">Staff Member</th>
                  <th className="py-2 px-3">Role</th>
                  <th className="py-2 px-3 text-right">Sales Count</th>
                  <th className="py-2 px-3 text-right">Sales Amount</th>
                  <th className="py-2 px-3 text-right">Purchase Entries</th>
                  <th className="py-2 px-3 text-right">New Medicines</th>
                  <th className="py-2 pl-3 text-right">Audit Actions</th>
                </tr>
              </thead>
              <tbody>
                {staffSummary.map((s: any) => (
                  <tr key={s.id} className="border-b border-c last:border-0">
                    <td className="py-2.5 pr-3 font-semibold text-primary-c">{s.full_name}</td>
                    <td className="py-2.5 px-3">
                      <span className="badge-accent px-2 py-0.5 rounded-full text-[11px] font-semibold">
                        {s.role}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold">{s.sales_count}</td>
                    <td className="py-2.5 px-3 text-right font-bold">{fmtRs(s.sales_amount)}</td>
                    <td className="py-2.5 px-3 text-right">{s.purchase_entries_count}</td>
                    <td className="py-2.5 px-3 text-right">{s.new_medicines_count}</td>
                    <td className="py-2.5 pl-3 text-right text-muted-c">{s.total_activities_today}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Alerts + Top Selling + Active Modules */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="surface rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-primary-c">Stock, FEFO Alerts &amp; Top Medicines</h3>
            <button
              type="button"
              onClick={() => onNavigate('stock', 'LOW')}
              className="text-xs font-semibold hover:underline"
              style={{ color: 'var(--accent)' }}
            >
              Manage Stock →
            </button>
          </div>
          <div className="space-y-2">
            {alerts.outOfStock.map((m: any) => (
              <div key={`out-${m.id}`} className="surface-2 rounded-xl px-3 py-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-primary-c">{m.name}</span>
                <span className="px-2 py-0.5 rounded-full bg-red-500/15 text-red-600 font-bold">Out of Stock (0)</span>
              </div>
            ))}
            {alerts.lowStock.map((m: any) => (
              <div key={`low-${m.id}`} className="surface-2 rounded-xl px-3 py-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-primary-c">{m.name}</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 font-bold">
                  Low: {m.usable_qty} {m.base_unit}
                </span>
              </div>
            ))}
            {alerts.nearExpiry.slice(0, 3).map((m: any) => (
              <div key={`exp-${m.id}`} className="surface-2 rounded-xl px-3 py-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-primary-c">{m.name}</span>
                <span className="px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-600 font-bold">
                  FEFO Exp: {m.next_expiry}
                </span>
              </div>
            ))}
            {topMedicines.slice(0, 3).map((m: any, i: number) => (
              <div key={`top-${i}`} className="surface-2 rounded-xl px-3 py-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-primary-c truncate">Top: {m.medicine_name}</span>
                <span className="font-extrabold accent-text">{fmtRs(m.revenue)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="surface rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-3">
            <Layers className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <h3 className="text-sm font-bold text-primary-c">Active Clinic &amp; Maternity ERP Modules</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {modules.map((mod) => (
              <div key={mod.code} className="surface-2 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-primary-c truncate">{mod.name}</div>
                  <div className="text-[10px] text-muted-c truncate">{mod.description}</div>
                </div>
                {mod.is_enabled ? (
                  <span className="badge-accent px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0">ACTIVE</span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-black/5 text-muted-c shrink-0">
                    <Lock className="w-3 h-3" /> Off
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
