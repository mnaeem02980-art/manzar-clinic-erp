import React, { useEffect, useState } from 'react';
import { ShieldCheck, Lock, User, Sparkles, AlertCircle, Eye, EyeOff, Wifi, WifiOff } from 'lucide-react';
import { apiRequest, isFirebaseCloudMode, setToken, type AuthUser, type ClinicInfo, type ModuleItem } from '../lib/api';
import { isNetworkReachable, subscribeNetworkReachability, subscribeOfflineReady } from '../lib/liveUpdater';
import { subscribeOfflineDataProgress } from '../lib/firebaseEngine';
import { DisplayModeButton } from './DisplayModeButton';

interface Props {
  theme: string;
  onThemeChange: (id: string) => void;
  onLoginSuccess: (data: { user: AuthUser; modules: ModuleItem[]; clinic: ClinicInfo }) => void;
}

const DEMO_USERS = [
  { label: 'Dr. Manzar (Owner)', user: 'owner', pass: 'Owner@123', badge: 'Full Control + Profit + Audit' },
  { label: 'Dr. Tariq (Partner)', user: 'partner', pass: 'Partner@123', badge: 'All 7 Depts + Partner Profit' },
  { label: 'Sana (Clinic Desk)', user: 'reception', pass: 'Reception@123', badge: 'OPD, Lab, USG, Surgery, SVD' },
  { label: 'Bilal (Pharmacist)', user: 'bilal', pass: 'Bilal@123', badge: 'POS + Stock (No Cost/Delete)' },
  { label: 'Ahmed (Purchase)', user: 'ahmed', pass: 'Ahmed@123', badge: 'Purchases + Suppliers + Stock' },
];

export const LoginView: React.FC<Props> = ({ theme, onThemeChange, onLoginSuccess }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showQuickFill, setShowQuickFill] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isOnline, setIsOnline] = useState<boolean>(() => isNetworkReachable());
  const [swReady, setSwReady] = useState(false);
  const [offlineCols, setOfflineCols] = useState({ cachedCols: 0, totalCols: 21, ready: false });

  useEffect(() => {
    const unsubNet = subscribeNetworkReachability(setIsOnline);
    const unsubSw = subscribeOfflineReady(setSwReady);
    const unsubProg = isFirebaseCloudMode() ? subscribeOfflineDataProgress(setOfflineCols) : () => {};
    return () => {
      unsubNet();
      unsubSw();
      unsubProg();
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{
        token: string;
        user: AuthUser;
        modules: ModuleItem[];
        clinic: ClinicInfo;
      }>('/api/auth/login', {
        method: 'POST',
        body: { username, password },
      });
      setToken(res.token);
      onLoginSuccess({ user: res.user, modules: res.modules, clinic: res.clinic });
    } catch (err: any) {
      setError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4">
      {/* 1-Click Complete Color Display Mode Bar */}
      <div className="surface rounded-2xl px-4 py-2.5 mb-5 flex flex-wrap items-center justify-between gap-3 max-w-4xl w-full">
        <div className="text-xs font-semibold text-secondary-c">
          Ek click par poori screen ka color mode badlein (10 Light &amp; Dark Display Modes):
        </div>
        <DisplayModeButton theme={theme} onThemeChange={onThemeChange} />
      </div>

      <div className="surface rounded-3xl max-w-4xl w-full overflow-hidden grid grid-cols-1 md:grid-cols-5">
        {/* Left Branding Panel */}
        <div className="hero-banner p-7 md:col-span-2 flex flex-col justify-between gap-5">
          <div className="flex flex-col items-center md:items-start text-center md:text-left">
            <img
              src="/owner-profile.jpg"
              alt="Dr. Manzar — Owner, Manzar General Clinic & Maternity Home"
              className="w-28 h-28 rounded-full object-cover ring-4 ring-white/40 shadow-xl mb-4 bg-white"
            />
            <div className="inline-flex items-center gap-2 bg-white/15 backdrop-blur px-3 py-1 rounded-full text-xs font-semibold mb-3">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Complete Clinic, Maternity &amp; Pharmacy ERP</span>
            </div>
            <h1 className="text-2xl font-extrabold leading-tight">
              Manzar General Clinic &amp; Maternity Home
            </h1>
            <p className="text-sm text-white/85 mt-2">
              OPD · Lab · Ultrasound · Surgery · SVD · Nebulization · Pharmacy
            </p>
          </div>

          <div className="space-y-2.5 text-xs text-white/90">
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Owner, Business Partner &amp; Staff Individual Logins + CNIC Privacy</span>
            </div>
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Unified Patient History Timeline across ALL 7 Clinic Departments</span>
            </div>
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Udhaar Khata · Dept Expenses · Partner Net Profit Split · Cloud Backup</span>
            </div>
          </div>
        </div>

        {/* Right Login Form */}
        <div className="p-7 md:col-span-3 flex flex-col justify-center">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-bold text-primary-c">Staff Sign In</h2>
            <span
              data-testid="login-network-badge"
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                isOnline
                  ? 'bg-emerald-500/15 text-emerald-700'
                  : 'bg-amber-500/15 text-amber-700'
              }`}
            >
              {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {isOnline
                ? swReady && (!isFirebaseCloudMode() || offlineCols.ready)
                  ? 'Online · 100% Offline Ready'
                  : isFirebaseCloudMode() && offlineCols.cachedCols > 0
                  ? `Caching Offline (${offlineCols.cachedCols}/${offlineCols.totalCols})...`
                  : 'Online · Preparing Offline...'
                : 'Offline Mode · Cached Login Works'}
            </span>
          </div>
          <p className="text-sm text-secondary-c mt-1">
            Har staff apna alag username aur password istemal kare (shared login allowed nahi).
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-sm flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="login-username" className="block text-xs font-semibold text-secondary-c mb-1.5">
                Username
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-muted-c absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="login-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="input-field pl-9"
                  placeholder="e.g. owner, bilal, ahmed"
                  autoComplete="username"
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-semibold text-secondary-c mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-muted-c absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input-field pl-9 pr-10"
                  placeholder="Enter password"
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-c hover:text-primary-c p-1"
                  aria-label="Toggle password visibility"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-accent w-full py-2.5 rounded-xl font-semibold text-sm shadow-sm"
            >
              {loading ? 'Signing in...' : 'Sign In to Clinic ERP'}
            </button>
          </form>

          {/* Collapsible Quick-Fill Test Accounts (Hidden by default for real clinic privacy!) */}
          <div className="mt-6 pt-4 border-t border-c">
            <button
              type="button"
              onClick={() => setShowQuickFill((v) => !v)}
              className="text-xs font-semibold text-muted-c hover:text-primary-c transition-colors"
            >
              {showQuickFill ? 'Hide Quick-Fill Role Accounts ▲' : 'Staff / Role Quick-Fill Helper (Testing) ▼'}
            </button>
            {showQuickFill && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-2.5">
                {DEMO_USERS.map((d) => (
                  <button
                    key={d.user}
                    type="button"
                    onClick={() => {
                      setUsername(d.user);
                      setPassword(d.pass);
                      setError('');
                    }}
                    className="surface-2 rounded-xl p-2.5 text-left hover:border-current transition-colors"
                  >
                    <div className="text-xs font-bold text-primary-c">{d.label}</div>
                    <div className="text-[11px] font-mono text-muted-c mt-0.5">@{d.user}</div>
                    <div className="text-[10px] text-secondary-c mt-1">{d.badge}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
