import React, { useEffect, useState } from 'react';
import {
  TrendingUp,
  Plus,
  Printer,
  FileSpreadsheet,
  Eye,
  Edit3,
  Trash2,
  Handshake,
  Receipt,
  Settings,
  X,
  CheckCircle2,
} from 'lucide-react';
import { apiRequest, fmtRs, type AuthUser, type ExpenseDepartment } from '../lib/api';
import { usePrintStudio } from '../lib/printContext';

interface Props {
  user: AuthUser;
}

const EXPENSE_DEPTS: Array<{ code: ExpenseDepartment; label: string }> = [
  { code: 'GENERAL_CLINIC', label: 'General Clinic Overhead' },
  { code: 'PHARMACY', label: 'Pharmacy' },
  { code: 'OPD', label: 'OPD' },
  { code: 'LAB', label: 'Laboratory' },
  { code: 'ULTRASOUND', label: 'Ultrasound' },
  { code: 'OPERATION', label: 'Operation / Surgery' },
  { code: 'SVD', label: 'Normal Delivery (SVD)' },
  { code: 'NEBULIZATION', label: 'Nebulization' },
];

const EXPENSE_CATEGORIES = [
  'Staff Salary',
  'Lab Reagents / Kits',
  'OT / Delivery Consumables',
  'Ultrasound Gel / Paper',
  'Electricity / Generator / Fuel',
  'Clinic Rent & Utilities',
  'Equipment Maintenance',
  'Cleaning & Supplies',
  'Other Expense',
];

function todayYmd(): string {
  const d = new Date(Date.now() + 5 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export const ExpensesProfitView: React.FC<Props> = ({ user }) => {
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom'>('monthly');
  const [fromDate, setFromDate] = useState(todayYmd());
  const [toDate, setToDate] = useState(todayYmd());
  const [fin, setFin] = useState<any>(null);
  const [expData, setExpData] = useState<any>(null);
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [visibleLimit, setVisibleLimit] = useState(50);
  const [loading, setLoading] = useState(true);
  const [showAddExp, setShowAddExp] = useState(false);
  const [viewExp, setViewExp] = useState<any>(null);
  const [editingExp, setEditingExp] = useState<any>(null);
  const [showSplitModal, setShowSplitModal] = useState(false);
  const [splitForm, setSplitForm] = useState({ partnerName: '', ownerPct: '50', partnerPct: '50' });
  const [newExp, setNewExp] = useState({
    expenseDate: todayYmd(),
    department: 'GENERAL_CLINIC' as ExpenseDepartment,
    category: EXPENSE_CATEGORIES[0],
    description: '',
    amount: '',
    paidTo: '',
    paymentMethod: 'CASH',
    notes: '',
  });
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const { openPrintStudio } = usePrintStudio();
  const isOwner = user.role === 'OWNER';

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        period,
        ...(period === 'custom' ? { from: fromDate, to: toDate } : {}),
      });
      const expQs = new URLSearchParams({
        period,
        ...(period === 'custom' ? { from: fromDate, to: toDate } : {}),
        ...(deptFilter !== 'ALL' ? { department: deptFilter } : {}),
      });
      const [fRes, eRes] = await Promise.all([
        apiRequest(`/api/clinic/financial-report?${qs.toString()}`),
        apiRequest(`/api/clinic/expenses?${expQs.toString()}`),
      ]);
      setFin(fRes);
      setExpData(eRes);
      if (fRes?.partnerSplit) {
        setSplitForm({
          partnerName: fRes.partnerSplit.partnerName || 'Business Partner',
          ownerPct: String(fRes.partnerSplit.ownerSharePct ?? 50),
          partnerPct: String(fRes.partnerSplit.partnerSharePct ?? 50),
        });
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [period, deptFilter]);

  const openEditExpense = (ex: any) => {
    setEditingExp(ex);
    setNewExp({
      expenseDate: ex.expense_date || todayYmd(),
      department: ex.department as ExpenseDepartment,
      category: ex.category || EXPENSE_CATEGORIES[0],
      description: ex.description || '',
      amount: String(ex.amount ?? ''),
      paidTo: ex.paid_to || '',
      paymentMethod: ex.payment_method || 'CASH',
      notes: ex.notes || '',
    });
    setShowAddExp(true);
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      if (editingExp) {
        await apiRequest(`/api/clinic/expenses/${editingExp.id}`, {
          method: 'PATCH',
          body: { ...newExp, amount: Number(newExp.amount) },
        });
        setNotice(`Expense updated (${newExp.department}): ${newExp.description} — ${fmtRs(Number(newExp.amount))}`);
      } else {
        await apiRequest('/api/clinic/expenses', {
          method: 'POST',
          body: { ...newExp, amount: Number(newExp.amount) },
        });
        setNotice(`Expense recorded (${newExp.department}): ${newExp.description} — ${fmtRs(Number(newExp.amount))}`);
      }
      setShowAddExp(false);
      setEditingExp(null);
      setNewExp({
        expenseDate: todayYmd(),
        department: 'GENERAL_CLINIC',
        category: EXPENSE_CATEGORIES[0],
        description: '',
        amount: '',
        paidTo: '',
        paymentMethod: 'CASH',
        notes: '',
      });
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDeleteExpense = async (exp: any) => {
    if (!window.confirm(`Safe-delete expense "${exp.description}" (${fmtRs(exp.amount)})?`)) return;
    try {
      await apiRequest(`/api/clinic/expenses/${exp.id}`, { method: 'DELETE' });
      setNotice('Expense removed cleanly (recorded in Owner Audit Trail).');
      load();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleSaveSplit = async (e: React.FormEvent) => {
    e.preventDefault();
    const o = Number(splitForm.ownerPct) || 0;
    const p = Number(splitForm.partnerPct) || 0;
    if (Math.abs(o + p - 100) > 0.01) {
      setError('Owner % + Partner % must equal 100%.');
      return;
    }
    try {
      await apiRequest('/api/core/settings', {
        method: 'PUT',
        body: {
          partner_name: splitForm.partnerName.trim(),
          owner_share_pct: o,
          partner_share_pct: p,
        },
      });
      setNotice(`Partner profit split updated: Owner ${o}% / ${splitForm.partnerName} ${p}%.`);
      setShowSplitModal(false);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const printCombinedFinancial = () => {
    if (!fin) return;
    openPrintStudio({
      title: `COMBINED CLINIC FINANCIAL & PARTNER PROFIT REPORT — ${fin.range.label.toUpperCase()}`,
      subtitle: `All 7 Departments Income, Medicine Cost, Expenses, True Net Profit & Partner Settlement`,
      defaultFormat: 'a4-landscape',
      filename: `combined-financial-partner-report-${period}-${todayYmd()}`,
      meta: [
        { label: 'Period', value: fin.range.label },
        { label: 'Total Collected', value: fmtRs(fin.totals.totalCollected) },
        { label: 'Total Expenses', value: fmtRs(fin.totals.totalExpenses) },
        { label: 'Combined Net Profit', value: fmtRs(fin.totals.totalNetProfit) },
        { label: `Owner (${fin.partnerSplit.ownerSharePct}%)`, value: fmtRs(fin.partnerSplit.ownerShareAmount) },
        { label: `${fin.partnerSplit.partnerName} (${fin.partnerSplit.partnerSharePct}%)`, value: fmtRs(fin.partnerSplit.partnerShareAmount) },
      ],
      headers: ['Department', 'Visits / Bills', 'Gross Billed', 'Cash Collected', 'Period Udhaar', 'Pharmacy COGS', 'Dept Expenses', 'Net Profit'],
      rows: [
        ...fin.departments.map((d: any) => [
          d.name,
          String(d.count),
          fmtRs(d.billed),
          fmtRs(d.collected),
          fmtRs(d.due),
          d.cogs > 0 ? fmtRs(d.cogs) : '—',
          fmtRs(d.expense),
          fmtRs(d.netProfit),
        ]),
        [
          'COMBINED TOTAL',
          String(fin.totals.totalRecords),
          fmtRs(fin.totals.totalBilled),
          fmtRs(fin.totals.totalCollected),
          fmtRs(fin.totals.totalDueInPeriod),
          fmtRs(fin.totals.totalCogs),
          fmtRs(fin.totals.totalExpenses),
          fmtRs(fin.totals.totalNetProfit),
        ],
      ],
      summaryLines: [
        { label: 'TOTAL COMBINED NET PROFIT', value: fmtRs(fin.totals.totalNetProfit), bold: true },
        { label: `Dr. Manzar (Owner — ${fin.partnerSplit.ownerSharePct}% Share)`, value: fmtRs(fin.partnerSplit.ownerShareAmount), bold: true },
        { label: `${fin.partnerSplit.partnerName} (${fin.partnerSplit.partnerSharePct}% Share)`, value: fmtRs(fin.partnerSplit.partnerShareAmount), bold: true },
        { label: 'Clinic Total Outstanding Udhaar', value: fmtRs(fin.totalOutstandingUdhaar) },
      ],
    });
  };

  const exportExcel = async () => {
    if (!fin) return;
    const { exportRowsToExcel } = await import('../lib/browserExports');
    exportRowsToExcel(
      'Combined Financial',
      `manzar-combined-profit-${period}-${todayYmd()}.xlsx`,
      ['Department', 'Visits/Bills', 'Gross Billed', 'Collected', 'Period Udhaar', 'Pharmacy Cost', 'Expenses', 'Net Profit'],
      [
        ...fin.departments.map((d: any) => [d.name, d.count, d.billed, d.collected, d.due, d.cogs, d.expense, d.netProfit]),
        ['TOTAL', fin.totals.totalRecords, fin.totals.totalBilled, fin.totals.totalCollected, fin.totals.totalDueInPeriod, fin.totals.totalCogs, fin.totals.totalExpenses, fin.totals.totalNetProfit],
      ]
    );
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-primary-c flex items-center gap-2">
            <Handshake className="w-5 h-5 text-emerald-600" />
            Combined Financial Report, Expenses &amp; Business Partner Net Profit
          </h2>
          <p className="text-xs text-secondary-c mt-0.5">
            Har shobay ki alag aamdan, department expenses, khalis munafa (Net Profit) aur Owner vs Business Partner monthly hisaab-kitaab!
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={printCombinedFinancial}
            className="px-3 py-2 rounded-xl border border-c text-xs font-bold text-primary-c hover:bg-black/5 flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Financial Statement
          </button>
          <button
            type="button"
            onClick={exportExcel}
            className="px-3 py-2 rounded-xl border border-c text-xs font-bold text-primary-c hover:bg-black/5 flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingExp(null);
              setNewExp({
                expenseDate: todayYmd(),
                department: 'GENERAL_CLINIC',
                category: EXPENSE_CATEGORIES[0],
                description: '',
                amount: '',
                paidTo: '',
                paymentMethod: 'CASH',
                notes: '',
              });
              setShowAddExp(true);
            }}
            className="btn-accent px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Record Clinic Expense
          </button>
        </div>
      </div>

      {/* Period Selector */}
      <div className="surface rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(['daily', 'weekly', 'monthly', 'yearly', 'custom'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize ${
                period === p ? 'btn-accent' : 'surface-muted text-secondary-c hover:text-primary-c'
              }`}
            >
              {p === 'daily' ? 'Today' : p}
            </button>
          ))}
        </div>
        {period === 'custom' && (
          <div className="flex items-center gap-1.5 text-xs">
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="input-c px-2 py-1 rounded-lg" />
            <span>to</span>
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="input-c px-2 py-1 rounded-lg" />
            <button type="button" onClick={load} className="btn-accent px-3 py-1 rounded-lg font-bold">
              Apply
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 px-3.5 py-2 text-xs font-semibold flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 px-3.5 py-2 text-xs font-semibold">
          {error}
        </div>
      )}

      {loading && !fin ? (
        <div className="surface rounded-2xl p-8 text-center text-xs text-muted-c">Calculating combined financial report...</div>
      ) : fin ? (
        <>
          {/* Grand KPI Cards + Partner Split Hero */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="surface rounded-2xl p-4">
              <div className="text-[11px] font-semibold text-muted-c">Total Cash Collected</div>
              <div className="text-xl font-extrabold text-emerald-600 mt-1">{fmtRs(fin.totals.totalCollected)}</div>
              <div className="text-[11px] text-secondary-c mt-0.5">Billed: {fmtRs(fin.totals.totalBilled)}</div>
            </div>
            <div className="surface rounded-2xl p-4">
              <div className="text-[11px] font-semibold text-muted-c">Pharmacy Cost + Expenses</div>
              <div className="text-xl font-extrabold text-amber-600 mt-1">
                {fmtRs(fin.totals.totalCogs + fin.totals.totalExpenses)}
              </div>
              <div className="text-[11px] text-secondary-c mt-0.5">
                Expenses: {fmtRs(fin.totals.totalExpenses)}
              </div>
            </div>
            <div className="surface rounded-2xl p-4 border-l-4 border-l-emerald-500">
              <div className="text-[11px] font-semibold text-muted-c">Combined True Net Profit</div>
              <div className={`text-xl font-extrabold mt-1 ${fin.totals.totalNetProfit >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                {fmtRs(fin.totals.totalNetProfit)}
              </div>
              <div className="text-[11px] text-secondary-c mt-0.5">{fin.range.label}</div>
            </div>
            <div className="surface rounded-2xl p-4 bg-teal-500/5">
              <div className="text-[11px] font-bold text-teal-700 flex items-center justify-between">
                <span>Dr. Manzar ({fin.partnerSplit.ownerSharePct}%)</span>
                {isOwner && (
                  <button type="button" onClick={() => setShowSplitModal(true)} title="Edit Partner Split %">
                    <Settings className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="text-xl font-extrabold text-teal-700 mt-1">{fmtRs(fin.partnerSplit.ownerShareAmount)}</div>
              <div className="text-[11px] text-secondary-c mt-0.5">Owner Net Profit Share</div>
            </div>
            <div className="surface rounded-2xl p-4 bg-indigo-500/5">
              <div className="text-[11px] font-bold text-indigo-700">
                {fin.partnerSplit.partnerName} ({fin.partnerSplit.partnerSharePct}%)
              </div>
              <div className="text-xl font-extrabold text-indigo-700 mt-1">{fmtRs(fin.partnerSplit.partnerShareAmount)}</div>
              <div className="text-[11px] text-secondary-c mt-0.5">Business Partner Share</div>
            </div>
          </div>

          {/* Department-Wise Combined Financial Table */}
          <div className="surface rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-c flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-primary-c flex items-center gap-2">
                <TrendingUp className="w-4 h-4 accent-text" />
                Department-Wise Income, Expenses &amp; Net Profit ({fin.range.label})
              </h3>
              <span className="text-xs font-semibold text-red-600">
                Total Clinic Udhaar Receivable: {fmtRs(fin.totalOutstandingUdhaar)}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="surface-muted text-secondary-c text-left">
                  <tr>
                    <th className="px-4 py-2.5">Department</th>
                    <th className="px-3 py-2.5 text-center">Records</th>
                    <th className="px-3 py-2.5 text-right">Gross Billed</th>
                    <th className="px-3 py-2.5 text-right">Collected</th>
                    <th className="px-3 py-2.5 text-right">Period Udhaar</th>
                    <th className="px-3 py-2.5 text-right">Med Cost (COGS)</th>
                    <th className="px-3 py-2.5 text-right">Expenses</th>
                    <th className="px-4 py-2.5 text-right">Net Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-c">
                  {fin.departments.map((d: any) => (
                    <tr key={d.code} className="hover:bg-black/[0.02]">
                      <td className="px-4 py-2.5 font-bold text-primary-c">{d.name}</td>
                      <td className="px-3 py-2.5 text-center font-semibold">{d.count}</td>
                      <td className="px-3 py-2.5 text-right">{fmtRs(d.billed)}</td>
                      <td className="px-3 py-2.5 text-right font-bold text-emerald-600">{fmtRs(d.collected)}</td>
                      <td className="px-3 py-2.5 text-right text-amber-600">{d.due > 0 ? fmtRs(d.due) : '—'}</td>
                      <td className="px-3 py-2.5 text-right text-secondary-c">{d.cogs > 0 ? fmtRs(d.cogs) : '—'}</td>
                      <td className="px-3 py-2.5 text-right text-red-600">{d.expense > 0 ? fmtRs(d.expense) : '—'}</td>
                      <td className={`px-4 py-2.5 text-right font-extrabold ${d.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                        {fmtRs(d.netProfit)}
                      </td>
                    </tr>
                  ))}
                  <tr className="surface-muted font-extrabold text-primary-c">
                    <td className="px-4 py-3">GRAND COMBINED TOTAL</td>
                    <td className="px-3 py-3 text-center">{fin.totals.totalRecords}</td>
                    <td className="px-3 py-3 text-right">{fmtRs(fin.totals.totalBilled)}</td>
                    <td className="px-3 py-3 text-right text-emerald-700">{fmtRs(fin.totals.totalCollected)}</td>
                    <td className="px-3 py-3 text-right text-amber-700">{fmtRs(fin.totals.totalDueInPeriod)}</td>
                    <td className="px-3 py-3 text-right">{fmtRs(fin.totals.totalCogs)}</td>
                    <td className="px-3 py-3 text-right text-red-600">{fmtRs(fin.totals.totalExpenses)}</td>
                    <td className="px-4 py-3 text-right text-emerald-700 text-sm">{fmtRs(fin.totals.totalNetProfit)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Department-Wise Expenses Ledger */}
          <div className="surface rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-c flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-primary-c flex items-center gap-2">
                <Receipt className="w-4 h-4 text-amber-600" />
                Recorded Clinic &amp; Department Expenses ({expData?.expenses?.length || 0} · Total {fmtRs(expData?.totalAmount)})
              </h3>
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="input-c px-3 py-1.5 rounded-xl text-xs"
              >
                <option value="ALL">All Departments</option>
                {EXPENSE_DEPTS.map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="surface-muted text-secondary-c text-left">
                  <tr>
                    <th className="px-3.5 py-2.5">Date</th>
                    <th className="px-3.5 py-2.5">Department</th>
                    <th className="px-3.5 py-2.5">Category &amp; Description</th>
                    <th className="px-3.5 py-2.5">Paid To</th>
                    <th className="px-3.5 py-2.5">Entered By</th>
                    <th className="px-3.5 py-2.5 text-right">Amount</th>
                    <th className="px-3.5 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-c">
                  {(expData?.expenses || []).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-6 text-center text-muted-c">
                        No expenses recorded for this period.
                      </td>
                    </tr>
                  ) : (
                    expData.expenses.slice(0, visibleLimit).map((ex: any) => (
                      <tr key={ex.id}>
                        <td className="px-3.5 py-2.5 font-mono">{ex.expense_date}</td>
                        <td className="px-3.5 py-2.5 font-bold">{ex.department}</td>
                        <td className="px-3.5 py-2.5">
                          <div className="font-bold text-primary-c">{ex.category}</div>
                          <div className="text-[11px] text-secondary-c">{ex.description}</div>
                        </td>
                        <td className="px-3.5 py-2.5">{ex.paid_to || '—'}</td>
                        <td className="px-3.5 py-2.5 text-secondary-c">{ex.entered_by_name}</td>
                        <td className="px-3.5 py-2.5 text-right font-extrabold text-red-600">{fmtRs(ex.amount)}</td>
                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewExp(ex)}
                              className="p-1.5 rounded-lg bg-sky-500/15 text-sky-700 hover:bg-sky-500/25"
                              title="View Expense Voucher"
                              aria-label={`View Expense ${ex.id}`}
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditExpense(ex)}
                              className="p-1.5 rounded-lg border border-c hover:bg-black/5"
                              title="Edit / Update Expense"
                              aria-label={`Edit Expense ${ex.id}`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {isOwner && (
                              <button
                                type="button"
                                onClick={() => handleDeleteExpense(ex)}
                                className="p-1.5 rounded-lg border border-red-300 text-red-600 hover:bg-red-500/10"
                                title="Safe Delete Expense"
                                aria-label={`Delete Expense ${ex.id}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {(expData?.expenses?.length || 0) > visibleLimit && (
              <div className="px-4 py-3 border-t border-c flex items-center justify-between text-xs">
                <span className="text-secondary-c font-semibold">
                  Showing <strong>{Math.min(visibleLimit, expData.expenses.length)}</strong> of <strong>{expData.expenses.length.toLocaleString()}</strong> expenses
                </span>
                <button type="button" onClick={() => setVisibleLimit((n) => n + 50)} className="btn-accent px-3.5 py-1.5 rounded-xl font-bold">
                  Load Next 50
                </button>
              </div>
            )}
          </div>
        </>
      ) : null}

      {/* Expense Voucher View (Eye) Modal */}
      {viewExp && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-3">
          <div className="surface rounded-2xl w-full max-w-md p-5 space-y-3 shadow-2xl text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-primary-c">Expense Voucher Details</h3>
              <button type="button" onClick={() => setViewExp(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="surface-muted rounded-xl p-3 space-y-1.5">
              <div className="flex justify-between"><span>Date:</span><strong className="font-mono">{viewExp.expense_date}</strong></div>
              <div className="flex justify-between"><span>Department:</span><strong>{viewExp.department}</strong></div>
              <div className="flex justify-between"><span>Category:</span><strong>{viewExp.category}</strong></div>
              <div className="flex justify-between"><span>Amount:</span><strong className="text-red-600 text-sm">{fmtRs(viewExp.amount)}</strong></div>
              <div className="flex justify-between"><span>Paid To:</span><strong>{viewExp.paid_to || '—'}</strong></div>
              <div className="flex justify-between"><span>Method:</span><strong>{viewExp.payment_method || 'CASH'}</strong></div>
              <div className="flex justify-between"><span>Entered By:</span><strong>{viewExp.entered_by_name}</strong></div>
            </div>
            <div className="surface-muted rounded-xl p-3">
              <strong>Description:</strong> {viewExp.description}
              {viewExp.notes ? <div className="mt-1 text-secondary-c">Notes: {viewExp.notes}</div> : null}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = viewExp;
                  setViewExp(null);
                  openEditExpense(target);
                }}
                className="px-3 py-1.5 rounded-xl border border-c font-bold inline-flex items-center gap-1"
              >
                <Edit3 className="w-3.5 h-3.5" /> Edit
              </button>
              <button type="button" onClick={() => setViewExp(null)} className="btn-accent px-4 py-1.5 rounded-xl font-bold">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Expense Modal */}
      {showAddExp && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-3">
          <form onSubmit={handleAddExpense} className="surface rounded-2xl w-full max-w-lg p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-primary-c">
                {editingExp ? 'Edit / Update Expense Record' : 'Record Clinic / Department Expense'}
              </h3>
              <button type="button" onClick={() => { setShowAddExp(false); setEditingExp(null); }}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="font-semibold text-secondary-c">Expense Date *</label>
                <input type="date" required value={newExp.expenseDate} onChange={(e) => setNewExp({ ...newExp, expenseDate: e.target.value })} className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
              <div>
                <label className="font-semibold text-secondary-c">Department *</label>
                <select value={newExp.department} onChange={(e) => setNewExp({ ...newExp, department: e.target.value as ExpenseDepartment })} className="input-c w-full px-3 py-2 rounded-xl mt-1">
                  {EXPENSE_DEPTS.map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-secondary-c">Category *</label>
                <select value={newExp.category} onChange={(e) => setNewExp({ ...newExp, category: e.target.value })} className="input-c w-full px-3 py-2 rounded-xl mt-1">
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-secondary-c">Amount (Rs.) *</label>
                <input type="number" required min={1} value={newExp.amount} onChange={(e) => setNewExp({ ...newExp, amount: e.target.value })} className="input-c w-full px-3 py-2 rounded-xl mt-1 font-extrabold" />
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold text-secondary-c">Description *</label>
                <input required value={newExp.description} onChange={(e) => setNewExp({ ...newExp, description: e.target.value })} placeholder="e.g. Lab reagents, Generator fuel, Nurse salary..." className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
              <div>
                <label className="font-semibold text-secondary-c">Paid To</label>
                <input value={newExp.paidTo} onChange={(e) => setNewExp({ ...newExp, paidTo: e.target.value })} placeholder="Vendor / Staff Name" className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
              <div>
                <label className="font-semibold text-secondary-c">Payment Method</label>
                <select value={newExp.paymentMethod} onChange={(e) => setNewExp({ ...newExp, paymentMethod: e.target.value })} className="input-c w-full px-3 py-2 rounded-xl mt-1">
                  <option value="CASH">Cash</option>
                  <option value="BANK">Bank Transfer</option>
                  <option value="EASYPAISA">EasyPaisa</option>
                  <option value="JAZZCASH">JazzCash</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddExp(false)} className="px-4 py-2 rounded-xl border border-c text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" className="btn-accent px-5 py-2 rounded-xl text-xs font-bold flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" /> Save Expense
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Owner Partner Split Config Modal */}
      {showSplitModal && isOwner && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-3">
          <form onSubmit={handleSaveSplit} className="surface rounded-2xl w-full max-w-md p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-primary-c">Configure Business Partner Profit Split</h3>
              <button type="button" onClick={() => setShowSplitModal(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs">
              <div>
                <label className="font-semibold text-secondary-c">Business Partner Name *</label>
                <input required value={splitForm.partnerName} onChange={(e) => setSplitForm({ ...splitForm, partnerName: e.target.value })} className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-secondary-c">Owner Share (%) *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    max={100}
                    value={splitForm.ownerPct}
                    onChange={(e) => {
                      const v = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                      setSplitForm({ ...splitForm, ownerPct: String(v), partnerPct: String(100 - v) });
                    }}
                    className="input-c w-full px-3 py-2 rounded-xl mt-1 font-bold"
                  />
                </div>
                <div>
                  <label className="font-semibold text-secondary-c">Partner Share (%) *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    max={100}
                    value={splitForm.partnerPct}
                    onChange={(e) => {
                      const v = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                      setSplitForm({ ...splitForm, partnerPct: String(v), ownerPct: String(100 - v) });
                    }}
                    className="input-c w-full px-3 py-2 rounded-xl mt-1 font-bold"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowSplitModal(false)} className="px-4 py-2 rounded-xl border border-c text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" className="btn-accent px-5 py-2 rounded-xl text-xs font-bold">
                Save Profit Split
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
