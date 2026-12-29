import React, { useEffect, useMemo, useState } from 'react';
import {
  Receipt,
  Calendar,
  Download,
  FileText,
  Printer,
  RotateCcw,
  XCircle,
  Search,
  RefreshCw,
  Edit3,
  UserCheck,
  Eye,
  X,
} from 'lucide-react';
import { apiRequest, triggerDownload, fmtRs, type AuthUser } from '../lib/api';
import { usePrintStudio } from '../lib/printContext';

interface Props {
  user: AuthUser;
}

export const TodaySoldView: React.FC<Props> = ({ user }) => {
  const [date, setDate] = useState<string>('');
  const [search, setSearch] = useState('');
  const [staffFilter, setStaffFilter] = useState('ALL');
  const [soldData, setSoldData] = useState<any>(null);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'medicines' | 'invoices'>('medicines');
  const [viewInvoice, setViewInvoice] = useState<any>(null);
  const [returnModal, setReturnModal] = useState<any>(null);
  const [returnReason, setReturnReason] = useState('');
  const [returnQtyMap, setReturnQtyMap] = useState<Record<number, number>>({});
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const { openPrintStudio } = usePrintStudio();

  const load = async (targetDate = date) => {
    if (!soldData) setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (targetDate) qs.set('date', targetDate);
      const res = await apiRequest(`/api/pharmacy/sales/today-sold?${qs.toString()}`);
      setSoldData(res);
      if (!date && res.date) setDate(res.date);

      const invRes = await apiRequest(
        `/api/pharmacy/sales?from=${res.date}&to=${res.date}&limit=100`
      );
      setInvoices(invRes.invoices || []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const soldStaffOptions = useMemo(() => {
    const names = new Set<string>();
    for (const inv of invoices) {
      if (inv.staff_name) names.add(inv.staff_name);
    }
    for (const m of soldData?.medicines || []) {
      for (const s of m.sold_by_staff || []) names.add(s);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [soldData, invoices]);

  const filteredSoldMeds = useMemo(() => {
    let list = soldData?.medicines || [];
    if (staffFilter !== 'ALL') {
      list = list.filter((m: any) => (m.sold_by_staff || []).includes(staffFilter));
    }
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (m: any) =>
        String(m.medicine_name || '').toLowerCase().includes(q) ||
        String(m.company_name || '').toLowerCase().includes(q) ||
        String(m.sold_by_names || '').toLowerCase().includes(q)
    );
  }, [soldData, search, staffFilter]);

  const filteredInvoices = useMemo(() => {
    let list = invoices;
    if (staffFilter !== 'ALL') {
      list = list.filter((inv: any) => inv.staff_name === staffFilter);
    }
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (inv: any) =>
        String(inv.invoice_no || '').toLowerCase().includes(q) ||
        String(inv.customer_name || '').toLowerCase().includes(q) ||
        String(inv.staff_name || '').toLowerCase().includes(q)
    );
  }, [invoices, search, staffFilter]);

  useEffect(() => {
    load();
  }, []);

  const openInvoiceView = async (invId: number) => {
    try {
      const detail = await apiRequest(`/api/pharmacy/sales/${invId}`);
      setViewInvoice(detail);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const openInvoiceReturn = async (invId: number) => {
    try {
      const detail = await apiRequest(`/api/pharmacy/sales/${invId}`);
      setReturnModal(detail);
      setReturnReason('');
      setReturnQtyMap({});
    } catch (e: any) {
      setError(e.message);
    }
  };

  const submitCustomerReturn = async (saleItem: any) => {
    const qty = Number(returnQtyMap[saleItem.id] || 0);
    if (!qty || qty <= 0 || !returnReason.trim()) {
      setError('Enter valid return quantity (in base units) and mandatory reason.');
      return;
    }
    try {
      const res = await apiRequest('/api/pharmacy/approvals', {
        method: 'POST',
        body: {
          requestType: 'CUSTOMER_RETURN',
          entityType: 'INVOICE',
          entityId: returnModal.invoice.id,
          summary: `Return ${qty} base unit(s) of ${saleItem.medicine_name} on ${returnModal.invoice.invoice_no}`,
          reason: returnReason,
          payload: {
            invoiceId: returnModal.invoice.id,
            saleItemId: saleItem.id,
            returnQtyBase: qty,
          },
        },
      });
      setNotice(
        res.executed
          ? 'Customer return approved & stock restored to original batch.'
          : 'Customer return submitted for Owner approval.'
      );
      setReturnModal(null);
      load(date);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const submitSaleCancel = async () => {
    if (!returnReason.trim()) {
      setError('Please enter a mandatory cancellation reason.');
      return;
    }
    try {
      const res = await apiRequest('/api/pharmacy/approvals', {
        method: 'POST',
        body: {
          requestType: 'SALE_CANCEL',
          entityType: 'INVOICE',
          entityId: returnModal.invoice.id,
          summary: `Cancel full invoice ${returnModal.invoice.invoice_no} (${fmtRs(returnModal.invoice.net_total)})`,
          reason: returnReason,
          payload: { invoiceId: returnModal.invoice.id },
        },
      });
      setNotice(
        res.executed
          ? `Invoice ${returnModal.invoice.invoice_no} cancelled & all stock restored.`
          : `Cancellation request for ${returnModal.invoice.invoice_no} submitted for Owner approval.`
      );
      setReturnModal(null);
      load(date);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const summary = soldData?.summary || {
    distinctMedicinesSold: 0,
    totalQtySoldBase: 0,
    totalDailySalesAmount: 0,
    totalInvoices: 0,
    totalCollected: 0,
    totalUdhaar: 0,
  };

  const handleEditPrintSold = () => {
    const meds = filteredSoldMeds;
    openPrintStudio({
      title: `TODAY'S SOLD MEDICINES — ${soldData?.date || date}`,
      subtitle: staffFilter === 'ALL' ? 'Auto-updated separate pharmacy sales record (All Staff)' : `Filtered by Staff: ${staffFilter}`,
      defaultFormat: 'a4-landscape',
      filename: `manzar-today-sold-${soldData?.date || date}`,
      meta: [
        { label: 'Sales Date', value: soldData?.date || date },
        { label: 'Staff Filter', value: staffFilter === 'ALL' ? 'All Staff' : staffFilter },
        { label: 'Invoices', value: String(summary.totalInvoices) },
        { label: 'Printed By', value: user.fullName },
      ],
      headers: ['Medicine Name', 'Company', 'Sold By (Staff)', 'Quantity Sold', 'Avg Rate (Base)', 'Bills', 'Total Amount'],
      rows: meds.map((m: any) => [
        m.medicine_name,
        m.company_name,
        m.sold_by_names || '—',
        `${m.qty_display} (${m.qty_sold_base} ${m.base_unit})`,
        fmtRs(m.sale_price_base),
        String(m.invoice_count),
        fmtRs(m.total_amount),
      ]),
      summaryLines: [
        { label: 'Total Quantity Sold', value: `${summary.totalQtySoldBase} base units` },
        { label: 'Collected / Udhaar', value: `${fmtRs(summary.totalCollected)} / ${fmtRs(summary.totalUdhaar)}` },
        { label: 'TOTAL DAILY SALES', value: fmtRs(summary.totalDailySalesAmount), bold: true },
      ],
    });
  };

  const handleEditPrintInvoice = async (invId: number) => {
    try {
      const detail = await apiRequest(`/api/pharmacy/sales/${invId}`);
      const inv = detail.invoice;
      openPrintStudio({
        title: `PHARMACY INVOICE — ${inv.invoice_no}`,
        subtitle: `Status: ${inv.payment_status} (${inv.payment_method})`,
        defaultFormat: 'a4',
        filename: inv.invoice_no,
        meta: [
          { label: 'Invoice #', value: inv.invoice_no },
          { label: 'Date & Time', value: String(inv.created_at || '').replace('T', ' ').slice(0, 19) },
          { label: 'Customer', value: inv.customer_name },
          { label: 'Mobile', value: inv.customer_phone || 'N/A' },
          { label: 'Staff', value: inv.staff_name },
        ],
        headers: ['Medicine', 'Batch / Exp', 'Qty', 'Rate', 'Total'],
        rows: (detail.items || []).map((it: any) => [
          it.medicine_name,
          `${it.batch_no} (${it.expiry_date})`,
          `${it.qty_input} ${it.sell_unit}`,
          fmtRs(it.unit_sale_price),
          fmtRs(it.line_total),
        ]),
        summaryLines: [
          { label: 'Subtotal', value: fmtRs(inv.subtotal) },
          ...(inv.discount_amount > 0 ? [{ label: `Discount (${inv.discount_pct}%)`, value: `-${fmtRs(inv.discount_amount)}` }] : []),
          { label: 'NET TOTAL', value: fmtRs(inv.net_total), bold: true },
          { label: 'Paid', value: fmtRs(inv.paid_amount) },
          ...(inv.due_amount > 0 ? [{ label: 'UDHAAR DUE', value: fmtRs(inv.due_amount), bold: true }] : []),
        ],
      });
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Banner explicitly distinguishing this dedicated section */}
      <div className="surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5" style={{ color: 'var(--accent)' }} />
            <h2 className="text-lg font-extrabold text-primary-c">Today&apos;s Sold Medicines</h2>
            <span className="badge-accent px-2.5 py-0.5 rounded-full text-[11px] font-bold">
              Separate Live Section
            </span>
          </div>
          <p className="text-xs text-muted-c mt-0.5">
            Har sale ke baad khud update hota hai · Stock 0 hone par bhi saare sales records hamesha mehfooz rehte hain.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 surface-2 px-2.5 py-1.5 rounded-xl">
            <Calendar className="w-4 h-4 text-muted-c" />
            <input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                load(e.target.value);
              }}
              className="bg-transparent text-xs font-semibold text-primary-c outline-none"
              aria-label="Select Date for Sold Medicines"
            />
          </div>
          <button
            type="button"
            onClick={() => load(date)}
            className="surface-2 px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button
            type="button"
            onClick={handleEditPrintSold}
            className="btn-accent px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1"
          >
            <Printer className="w-3.5 h-3.5" /> Edit &amp; Print
          </button>
          <button
            type="button"
            onClick={() => triggerDownload(`/api/pharmacy/reports/export/excel?type=today-sold&date=${date}`)}
            className="surface-2 px-3 py-1.5 rounded-xl text-xs font-bold text-primary-c flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" /> Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => triggerDownload(`/api/pharmacy/reports/export/pdf?type=today-sold&date=${date}`)}
            className="surface-2 px-3 py-1.5 rounded-xl text-xs font-bold text-primary-c flex items-center gap-1"
          >
            <FileText className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 text-xs font-semibold">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 text-xs font-semibold">
          {error}
        </div>
      )}

      {/* Mandatory Summary Totals */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="surface rounded-2xl p-4">
          <div className="text-xs text-muted-c">Total Daily Sales Amount</div>
          <div className="text-2xl font-extrabold mt-1" style={{ color: 'var(--accent)' }}>
            {fmtRs(summary.totalDailySalesAmount)}
          </div>
          <div className="text-[11px] text-secondary-c mt-0.5">
            Collected: {fmtRs(summary.totalCollected)} · Udhaar: {fmtRs(summary.totalUdhaar)}
          </div>
        </div>
        <div className="surface rounded-2xl p-4">
          <div className="text-xs text-muted-c">Total Quantity Sold Today</div>
          <div className="text-2xl font-extrabold text-primary-c mt-1">
            {summary.totalQtySoldBase} <span className="text-xs font-semibold text-muted-c">base units</span>
          </div>
          <div className="text-[11px] text-secondary-c mt-0.5">
            {summary.distinctMedicinesSold} distinct medicine(s)
          </div>
        </div>
        <div className="surface rounded-2xl p-4">
          <div className="text-xs text-muted-c">Invoices Completed</div>
          <div className="text-2xl font-extrabold text-primary-c mt-1">{summary.totalInvoices}</div>
          <div className="text-[11px] text-secondary-c mt-0.5">Date: {soldData?.date || date}</div>
        </div>
        <div className="surface rounded-2xl p-4">
          <div className="text-xs text-muted-c">Discounts Given</div>
          <div className="text-2xl font-extrabold text-primary-c mt-1">
            {fmtRs(summary.totalDiscounts || 0)}
          </div>
          <div className="text-[11px] text-secondary-c mt-0.5">Role-enforced caps</div>
        </div>
      </div>

      {/* View Switcher & Search */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('medicines')}
            className={`px-4 py-2 rounded-xl text-xs font-bold ${
              activeTab === 'medicines' ? 'btn-accent' : 'surface text-secondary-c'
            }`}
          >
            Medicine-Wise Sold List ({filteredSoldMeds.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('invoices')}
            className={`px-4 py-2 rounded-xl text-xs font-bold ${
              activeTab === 'invoices' ? 'btn-accent' : 'surface text-secondary-c'
            }`}
          >
            Invoices &amp; Returns ({filteredInvoices.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="flex items-center gap-1.5">
            <UserCheck className="w-4 h-4 text-muted-c shrink-0" />
            <select
              value={staffFilter}
              onChange={(e) => setStaffFilter(e.target.value)}
              className="input-field py-1.5 text-xs w-44"
              aria-label="Filter Sold Medicines by Staff"
            >
              <option value="ALL">Sold By: All Staff</option>
              {soldStaffOptions.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-muted-c absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter medicine or staff..."
              className="input-field pl-8 py-1.5 text-xs"
            />
          </div>
        </div>
      </div>

      {activeTab === 'medicines' ? (
        <>
          {/* Mobile Card View for Today's Sold Medicines (< md) */}
          <div className="md:hidden space-y-2.5">
            {loading ? (
              <div className="surface rounded-2xl p-6 text-center text-xs text-muted-c">Loading sold medicines...</div>
            ) : filteredSoldMeds.length === 0 ? (
              <div className="surface rounded-2xl p-6 text-center text-xs text-muted-c">
                No medicines sold on {soldData?.date || date}.
              </div>
            ) : (
              filteredSoldMeds.map((m: any) => (
                <div key={`mob-sold-${m.medicine_id}-${m.medicine_name}`} className="surface rounded-2xl p-3.5 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-extrabold text-primary-c">{m.medicine_name}</div>
                      <div className="text-[11px] text-muted-c">{m.company_name}</div>
                    </div>
                    <div className="font-extrabold text-sm shrink-0" style={{ color: 'var(--accent)' }}>
                      {fmtRs(m.total_amount)}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {(m.sold_by_staff && m.sold_by_staff.length > 0 ? m.sold_by_staff : ['Staff']).map((st: string) => (
                      <span key={st} className="badge-accent px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1">
                        <UserCheck className="w-3 h-3" /> {st}
                      </span>
                    ))}
                  </div>
                  <div className="surface-2 rounded-xl p-2 flex items-center justify-between text-[11px]">
                    <span>Qty: <strong>{m.qty_display}</strong> ({m.qty_sold_base} {m.base_unit})</span>
                    <span>{m.invoice_count} bill(s)</span>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="hidden md:block surface rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="surface-2 border-b border-c text-muted-c text-left">
                    <th className="py-3 px-4">Medicine Name</th>
                    <th className="py-3 px-3">Company</th>
                    <th className="py-3 px-3">Sold By (Staff)</th>
                    <th className="py-3 px-3 text-right">Quantity Sold</th>
                    <th className="py-3 px-3 text-right">Sale Price (Base / Strip)</th>
                    <th className="py-3 px-3 text-right">Bills</th>
                    <th className="py-3 px-4 text-right">Total Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-muted-c">
                        Loading sold medicines...
                      </td>
                    </tr>
                  ) : filteredSoldMeds.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-muted-c">
                        No medicines sold on {soldData?.date || date}.
                      </td>
                    </tr>
                  ) : (
                    filteredSoldMeds.map((m: any) => (
                      <tr key={`${m.medicine_id}-${m.medicine_name}`} className="border-b border-c last:border-0">
                        <td className="py-3 px-4 font-bold text-primary-c">{m.medicine_name}</td>
                        <td className="py-3 px-3 text-secondary-c">{m.company_name}</td>
                        <td className="py-3 px-3">
                          <div className="flex flex-wrap gap-1">
                            {(m.sold_by_staff && m.sold_by_staff.length > 0 ? m.sold_by_staff : ['Staff']).map((st: string) => (
                              <span
                                key={st}
                                className="badge-accent px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1"
                              >
                                <UserCheck className="w-3 h-3" /> {st}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <span className="font-bold text-primary-c">{m.qty_display}</span>
                          <div className="text-[10px] text-muted-c">{m.qty_sold_base} {m.base_unit}</div>
                        </td>
                        <td className="py-3 px-3 text-right text-secondary-c whitespace-nowrap">
                          {fmtRs(m.sale_price_base)} / {fmtRs(m.sale_price_strip)}
                        </td>
                        <td className="py-3 px-3 text-right text-muted-c">{m.invoice_count}</td>
                        <td className="py-3 px-4 text-right font-extrabold whitespace-nowrap" style={{ color: 'var(--accent)' }}>
                          {fmtRs(m.total_amount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {filteredSoldMeds.length > 0 && (
                  <tfoot>
                    <tr className="surface-2 font-extrabold text-primary-c border-t-2 border-c">
                      <td colSpan={3} className="py-3 px-4">
                        TOTAL SOLD ON {soldData?.date}
                      </td>
                      <td className="py-3 px-3 text-right">{summary.totalQtySoldBase} base units</td>
                      <td colSpan={2} className="py-3 px-3 text-right text-muted-c">
                        {summary.totalInvoices} invoice(s)
                      </td>
                      <td className="py-3 px-4 text-right text-sm" style={{ color: 'var(--accent)' }}>
                        {fmtRs(summary.totalDailySalesAmount)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="surface rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="surface-2 border-b border-c text-muted-c text-left">
                  <th className="py-3 px-4">Invoice #</th>
                  <th className="py-3 px-3">Customer &amp; Time</th>
                  <th className="py-3 px-3">Sold By (Staff)</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Net Total</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.map((inv) => (
                  <tr key={inv.id} className="border-b border-c last:border-0">
                    <td className="py-3 px-4 font-mono font-bold text-primary-c">{inv.invoice_no}</td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-primary-c">{inv.customer_name}</div>
                      <div className="text-[10px] text-muted-c">{inv.created_at.slice(11, 19)}</div>
                    </td>
                    <td className="py-3 px-3">
                      <span className="badge-accent px-2 py-0.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1">
                        <UserCheck className="w-3 h-3" /> {inv.staff_name}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          inv.payment_status === 'PAID'
                            ? 'bg-emerald-500/15 text-emerald-600'
                            : inv.payment_status === 'CANCELLED'
                            ? 'bg-rose-500/15 text-rose-600'
                            : 'bg-amber-500/15 text-amber-600'
                        }`}
                      >
                        {inv.payment_status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-bold">{fmtRs(inv.net_total)}</td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openInvoiceView(inv.id)}
                          className="surface-2 px-2 py-1 rounded-lg font-bold text-primary-c inline-flex items-center gap-1"
                          title="View Full Invoice Details"
                          aria-label={`View invoice ${inv.invoice_no}`}
                        >
                          <Eye className="w-3 h-3" style={{ color: 'var(--accent)' }} /> View
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditPrintInvoice(inv.id)}
                          className="btn-accent px-2 py-1 rounded-lg font-bold inline-flex items-center gap-1"
                          title="Edit & Print Invoice"
                        >
                          <Edit3 className="w-3 h-3" /> Edit Print
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerDownload(`/api/pharmacy/sales/${inv.id}/pdf?format=thermal`)}
                          className="surface-2 px-2 py-1 rounded-lg font-semibold inline-flex items-center gap-1"
                          title="Thermal 80mm Receipt"
                        >
                          <Printer className="w-3 h-3" /> 80mm
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerDownload(`/api/pharmacy/sales/${inv.id}/pdf?format=a4`)}
                          className="surface-2 px-2 py-1 rounded-lg font-semibold inline-flex items-center gap-1"
                          title="A4 Invoice"
                        >
                          <FileText className="w-3 h-3" /> A4
                        </button>
                        {inv.payment_status !== 'CANCELLED' && (
                          <button
                            type="button"
                            onClick={() => openInvoiceReturn(inv.id)}
                            className="px-2 py-1 rounded-lg bg-amber-500/15 text-amber-700 font-semibold inline-flex items-center gap-1"
                          >
                            <RotateCcw className="w-3 h-3" /> Return/Cancel
                          </button>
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

      {/* Full Invoice View Modal (Eye Icon) */}
      {viewInvoice && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4">
          <div className="surface rounded-3xl max-w-2xl w-full max-h-[90dvh] flex flex-col overflow-hidden text-xs">
            <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-c shrink-0">
              <div>
                <h3 className="text-base font-extrabold text-primary-c flex items-center gap-2">
                  <Eye className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                  Invoice Details — {viewInvoice.invoice.invoice_no}
                </h3>
                <div className="text-[11px] text-muted-c mt-0.5">
                  {String(viewInvoice.invoice.created_at || '').replace('T', ' ').slice(0, 19)} · Sold By:{' '}
                  <strong className="text-primary-c">{viewInvoice.invoice.staff_name}</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewInvoice(null)}
                className="p-1.5 rounded-lg surface-2 text-muted-c hover:text-primary-c"
                aria-label="Close invoice preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto px-5 py-4 space-y-3 flex-1">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="surface-2 rounded-xl p-2.5">
                  <div className="text-[10px] text-muted-c">Customer</div>
                  <div className="font-bold text-primary-c mt-0.5">{viewInvoice.invoice.customer_name}</div>
                  {viewInvoice.invoice.customer_phone && (
                    <div className="text-[10px] text-muted-c">{viewInvoice.invoice.customer_phone}</div>
                  )}
                </div>
                <div className="surface-2 rounded-xl p-2.5">
                  <div className="text-[10px] text-muted-c">Status / Method</div>
                  <div className="font-bold text-primary-c mt-0.5">
                    {viewInvoice.invoice.payment_status} ({viewInvoice.invoice.payment_method})
                  </div>
                </div>
                <div className="surface-2 rounded-xl p-2.5">
                  <div className="text-[10px] text-muted-c">Paid / Udhaar Due</div>
                  <div className="font-bold text-emerald-600 mt-0.5">
                    {fmtRs(viewInvoice.invoice.paid_amount)} /{' '}
                    <span className={viewInvoice.invoice.due_amount > 0 ? 'text-rose-600' : 'text-muted-c'}>
                      {fmtRs(viewInvoice.invoice.due_amount)}
                    </span>
                  </div>
                </div>
                <div className="surface-2 rounded-xl p-2.5">
                  <div className="text-[10px] text-muted-c">Net Total</div>
                  <div className="font-extrabold mt-0.5" style={{ color: 'var(--accent)' }}>
                    {fmtRs(viewInvoice.invoice.net_total)}
                  </div>
                </div>
              </div>

              <div className="surface-2 rounded-xl overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead>
                    <tr className="border-b border-c text-muted-c text-left">
                      <th className="py-2 px-3">Medicine</th>
                      <th className="py-2 px-2">Batch / Expiry</th>
                      <th className="py-2 px-2 text-right">Qty</th>
                      <th className="py-2 px-2 text-right">Rate</th>
                      <th className="py-2 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(viewInvoice.items || []).map((it: any) => (
                      <tr key={it.id} className="border-b border-c last:border-0">
                        <td className="py-2 px-3 font-bold text-primary-c">
                          {it.medicine_name}
                          {it.returned_qty_base > 0 && (
                            <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700">
                              Returned: {it.returned_qty_base}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2 font-mono text-secondary-c">
                          {it.batch_no} ({it.expiry_date})
                        </td>
                        <td className="py-2 px-2 text-right font-semibold">
                          {it.qty_input} {it.sell_unit}
                        </td>
                        <td className="py-2 px-2 text-right">{fmtRs(it.unit_sale_price)}</td>
                        <td className="py-2 px-3 text-right font-bold">{fmtRs(it.line_total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="surface-2 rounded-xl p-3 space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-muted-c">Subtotal</span>
                  <span className="font-semibold text-primary-c">{fmtRs(viewInvoice.invoice.subtotal)}</span>
                </div>
                {viewInvoice.invoice.discount_amount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-c">Discount ({viewInvoice.invoice.discount_pct}%)</span>
                    <span className="font-semibold text-amber-600">-{fmtRs(viewInvoice.invoice.discount_amount)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-c pt-1.5 text-xs font-extrabold">
                  <span className="text-primary-c">NET PAYABLE</span>
                  <span style={{ color: 'var(--accent)' }}>{fmtRs(viewInvoice.invoice.net_total)}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t border-c shrink-0">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const id = viewInvoice.invoice.id;
                    setViewInvoice(null);
                    handleEditPrintInvoice(id);
                  }}
                  className="btn-accent px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Edit &amp; Print
                </button>
                {viewInvoice.invoice.payment_status !== 'CANCELLED' && (
                  <button
                    type="button"
                    onClick={() => {
                      const d = viewInvoice;
                      setViewInvoice(null);
                      setReturnModal(d);
                      setReturnReason('');
                      setReturnQtyMap({});
                    }}
                    className="px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-700 font-bold inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Return / Cancel
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setViewInvoice(null)}
                className="surface-2 px-4 py-1.5 rounded-xl font-bold text-primary-c"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Return / Cancellation Modal (Routes through Owner Approval!) */}
      {returnModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="surface rounded-3xl max-w-xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-primary-c">
                  Return / Cancel — {returnModal.invoice.invoice_no}
                </h3>
                <p className="text-xs text-muted-c">
                  {user.role === 'OWNER'
                    ? 'Owner mode: will execute immediately and log in Audit Trail.'
                    : 'Staff mode: will be sent to Owner Approval Queue.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReturnModal(null)}
                className="text-muted-c hover:text-primary-c text-sm font-bold"
              >
                Close
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-secondary-c mb-1">
                Mandatory Reason (Wajah likhna lazmi hai)
              </label>
              <input
                type="text"
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                placeholder="e.g. Patient returned unopened strip / Wrong entry"
                className="input-field text-xs"
              />
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {returnModal.items.map((it: any) => {
                const maxRet = it.qty_base - it.returned_qty_base;
                return (
                  <div key={it.id} className="surface-2 rounded-xl p-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold text-primary-c">{it.medicine_name}</div>
                      <div className="text-[11px] text-muted-c">
                        Batch {it.batch_no} · Sold: {it.qty_base} base · Returnable: {maxRet}
                      </div>
                    </div>
                    {maxRet > 0 ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={maxRet}
                          placeholder="Qty"
                          value={returnQtyMap[it.id] || ''}
                          onChange={(e) =>
                            setReturnQtyMap((m) => ({ ...m, [it.id]: Number(e.target.value) || 0 }))
                          }
                          className="input-field py-1 w-20 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => submitCustomerReturn(it)}
                          className="btn-accent px-2.5 py-1.5 rounded-lg font-bold"
                        >
                          Return
                        </button>
                      </div>
                    ) : (
                      <span className="text-muted-c">Returned</span>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-c">
              <button
                type="button"
                onClick={submitSaleCancel}
                className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <XCircle className="w-4 h-4" /> Cancel Full Invoice
              </button>
              <button
                type="button"
                onClick={() => setReturnModal(null)}
                className="surface-2 px-4 py-2 rounded-xl text-xs font-bold text-primary-c"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
