import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Download,
  FileText,
  Wallet,
  Users,
  ShieldAlert,
  CheckCircle2,
  AlertCircle,
  Printer,
} from 'lucide-react';
import { apiRequest, triggerDownload, fmtRs, type AuthUser } from '../lib/api';
import { usePrintStudio } from '../lib/printContext';

interface Props {
  user: AuthUser;
}

export const ReportsView: React.FC<Props> = ({ user }) => {
  const [tab, setTab] = useState<'sales' | 'closing' | 'udhaar' | 'controlled'>('sales');
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom'>('weekly');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [report, setReport] = useState<any>(null);
  const [closing, setClosing] = useState<any>(null);
  const [countedCash, setCountedCash] = useState('');
  const [shiftName, setShiftName] = useState('Full Day');
  const [patients, setPatients] = useState<any[]>([]);
  const [payPatient, setPayPatient] = useState<any>(null);
  const [collectAmt, setCollectAmt] = useState('');
  const [controlled, setControlled] = useState<any[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const { openPrintStudio } = usePrintStudio();

  const isOwner = user.role === 'OWNER';

  const loadSalesReport = async (p = period, f = fromDate, t = toDate) => {
    setError('');
    try {
      const qs = new URLSearchParams({ period: p });
      if (p === 'custom' && f && t) {
        qs.set('from', f);
        qs.set('to', t);
      }
      const res = await apiRequest(`/api/pharmacy/reports/sales?${qs.toString()}`);
      setReport(res);
      if (!fromDate && res.range) {
        setFromDate(res.range.from);
        setToDate(res.range.to);
      }
    } catch (e: any) {
      setError(e.message);
    }
  };

  const loadClosing = async () => {
    try {
      const res = await apiRequest('/api/pharmacy/reports/cash-closing');
      setClosing(res);
      setCountedCash(String(res.preview?.expectedCash ?? 0));
    } catch (e: any) {
      setError(e.message);
    }
  };

  const loadPatients = async () => {
    try {
      const res = await apiRequest('/api/core/patients');
      setPatients(res.patients || []);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const loadControlled = async () => {
    try {
      const res = await apiRequest('/api/pharmacy/reports/controlled');
      setControlled(res.records || []);
    } catch (e: any) {
      setError(e.message);
    }
  };

  useEffect(() => {
    loadSalesReport();
    loadClosing();
    loadPatients();
    loadControlled();
  }, []);

  const submitCashClosing = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiRequest('/api/pharmacy/reports/cash-closing', {
        method: 'POST',
        body: { closingDate: closing?.date, shiftName, countedCash: Number(countedCash) },
      });
      setNotice(`Cash Closing saved! Expected ${fmtRs(res.expectedCash)}, Counted ${fmtRs(res.countedCash)}, Variance ${fmtRs(res.variance)}.`);
      loadClosing();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const verifyClosing = async (id: number) => {
    try {
      await apiRequest(`/api/pharmacy/reports/cash-closing/${id}/verify`, { method: 'PATCH' });
      setNotice(`Verified cash closing #${id}.`);
      loadClosing();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleCollectDue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payPatient) return;
    setError('');
    try {
      const res = await apiRequest(`/api/core/patients/${payPatient.id}/collect-due`, {
        method: 'POST',
        body: { amount: Number(collectAmt), method: 'CASH' },
      });
      setNotice(`Collected ${fmtRs(res.collected)} from ${payPatient.full_name}. New balance: ${fmtRs(res.newBalance)}.`);
      setPayPatient(null);
      setCollectAmt('');
      loadPatients();
      loadClosing();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const printSalesReport = () => {
    if (!report) return;
    openPrintStudio({
      title: `PHARMACY SALES & PROFIT REPORT — ${report.range.label}`,
      subtitle: `Period: ${report.range.from} to ${report.range.to}`,
      defaultFormat: 'a4',
      filename: `sales-report-${report.range.from}`,
      meta: [
        { label: 'Range', value: report.range.label },
        { label: 'Invoices', value: String(report.summary.totalInvoices) },
        { label: 'Prepared By', value: user.fullName },
      ],
      headers: isOwner
        ? ['Medicine', 'Company', 'Qty (Base)', 'Net Sales', 'Net Profit']
        : ['Medicine', 'Company', 'Qty (Base)', 'Net Sales'],
      rows: (report.medicineWise || []).map((m: any) =>
        isOwner
          ? [m.medicine_name, m.company_name, String(m.qty_sold_base), fmtRs(m.total_sales), fmtRs(m.total_profit)]
          : [m.medicine_name, m.company_name, String(m.qty_sold_base), fmtRs(m.total_sales)]
      ),
      summaryLines: [
        { label: 'Gross Sales / Discounts', value: `${fmtRs(report.summary.grossSales)} / -${fmtRs(report.summary.totalDiscounts)}` },
        { label: 'NET SALES', value: fmtRs(report.summary.netSales), bold: true },
        { label: 'Collected / Udhaar', value: `${fmtRs(report.summary.totalCollected)} / ${fmtRs(report.summary.totalUdhaar)}` },
        ...(isOwner ? [{ label: `TRUE NET PROFIT (${report.summary.marginPct}%)`, value: fmtRs(report.summary.totalProfit), bold: true }] : []),
      ],
    });
  };

  const printCashClosingSlip = (c: any) => {
    openPrintStudio({
      title: `DAILY CASH CLOSING SLIP — ${c.closing_date || closing?.date}`,
      subtitle: `Shift: ${c.shift_name || shiftName}`,
      defaultFormat: 'thermal',
      filename: `cash-closing-${c.closing_date || closing?.date}`,
      meta: [
        { label: 'Date', value: c.closing_date || closing?.date },
        { label: 'Shift', value: c.shift_name || shiftName },
        { label: 'Staff', value: c.staff_name || user.fullName },
        { label: 'Verification', value: c.verified_by ? 'Verified by Owner' : 'Pending Verification' },
      ],
      headers: ['Particulars', 'Amount'],
      rows: [
        ['Total Retail Sales', fmtRs(c.total_sales ?? c.totalSales)],
        ['Cash Sales Collected', fmtRs(c.cash_sales ?? c.cashSales)],
        ['Udhaar Cash Collections', fmtRs(c.due_collections ?? c.dueCollections)],
        ['Cash Refunds', `-${fmtRs(c.refunds_total ?? c.refundsTotal)}`],
      ],
      summaryLines: [
        { label: 'Expected Cash', value: fmtRs(c.expected_cash ?? c.expectedCash) },
        { label: 'Actual Counted Cash', value: fmtRs(c.counted_cash ?? Number(countedCash || 0)), bold: true },
        { label: 'Variance', value: fmtRs(c.variance ?? (Number(countedCash || 0) - (c.expectedCash || 0))), bold: true },
      ],
      showSignature: true,
    });
  };

  const printUdhaarList = (single?: any) => {
    const list = single ? [single] : patients.filter((p) => p.balance_due > 0);
    openPrintStudio({
      title: single ? `UDHAAR (KHATA) SLIP — ${single.full_name}` : 'CUSTOMERS UDHAAR (KHATA) RECEIVABLE LIST',
      subtitle: 'Manzar Clinic Pharmacy Khata Summary',
      defaultFormat: single ? 'thermal' : 'a4',
      filename: single ? `udhaar-${single.patient_code}` : 'manzar-udhaar-list',
      meta: [
        { label: 'Customers', value: String(list.length) },
        { label: 'Prepared By', value: user.fullName },
      ],
      headers: ['Code', 'Customer Name', 'Mobile', 'Balance Due'],
      rows: list.map((p) => [p.patient_code, p.full_name, p.phone || '—', fmtRs(p.balance_due)]),
      summaryLines: [
        {
          label: 'TOTAL RECEIVABLE',
          value: fmtRs(list.reduce((s, p) => s + (p.balance_due || 0), 0)),
          bold: true,
        },
      ],
    });
  };

  const printControlledRegister = () => {
    openPrintStudio({
      title: 'CONTROLLED / NARCOTIC DRUGS REGISTER (DRAP)',
      subtitle: 'Official clinic dispensing record for controlled medicines',
      defaultFormat: 'a4-landscape',
      filename: 'manzar-controlled-drugs-register',
      meta: [
        { label: 'Total Entries', value: String(controlled.length) },
        { label: 'Printed By', value: user.fullName },
      ],
      headers: ['Date', 'Invoice #', 'Patient / Mobile', 'Medicine & Batch', 'Qty', 'Dispensed By'],
      rows: controlled.map((r) => [
        r.sale_date,
        r.invoice_no,
        `${r.customer_name} ${r.customer_phone || ''}`,
        `${r.medicine_name} [${r.batch_no}]`,
        `${r.qty_input} ${r.sell_unit}`,
        r.staff_name,
      ]),
    });
  };

  const exportQs = `type=sales&period=${period}${period === 'custom' && fromDate && toDate ? `&from=${fromDate}&to=${toDate}` : ''}`;

  return (
    <div className="space-y-4">
      <div className="surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5" style={{ color: 'var(--accent)' }} />
            <h2 className="text-lg font-extrabold text-primary-c">Reports, Cash Closing &amp; Udhaar Khata</h2>
          </div>
          <p className="text-xs text-muted-c">
            True SQL date-range queries · Medicine-wise &amp; Staff-wise history · Real Excel (.xlsx) &amp; PDF exports.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'sales', label: 'Sales & Profit', icon: BarChart3 },
            { id: 'closing', label: 'Daily Cash Closing', icon: Wallet },
            { id: 'udhaar', label: 'Customers & Udhaar', icon: Users },
            { id: 'controlled', label: 'Controlled Drugs', icon: ShieldAlert },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as any)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${
                tab === t.id ? 'btn-accent' : 'surface-2 text-secondary-c'
              }`}
            >
              <t.icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          ))}
        </div>
      </div>

      {notice && <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 text-xs font-semibold">{notice}</div>}
      {error && (
        <div role="alert" className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {tab === 'sales' && (
        <div className="space-y-4">
          {!report && !error && (
            <div className="surface rounded-2xl p-6 text-center text-xs text-muted-c">
              Loading pharmacy sales &amp; profit reports...
            </div>
          )}
          {/* Period Controls + Exports */}
          <div className="surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['daily', 'weekly', 'monthly', 'yearly', 'custom'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setPeriod(p);
                    if (p !== 'custom') loadSalesReport(p);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize ${
                    period === p ? 'btn-accent' : 'surface-2 text-secondary-c'
                  }`}
                >
                  {p}
                </button>
              ))}
              {period === 'custom' && (
                <div className="flex items-center gap-1.5 ml-1">
                  <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="input-field py-1 text-xs w-36" />
                  <span className="text-xs text-muted-c">to</span>
                  <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="input-field py-1 text-xs w-36" />
                  <button type="button" onClick={() => loadSalesReport('custom', fromDate, toDate)} className="btn-accent px-3 py-1.5 rounded-lg text-xs font-bold">
                    Apply
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={printSalesReport}
                className="btn-accent px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" /> Edit &amp; Print
              </button>
              <button
                type="button"
                onClick={() => triggerDownload(`/api/pharmacy/reports/export/excel?${exportQs}`)}
                className="surface-2 px-3 py-1.5 rounded-xl text-xs font-bold text-primary-c inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> Export Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => triggerDownload(`/api/pharmacy/reports/export/pdf?${exportQs}`)}
                className="surface-2 px-3 py-1.5 rounded-xl text-xs font-bold text-primary-c inline-flex items-center gap-1"
              >
                <FileText className="w-3.5 h-3.5" /> Export PDF
              </button>
            </div>
          </div>

          {report && report.summary && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="surface rounded-2xl p-4">
                  <div className="text-xs text-muted-c">Net Sales · {report.range?.label || period}</div>
                  <div className="text-2xl font-extrabold mt-1" style={{ color: 'var(--accent)' }}>
                    {fmtRs(report.summary.netSales)}
                  </div>
                  <div className="text-[11px] text-secondary-c">{report.summary.totalInvoices} invoice(s)</div>
                </div>
                <div className="surface rounded-2xl p-4">
                  <div className="text-xs text-muted-c">Collected vs Udhaar</div>
                  <div className="text-lg font-extrabold text-primary-c mt-1">{fmtRs(report.summary.totalCollected)}</div>
                  <div className="text-[11px] text-amber-600 font-semibold">Udhaar: {fmtRs(report.summary.totalUdhaar)}</div>
                </div>
                <div className="surface rounded-2xl p-4">
                  <div className="text-xs text-muted-c">Total Discounts</div>
                  <div className="text-2xl font-extrabold text-primary-c mt-1">{fmtRs(report.summary.totalDiscounts)}</div>
                  <div className="text-[11px] text-secondary-c">Gross: {fmtRs(report.summary.grossSales)}</div>
                </div>
                {isOwner ? (
                  <div className="surface rounded-2xl p-4">
                    <div className="text-xs text-muted-c">True Net Profit (Owner Only)</div>
                    <div className="text-2xl font-extrabold text-emerald-600 mt-1">{fmtRs(report.summary.totalProfit)}</div>
                    <div className="text-[11px] text-secondary-c">
                      Margin: {report.summary.marginPct}% · Cost: {fmtRs(report.summary.totalCost)}
                    </div>
                  </div>
                ) : (
                  <div className="surface rounded-2xl p-4">
                    <div className="text-xs text-muted-c">Profit Report</div>
                    <div className="text-sm font-bold text-muted-c mt-2">Restricted to Owner Role</div>
                    <div className="text-[11px] text-muted-c">RBAC Protected</div>
                  </div>
                )}
              </div>

              {/* Medicine-wise & Staff-wise Tables */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="surface rounded-2xl p-4 lg:col-span-7 overflow-x-auto">
                  <h3 className="text-sm font-bold text-primary-c mb-3">Medicine-Wise Sales History</h3>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-c text-muted-c text-left">
                        <th className="py-2 pr-2">Medicine</th>
                        <th className="py-2 px-2 text-right">Qty (Base)</th>
                        <th className="py-2 px-2 text-right">Sales</th>
                        {isOwner && <th className="py-2 pl-2 text-right">Profit</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {(report.medicineWise || []).map((m: any, i: number) => (
                        <tr key={i} className="border-b border-c last:border-0">
                          <td className="py-2 pr-2 font-semibold text-primary-c">
                            {m.medicine_name}
                            <div className="text-[10px] text-muted-c">{m.company_name}</div>
                          </td>
                          <td className="py-2 px-2 text-right">{m.qty_sold_base}</td>
                          <td className="py-2 px-2 text-right font-bold">{fmtRs(m.total_sales)}</td>
                          {isOwner && (
                            <td className="py-2 pl-2 text-right font-bold text-emerald-600">
                              {fmtRs(m.total_profit)}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="surface rounded-2xl p-4 lg:col-span-5 overflow-x-auto">
                  <h3 className="text-sm font-bold text-primary-c mb-3">Staff-Wise Sales Breakdown</h3>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-c text-muted-c text-left">
                        <th className="py-2 pr-2">Staff</th>
                        <th className="py-2 px-2 text-right">Bills</th>
                        <th className="py-2 pl-2 text-right">Net Sales</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(report.staffWise || []).map((s: any) => (
                        <tr key={s.staff_id} className="border-b border-c last:border-0">
                          <td className="py-2.5 pr-2 font-semibold text-primary-c">
                            {s.staff_name}
                            <div className="text-[10px] text-muted-c">{s.role}</div>
                          </td>
                          <td className="py-2.5 px-2 text-right">{s.invoice_count}</td>
                          <td className="py-2.5 pl-2 text-right font-bold">{fmtRs(s.net_sales)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'closing' && closing && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          <form onSubmit={submitCashClosing} className="surface rounded-2xl p-5 lg:col-span-5 space-y-3">
            <h3 className="text-sm font-bold text-primary-c">Submit Daily Cash Closing ({closing.date})</h3>
            <div className="surface-2 rounded-xl p-3 space-y-1.5">
              <div className="flex justify-between"><span>Total Sales (Today):</span><span className="font-bold">{fmtRs(closing.preview.totalSales)}</span></div>
              <div className="flex justify-between"><span>Cash Sales Collected:</span><span className="font-bold">{fmtRs(closing.preview.cashSales)}</span></div>
              <div className="flex justify-between"><span>Udhaar Cash Collections:</span><span className="font-bold">{fmtRs(closing.preview.dueCollections)}</span></div>
              <div className="flex justify-between text-rose-600"><span>Cash Refunds:</span><span className="font-bold">-{fmtRs(closing.preview.refundsTotal)}</span></div>
              <div className="flex justify-between pt-2 border-t border-c text-sm font-extrabold">
                <span>Expected Cash in Drawer:</span>
                <span style={{ color: 'var(--accent)' }}>{fmtRs(closing.preview.expectedCash)}</span>
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Shift</label>
              <select value={shiftName} onChange={(e) => setShiftName(e.target.value)} className="input-field">
                <option value="Full Day">Full Day</option>
                <option value="Morning Shift">Morning Shift</option>
                <option value="Evening Shift">Evening Shift</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Actual Counted Cash (Rs.)</label>
              <input
                required
                type="number"
                min={0}
                step="0.01"
                value={countedCash}
                onChange={(e) => setCountedCash(e.target.value)}
                className="input-field"
              />
            </div>
            <div className="flex gap-2">
              <button type="submit" className="btn-accent flex-1 py-2.5 rounded-xl font-bold">
                Submit Cash Closing
              </button>
              <button
                type="button"
                onClick={() => printCashClosingSlip(closing.preview)}
                className="surface-2 px-3 py-2.5 rounded-xl font-bold text-primary-c inline-flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" /> Print Slip
              </button>
            </div>
          </form>

          <div className="surface rounded-2xl p-5 lg:col-span-7 overflow-x-auto">
            <h3 className="text-sm font-bold text-primary-c mb-3">Cash Closing History</h3>
            <table className="w-full">
              <thead>
                <tr className="border-b border-c text-muted-c text-left">
                  <th className="py-2">Date / Shift</th>
                  <th className="py-2">Staff</th>
                  <th className="py-2 text-right">Expected</th>
                  <th className="py-2 text-right">Counted</th>
                  <th className="py-2 text-right">Variance</th>
                  <th className="py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody>
                {(closing.history || []).map((h: any) => (
                  <tr key={h.id} className="border-b border-c last:border-0">
                    <td className="py-2 font-semibold">{h.closing_date}<div className="text-[10px] text-muted-c">{h.shift_name}</div></td>
                    <td className="py-2">{h.staff_name}</td>
                    <td className="py-2 text-right">{fmtRs(h.expected_cash)}</td>
                    <td className="py-2 text-right font-bold">{fmtRs(h.counted_cash)}</td>
                    <td className={`py-2 text-right font-bold ${h.variance === 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {fmtRs(h.variance)}
                    </td>
                    <td className="py-2 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button type="button" onClick={() => printCashClosingSlip(h)} className="surface-2 px-2 py-1 rounded-lg font-semibold inline-flex items-center gap-1">
                          <Printer className="w-3 h-3" /> Print
                        </button>
                        {h.verified_by ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                          </span>
                        ) : isOwner ? (
                          <button type="button" onClick={() => verifyClosing(h.id)} className="btn-accent px-2.5 py-1 rounded-lg font-bold">
                            Verify
                          </button>
                        ) : (
                          <span className="text-amber-600 font-semibold">Pending</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'udhaar' && (
        <div className="surface rounded-2xl p-4 overflow-x-auto text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-bold text-primary-c">Registered Patients &amp; Udhaar (Khata) Ledger</h3>
            <button
              type="button"
              onClick={() => printUdhaarList()}
              className="btn-accent px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1"
            >
              <Printer className="w-3.5 h-3.5" /> Edit &amp; Print Udhaar List
            </button>
          </div>
          <table className="w-full">
            <thead>
              <tr className="border-b border-c text-muted-c text-left">
                <th className="py-2 pr-3">Code &amp; Name</th>
                <th className="py-2 px-3">Mobile</th>
                <th className="py-2 px-3">Notes</th>
                <th className="py-2 px-3 text-right">Udhaar Balance</th>
                <th className="py-2 pl-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {patients.map((p) => (
                <tr key={p.id} className="border-b border-c last:border-0">
                  <td className="py-2.5 pr-3 font-bold text-primary-c">
                    {p.full_name} <span className="text-[10px] font-mono text-muted-c">({p.patient_code})</span>
                  </td>
                  <td className="py-2.5 px-3 font-mono">{p.phone || '—'}</td>
                  <td className="py-2.5 px-3 text-muted-c">{p.notes || '—'}</td>
                  <td className={`py-2.5 px-3 text-right font-extrabold ${p.balance_due > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                    {p.balance_due > 0 ? fmtRs(p.balance_due) : 'Clear'}
                  </td>
                  <td className="py-2.5 pl-3 text-right">
                    {p.balance_due > 0 && (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => printUdhaarList(p)}
                          className="surface-2 px-2 py-1 rounded-lg font-semibold inline-flex items-center gap-1"
                        >
                          <Printer className="w-3 h-3" /> Slip
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPayPatient(p);
                            setCollectAmt(String(p.balance_due));
                          }}
                          className="btn-accent px-3 py-1 rounded-lg font-bold"
                        >
                          Collect Due
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'controlled' && (
        <div className="surface rounded-2xl p-4 overflow-x-auto text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold text-primary-c">Controlled / Narcotic Drugs Register (DRAP Compliance)</h3>
              <p className="text-muted-c">Automatic dispensing log for all medicines marked as Controlled.</p>
            </div>
            <button
              type="button"
              onClick={printControlledRegister}
              className="btn-accent px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1"
            >
              <Printer className="w-3.5 h-3.5" /> Edit &amp; Print Register
            </button>
          </div>
          <table className="w-full">
            <thead>
              <tr className="border-b border-c text-muted-c text-left">
                <th className="py-2">Date</th>
                <th className="py-2">Invoice #</th>
                <th className="py-2">Patient / Customer</th>
                <th className="py-2">Medicine &amp; Batch</th>
                <th className="py-2 text-right">Qty</th>
                <th className="py-2">Dispensed By</th>
              </tr>
            </thead>
            <tbody>
              {controlled.length === 0 ? (
                <tr><td colSpan={6} className="py-6 text-center text-muted-c">No controlled drug sales yet.</td></tr>
              ) : (
                controlled.map((r, i) => (
                  <tr key={i} className="border-b border-c last:border-0">
                    <td className="py-2 font-mono">{r.sale_date}</td>
                    <td className="py-2 font-mono font-bold">{r.invoice_no}</td>
                    <td className="py-2">{r.customer_name} {r.customer_phone ? `(${r.customer_phone})` : ''}</td>
                    <td className="py-2 font-semibold">{r.medicine_name} [{r.batch_no}]</td>
                    <td className="py-2 text-right font-bold">{r.qty_input} {r.sell_unit}</td>
                    <td className="py-2 text-muted-c">{r.staff_name}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Collect Udhaar Modal */}
      {payPatient && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleCollectDue} className="surface rounded-3xl max-w-sm w-full p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold text-primary-c">Collect Udhaar — {payPatient.full_name}</h3>
            <p className="text-amber-600 font-bold">Outstanding Balance: {fmtRs(payPatient.balance_due)}</p>
            <input
              required
              type="number"
              min={1}
              max={payPatient.balance_due}
              step="0.01"
              value={collectAmt}
              onChange={(e) => setCollectAmt(e.target.value)}
              className="input-field"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPayPatient(null)} className="surface-2 px-4 py-2 rounded-xl font-bold">Cancel</button>
              <button type="submit" className="btn-accent px-4 py-2 rounded-xl font-bold">Record Payment</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
