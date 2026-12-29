import React, { useEffect, useState } from 'react';
import { Truck, Plus, Trash2, Building, AlertCircle, Printer, Eye, Edit3, X } from 'lucide-react';
import { apiRequest, fmtRs, type AuthUser } from '../lib/api';
import { usePrintStudio } from '../lib/printContext';

interface PurchaseLine {
  medicineId: string;
  batchNo: string;
  expiryDate: string;
  unitType: 'BASE' | 'STRIP' | 'BOX';
  qtyPaidUnits: string;
  bonusUnits: string;
  costPerUnit: string;
  tradeDiscountPct: string;
  salePriceBase: string;
}

interface Props {
  user: AuthUser;
}

export const PurchasesView: React.FC<Props> = ({ user }) => {
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [medicines, setMedicines] = useState<any[]>([]);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [supplierId, setSupplierId] = useState('');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<PurchaseLine[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Quick Add Supplier / Company & Ledger modal
  const [showAddSup, setShowAddSup] = useState(false);
  const [newSup, setNewSup] = useState({ name: '', contactPerson: '', phone: '', address: '' });
  const [showAddComp, setShowAddComp] = useState(false);
  const [newComp, setNewComp] = useState({ name: '', shortCode: '' });
  const [ledgerData, setLedgerData] = useState<any>(null);
  const [supPayAmt, setSupPayAmt] = useState('');
  const [viewPurchase, setViewPurchase] = useState<any>(null);
  const [editSup, setEditSup] = useState<{
    id: number;
    name: string;
    contactPerson: string;
    phone: string;
    address: string;
  } | null>(null);
  const { openPrintStudio } = usePrintStudio();

  const load = async () => {
    try {
      const [sRes, mRes, pRes] = await Promise.all([
        apiRequest('/api/pharmacy/suppliers'),
        apiRequest('/api/pharmacy/medicines'),
        apiRequest('/api/pharmacy/purchases'),
      ]);
      setSuppliers(sRes.suppliers || []);
      setMedicines(mRes.medicines || []);
      setPurchases(pRes.purchases || []);
      if (!supplierId && sRes.suppliers?.length) setSupplierId(String(sRes.suppliers[0].id));
      if (lines.length === 0 && mRes.medicines?.length) {
        setLines([
          {
            medicineId: String(mRes.medicines[0].id),
            batchNo: '',
            expiryDate: '2028-06-30',
            unitType: 'BOX',
            qtyPaidUnits: '',
            bonusUnits: '',
            costPerUnit: '',
            tradeDiscountPct: '',
            salePriceBase: mRes.medicines[0].sale_price_base ? String(mRes.medicines[0].sale_price_base) : '',
          },
        ]);
      }
    } catch (e: any) {
      setError(e.message);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const addLine = () => {
    if (!medicines.length) return;
    setLines((p) => [
      ...p,
      {
        medicineId: String(medicines[0].id),
        batchNo: '',
        expiryDate: '2028-06-30',
        unitType: 'BOX',
        qtyPaidUnits: '',
        bonusUnits: '',
        costPerUnit: '',
        tradeDiscountPct: '',
        salePriceBase: medicines[0].sale_price_base ? String(medicines[0].sale_price_base) : '',
      },
    ]);
  };

  const estimatedTotal = Math.round(
    lines.reduce((s, l) => {
      const g = (Number(l.qtyPaidUnits) || 0) * (Number(l.costPerUnit) || 0);
      return s + (g - (g * (Number(l.tradeDiscountPct) || 0)) / 100);
    }, 0) * 100
  ) / 100;

  const submitPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await apiRequest('/api/pharmacy/purchases', {
        method: 'POST',
        body: {
          supplierId: Number(supplierId),
          supplierInvoiceNo,
          paidAmount: paidAmount === '' ? estimatedTotal : Number(paidAmount),
          notes,
          items: lines.map((l) => ({
            ...l,
            medicineId: Number(l.medicineId),
            qtyPaidUnits: Math.max(1, Number(l.qtyPaidUnits) || 1),
            bonusUnits: Math.max(0, Number(l.bonusUnits) || 0),
            costPerUnit: Math.max(0, Number(l.costPerUnit) || 0),
            tradeDiscountPct: Math.max(0, Number(l.tradeDiscountPct) || 0),
            salePriceBase: Math.max(0.01, Number(l.salePriceBase) || 1),
          })),
        },
      });
      setNotice(`Purchase ${res.purchaseNo} saved! Net ${fmtRs(res.netTotal)} (Paid ${fmtRs(res.paidAmount)}, Due ${fmtRs(res.dueAmount)}). Stock updated.`);
      setSupplierInvoiceNo('');
      setPaidAmount('');
      setNotes('');
      setLines((p) => p.slice(0, 1).map((l) => ({ ...l, batchNo: '' })));
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/pharmacy/suppliers', { method: 'POST', body: newSup });
      setShowAddSup(false);
      setNewSup({ name: '', contactPerson: '', phone: '', address: '' });
      setNotice('New supplier added.');
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleUpdateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editSup) return;
    setError('');
    try {
      await apiRequest(`/api/pharmacy/suppliers/${editSup.id}`, {
        method: 'PATCH',
        body: {
          name: editSup.name,
          contactPerson: editSup.contactPerson,
          phone: editSup.phone,
          address: editSup.address,
        },
      });
      setNotice(`Supplier "${editSup.name}" updated.`);
      setEditSup(null);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDeleteSupplier = async (s: any) => {
    if (!window.confirm(`Safe-delete (archive) supplier "${s.name}"? Historical purchase bills stay 100% preserved.`)) {
      return;
    }
    setError('');
    try {
      await apiRequest(`/api/pharmacy/suppliers/${s.id}`, { method: 'DELETE' });
      setNotice(`Supplier "${s.name}" archived safely.`);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleAddCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/pharmacy/companies', { method: 'POST', body: newComp });
      setShowAddComp(false);
      setNewComp({ name: '', shortCode: '' });
      setNotice('New manufacturer company added.');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openSupplierLedger = async (id: number) => {
    try {
      const res = await apiRequest(`/api/pharmacy/suppliers/${id}/ledger`);
      setLedgerData(res);
      setSupPayAmt('');
    } catch (e: any) {
      setError(e.message);
    }
  };

  const recordSupplierPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ledgerData || !Number(supPayAmt)) return;
    try {
      await apiRequest(`/api/pharmacy/suppliers/${ledgerData.supplier.id}/payments`, {
        method: 'POST',
        body: { amount: Number(supPayAmt), method: 'CASH', referenceNote: 'Supplier ledger settlement' },
      });
      setNotice(`Recorded supplier payment of ${fmtRs(Number(supPayAmt))}.`);
      openSupplierLedger(ledgerData.supplier.id);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const printPurchaseBill = (p: any) => {
    openPrintStudio({
      title: `PURCHASE INVOICE — ${p.purchase_no}`,
      subtitle: `Supplier: ${p.supplier_name} · Date: ${p.purchase_date}`,
      defaultFormat: 'a4',
      filename: p.purchase_no,
      meta: [
        { label: 'Purchase #', value: p.purchase_no },
        { label: 'Supplier Inv #', value: p.supplier_invoice_no || 'N/A' },
        { label: 'Supplier', value: p.supplier_name },
        { label: 'Entered By', value: p.entered_by_name },
        { label: 'Payment Status', value: p.payment_status },
      ],
      headers: ['Medicine', 'Batch / Exp', 'Paid Qty', 'Bonus', 'Cost/Unit', 'Line Total'],
      rows: (p.items || []).map((it: any) => [
        it.medicine_name,
        `${it.batch_no} (${it.expiry_date})`,
        `${it.qty_paid_units} ${it.unit_type}`,
        `${it.bonus_units || 0}`,
        fmtRs(it.cost_per_unit),
        fmtRs(it.line_total),
      ]),
      summaryLines: [
        { label: 'Subtotal', value: fmtRs(p.subtotal) },
        { label: 'Trade Discount', value: `-${fmtRs(p.trade_discount_amount || 0)}` },
        { label: 'NET PURCHASE', value: fmtRs(p.net_total), bold: true },
        { label: 'Paid / Due', value: `${fmtRs(p.paid_amount)} / ${fmtRs(p.due_amount)}` },
      ],
    });
  };

  const printSupplierLedger = () => {
    if (!ledgerData) return;
    openPrintStudio({
      title: `SUPPLIER LEDGER STATEMENT — ${ledgerData.supplier.name}`,
      subtitle: `Contact: ${ledgerData.supplier.contact_person || '—'} · ${ledgerData.supplier.phone || ''}`,
      defaultFormat: 'a4',
      filename: `supplier-ledger-${ledgerData.supplier.name}`,
      meta: [
        { label: 'Supplier', value: ledgerData.supplier.name },
        { label: 'Current Payable', value: fmtRs(ledgerData.supplier.balance_payable) },
        { label: 'Total Invoices', value: String((ledgerData.purchases || []).length) },
        { label: 'Total Payments', value: String((ledgerData.payments || []).length) },
      ],
      headers: ['Date', 'Type / Ref', 'Total Bill / Paid', 'Status / Method'],
      rows: [
        ...(ledgerData.purchases || []).map((p: any) => [p.purchase_date, `Purchase ${p.purchase_no}`, fmtRs(p.net_total), p.payment_status]),
        ...(ledgerData.payments || []).map((pm: any) => [pm.payment_date, `Payment (${pm.reference_note || pm.method})`, `-${fmtRs(pm.amount)}`, pm.method]),
      ],
      summaryLines: [{ label: 'CLOSING PAYABLE BALANCE', value: fmtRs(ledgerData.supplier.balance_payable), bold: true }],
    });
  };

  return (
    <div className="space-y-4">
      <div className="surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Truck className="w-5 h-5" style={{ color: 'var(--accent)' }} />
            <h2 className="text-lg font-extrabold text-primary-c">Purchase Invoices &amp; Suppliers</h2>
          </div>
          <p className="text-xs text-muted-c">
            Multi-item purchase bills · Bonus/Free qty (e.g. 10+1) · Trade Discount % · Dynamic Suppliers &amp; Ledger.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowAddComp(true)}
            className="surface-2 px-3 py-2 rounded-xl text-xs font-bold text-primary-c inline-flex items-center gap-1"
          >
            <Building className="w-3.5 h-3.5" /> + Company
          </button>
          {(user.role === 'OWNER' || user.role === 'PURCHASE_STAFF') && (
            <button
              type="button"
              onClick={() => setShowAddSup(true)}
              className="btn-accent px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Supplier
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

      {/* Multi-item Purchase Entry Form */}
      <form onSubmit={submitPurchase} className="surface rounded-2xl p-5 space-y-4 text-xs">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-primary-c">New Multi-Item Purchase Invoice</h3>
          <span className="font-extrabold text-sm" style={{ color: 'var(--accent)' }}>
            Est. Net Total: {fmtRs(estimatedTotal)}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block font-semibold mb-1">Supplier / Distributor *</label>
            <select required value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="input-field">
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Supplier Invoice #</label>
            <input
              value={supplierInvoiceNo}
              onChange={(e) => setSupplierInvoiceNo(e.target.value)}
              placeholder="e.g. MP-90211"
              className="input-field"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Paid Now (Blank = Full Paid)</label>
            <input
              type="number"
              min={0}
              value={paidAmount}
              onChange={(e) => setPaidAmount(e.target.value)}
              placeholder={String(estimatedTotal)}
              className="input-field"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Notes</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. 10+1 scheme applied"
              className="input-field"
            />
          </div>
        </div>

        {/* Dynamic Purchase Line Items */}
        <div className="space-y-2.5">
          {lines.map((line, idx) => (
            <div key={idx} className="surface-2 rounded-xl p-3 grid grid-cols-2 sm:grid-cols-10 gap-2 items-end">
              <div className="col-span-2">
                <label className="block text-[10px] text-muted-c mb-0.5">Medicine</label>
                <select
                  value={line.medicineId}
                  onChange={(e) =>
                    setLines((p) => p.map((x, i) => (i === idx ? { ...x, medicineId: e.target.value } : x)))
                  }
                  className="input-field py-1.5 text-xs"
                >
                  {medicines.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-muted-c mb-0.5">Batch # *</label>
                <input
                  required
                  value={line.batchNo}
                  onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, batchNo: e.target.value } : x)))}
                  placeholder="B-2027"
                  className="input-field py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] text-muted-c mb-0.5">Expiry *</label>
                <input
                  required
                  type="date"
                  value={line.expiryDate}
                  onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, expiryDate: e.target.value } : x)))}
                  className="input-field py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] text-muted-c mb-0.5">Unit</label>
                <select
                  value={line.unitType}
                  onChange={(e) =>
                    setLines((p) => p.map((x, i) => (i === idx ? { ...x, unitType: e.target.value as any } : x)))
                  }
                  className="input-field py-1.5 text-xs"
                >
                  <option value="BOX">Box</option>
                  <option value="STRIP">Strip</option>
                  <option value="BASE">Base</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-muted-c mb-0.5">Paid Qty</label>
                <input
                  type="number"
                  inputMode="numeric"
                  required
                  min={1}
                  placeholder="Qty"
                  value={line.qtyPaidUnits}
                  onChange={(e) =>
                    setLines((p) => p.map((x, i) => (i === idx ? { ...x, qtyPaidUnits: e.target.value } : x)))
                  }
                  className="input-field py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] text-muted-c mb-0.5">Bonus Qty</label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  placeholder="0"
                  value={line.bonusUnits}
                  onChange={(e) =>
                    setLines((p) => p.map((x, i) => (i === idx ? { ...x, bonusUnits: e.target.value } : x)))
                  }
                  className="input-field py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] text-muted-c mb-0.5">Cost/Unit</label>
                <input
                  type="number"
                  inputMode="decimal"
                  required
                  min={0}
                  step="0.01"
                  placeholder="Cost"
                  value={line.costPerUnit}
                  onChange={(e) =>
                    setLines((p) => p.map((x, i) => (i === idx ? { ...x, costPerUnit: e.target.value } : x)))
                  }
                  className="input-field py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] text-muted-c mb-0.5">Sale/Base</label>
                <input
                  type="number"
                  inputMode="decimal"
                  required
                  min={0.01}
                  step="0.01"
                  placeholder="Sale"
                  value={line.salePriceBase}
                  onChange={(e) =>
                    setLines((p) => p.map((x, i) => (i === idx ? { ...x, salePriceBase: e.target.value } : x)))
                  }
                  className="input-field py-1.5 text-xs"
                />
              </div>
              <div className="flex justify-end">
                {lines.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}
                    className="p-2 text-rose-500 hover:bg-rose-500/10 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={addLine}
            className="surface-2 px-3.5 py-2 rounded-xl font-bold text-primary-c inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Add Another Medicine Line
          </button>
          <button type="submit" className="btn-accent px-5 py-2.5 rounded-xl font-bold">
            Save Purchase &amp; Update Stock
          </button>
        </div>
      </form>

      {/* Suppliers Ledger Cards + Recent Purchases */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="surface rounded-2xl p-4 lg:col-span-5 space-y-2.5">
          <h3 className="text-sm font-bold text-primary-c">Suppliers &amp; Payable Ledger</h3>
          {suppliers.map((s) => (
            <div key={s.id} className="surface-2 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <div className="font-bold text-primary-c truncate">{s.name}</div>
                <div className="text-[11px] text-muted-c">
                  {s.contact_person || '—'} · {s.phone || '—'} · {s.purchase_count} bill(s)
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className={`font-extrabold ${s.balance_payable > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                  {s.balance_payable > 0 ? `Payable: ${fmtRs(s.balance_payable)}` : 'Clear'}
                </div>
                <div className="inline-flex items-center gap-1 mt-1">
                  <button
                    type="button"
                    onClick={() => openSupplierLedger(s.id)}
                    className="surface px-2 py-1 rounded-lg text-[11px] font-bold text-primary-c inline-flex items-center gap-1"
                    title="View Supplier Ledger & Pay"
                  >
                    <Eye className="w-3 h-3" style={{ color: 'var(--accent)' }} /> View
                  </button>
                  {(user.role === 'OWNER' || user.role === 'PURCHASE_STAFF') && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditSup({
                          id: s.id,
                          name: s.name || '',
                          contactPerson: s.contact_person || '',
                          phone: s.phone || '',
                          address: s.address || '',
                        })
                      }
                      className="surface px-2 py-1 rounded-lg text-[11px] font-bold text-primary-c inline-flex items-center gap-1"
                      title="Edit Supplier Details"
                    >
                      <Edit3 className="w-3 h-3" /> Edit
                    </button>
                  )}
                  {user.role === 'OWNER' && (
                    <button
                      type="button"
                      onClick={() => handleDeleteSupplier(s)}
                      className="p-1 rounded-lg bg-rose-500/15 text-rose-600 hover:bg-rose-500/25"
                      title="Safe Delete Supplier (Owner Only)"
                      aria-label={`Delete supplier ${s.name}`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="surface rounded-2xl p-4 lg:col-span-7 overflow-x-auto">
          <h3 className="text-sm font-bold text-primary-c mb-3">Recent Purchase Invoices</h3>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-c text-muted-c text-left">
                <th className="py-2 pr-2">Purchase #</th>
                <th className="py-2 px-2">Supplier</th>
                <th className="py-2 px-2">Items</th>
                <th className="py-2 px-2 text-right">Net Total</th>
                <th className="py-2 px-2">Entered By</th>
                <th className="py-2 pl-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {purchases.map((p) => (
                <tr key={p.id} className="border-b border-c last:border-0">
                  <td className="py-2.5 pr-2 font-mono font-bold text-primary-c">
                    {p.purchase_no}
                    <div className="text-[10px] text-muted-c font-sans">{p.purchase_date}</div>
                  </td>
                  <td className="py-2.5 px-2 font-semibold">{p.supplier_name}</td>
                  <td className="py-2.5 px-2 text-muted-c">
                    {p.item_count} line(s)
                    {p.items?.[0] && <div className="text-[10px]">{p.items[0].medicine_name}</div>}
                  </td>
                  <td className="py-2.5 px-2 text-right font-bold">
                    {fmtRs(p.net_total)}
                    <div className="text-[10px] text-muted-c">{p.payment_status}</div>
                  </td>
                  <td className="py-2.5 px-2 text-muted-c">{p.entered_by_name}</td>
                  <td className="py-2.5 pl-2 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setViewPurchase(p)}
                        className="surface-2 px-2 py-1 rounded-lg font-bold text-primary-c inline-flex items-center gap-1"
                        title="View Purchase Invoice Details"
                        aria-label={`View purchase ${p.purchase_no}`}
                      >
                        <Eye className="w-3 h-3" style={{ color: 'var(--accent)' }} /> View
                      </button>
                      <button
                        type="button"
                        onClick={() => printPurchaseBill(p)}
                        className="surface-2 px-2 py-1 rounded-lg font-bold text-primary-c inline-flex items-center gap-1"
                        title="Edit & Print Purchase Bill"
                      >
                        <Printer className="w-3 h-3" /> Print
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modals: Add Supplier / Add Company / Supplier Ledger */}
      {showAddSup && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleAddSupplier} className="surface rounded-3xl max-w-md w-full p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold text-primary-c">Add New Supplier / Distributor</h3>
            <input required placeholder="Supplier Name *" value={newSup.name} onChange={(e) => setNewSup((p) => ({ ...p, name: e.target.value }))} className="input-field" />
            <input placeholder="Contact Person" value={newSup.contactPerson} onChange={(e) => setNewSup((p) => ({ ...p, contactPerson: e.target.value }))} className="input-field" />
            <input placeholder="Phone" value={newSup.phone} onChange={(e) => setNewSup((p) => ({ ...p, phone: e.target.value }))} className="input-field" />
            <input placeholder="Address" value={newSup.address} onChange={(e) => setNewSup((p) => ({ ...p, address: e.target.value }))} className="input-field" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddSup(false)} className="surface-2 px-4 py-2 rounded-xl font-bold">Cancel</button>
              <button type="submit" className="btn-accent px-4 py-2 rounded-xl font-bold">Save Supplier</button>
            </div>
          </form>
        </div>
      )}

      {showAddComp && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleAddCompany} className="surface rounded-3xl max-w-sm w-full p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold text-primary-c">Add Pharmaceutical Company</h3>
            <input required placeholder="Company Name (e.g. Pfizer Pakistan)" value={newComp.name} onChange={(e) => setNewComp((p) => ({ ...p, name: e.target.value }))} className="input-field" />
            <input placeholder="Short Code (e.g. PFZ)" value={newComp.shortCode} onChange={(e) => setNewComp((p) => ({ ...p, shortCode: e.target.value }))} className="input-field" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddComp(false)} className="surface-2 px-4 py-2 rounded-xl font-bold">Cancel</button>
              <button type="submit" className="btn-accent px-4 py-2 rounded-xl font-bold">Save Company</button>
            </div>
          </form>
        </div>
      )}

      {ledgerData && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="surface rounded-3xl max-w-lg w-full p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-primary-c">{ledgerData.supplier.name} — Ledger</h3>
                <div className="text-amber-600 font-bold">Current Payable: {fmtRs(ledgerData.supplier.balance_payable)}</div>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={printSupplierLedger} className="btn-accent px-2.5 py-1.5 rounded-lg font-bold inline-flex items-center gap-1">
                  <Printer className="w-3.5 h-3.5" /> Edit &amp; Print
                </button>
                <button type="button" onClick={() => setLedgerData(null)} className="font-bold text-muted-c">Close</button>
              </div>
            </div>
            {(user.role === 'OWNER' || user.role === 'PURCHASE_STAFF') && ledgerData.supplier.balance_payable > 0 && (
              <form onSubmit={recordSupplierPayment} className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  step="0.01"
                  value={supPayAmt}
                  onChange={(e) => setSupPayAmt(e.target.value)}
                  placeholder="Enter payment amount (Rs.)"
                  className="input-field"
                />
                <button type="submit" className="btn-accent px-4 py-2 rounded-xl font-bold shrink-0">Pay Supplier</button>
              </form>
            )}
            <div className="max-h-52 overflow-auto space-y-1.5">
              <div className="font-bold text-secondary-c">Recent Payments</div>
              {(ledgerData.payments || []).map((pm: any) => (
                <div key={pm.id} className="surface-2 rounded-lg p-2 flex justify-between">
                  <span>{pm.payment_date} · {pm.reference_note || pm.method} ({pm.entered_by_name})</span>
                  <span className="font-bold text-emerald-600">{fmtRs(pm.amount)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Edit Supplier Modal */}
      {editSup && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleUpdateSupplier} className="surface rounded-3xl max-w-md w-full p-6 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-primary-c">Edit Supplier Details</h3>
              <button type="button" onClick={() => setEditSup(null)} className="p-1.5 rounded-lg surface-2 text-muted-c">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block font-semibold text-secondary-c mb-1">Supplier Name *</label>
              <input
                required
                value={editSup.name}
                onChange={(e) => setEditSup((p) => (p ? { ...p, name: e.target.value } : p))}
                className="input-field"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary-c mb-1">Contact Person</label>
              <input
                value={editSup.contactPerson}
                onChange={(e) => setEditSup((p) => (p ? { ...p, contactPerson: e.target.value } : p))}
                className="input-field"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary-c mb-1">Phone</label>
              <input
                value={editSup.phone}
                onChange={(e) => setEditSup((p) => (p ? { ...p, phone: e.target.value } : p))}
                className="input-field"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary-c mb-1">Address</label>
              <input
                value={editSup.address}
                onChange={(e) => setEditSup((p) => (p ? { ...p, address: e.target.value } : p))}
                className="input-field"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditSup(null)} className="surface-2 px-4 py-2 rounded-xl font-bold">
                Cancel
              </button>
              <button type="submit" className="btn-accent px-4 py-2 rounded-xl font-bold">
                Update Supplier
              </button>
            </div>
          </form>
        </div>
      )}

      {/* View Purchase Invoice Detail Modal (Eye Icon) */}
      {viewPurchase && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4">
          <div className="surface rounded-3xl max-w-2xl w-full max-h-[90dvh] flex flex-col overflow-hidden text-xs">
            <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-c shrink-0">
              <div>
                <h3 className="text-base font-extrabold text-primary-c flex items-center gap-2">
                  <Eye className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                  Purchase Invoice — {viewPurchase.purchase_no}
                </h3>
                <div className="text-[11px] text-muted-c mt-0.5">
                  {viewPurchase.supplier_name} · Date: {viewPurchase.purchase_date} · Entered By: {viewPurchase.entered_by_name}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewPurchase(null)}
                className="p-1.5 rounded-lg surface-2 text-muted-c hover:text-primary-c"
                aria-label="Close purchase preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto px-5 py-4 space-y-3 flex-1">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="surface-2 rounded-xl p-2.5">
                  <div className="text-[10px] text-muted-c">Supplier Invoice #</div>
                  <div className="font-bold text-primary-c mt-0.5">{viewPurchase.supplier_invoice_no || 'N/A'}</div>
                </div>
                <div className="surface-2 rounded-xl p-2.5">
                  <div className="text-[10px] text-muted-c">Status</div>
                  <div className="font-bold text-primary-c mt-0.5">{viewPurchase.payment_status}</div>
                </div>
                <div className="surface-2 rounded-xl p-2.5">
                  <div className="text-[10px] text-muted-c">Paid / Due</div>
                  <div className="font-bold text-emerald-600 mt-0.5">
                    {fmtRs(viewPurchase.paid_amount)} /{' '}
                    <span className={viewPurchase.due_amount > 0 ? 'text-amber-600' : 'text-muted-c'}>
                      {fmtRs(viewPurchase.due_amount)}
                    </span>
                  </div>
                </div>
                <div className="surface-2 rounded-xl p-2.5">
                  <div className="text-[10px] text-muted-c">Net Total</div>
                  <div className="font-extrabold mt-0.5" style={{ color: 'var(--accent)' }}>
                    {fmtRs(viewPurchase.net_total)}
                  </div>
                </div>
              </div>

              {viewPurchase.notes && (
                <div className="surface-2 rounded-xl p-2.5 text-[11px]">
                  <span className="font-bold text-secondary-c">Notes: </span>
                  <span className="text-primary-c">{viewPurchase.notes}</span>
                </div>
              )}

              <div className="surface-2 rounded-xl overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead>
                    <tr className="border-b border-c text-muted-c text-left">
                      <th className="py-2 px-3">Medicine</th>
                      <th className="py-2 px-2">Batch / Expiry</th>
                      <th className="py-2 px-2 text-right">Paid Qty</th>
                      <th className="py-2 px-2 text-right">Bonus</th>
                      <th className="py-2 px-2 text-right">Cost/Unit</th>
                      <th className="py-2 px-3 text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(viewPurchase.items || []).map((it: any, i: number) => (
                      <tr key={it.id || i} className="border-b border-c last:border-0">
                        <td className="py-2 px-3 font-bold text-primary-c">{it.medicine_name}</td>
                        <td className="py-2 px-2 font-mono text-secondary-c">
                          {it.batch_no} ({it.expiry_date})
                        </td>
                        <td className="py-2 px-2 text-right font-semibold">
                          {it.qty_paid_units} {it.unit_type}
                        </td>
                        <td className="py-2 px-2 text-right text-emerald-600 font-semibold">+{it.bonus_units || 0}</td>
                        <td className="py-2 px-2 text-right">{fmtRs(it.cost_per_unit)}</td>
                        <td className="py-2 px-3 text-right font-bold">{fmtRs(it.line_total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-c shrink-0">
              <button
                type="button"
                onClick={() => {
                  const p = viewPurchase;
                  setViewPurchase(null);
                  printPurchaseBill(p);
                }}
                className="btn-accent px-4 py-2 rounded-xl font-bold inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" /> Edit &amp; Print Bill
              </button>
              <button
                type="button"
                onClick={() => setViewPurchase(null)}
                className="surface-2 px-4 py-2 rounded-xl font-bold text-primary-c"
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
