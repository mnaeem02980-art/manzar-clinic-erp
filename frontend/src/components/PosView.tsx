import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  ShoppingCart,
  Trash2,
  PauseCircle,
  PlayCircle,
  Printer,
  FileText,
  CheckCircle2,
  AlertCircle,
  Building2,
  Plus,
  Minus,
  Edit3,
} from 'lucide-react';
import { apiRequest, triggerDownload, fmtRs, type AuthUser } from '../lib/api';
import { usePrintStudio } from '../lib/printContext';

interface CartItem {
  medicineId: number;
  name: string;
  companyName: string;
  sellUnit: 'BASE' | 'STRIP' | 'BOX';
  qtyInput: number;
  baseUnit: string;
  stripUnit: string;
  boxUnit: string;
  unitsPerStrip: number;
  stripsPerBox: number;
  salePriceBase: number;
  maxAvailableBase: number;
}

interface Props {
  user: AuthUser;
  onNavigate: (tab: string) => void;
}

export const PosView: React.FC<Props> = ({ user, onNavigate }) => {
  const [medicines, setMedicines] = useState<any[]>([]);
  const [patients, setPatients] = useState<any[]>([]);
  const [heldBills, setHeldBills] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [saleType, setSaleType] = useState<'RETAIL' | 'INTERNAL_USE'>('RETAIL');
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [customerPhone, setCustomerPhone] = useState('');
  const [discountPct, setDiscountPct] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<string>('CASH');
  const [paidAmount, setPaidAmount] = useState<string>('');
  const [cashTendered, setCashTendered] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<any>(null);
  const { openPrintStudio } = usePrintStudio();

  const searchRef = useRef<HTMLInputElement>(null);
  const shortcutHandlersRef = useRef({ hold: () => {}, complete: () => {} });

  const loadData = async () => {
    try {
      const [medRes, patRes, holdRes] = await Promise.all([
        apiRequest('/api/pharmacy/medicines'),
        apiRequest('/api/core/patients'),
        apiRequest('/api/pharmacy/held-bills'),
      ]);
      setMedicines(medRes.medicines || []);
      setPatients(patRes.patients || []);
      setHeldBills(holdRes.heldBills || []);
    } catch (e: any) {
      setError(e.message);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Keyboard shortcuts registered ONCE (not re-attached on every render!)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === 'F4') {
        e.preventDefault();
        shortcutHandlersRef.current.hold();
      } else if (e.key === 'F9') {
        e.preventDefault();
        shortcutHandlersRef.current.complete();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const filteredMeds = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return medicines;
    return medicines.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.generic_name || '').toLowerCase().includes(q) ||
        (m.company_name || '').toLowerCase().includes(q) ||
        (m.rack_no || '').toLowerCase().includes(q) ||
        (m.barcode || '').toLowerCase().includes(q)
    );
  }, [medicines, search]);

  const getMultiplier = (item: CartItem) =>
    item.sellUnit === 'BOX'
      ? item.unitsPerStrip * item.stripsPerBox
      : item.sellUnit === 'STRIP'
      ? item.unitsPerStrip
      : 1;

  const getUnitPrice = (item: CartItem) =>
    saleType === 'INTERNAL_USE' ? 0 : Math.round(item.salePriceBase * getMultiplier(item) * 100) / 100;

  const addToCart = (med: any, unit: 'BASE' | 'STRIP' | 'BOX') => {
    setError('');
    if (med.total_qty_base <= 0) {
      setError(`${med.name} has 0 non-expired stock available.`);
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.medicineId === med.id && c.sellUnit === unit);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qtyInput: next[idx].qtyInput + 1 };
        return next;
      }
      return [
        ...prev,
        {
          medicineId: med.id,
          name: med.name,
          companyName: med.company_name,
          sellUnit: unit,
          qtyInput: 1,
          baseUnit: med.base_unit,
          stripUnit: med.strip_unit,
          boxUnit: med.box_unit,
          unitsPerStrip: med.units_per_strip,
          stripsPerBox: med.strips_per_box,
          salePriceBase: med.sale_price_base,
          maxAvailableBase: med.total_qty_base,
        },
      ];
    });
  };

  const subtotal =
    saleType === 'INTERNAL_USE'
      ? 0
      : Math.round(cart.reduce((s, c) => s + getUnitPrice(c) * c.qtyInput, 0) * 100) / 100;
  const discountAmount = Math.round(((subtotal * (Number(discountPct) || 0)) / 100) * 100) / 100;
  const netTotal = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100);
  const effectivePaid =
    saleType === 'INTERNAL_USE'
      ? 0
      : paidAmount === ''
      ? netTotal
      : Math.min(netTotal, Math.max(0, Number(paidAmount) || 0));
  const dueAmount = Math.max(0, Math.round((netTotal - effectivePaid) * 100) / 100);

  const handleHoldBill = async () => {
    if (cart.length === 0) return;
    try {
      await apiRequest('/api/pharmacy/held-bills', {
        method: 'POST',
        body: {
          label: customerName || 'Held Customer',
          customerName,
          customerPhone,
          payload: { cart, saleType, discountPct, notes },
        },
      });
      setCart([]);
      setCustomerName('Walk-in Customer');
      setCustomerPhone('');
      setSelectedPatientId('');
      setPaidAmount('');
      setDiscountPct(0);
      loadData();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleResumeBill = async (hb: any) => {
    try {
      const parsed = JSON.parse(hb.payload_json);
      setCart(parsed.cart || []);
      setSaleType(parsed.saleType || 'RETAIL');
      setDiscountPct(parsed.discountPct || 0);
      setNotes(parsed.notes || '');
      setCustomerName(hb.customer_name || 'Walk-in Customer');
      setCustomerPhone(hb.customer_phone || '');
      await apiRequest(`/api/pharmacy/held-bills/${hb.id}`, { method: 'DELETE' });
      loadData();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleCompleteSale = async () => {
    if (cart.length === 0) return;
    setError('');
    setSubmitting(true);
    try {
      const res = await apiRequest('/api/pharmacy/sales', {
        method: 'POST',
        body: {
          saleType,
          patientId: selectedPatientId ? Number(selectedPatientId) : null,
          customerName,
          customerPhone,
          discountPct: Number(discountPct) || 0,
          paymentMethod,
          paidAmount:
            saleType === 'INTERNAL_USE'
              ? 0
              : paymentMethod === 'CREDIT'
              ? 0
              : paidAmount === ''
              ? undefined
              : effectivePaid,
          notes,
          items: cart.map((c) => ({
            medicineId: c.medicineId,
            sellUnit: c.sellUnit,
            qtyInput: c.qtyInput,
          })),
        },
      });
      setReceipt(res);
      setCart([]);
      setDiscountPct(0);
      setPaidAmount('');
      setCashTendered('');
      setNotes('');
      setSelectedPatientId('');
      setCustomerName('Walk-in Customer');
      setCustomerPhone('');
      await loadData();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  shortcutHandlersRef.current = {
    hold: () => {
      if (cart.length > 0) handleHoldBill();
    },
    complete: () => {
      if (cart.length > 0 && !submitting) handleCompleteSale();
    },
  };

  return (
    <div className="flex flex-col gap-2.5 lg:h-full lg:overflow-hidden">
      {/* Compact Top Mode + Shortcuts Bar */}
      <div className="surface shrink-0 rounded-2xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSaleType('RETAIL')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              saleType === 'RETAIL' ? 'btn-accent' : 'surface-2 text-secondary-c'
            }`}
          >
            Retail Pharmacy POS (FEFO Auto)
          </button>
          <button
            type="button"
            onClick={() => setSaleType('INTERNAL_USE')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
              saleType === 'INTERNAL_USE' ? 'bg-amber-600 text-white' : 'surface-2 text-secondary-c'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            Clinic Internal Use (OPD / Delivery)
          </button>
        </div>

        <div className="text-xs text-muted-c flex flex-wrap items-center gap-2">
          <span className="px-2 py-0.5 rounded surface-2 font-mono">F2: Search / Barcode</span>
          <span className="px-2 py-0.5 rounded surface-2 font-mono">Enter: Quick Add</span>
          <span className="px-2 py-0.5 rounded surface-2 font-mono">F4: Hold</span>
          <span className="px-2 py-0.5 rounded surface-2 font-mono">F9: Complete</span>
          <span>·</span>
          <span>Max Disc: {user.maxDiscountPct}%</span>
        </div>
      </div>

      {/* Held Bills Ribbon */}
      {heldBills.length > 0 && (
        <div className="surface shrink-0 rounded-2xl p-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-amber-600 flex items-center gap-1">
            <PauseCircle className="w-4 h-4" /> Held Bills ({heldBills.length}):
          </span>
          {heldBills.map((hb) => (
            <button
              key={hb.id}
              type="button"
              onClick={() => handleResumeBill(hb)}
              className="surface-2 hover:border-current px-3 py-1 rounded-xl text-xs font-semibold flex items-center gap-1.5"
            >
              <PlayCircle className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              {hb.label}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div role="alert" className="shrink-0 p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-600 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:flex-1 lg:min-h-0">
        {/* Left: Medicine Picker (Independent Scroll Pane — Header & Cart Stay Still!) */}
        <div className="lg:col-span-7 flex flex-col gap-3 lg:min-h-0">
          <div className="relative shrink-0">
            <Search className="w-4 h-4 text-muted-c absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={searchRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && search.trim()) {
                  const firstAvail = filteredMeds.find((m) => m.total_qty_base > 0);
                  if (firstAvail) {
                    e.preventDefault();
                    addToCart(firstAvail, firstAvail.units_per_strip > 1 ? 'STRIP' : 'BASE');
                    setSearch('');
                  }
                }
              }}
              placeholder="Scan barcode or search medicine / generic / rack... (Press Enter to Quick-Add)"
              className="input-field pl-10 py-2.5"
              aria-label="Search medicines for POS"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[55vh] lg:max-h-none lg:flex-1 lg:min-h-0 overflow-y-auto overscroll-contain pr-1 content-start">
            {filteredMeds.map((m) => {
              const disabled = m.total_qty_base <= 0;
              return (
                <div
                  key={m.id}
                  className={`surface rounded-2xl p-3.5 flex flex-col justify-between gap-2.5 ${
                    disabled ? 'opacity-65' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-primary-c">{m.name}</div>
                        <div className="text-[11px] text-muted-c">
                          {m.generic_name || m.dosage_form} · {m.company_name}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-extrabold" style={{ color: 'var(--accent)' }}>
                          {fmtRs(m.units_per_strip > 1 ? m.sale_price_strip : m.sale_price_base)}
                        </div>
                        <div className="text-[10px] text-muted-c">
                          /{m.units_per_strip > 1 ? m.strip_unit : m.base_unit}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 mt-2 text-[11px]">
                      {m.total_qty_base > 0 ? (
                        <span className="badge-accent px-2 py-0.5 rounded-full font-semibold">
                          FEFO: {m.fefo_batch_no} · Exp {m.next_expiry}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-red-500/15 text-red-600 font-bold">
                          Out of Stock
                        </span>
                      )}
                      <span className="text-secondary-c font-semibold">
                        Avail: {m.qty_human}
                      </span>
                      {m.expired_qty_base > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-600/15 text-rose-600 font-bold">
                          {m.expired_qty_base} Expired Blocked
                        </span>
                      )}
                      {m.is_controlled && (
                        <span className="px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-600 font-bold">
                          Controlled
                        </span>
                      )}
                      {m.is_fridge_item && (
                        <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-600 font-bold">
                          Fridge
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Multi-unit Quick Add Buttons */}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {m.units_per_strip > 1 ? (
                      <>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => addToCart(m, 'STRIP')}
                          className="btn-accent flex-1 py-1.5 px-2.5 rounded-xl text-xs font-semibold"
                        >
                          + {m.strip_unit} ({fmtRs(m.sale_price_strip)})
                        </button>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => addToCart(m, 'BASE')}
                          className="surface-2 py-1.5 px-2.5 rounded-xl text-xs font-semibold text-primary-c hover:border-current"
                        >
                          + {m.base_unit}
                        </button>
                        {m.strips_per_box > 1 && (
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => addToCart(m, 'BOX')}
                            className="surface-2 py-1.5 px-2.5 rounded-xl text-xs font-semibold text-primary-c hover:border-current"
                          >
                            + {m.box_unit}
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => addToCart(m, 'BASE')}
                        className="btn-accent w-full py-1.5 px-3 rounded-xl text-xs font-semibold"
                      >
                        + Add {m.base_unit} ({fmtRs(m.sale_price_base)})
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Current Bill / Cart (Independent Scroll Pane — Fixed Side-by-Side on Desktop) */}
        <div className="lg:col-span-5 lg:min-h-0 lg:flex lg:flex-col">
          <div className="surface rounded-2xl p-4 space-y-4 lg:max-h-full lg:overflow-y-auto overscroll-contain">
            <div className="flex items-center justify-between border-b border-c pb-3">
              <div className="flex items-center gap-2">
                <ShoppingCart className="w-5 h-5" style={{ color: 'var(--accent)' }} />
                <div>
                  <h3 className="text-sm font-bold text-primary-c">
                    {saleType === 'INTERNAL_USE' ? 'Clinic Internal Stock Issue' : 'Current Pharmacy Bill'}
                  </h3>
                  <div className="text-[11px] text-muted-c">
                    Auto-tagged Staff: {user.fullName}
                  </div>
                </div>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={handleHoldBill}
                  className="surface-2 px-2.5 py-1 rounded-lg text-xs font-semibold text-amber-600 flex items-center gap-1"
                >
                  <PauseCircle className="w-3.5 h-3.5" /> Hold Bill
                </button>
              )}
            </div>

            {/* Customer / Patient Selection */}
            {saleType === 'RETAIL' ? (
              <div className="space-y-2.5">
                <select
                  aria-label="Select Registered Patient"
                  className="input-field text-xs"
                  value={selectedPatientId}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSelectedPatientId(v);
                    const found = patients.find((p) => String(p.id) === v);
                    if (found) {
                      setCustomerName(found.full_name);
                      setCustomerPhone(found.phone);
                    }
                  }}
                >
                  <option value="">— Walk-in OR Select Registered Patient —</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({p.phone || p.patient_code}){p.balance_due > 0 ? ` — Due: Rs.${p.balance_due}` : ''}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Customer Name"
                    className="input-field text-xs"
                    aria-label="Customer Name"
                  />
                  <input
                    type="text"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="Mobile (required for Udhaar)"
                    className="input-field text-xs"
                    aria-label="Customer Mobile"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-secondary-c mb-1">
                  Department / Usage Note (OPD / Delivery Room)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Delivery Room — Normal Delivery Case"
                  className="input-field text-xs"
                />
              </div>
            )}

            {/* Cart Items */}
            <div className="space-y-2 max-h-60 overflow-y-auto overscroll-contain pr-0.5">
              {cart.length === 0 ? (
                <div className="surface-2 rounded-xl py-8 text-center text-xs text-muted-c">
                  Select medicines from the left to build bill. Server auto-picks earliest expiry (FEFO).
                </div>
              ) : (
                cart.map((item, idx) => {
                  const unitPrice = getUnitPrice(item);
                  const lineTotal = Math.round(unitPrice * item.qtyInput * 100) / 100;
                  const baseUsed = item.qtyInput * getMultiplier(item);
                  return (
                    <div key={`${item.medicineId}-${item.sellUnit}`} className="surface-2 rounded-xl p-2.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-primary-c">{item.name}</div>
                          <div className="text-[10px] text-muted-c">
                            {baseUsed} {item.baseUnit} total · Avail: {item.maxAvailableBase}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCart((p) => p.filter((_, i) => i !== idx))}
                          className="text-rose-500 hover:text-rose-700 p-1"
                          aria-label={`Remove ${item.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <select
                          className="input-field py-1 px-2 text-xs w-28"
                          value={item.sellUnit}
                          onChange={(e) => {
                            const nextUnit = e.target.value as 'BASE' | 'STRIP' | 'BOX';
                            setCart((prev) =>
                              prev.map((c, i) => (i === idx ? { ...c, sellUnit: nextUnit } : c))
                            );
                          }}
                        >
                          <option value="BASE">{item.baseUnit}</option>
                          {item.unitsPerStrip > 1 && <option value="STRIP">{item.stripUnit}</option>}
                          {item.stripsPerBox > 1 && <option value="BOX">{item.boxUnit}</option>}
                        </select>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setCart((prev) =>
                                prev.map((c, i) =>
                                  i === idx ? { ...c, qtyInput: Math.max(1, c.qtyInput - 1) } : c
                                )
                              )
                            }
                            className="surface p-1 rounded-lg"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            value={item.qtyInput === 0 ? '' : item.qtyInput}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const v = raw === '' ? 0 : Math.max(0, Number(raw) || 0);
                              setCart((prev) => prev.map((c, i) => (i === idx ? { ...c, qtyInput: v } : c)));
                            }}
                            onBlur={() => {
                              setCart((prev) => prev.map((c, i) => (i === idx ? { ...c, qtyInput: Math.max(1, c.qtyInput || 1) } : c)));
                            }}
                            placeholder="1"
                            className="input-field py-1 px-1.5 text-center text-xs w-14"
                            aria-label={`Quantity for ${item.name}`}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setCart((prev) =>
                                prev.map((c, i) => (i === idx ? { ...c, qtyInput: c.qtyInput + 1 } : c))
                              )
                            }
                            className="surface p-1 rounded-lg"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>

                        <div className="text-xs font-extrabold text-primary-c min-w-[70px] text-right">
                          {fmtRs(lineTotal)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Totals & Payment */}
            {saleType === 'RETAIL' && (
              <div className="border-t border-c pt-3 space-y-2.5 text-xs">
                <div className="flex justify-between text-secondary-c">
                  <span>Subtotal</span>
                  <span className="font-semibold">{fmtRs(subtotal)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-secondary-c">Discount % (Max {user.maxDiscountPct}%)</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={100}
                    step="0.5"
                    placeholder="0"
                    value={discountPct === 0 ? '' : discountPct}
                    onChange={(e) => setDiscountPct(e.target.value === '' ? 0 : Number(e.target.value) || 0)}
                    className="input-field py-1 w-24 text-right text-xs"
                    aria-label="Discount Percentage"
                  />
                </div>
                <div className="flex justify-between text-base font-extrabold text-primary-c pt-1 border-t border-c">
                  <span>Net Payable</span>
                  <span style={{ color: 'var(--accent)' }}>{fmtRs(netTotal)}</span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <label className="block text-[11px] text-muted-c mb-1">Payment Method</label>
                    <select
                      className="input-field text-xs py-1.5"
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                    >
                      <option value="CASH">Cash</option>
                      <option value="EASYPAISA">EasyPaisa</option>
                      <option value="JAZZCASH">JazzCash</option>
                      <option value="BANK">Bank Transfer</option>
                      <option value="CREDIT">Full Udhaar (Credit)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-muted-c mb-1">Paid Now (Blank = Full)</label>
                    <input
                      type="number"
                      min={0}
                      max={netTotal}
                      value={paymentMethod === 'CREDIT' ? '0' : paidAmount}
                      onChange={(e) => setPaidAmount(e.target.value)}
                      placeholder={String(netTotal)}
                      className="input-field text-xs py-1.5"
                      aria-label="Paid Amount"
                    />
                  </div>
                </div>

                {dueAmount > 0 && (
                  <div className="p-2 rounded-xl bg-amber-500/10 text-amber-700 font-semibold flex justify-between">
                    <span>Udhaar Balance (Khata):</span>
                    <span>{fmtRs(dueAmount)}</span>
                  </div>
                )}

                {/* Busy-Counter Express Cash Tender & Return Change Calculator */}
                {paymentMethod === 'CASH' && netTotal > 0 && dueAmount === 0 && (
                  <div className="surface-2 rounded-xl p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-secondary-c">Cash Received (Change Calc):</span>
                      <input
                        type="number"
                        min={0}
                        value={cashTendered}
                        onChange={(e) => setCashTendered(e.target.value)}
                        placeholder={String(netTotal)}
                        className="input-field py-1 w-24 text-right text-xs"
                        aria-label="Cash Received"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {[netTotal, 500, 1000, 5000].map((amt, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => setCashTendered(String(amt))}
                          className="surface px-2 py-0.5 rounded-lg text-[10px] font-bold text-primary-c hover:border-current"
                        >
                          {i === 0 ? 'Exact' : `Rs.${amt}`}
                        </button>
                      ))}
                      {cashTendered !== '' && Number(cashTendered) >= netTotal && (
                        <span className="ml-auto text-xs font-extrabold text-emerald-600">
                          Change: {fmtRs(Math.round((Number(cashTendered) - netTotal) * 100) / 100)}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={cart.length === 0 || submitting}
              onClick={handleCompleteSale}
              className="btn-accent w-full py-3 rounded-xl font-bold text-sm shadow-md"
            >
              {submitting
                ? 'Processing FEFO Sale...'
                : saleType === 'INTERNAL_USE'
                ? 'Issue Stock for Clinic Internal Use (F9)'
                : `Complete Sale & Generate Invoice — ${fmtRs(netTotal)} (F9)`}
            </button>
          </div>
        </div>
      </div>

      {/* Receipt / Dual Print Modal (Thermal 80mm + A4 Invoice!) */}
      {receipt && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="surface rounded-3xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-600">
                <CheckCircle2 className="w-6 h-6" />
                <div>
                  <h3 className="text-base font-extrabold text-primary-c">
                    Sale Completed — {receipt.invoiceNo}
                  </h3>
                  <div className="text-xs text-muted-c">
                    Auto-added to Today&apos;s Sold Medicines · Staff: {receipt.staffName}
                  </div>
                </div>
              </div>
            </div>

            <div className="surface-2 rounded-2xl p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-muted-c">Customer:</span>
                <span className="font-semibold text-primary-c">
                  {receipt.customerName} {receipt.customerPhone ? `(${receipt.customerPhone})` : ''}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-c">Net Total / Paid / Due:</span>
                <span className="font-bold text-primary-c">
                  {fmtRs(receipt.netTotal)} / {fmtRs(receipt.paidAmount)} / {fmtRs(receipt.dueAmount)}
                </span>
              </div>
              <div className="pt-2 border-t border-c">
                <div className="font-bold text-secondary-c mb-1">FEFO Batches Deducted:</div>
                {receipt.items.map((it: any, idx: number) => (
                  <div key={idx} className="flex justify-between py-0.5">
                    <span>
                      {it.medicineName} <span className="font-mono text-[11px] text-muted-c">[{it.batchNo} · Exp {it.expiryDate}]</span>
                    </span>
                    <span className="font-semibold">
                      {it.qtyInput} {it.sellUnit} ({fmtRs(it.lineTotal)})
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() =>
                  openPrintStudio({
                    title: `PHARMACY INVOICE — ${receipt.invoiceNo}`,
                    subtitle: `Status: ${receipt.paymentStatus} (${receipt.paymentMethod})`,
                    defaultFormat: 'thermal',
                    filename: receipt.invoiceNo,
                    meta: [
                      { label: 'Invoice #', value: receipt.invoiceNo },
                      { label: 'Date & Time', value: String(receipt.createdAt || '').replace('T', ' ').slice(0, 19) },
                      { label: 'Customer', value: receipt.customerName },
                      { label: 'Mobile', value: receipt.customerPhone || 'N/A' },
                      { label: 'Served By', value: receipt.staffName },
                    ],
                    headers: ['Medicine', 'Batch / Exp', 'Qty', 'Rate', 'Total'],
                    rows: (receipt.items || []).map((it: any) => [
                      it.medicineName,
                      `${it.batchNo} (${it.expiryDate})`,
                      `${it.qtyInput} ${it.sellUnit}`,
                      fmtRs(it.unitSalePrice),
                      fmtRs(it.lineTotal),
                    ]),
                    summaryLines: [
                      { label: 'Subtotal', value: fmtRs(receipt.subtotal) },
                      ...(receipt.discountAmount > 0
                        ? [{ label: `Discount (${receipt.discountPct}%)`, value: `-${fmtRs(receipt.discountAmount)}` }]
                        : []),
                      { label: 'NET TOTAL', value: fmtRs(receipt.netTotal), bold: true },
                      { label: `Paid (${receipt.paymentMethod})`, value: fmtRs(receipt.paidAmount) },
                      ...(receipt.dueAmount > 0
                        ? [{ label: 'UDHAAR BALANCE DUE', value: fmtRs(receipt.dueAmount), bold: true }]
                        : []),
                    ],
                  })
                }
                className="btn-accent w-full py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Edit3 className="w-4 h-4" /> Edit &amp; Print Invoice (80mm / A5 / A4)
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => triggerDownload(`/api/pharmacy/sales/${receipt.id}/pdf?format=thermal`)}
                  className="surface-2 py-2 px-3 rounded-xl text-xs font-bold text-primary-c flex items-center justify-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" /> Quick 80mm PDF
                </button>
                <button
                  type="button"
                  onClick={() => triggerDownload(`/api/pharmacy/sales/${receipt.id}/pdf?format=a4`)}
                  className="surface-2 py-2 px-3 rounded-xl text-xs font-bold text-primary-c flex items-center justify-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5" /> Quick A4 PDF
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  setReceipt(null);
                  onNavigate('today-sold');
                }}
                className="text-xs font-bold hover:underline"
                style={{ color: 'var(--accent)' }}
              >
                View in Today&apos;s Sold Medicines →
              </button>
              <button
                type="button"
                onClick={() => setReceipt(null)}
                className="surface-2 px-4 py-2 rounded-xl text-xs font-bold text-primary-c"
              >
                New Sale
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
