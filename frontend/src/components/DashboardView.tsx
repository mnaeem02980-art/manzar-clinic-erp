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
} from 'lucide-react';
import { apiRequest, fmtRs, type AuthUser, type ModuleItem } from '../lib/api';
import { usePrintStudio } from '../lib/printContext';

interface Props {
  user: AuthUser;
  modules: ModuleItem[];
  onNavigate: (tab: string, stockFilter?: string) => void;
}

export const DashboardView: React.FC<Props> = ({ user, modules, onNavigate }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { openPrintStudio } = usePrintStudio();

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/api/pharmacy/reports/dashboard');
      setData(res);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading && !data) {
    return <div className="p-8 text-center text-secondary-c">Loading live clinic metrics...</div>;
  }
  if (error) {
    return <div className="p-6 surface rounded-2xl text-red-600">{error}</div>;
  }

  const { kpis, trend, topMedicines, alerts, staffSummary } = data;
  const maxTrend = Math.max(100, ...trend.map((t: any) => t.sales));
  const isOwner = user.role === 'OWNER';

  return (
    <div className="space-y-5">
      {/* Hero Banner — 100% Live Database Figures */}
      <div className="hero-banner rounded-2xl p-5 sm:p-6 shadow-md">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-white/80">
              Live Pharmacy Overview · {kpis.today} (Asia/Karachi)
            </div>
            <div className="text-3xl sm:text-4xl font-extrabold mt-1">
              {fmtRs(kpis.todaySales)}
            </div>
            <div className="text-xs text-white/85 mt-1.5 flex flex-wrap gap-3">
              <span>{kpis.todayInvoices} Invoice(s) Today</span>
              <span>·</span>
              <span>Collected: {fmtRs(kpis.todayCashCollected)}</span>
              {kpis.todayUdhaar > 0 && (
                <>
                  <span>·</span>
                  <span>Today Udhaar: {fmtRs(kpis.todayUdhaar)}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {isOwner && (
              <div className="bg-white/15 backdrop-blur rounded-xl px-4 py-2.5 min-w-[135px]">
                <div className="text-[11px] text-white/80">Today Net Profit (Owner)</div>
                <div className="text-lg font-extrabold">{fmtRs(kpis.todayProfit)}</div>
                <div className="text-[10px] text-white/75">True batch cost</div>
              </div>
            )}
            <div className="bg-white/15 backdrop-blur rounded-xl px-4 py-2.5 min-w-[135px]">
              <div className="text-[11px] text-white/80">Monthly Sales</div>
              <div className="text-lg font-extrabold">{fmtRs(kpis.monthlySales)}</div>
              <div className="text-[10px] text-white/75">
                {isOwner ? `Profit: ${fmtRs(kpis.monthlyProfit)}` : `${kpis.monthlyInvoices} bills`}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                openPrintStudio({
                  title: `OWNER DAILY PHARMACY SUMMARY — ${kpis.today}`,
                  subtitle: 'Live clinic performance & staff activity report',
                  defaultFormat: 'a4',
                  filename: `owner-daily-summary-${kpis.today}`,
                  meta: [
                    { label: 'Report Date', value: kpis.today },
                    { label: 'Today Sales', value: fmtRs(kpis.todaySales) },
                    ...(isOwner ? [{ label: 'Today Net Profit', value: fmtRs(kpis.todayProfit) }] : []),
                    { label: 'Monthly Sales', value: fmtRs(kpis.monthlySales) },
                    { label: 'Today Purchase', value: fmtRs(kpis.todayPurchase) },
                    { label: 'Udhaar Receivable', value: fmtRs(kpis.totalUdhaarReceivable) },
                  ],
                  headers: ['Staff Member', 'Role', 'Sales Bills', 'Sales Amount', 'Purchases', 'New Meds'],
                  rows: (staffSummary || []).map((s: any) => [
                    s.full_name,
                    s.role,
                    String(s.sales_count),
                    fmtRs(s.sales_amount),
                    String(s.purchase_entries_count),
                    String(s.new_medicines_count),
                  ]),
                  summaryLines: [
                    { label: 'Today Retail Sales', value: fmtRs(kpis.todaySales), bold: true },
                    ...(isOwner ? [{ label: 'Today True Net Profit', value: fmtRs(kpis.todayProfit), bold: true }] : []),
                    { label: 'Low / Out Stock Alerts', value: `${kpis.lowStockCount} Low · ${kpis.outOfStockCount} Out` },
                    { label: 'Expiry Alerts', value: `${kpis.nearExpiryCount} Near · ${kpis.expiredCount} Expired` },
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

      {/* KPI Cards */}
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
          onClick={() => onNavigate('reports')}
          className="surface rounded-2xl p-4 text-left hover:scale-[1.01] transition-transform"
        >
          <div className="flex items-center justify-between text-xs text-muted-c">
            <span>Udhaar Receivable</span>
            <Users className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-xl font-extrabold text-primary-c mt-1">
            {fmtRs(kpis.totalUdhaarReceivable)}
          </div>
          <div className="text-xs text-secondary-c mt-0.5">{kpis.udhaarCustomersCount} customer(s)</div>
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

      {/* Quick Access Shortcuts */}
      <div className="surface rounded-2xl p-4">
        <div className="text-xs font-bold uppercase tracking-wider text-muted-c mb-3">
          Quick Access Shortcuts
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('stock', 'OPEN_ADD')}
            className="btn-accent rounded-xl p-3 flex flex-col items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-5 h-5" />
            <span className="text-xs font-bold">+ Add Medicine</span>
          </button>
          {[
            { label: 'New POS Sale', tab: 'pos', icon: ShoppingCart },
            { label: "Today's Sold", tab: 'today-sold', icon: Receipt },
            { label: 'Available Stock', tab: 'stock', icon: Package },
            { label: 'Add Purchase', tab: 'purchases', icon: Truck },
            { label: 'Sales Reports', tab: 'reports', icon: TrendingUp },
          ].map((s) => (
            <button
              key={s.tab}
              type="button"
              onClick={() => onNavigate(s.tab)}
              className="surface-2 rounded-xl p-3 flex flex-col items-center gap-1.5 hover:border-current transition-colors"
            >
              <s.icon className="w-5 h-5" style={{ color: 'var(--accent)' }} />
              <span className="text-xs font-semibold text-primary-c">{s.label}</span>
            </button>
          ))}
          {isOwner && (
            <button
              type="button"
              onClick={() => onNavigate('owner', 'OPEN_NEW_STAFF')}
              className="surface-2 rounded-xl p-3 flex flex-col items-center gap-1.5 border-dashed hover:border-current transition-colors"
            >
              <UserPlus className="w-5 h-5" style={{ color: 'var(--accent)' }} />
              <span className="text-xs font-bold text-primary-c">+ Staff Login</span>
            </button>
          )}
        </div>
      </div>

      {/* Charts & Top Selling Medicines */}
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
          <h3 className="text-sm font-bold text-primary-c mb-1">Top Selling Medicines (7d)</h3>
          <p className="text-xs text-muted-c mb-3">Highest revenue medicines</p>
          <div className="space-y-2.5">
            {topMedicines.length === 0 ? (
              <div className="text-xs text-muted-c py-6 text-center">No sales recorded yet.</div>
            ) : (
              topMedicines.map((m: any, i: number) => (
                <div key={i} className="surface-2 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-primary-c truncate">{m.medicine_name}</div>
                    <div className="text-[11px] text-muted-c">
                      {m.company_name} · {m.qty_sold_base} base sold
                    </div>
                  </div>
                  <div className="text-xs font-extrabold shrink-0" style={{ color: 'var(--accent)' }}>
                    {fmtRs(m.revenue)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Owner Daily Staff Activity Summary (Client Video 2 Requirement!) */}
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

      {/* Alerts + Future Modular Architecture Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="surface rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-primary-c">Stock &amp; FEFO Expiry Alerts</h3>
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
            {alerts.expired.map((m: any) => (
              <div key={`x-${m.id}`} className="surface-2 rounded-xl px-3 py-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-primary-c">{m.name}</span>
                <span className="px-2 py-0.5 rounded-full bg-rose-600/15 text-rose-600 font-bold">
                  Expired: {m.expired_qty} blocked
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="surface rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-3">
            <Layers className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <h3 className="text-sm font-bold text-primary-c">Modular ERP Architecture (Plug-in Ready)</h3>
          </div>
          <div className="space-y-2">
            {modules.map((mod) => (
              <div key={mod.code} className="surface-2 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-primary-c">
                    Phase {mod.phase}: {mod.name}
                  </div>
                  <div className="text-[11px] text-muted-c">{mod.description}</div>
                </div>
                {mod.is_enabled ? (
                  <span className="badge-accent px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0">
                    ACTIVE
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-black/5 dark:bg-white/10 text-muted-c shrink-0">
                    <Lock className="w-3 h-3" /> Future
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
