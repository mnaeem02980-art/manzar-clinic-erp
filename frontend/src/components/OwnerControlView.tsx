import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  UserPlus,
  Database,
  Download,
  Lock,
  Settings,
  AlertCircle,
  Printer,
  Copy,
  KeyRound,
  Edit3,
  Check,
} from 'lucide-react';
import {
  apiRequest,
  triggerDownload,
  isFirebaseCloudMode,
  ALL_MODULE_PERMISSIONS,
  ROLE_DEFAULT_MODULES,
  type ModuleItem,
  type UserRole,
} from '../lib/api';
import { getCloudCacheStats } from '../lib/firebaseEngine';
import { usePrintStudio } from '../lib/printContext';

interface Props {
  modules: ModuleItem[];
  autoOpenNewStaff?: boolean;
  onAutoOpenConsumed?: () => void;
}

export const OwnerControlView: React.FC<Props> = ({
  modules,
  autoOpenNewStaff = false,
  onAutoOpenConsumed,
}) => {
  const [approvals, setApprovals] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>(null);
  const [auditUserFilter, setAuditUserFilter] = useState('ALL');
  const [showNewStaff, setShowNewStaff] = useState(false);
  const [newStaff, setNewStaff] = useState<{
    username: string;
    fullName: string;
    role: UserRole;
    phone: string;
    password: string;
    maxDiscountPct: number;
    allowedModules: string[];
    canViewCnic: boolean;
  }>({
    username: '',
    fullName: '',
    role: 'PHARMACIST',
    phone: '',
    password: '',
    maxDiscountPct: 5,
    allowedModules: ROLE_DEFAULT_MODULES.PHARMACIST,
    canViewCnic: false,
  });
  const [accessEditUser, setAccessEditUser] = useState<any>(null);
  const [accessMods, setAccessMods] = useState<string[]>([]);
  const [accessCnic, setAccessCnic] = useState(false);
  const [editStaffTarget, setEditStaffTarget] = useState<any>(null);
  const [editStaffForm, setEditStaffForm] = useState({ fullName: '', phone: '', role: 'PHARMACIST' as UserRole, maxDiscountPct: '5' });
  const [createdLoginCard, setCreatedLoginCard] = useState<{
    fullName: string;
    username: string;
    password: string;
    role: string;
  } | null>(null);
  const [resetStaffTarget, setResetStaffTarget] = useState<any>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [copiedLogin, setCopiedLogin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [storageHealth, setStorageHealth] = useState<{
    usageMb: number;
    quotaMb: number;
    persisted: boolean;
    docsCached: number;
    pendingCols: number;
    online: boolean;
  } | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const { openPrintStudio } = usePrintStudio();

  const load = async (uid = auditUserFilter) => {
    setError('');
    setLoading(true);
    try {
      const [apRes, uRes, audRes, setRes] = await Promise.all([
        apiRequest('/api/pharmacy/approvals').catch(() => ({ approvals: [] })),
        apiRequest('/api/core/users'),
        apiRequest(`/api/core/audit?userId=${uid}&limit=100`).catch(() => ({ logs: [] })),
        apiRequest('/api/core/settings').catch(() => null),
      ]);
      setApprovals(apRes.approvals || []);
      setUsers(uRes.users || []);
      setAuditLogs(audRes.logs || []);
      if (setRes) setSettings(setRes);
    } catch (e: any) {
      setError(e.message || 'Failed to load Owner Control data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const checkStorage = async () => {
      try {
        const est = navigator.storage?.estimate ? await navigator.storage.estimate() : { usage: 0, quota: 0 };
        const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : false;
        const stats = isFirebaseCloudMode() ? getCloudCacheStats() : { totalDocsCached: 0, pendingCollections: 0 };
        setStorageHealth({
          usageMb: Math.round(((est.usage || 0) / (1024 * 1024)) * 10) / 10,
          quotaMb: Math.round((est.quota || 0) / (1024 * 1024)),
          persisted,
          docsCached: stats.totalDocsCached,
          pendingCols: stats.pendingCollections,
          online: navigator.onLine,
        });
      } catch {
        // ignore
      }
    };
    checkStorage();
  }, []);

  useEffect(() => {
    if (autoOpenNewStaff) {
      setShowNewStaff(true);
      onAutoOpenConsumed?.();
    }
  }, [autoOpenNewStaff]);

  const portalUrl = typeof window !== 'undefined' ? window.location.origin : 'https://manzar-clinic-erp-pk.web.app';

  const copyWhatsAppLogin = (info: { fullName: string; username: string; password: string; role: string }) => {
    const msg =
      `Manzar General Clinic & Maternity Home — Staff Login\n` +
      `Portal Link: ${portalUrl}\n` +
      `Staff Name: ${info.fullName}\n` +
      `Role: ${info.role}\n` +
      `Username: ${info.username}\n` +
      `Password: ${info.password}\n` +
      `(Is personal login se medicine enter aur sale karein — har entry aap ke naam par auto-record hogi)`;
    navigator.clipboard?.writeText(msg).catch(() => {});
    setCopiedLogin(true);
    setTimeout(() => setCopiedLogin(false), 2500);
  };

  const handleResetStaffPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetStaffTarget || resetPasswordVal.length < 6) return;
    setError('');
    try {
      await apiRequest(`/api/core/users/${resetStaffTarget.id}`, {
        method: 'PATCH',
        body: { newPassword: resetPasswordVal, unlock: true },
      });
      const card = {
        fullName: resetStaffTarget.full_name,
        username: resetStaffTarget.username,
        password: resetPasswordVal,
        role: resetStaffTarget.role,
      };
      setResetStaffTarget(null);
      setResetPasswordVal('');
      setCreatedLoginCard(card);
      setNotice(`New password set for ${card.fullName} — share via WhatsApp below.`);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const decideApproval = async (id: number, decision: 'APPROVED' | 'REJECTED') => {
    setError('');
    try {
      await apiRequest(`/api/pharmacy/approvals/${id}/decide`, {
        method: 'POST',
        body: { decision, reviewNote: `${decision} by Owner` },
      });
      setNotice(`Approval request #${id} ${decision}.`);
      load();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const createStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const snapshot = {
        fullName: newStaff.fullName,
        username: newStaff.username.trim().toLowerCase(),
        password: newStaff.password,
        role: newStaff.role,
      };
      await apiRequest('/api/core/users', { method: 'POST', body: newStaff });
      setShowNewStaff(false);
      setNewStaff({
        username: '',
        fullName: '',
        role: 'PHARMACIST',
        phone: '',
        password: '',
        maxDiscountPct: 5,
        allowedModules: ROLE_DEFAULT_MODULES.PHARMACIST,
        canViewCnic: false,
      });
      setCreatedLoginCard(snapshot);
      setNotice(`Login "${snapshot.username}" (${snapshot.role}) created with custom module access!`);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openAccessEditor = (u: any) => {
    setAccessEditUser(u);
    const saved = Array.isArray(u.allowed_modules_list) && u.allowed_modules_list.length > 0
      ? u.allowed_modules_list
      : ROLE_DEFAULT_MODULES[u.role as UserRole] || [];
    setAccessMods(saved);
    setAccessCnic(Boolean(u.can_view_cnic));
  };

  const saveAccessChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessEditUser) return;
    setError('');
    try {
      await apiRequest(`/api/core/users/${accessEditUser.id}`, {
        method: 'PATCH',
        body: { allowedModules: accessMods, canViewCnic: accessCnic },
      });
      setNotice(`Module access & CNIC privacy updated for ${accessEditUser.full_name}.`);
      setAccessEditUser(null);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const saveEditStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editStaffTarget) return;
    setError('');
    try {
      await apiRequest(`/api/core/users/${editStaffTarget.id}`, {
        method: 'PATCH',
        body: {
          fullName: editStaffForm.fullName,
          phone: editStaffForm.phone,
          role: editStaffForm.role,
          maxDiscountPct: Number(editStaffForm.maxDiscountPct) || 0,
        },
      });
      setNotice(`Updated account "${editStaffForm.fullName}" successfully.`);
      setEditStaffTarget(null);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const toggleStaffActive = async (u: any) => {
    setError('');
    try {
      await apiRequest(`/api/core/users/${u.id}`, {
        method: 'PATCH',
        body: { isActive: !u.is_active },
      });
      setNotice(`${u.full_name} ${u.is_active ? 'deactivated' : 'activated'}.`);
      load();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/core/settings', { method: 'PUT', body: settings });
      setNotice('Clinic settings saved and logged.');
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const pendingApprovals = approvals.filter((a) => a.status === 'PENDING');

  return (
    <div className="space-y-4">
      <div className="surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5" style={{ color: 'var(--accent)' }} />
            <h2 className="text-lg font-extrabold text-primary-c">
              Owner Control, Staff &amp; Tamper-Proof Audit Trail
            </h2>
          </div>
          <p className="text-xs text-muted-c">
            Immutable before → after audit log (DB-trigger protected) · Approvals · Individual Staff Accounts · Backups.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              openPrintStudio({
                title: 'PERMANENT STAFF ACTIVITY & AUDIT TRAIL REPORT',
                subtitle: 'Tamper-proof audit records (Zero Delete Allowed)',
                defaultFormat: 'a4-landscape',
                filename: 'manzar-staff-audit-trail',
                meta: [
                  { label: 'Entries Included', value: String(auditLogs.length) },
                  { label: 'Staff Filter', value: auditUserFilter === 'ALL' ? 'All Staff' : `Staff #${auditUserFilter}` },
                ],
                headers: ['Date & Time (PKT)', 'Staff & Role', 'Action', 'Details'],
                rows: auditLogs.map((l) => [
                  String(l.created_at || '').replace('T', ' ').slice(0, 19),
                  `${l.actor_name} (${l.actor_role})`,
                  l.action,
                  l.summary,
                ]),
              })
            }
            className="surface-2 px-3 py-2 rounded-xl text-xs font-bold text-primary-c inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" /> Edit &amp; Print Audit
          </button>
          <button
            type="button"
            onClick={() => triggerDownload('/api/core/backup/json')}
            className="btn-accent px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Backup JSON
          </button>
          {!isFirebaseCloudMode() && (
            <button
              type="button"
              onClick={() => triggerDownload('/api/core/backup/sqlite')}
              className="surface-2 px-3 py-2 rounded-xl text-xs font-bold text-primary-c inline-flex items-center gap-1.5"
            >
              <Database className="w-3.5 h-3.5" /> Backup SQLite (.db)
            </button>
          )}
        </div>
      </div>

      {notice && <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 text-xs font-semibold">{notice}</div>}
      {error && (
        <div role="alert" className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {loading && users.length === 0 && (
        <div className="surface rounded-2xl p-5 text-center text-xs text-muted-c">
          Loading Owner Control, Staff Logins &amp; Audit Trail...
        </div>
      )}

      {/* High-Scale Offline Engine & Cloud Auto-Sync Health Strip */}
      {storageHealth && (
        <div className="surface rounded-2xl p-4 grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="surface-2 rounded-xl p-3">
            <div className="text-[10px] font-bold uppercase text-muted-c">Connection &amp; Engine</div>
            <div className={`font-extrabold mt-0.5 ${storageHealth.online ? 'text-emerald-600' : 'text-amber-600'}`}>
              {storageHealth.online ? 'Online + Offline Ready' : 'Offline Mode Active'}
            </div>
            <div className="text-[10px] text-muted-c">Unlimited Local Cache</div>
          </div>
          <div className="surface-2 rounded-xl p-3">
            <div className="text-[10px] font-bold uppercase text-muted-c">Offline Database Cache</div>
            <div className="font-extrabold text-primary-c mt-0.5">
              {storageHealth.docsCached > 0 ? `${storageHealth.docsCached.toLocaleString()} Records` : 'Local SQLite WAL'}
            </div>
            <div className="text-[10px] text-muted-c">
              {storageHealth.persisted ? 'Persistent Storage Locked' : 'Browser IndexedDB Active'}
            </div>
          </div>
          <div className="surface-2 rounded-xl p-3">
            <div className="text-[10px] font-bold uppercase text-muted-c">Device Storage Quota</div>
            <div className="font-extrabold text-primary-c mt-0.5">
              {storageHealth.usageMb} MB used
            </div>
            <div className="text-[10px] text-muted-c">
              {storageHealth.quotaMb > 0 ? `of ${(storageHealth.quotaMb / 1024).toFixed(1)} GB free quota` : 'Unlimited capacity'}
            </div>
          </div>
          <div className="surface-2 rounded-xl p-3">
            <div className="text-[10px] font-bold uppercase text-muted-c">Cloud Auto-Sync Queue</div>
            <div className={`font-extrabold mt-0.5 ${storageHealth.pendingCols > 0 ? 'text-sky-600' : 'text-emerald-600'}`}>
              {storageHealth.pendingCols > 0 ? `${storageHealth.pendingCols} Pending Sync` : '100% Synced'}
            </div>
            <div className="text-[10px] text-muted-c">Auto-uploads on reconnect</div>
          </div>
        </div>
      )}

      {/* Pending Owner Approvals Queue */}
      <div className="surface rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-primary-c">
            Pending Owner Approvals ({pendingApprovals.length})
          </h3>
          <span className="text-[11px] text-muted-c">Adjustments, Returns, Cancellations &amp; Write-offs</span>
        </div>
        {pendingApprovals.length === 0 ? (
          <div className="surface-2 rounded-xl p-4 text-xs text-muted-c text-center">
            All caught up — no pending approval requests.
          </div>
        ) : (
          <div className="space-y-2">
            {pendingApprovals.map((ap) => (
              <div key={ap.id} className="surface-2 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 font-bold text-[10px]">
                      {ap.request_type}
                    </span>
                    <span className="font-bold text-primary-c">{ap.summary}</span>
                  </div>
                  <div className="text-[11px] text-muted-c mt-1">
                    Reason: <strong>{ap.reason || '—'}</strong> · Requested by {ap.requested_by_name || 'Staff'} at {String(ap.requested_at || '').replace('T', ' ').slice(0, 19)}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => decideApproval(ap.id, 'APPROVED')}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold inline-flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => decideApproval(ap.id, 'REJECTED')}
                    className="px-3 py-1.5 rounded-xl bg-rose-600 text-white font-bold inline-flex items-center gap-1"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Staff Accounts + Clinic Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
        <div className="surface rounded-2xl p-4 lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-primary-c">Staff Logins (Har Staff Ka Alag Login)</h3>
              <p className="text-[11px] text-muted-c">
                Jo staff login kar ke medicine enter ya sale karega, uska naam Stock, Today&apos;s Sold aur Audit mein automatically show hoga.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowNewStaff(true)}
              className="btn-accent px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1"
            >
              <UserPlus className="w-3.5 h-3.5" /> Create Staff Login
            </button>
          </div>

          <div className="surface-2 rounded-xl p-3 text-[11px] text-secondary-c space-y-1">
            <div className="font-bold text-primary-c">Staff ko Login Dene Ka 3-Step Tareeqa:</div>
            <div>1. <strong>+ Create Staff Login</strong> par click karein — Staff ka Name, Username, Password aur Role (Pharmacist / Purchase Staff) set karein.</div>
            <div>2. <strong>Copy WhatsApp Login</strong> click kar ke staff ko Portal Link + Username + Password bhej dein.</div>
            <div>3. Staff apne phone/PC se login kar ke jab bhi medicine <strong>enter</strong> ya <strong>sale</strong> karega, uska naam har jagah automatically record hoga!</div>
          </div>

          <div className="space-y-2">
            {users.map((u) => (
              <div key={u.id} className="surface-2 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  {u.role === 'OWNER' ? (
                    <img
                      src="/owner-profile.jpg"
                      alt={u.full_name}
                      className="w-10 h-10 rounded-full object-cover ring-2 ring-teal-500/60 shrink-0 bg-white"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full accent-soft flex items-center justify-center text-xs font-extrabold shrink-0">
                      {String(u.full_name || 'ST').slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="font-bold text-primary-c">
                      {u.full_name} <span className="font-mono text-muted-c">(@{u.username})</span>
                    </div>
                    <div className="text-[11px] text-muted-c">
                      Role: <strong>{u.role}</strong> · Max Disc: {u.max_discount_pct}% · CNIC:{' '}
                      <strong className={u.can_view_cnic ? 'text-emerald-600' : 'text-amber-600'}>
                        {u.can_view_cnic ? 'Authorized' : 'Masked'}
                      </strong>
                      {Array.isArray(u.allowed_modules_list) && u.allowed_modules_list.length > 0 && (
                        <span> · {u.allowed_modules_list.length} Modules</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      u.is_active ? 'bg-emerald-500/15 text-emerald-600' : 'bg-rose-500/15 text-rose-600'
                    }`}
                  >
                    {u.is_active ? 'Active' : 'Deactivated'}
                  </span>
                  {u.role !== 'OWNER' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setEditStaffTarget(u);
                          setEditStaffForm({
                            fullName: u.full_name || '',
                            phone: u.phone || '',
                            role: u.role as UserRole,
                            maxDiscountPct: String(u.max_discount_pct ?? 5),
                          });
                        }}
                        className="surface px-2.5 py-1 rounded-lg font-semibold inline-flex items-center gap-1"
                        title="Edit Staff Name, Role, Phone & Max Discount"
                      >
                        <Edit3 className="w-3 h-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => openAccessEditor(u)}
                        className="surface px-2.5 py-1 rounded-lg font-semibold inline-flex items-center gap-1"
                        title="Configure Module Access & CNIC Privacy"
                      >
                        <ShieldCheck className="w-3 h-3" /> Access / CNIC
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResetStaffTarget(u);
                          setResetPasswordVal('');
                        }}
                        className="surface px-2.5 py-1 rounded-lg font-semibold inline-flex items-center gap-1"
                        title="Set New Password & Copy WhatsApp Login"
                      >
                        <KeyRound className="w-3 h-3" /> Password / Share
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleStaffActive(u)}
                        className="surface px-2.5 py-1 rounded-lg font-semibold"
                      >
                        {u.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {settings && (
          <form onSubmit={saveSettings} className="surface rounded-2xl p-4 lg:col-span-5 space-y-2.5">
            <div className="flex items-center gap-1.5">
              <Settings className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <h3 className="text-sm font-bold text-primary-c">Clinic Profile &amp; Alert Settings</h3>
            </div>
            <div>
              <label className="block text-[11px] text-muted-c">Clinic Name</label>
              <input value={settings.clinic_name || ''} onChange={(e) => setSettings({ ...settings, clinic_name: e.target.value })} className="input-field py-1.5" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-muted-c">Phone</label>
                <input value={settings.clinic_phone || ''} onChange={(e) => setSettings({ ...settings, clinic_phone: e.target.value })} className="input-field py-1.5" />
              </div>
              <div>
                <label className="block text-[11px] text-muted-c">Pharmacy License #</label>
                <input value={settings.pharmacy_license_no || ''} onChange={(e) => setSettings({ ...settings, pharmacy_license_no: e.target.value })} className="input-field py-1.5" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-muted-c">Near-Expiry Alert (Days)</label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={7}
                  max={365}
                  placeholder="90"
                  value={settings.near_expiry_days === '' ? '' : settings.near_expiry_days}
                  onChange={(e) => setSettings({ ...settings, near_expiry_days: e.target.value === '' ? '' : Number(e.target.value) })}
                  className="input-field py-1.5"
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted-c">Auto-Logout (Minutes)</label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={5}
                  max={240}
                  placeholder="30"
                  value={settings.auto_logout_minutes === '' ? '' : settings.auto_logout_minutes}
                  onChange={(e) => setSettings({ ...settings, auto_logout_minutes: e.target.value === '' ? '' : Number(e.target.value) })}
                  className="input-field py-1.5"
                />
              </div>
            </div>
            <div className="pt-1 border-t border-c space-y-2">
              <div className="text-[11px] font-bold text-primary-c">Business Partner Monthly Profit Split</div>
              <div>
                <label className="block text-[11px] text-muted-c">Partner Name</label>
                <input value={settings.partner_name || ''} onChange={(e) => setSettings({ ...settings, partner_name: e.target.value })} className="input-field py-1.5" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-muted-c">Owner Share %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={settings.owner_share_pct ?? 50}
                    onChange={(e) => {
                      const v = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                      setSettings({ ...settings, owner_share_pct: v, partner_share_pct: 100 - v });
                    }}
                    className="input-field py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-muted-c">Partner Share %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={settings.partner_share_pct ?? 50}
                    onChange={(e) => {
                      const v = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                      setSettings({ ...settings, partner_share_pct: v, owner_share_pct: 100 - v });
                    }}
                    className="input-field py-1.5"
                  />
                </div>
              </div>
            </div>
            <button type="submit" className="btn-accent w-full py-2 rounded-xl font-bold">
              Save Clinic Settings
            </button>
          </form>
        )}
      </div>

      {/* Immutable Audit Trail */}
      <div className="surface rounded-2xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-emerald-600" />
            <div>
              <h3 className="text-sm font-bold text-primary-c">Permanent Staff Activity &amp; Audit Trail</h3>
              <p className="text-[11px] text-muted-c">Zero Delete Allowed · SQL Triggers block UPDATE &amp; DELETE even for Owner</p>
            </div>
          </div>
          <select
            value={auditUserFilter}
            onChange={(e) => {
              setAuditUserFilter(e.target.value);
              load(e.target.value);
            }}
            className="input-field py-1.5 w-52 text-xs"
            aria-label="Filter Audit by Staff"
          >
            <option value="ALL">All Staff Members</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>{u.full_name}</option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto max-h-96">
          <table className="w-full">
            <thead>
              <tr className="surface-2 border-b border-c text-muted-c text-left">
                <th className="py-2 px-3">Date &amp; Time (PKT)</th>
                <th className="py-2 px-3">Staff</th>
                <th className="py-2 px-3">Action</th>
                <th className="py-2 px-3">Details &amp; Before → After</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((log) => (
                <tr key={log.id} className="border-b border-c last:border-0">
                  <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">
                    {String(log.created_at || '').replace('T', ' ').slice(0, 19)}
                  </td>
                  <td className="py-2 px-3 whitespace-nowrap">
                    <span className="font-bold text-primary-c">{log.actor_name}</span>
                    <div className="text-[10px] text-muted-c">{log.actor_role}</div>
                  </td>
                  <td className="py-2 px-3 whitespace-nowrap">
                    <span className="badge-accent px-2 py-0.5 rounded-full text-[10px] font-bold">
                      {log.action}
                    </span>
                  </td>
                  <td className="py-2 px-3">
                    <div className="text-primary-c font-medium">{log.summary}</div>
                    {(log.before_json || log.after_json) && (
                      <div className="text-[10px] font-mono text-muted-c mt-0.5 break-all">
                        {log.before_json ? `Before: ${log.before_json} ` : ''}
                        {log.after_json ? `→ After: ${log.after_json}` : ''}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Staff / Business Partner Modal */}
      {showNewStaff && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={createStaff} className="surface rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold text-primary-c">Create Individual Staff / Business Partner Login</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input required placeholder="Username (e.g. tariq, sana)" value={newStaff.username} onChange={(e) => setNewStaff({ ...newStaff, username: e.target.value })} className="input-field" />
              <input required placeholder="Full Name (e.g. Dr. Tariq — Partner)" value={newStaff.fullName} onChange={(e) => setNewStaff({ ...newStaff, fullName: e.target.value })} className="input-field" />
            </div>
            <select
              value={newStaff.role}
              onChange={(e) => {
                const r = e.target.value as UserRole;
                setNewStaff({
                  ...newStaff,
                  role: r,
                  allowedModules: ROLE_DEFAULT_MODULES[r] || [],
                  canViewCnic: r === 'OWNER' || r === 'PARTNER' || r === 'RECEPTION_CLINIC',
                  maxDiscountPct: r === 'OWNER' || r === 'PARTNER' ? 100 : 5,
                });
              }}
              className="input-field"
            >
              <option value="PARTNER">Business Partner (Monitor All 7 Depts + Net Profit + Udhaar — No Delete)</option>
              <option value="RECEPTION_CLINIC">Clinic Reception / Desk (OPD, Lab, Ultrasound, Surgery, SVD, Nebulization)</option>
              <option value="PHARMACIST">Pharmacist (POS + Stock — No Profit/Delete)</option>
              <option value="PURCHASE_STAFF">Purchase Staff (Purchases + Stock)</option>
              <option value="OWNER">Owner / Admin (Full Control)</option>
            </select>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input placeholder="Phone" value={newStaff.phone} onChange={(e) => setNewStaff({ ...newStaff, phone: e.target.value })} className="input-field" />
              <input required type="password" minLength={6} placeholder="Password (min 6 chars)" value={newStaff.password} onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })} className="input-field" />
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <div>
                <label className="block text-[11px] text-muted-c mb-1">Max Allowed Discount %</label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  placeholder="5"
                  value={newStaff.maxDiscountPct === 0 ? '' : newStaff.maxDiscountPct}
                  onChange={(e) => setNewStaff({ ...newStaff, maxDiscountPct: e.target.value === '' ? 0 : Number(e.target.value) })}
                  className="input-field"
                />
              </div>
              <label className="flex items-center gap-2 surface-2 rounded-xl p-2.5 cursor-pointer mt-4">
                <input
                  type="checkbox"
                  checked={newStaff.canViewCnic}
                  onChange={(e) => setNewStaff({ ...newStaff, canViewCnic: e.target.checked })}
                />
                <span className="font-semibold text-primary-c">Allow Full Patient CNIC View</span>
              </label>
            </div>
            <div className="surface-2 rounded-xl p-3 space-y-2">
              <div className="font-bold text-primary-c">Granular Module Access (Limited Access per User):</div>
              <div className="grid grid-cols-2 gap-1.5">
                {ALL_MODULE_PERMISSIONS.map((m) => (
                  <label key={m.code} className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newStaff.allowedModules.includes(m.code)}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...newStaff.allowedModules, m.code]
                          : newStaff.allowedModules.filter((c) => c !== m.code);
                        setNewStaff({ ...newStaff, allowedModules: next });
                      }}
                    />
                    <span>{m.label}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNewStaff(false)} className="surface-2 px-4 py-2 rounded-xl font-bold">Cancel</button>
              <button type="submit" className="btn-accent px-4 py-2 rounded-xl font-bold">Create Account</button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Existing User Granular Access & CNIC Privacy Modal */}
      {accessEditUser && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={saveAccessChanges} className="surface rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold text-primary-c">
              Configure Module Access &amp; CNIC Privacy — {accessEditUser.full_name}
            </h3>
            <label className="flex items-center gap-2 surface-2 rounded-xl p-3 cursor-pointer">
              <input type="checkbox" checked={accessCnic} onChange={(e) => setAccessCnic(e.target.checked)} />
              <span className="font-bold text-primary-c">
                Authorized to View Full Patient CNIC (Unchecked = CNIC Masked as *****-*******-X)
              </span>
            </label>
            <div className="surface-2 rounded-xl p-3 space-y-2">
              <div className="font-bold text-primary-c">Allowed ERP Sections:</div>
              <div className="grid grid-cols-2 gap-1.5">
                {ALL_MODULE_PERMISSIONS.map((m) => (
                  <label key={m.code} className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={accessMods.includes(m.code)}
                      onChange={(e) => {
                        setAccessMods(
                          e.target.checked ? [...accessMods, m.code] : accessMods.filter((c) => c !== m.code)
                        );
                      }}
                    />
                    <span>{m.label}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAccessEditUser(null)} className="surface-2 px-4 py-2 rounded-xl font-bold">Cancel</button>
              <button type="submit" className="btn-accent px-4 py-2 rounded-xl font-bold">Save Access Rules</button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Staff Details Modal */}
      {editStaffTarget && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={saveEditStaff} className="surface rounded-3xl max-w-md w-full p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold text-primary-c">Edit Account — @{editStaffTarget.username}</h3>
            <div>
              <label className="block text-[11px] text-muted-c mb-1">Full Name *</label>
              <input required value={editStaffForm.fullName} onChange={(e) => setEditStaffForm({ ...editStaffForm, fullName: e.target.value })} className="input-field" />
            </div>
            <div>
              <label className="block text-[11px] text-muted-c mb-1">Role</label>
              <select value={editStaffForm.role} onChange={(e) => setEditStaffForm({ ...editStaffForm, role: e.target.value as UserRole })} className="input-field">
                <option value="PARTNER">Business Partner</option>
                <option value="RECEPTION_CLINIC">Clinic Reception / Desk</option>
                <option value="PHARMACIST">Pharmacist</option>
                <option value="PURCHASE_STAFF">Purchase Staff</option>
                <option value="OWNER">Owner / Admin</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-muted-c mb-1">Phone</label>
                <input value={editStaffForm.phone} onChange={(e) => setEditStaffForm({ ...editStaffForm, phone: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-[11px] text-muted-c mb-1">Max Discount %</label>
                <input type="number" min={0} max={100} value={editStaffForm.maxDiscountPct} onChange={(e) => setEditStaffForm({ ...editStaffForm, maxDiscountPct: e.target.value })} className="input-field" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditStaffTarget(null)} className="surface-2 px-4 py-2 rounded-xl font-bold">Cancel</button>
              <button type="submit" className="btn-accent px-4 py-2 rounded-xl font-bold">Save Changes</button>
            </div>
          </form>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetStaffTarget && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleResetStaffPassword} className="surface rounded-3xl max-w-md w-full p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold text-primary-c">
              Set Password &amp; Share Login — {resetStaffTarget.full_name}
            </h3>
            <p className="text-[11px] text-muted-c">
              Username: <strong className="font-mono text-primary-c">{resetStaffTarget.username}</strong> · Role: <strong>{resetStaffTarget.role}</strong>
            </p>
            <input
              required
              minLength={6}
              type="text"
              placeholder="Enter new password (min 6 characters)"
              value={resetPasswordVal}
              onChange={(e) => setResetPasswordVal(e.target.value)}
              className="input-field"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setResetStaffTarget(null)} className="surface-2 px-4 py-2 rounded-xl font-bold">Cancel</button>
              <button type="submit" className="btn-accent px-4 py-2 rounded-xl font-bold">Save &amp; Show Share Card</button>
            </div>
          </form>
        </div>
      )}

      {/* Ready-to-Share Staff Login Slip Modal (1-Click WhatsApp Copy + Print!) */}
      {createdLoginCard && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="surface rounded-3xl max-w-md w-full p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-emerald-600 inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-5 h-5" /> Staff Login Ready to Share!
              </h3>
              <button type="button" onClick={() => setCreatedLoginCard(null)} className="text-muted-c font-bold">
                Close
              </button>
            </div>
            <div className="surface-2 rounded-2xl p-4 space-y-1.5 font-mono text-xs">
              <div><span className="text-muted-c">Portal:</span> <strong className="text-primary-c break-all">{portalUrl}</strong></div>
              <div><span className="text-muted-c">Staff:</span> <strong className="text-primary-c">{createdLoginCard.fullName}</strong></div>
              <div><span className="text-muted-c">Role:</span> <strong className="text-primary-c">{createdLoginCard.role}</strong></div>
              <div><span className="text-muted-c">Username:</span> <strong className="text-primary-c">{createdLoginCard.username}</strong></div>
              <div><span className="text-muted-c">Password:</span> <strong className="text-primary-c">{createdLoginCard.password}</strong></div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => copyWhatsAppLogin(createdLoginCard)}
                className="btn-accent flex-1 py-2.5 rounded-xl font-bold inline-flex items-center justify-center gap-1.5"
              >
                {copiedLogin ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedLogin ? 'Copied for WhatsApp!' : 'Copy for WhatsApp'}
              </button>
              <button
                type="button"
                onClick={() =>
                  openPrintStudio({
                    title: 'STAFF PORTAL LOGIN CREDENTIALS',
                    subtitle: `Personal Individual Login — ${createdLoginCard.fullName}`,
                    defaultFormat: 'a5',
                    filename: `staff-login-${createdLoginCard.username}`,
                    meta: [
                      { label: 'Portal Link', value: portalUrl },
                      { label: 'Staff Name', value: createdLoginCard.fullName },
                      { label: 'Role', value: createdLoginCard.role },
                    ],
                    headers: ['Field', 'Value'],
                    rows: [
                      ['Website / Portal URL', portalUrl],
                      ['Username', createdLoginCard.username],
                      ['Password', createdLoginCard.password],
                      ['Assigned Role', createdLoginCard.role],
                    ],
                    customNote: 'Is personal account se login kar ke medicine enter aur sale karein. Har action aap ke naam se auto-record hoga.',
                  })
                }
                className="surface-2 px-4 py-2.5 rounded-xl font-bold text-primary-c inline-flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" /> Print Slip
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
