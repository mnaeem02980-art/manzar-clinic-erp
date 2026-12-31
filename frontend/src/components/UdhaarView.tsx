import React, { useEffect, useState } from 'react';
import {
  Wallet,
  Search,
  Plus,
  Printer,
  FileSpreadsheet,
  History,
  CheckCircle2,
  Eye,
  Edit3,
  Trash2,
  ChevronDown,
  ChevronUp,
  X,
  CreditCard,
  Phone,
  Calendar,
} from 'lucide-react';
import { apiRequest, fmtRs, type AuthUser } from '../lib/api';
import { usePrintStudio } from '../lib/printContext';
import { DEPT_META } from '../lib/clinicMeta';

interface Props {
  user: AuthUser;
  onOpenPatientHistory: (patientId: number) => void;
}

function todayYmd(): string {
  const d = new Date(Date.now() + 5 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export const UdhaarView: React.FC<Props> = ({ user, onOpenPatientHistory }) => {
  const [data, setData] = useState<any>(null);
  const [search, setSearch] = useState('');
  const [onlyDue, setOnlyDue] = useState(true);
  const [visibleLimit, setVisibleLimit] = useState(50);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [editPerson, setEditPerson] = useState<any>(null);
  const [editPersonForm, setEditPersonForm] = useState({ fullName: '', phone: '', cnic: '', notes: '' });
  const [collectTarget, setCollectTarget] = useState<any>(null);
  const [collectAmt, setCollectAmt] = useState('');
  const [collectDate, setCollectDate] = useState(todayYmd());
  const [collectMethod, setCollectMethod] = useState('CASH');
  const [collectNote, setCollectNote] = useState('');
  const [showAddUdhaar, setShowAddUdhaar] = useState(false);
  const [newUdhaar, setNewUdhaar] = useState({
    patientName: '',
    patientPhone: '',
    patientCnic: '',
    visitDate: todayYmd(),
    title: '',
    charges: '',
    paidAmount: '0',
    notes: '',
  });
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const { openPrintStudio } = usePrintStudio();

  const load = async (q = search, dueFlag = onlyDue) => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ onlyDue: dueFlag ? '1' : '0', ...(q.trim() ? { q: q.trim() } : {}) });
      const res = await apiRequest(`/api/clinic/udhaar?${qs.toString()}`);
      setData(res);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setVisibleLimit(50);
    load();
  }, [onlyDue]);

  const handleCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectTarget) return;
    setError('');
    try {
      const res = await apiRequest(`/api/core/patients/${collectTarget.id}/collect-due`, {
        method: 'POST',
        body: {
          amount: Number(collectAmt),
          method: collectMethod,
          paymentDate: collectDate,
          referenceNote: collectNote || `Udhaar installment received on ${collectDate}`,
        },
      });
      setNotice(`Received ${fmtRs(Number(collectAmt))} from ${collectTarget.full_name}. Remaining Udhaar: ${fmtRs(res.newBalance)}`);
      setCollectTarget(null);
      setCollectAmt('');
      setCollectNote('');
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSaveEditPerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPerson) return;
    setError('');
    try {
      await apiRequest(`/api/core/patients/${editPerson.id}`, {
        method: 'PATCH',
        body: editPersonForm,
      });
      setNotice(`Updated account details for ${editPersonForm.fullName}.`);
      setEditPerson(null);
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDeleteCreditEntry = async (entry: any) => {
    if (!window.confirm(`Safe-delete credit entry "${entry.title}" (${fmtRs(entry.due_amount)})?`)) return;
    setError('');
    try {
      await apiRequest(`/api/clinic/records/${entry.id}`, { method: 'DELETE' });
      setNotice(`Credit entry ${entry.record_no} soft-deleted & balance adjusted.`);
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateManualUdhaar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiRequest('/api/clinic/records', {
        method: 'POST',
        body: {
          department: 'GENERAL_UDHAAR',
          visitDate: newUdhaar.visitDate,
          patientName: newUdhaar.patientName,
          patientPhone: newUdhaar.patientPhone,
          patientCnic: newUdhaar.patientCnic,
          title: newUdhaar.title || 'Clinic / General Udhaar Entry',
          charges: Number(newUdhaar.charges) || 0,
          paidAmount: Number(newUdhaar.paidAmount) || 0,
          paymentMethod: Number(newUdhaar.paidAmount) > 0 ? 'CASH' : 'CREDIT',
          notes: newUdhaar.notes,
        },
      });
      setNotice(`Udhaar entry ${res.record_no} recorded (Remaining Due: ${fmtRs(res.due_amount)}).`);
      setShowAddUdhaar(false);
      setNewUdhaar({ patientName: '', patientPhone: '', patientCnic: '', visitDate: todayYmd(), title: '', charges: '', paidAmount: '0', notes: '' });
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const printAllUdhaar = () => {
    const list = data?.debtors || [];
    openPrintStudio({
      title: `CLINIC & PHARMACY CREDIT / UDHAAR RECEIVABLE LIST — ${todayYmd()}`,
      subtitle: `Total People: ${data?.summary?.debtorCount || 0} · Grand Total Outstanding: ${fmtRs(data?.summary?.totalOutstanding)}`,
      defaultFormat: 'a4-landscape',
      filename: `clinic-udhaar-list-${todayYmd()}`,
      meta: [
        { label: 'Report Date', value: todayYmd() },
        { label: 'Total Outstanding Udhaar', value: fmtRs(data?.summary?.totalOutstanding) },
        { label: 'People With Balance', value: String(data?.summary?.debtorCount || 0) },
        { label: 'Recovered This Month', value: fmtRs(data?.summary?.monthRecovered) },
      ],
      headers: ['Code', 'Person Name', 'Mobile', 'CNIC', 'Departments / Bills', 'Total Billed', 'Paid So Far', 'Remaining Udhaar'],
      rows: list.map((d: any) => [
        d.patient_code,
        d.full_name,
        d.phone || '—',
        d.cnic || '—',
        (d.entries || []).map((e: any) => `${e.department} (${e.visit_date})`).slice(0, 3).join(', ') || 'Balance',
        fmtRs(d.totalCreditBilled),
        fmtRs(d.totalPaidSoFar),
        fmtRs(d.balance_due),
      ]),
      summaryLines: [
        { label: 'GRAND TOTAL OUTSTANDING UDHAAR', value: fmtRs(data?.summary?.totalOutstanding), bold: true },
        { label: 'Today Udhaar Collected', value: fmtRs(data?.summary?.todayRecovered) },
        { label: 'This Month Udhaar Collected', value: fmtRs(data?.summary?.monthRecovered) },
      ],
    });
  };

  const printPersonStatement = (d: any) => {
    openPrintStudio({
      title: `INDIVIDUAL UDHAAR STATEMENT — ${d.full_name.toUpperCase()}`,
      subtitle: `Patient Code: ${d.patient_code} · Current Remaining Balance: ${fmtRs(d.balance_due)}`,
      defaultFormat: 'a4',
      filename: `udhaar-statement-${d.patient_code}`,
      meta: [
        { label: 'Name', value: d.full_name },
        { label: 'Mobile', value: d.phone || '—' },
        ...(d.cnic ? [{ label: 'CNIC', value: d.cnic }] : []),
        { label: 'Statement Date', value: todayYmd() },
      ],
      headers: ['Date', 'Type / Department', 'Bill / Payment Details', 'Total Bill', 'Paid / Recovered', 'Remaining'],
      rows: [
        ...(d.entries || []).map((e: any) => [
          e.visit_date,
          e.department,
          `${e.record_no} — ${e.title}`,
          fmtRs(e.net_charges),
          fmtRs(e.paid_amount),
          fmtRs(e.due_amount),
        ]),
        ...(d.recoveryHistory || []).map((r: any) => [
          r.payment_date,
          'RECOVERY',
          `${r.method} — ${r.reference_note || 'Installment received'} (By ${r.staff_name})`,
          '-',
          fmtRs(r.amount),
          '-',
        ]),
      ],
      summaryLines: [
        { label: 'CURRENT OUTSTANDING UDHAAR BALANCE', value: fmtRs(d.balance_due), bold: true },
      ],
    });
  };

  const exportExcel = async () => {
    const { exportRowsToExcel } = await import('../lib/browserExports');
    exportRowsToExcel(
      'Credit Udhaar',
      `manzar-udhaar-khata-${todayYmd()}.xlsx`,
      ['Code', 'Name', 'Mobile', 'CNIC', 'Total Billed', 'Paid So Far', 'Remaining Udhaar'],
      (data?.debtors || []).map((d: any) => [
        d.patient_code,
        d.full_name,
        d.phone || '',
        d.cnic || '',
        d.totalCreditBilled,
        d.totalPaidSoFar,
        d.balance_due,
      ])
    );
  };

  const summary = data?.summary || { totalOutstanding: 0, debtorCount: 0, todayRecovered: 0, monthRecovered: 0 };
  const debtors = data?.debtors || [];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-primary-c flex items-center gap-2">
            <Wallet className="w-5 h-5 text-amber-600" />
            Credit / Udhaar Khata (All Departments Combined)
          </h2>
          <p className="text-xs text-secondary-c mt-0.5">
            Pharmacy, OPD, Lab, Ultrasound, Operation, SVD aur General Udhaar ka mukammal hisaab — kis ke zimme kitni raqam baaqi hai aur har baad ki vasooli ki tareekh!
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={printAllUdhaar}
            className="px-3 py-2 rounded-xl border border-c text-xs font-bold text-primary-c hover:bg-black/5 flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            Edit &amp; Print Udhaar List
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
            onClick={() => setShowAddUdhaar(true)}
            className="btn-accent px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Add Manual Udhaar
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="surface rounded-2xl p-4 border-l-4 border-l-red-500">
          <div className="text-[11px] font-semibold text-muted-c">Total Outstanding Udhaar</div>
          <div className="text-2xl font-extrabold text-red-600 mt-0.5">{fmtRs(summary.totalOutstanding)}</div>
          <div className="text-[11px] text-secondary-c mt-0.5">All Clinic + Pharmacy Combined</div>
        </div>
        <div className="surface rounded-2xl p-4">
          <div className="text-[11px] font-semibold text-muted-c">Total Udhaar Accounts</div>
          <div className="text-2xl font-extrabold text-primary-c mt-0.5">{summary.debtorCount} People</div>
          <div className="text-[11px] text-secondary-c mt-0.5">Active remaining balances</div>
        </div>
        <div className="surface rounded-2xl p-4">
          <div className="text-[11px] font-semibold text-muted-c">Today&apos;s Udhaar Recovery</div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-0.5">{fmtRs(summary.todayRecovered)}</div>
          <div className="text-[11px] text-secondary-c mt-0.5">Collected today ({todayYmd()})</div>
        </div>
        <div className="surface rounded-2xl p-4">
          <div className="text-[11px] font-semibold text-muted-c">This Month Recovered</div>
          <div className="text-2xl font-extrabold text-teal-600 mt-0.5">{fmtRs(summary.monthRecovered)}</div>
          <div className="text-[11px] text-secondary-c mt-0.5">Total installments collected</div>
        </div>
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

      {/* Search & Toggle */}
      <div className="surface rounded-2xl p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-muted-c absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              load(e.target.value, onlyDue);
            }}
            placeholder="Search person name, mobile number, ya CNIC..."
            className="input-c w-full pl-9 pr-3 py-2 rounded-xl text-xs"
          />
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setOnlyDue(true)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold ${onlyDue ? 'bg-red-600 text-white' : 'surface-muted text-secondary-c'}`}
          >
            Pending Udhaar Only
          </button>
          <button
            type="button"
            onClick={() => setOnlyDue(false)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold ${!onlyDue ? 'btn-accent' : 'surface-muted text-secondary-c'}`}
          >
            All Patients / Accounts
          </button>
        </div>
      </div>

      {/* Per-Person Complete Udhaar Cards */}
      {loading ? (
        <div className="surface rounded-2xl p-8 text-center text-xs text-muted-c">Loading Credit / Udhaar ledger...</div>
      ) : debtors.length === 0 ? (
        <div className="surface rounded-2xl p-8 text-center text-xs text-muted-c">
          Koi baqaya Udhaar account nahi mila!
        </div>
      ) : (
        <div className="space-y-3">
          {debtors.slice(0, visibleLimit).map((d: any) => {
            const isExp = expandedId === d.id;
            return (
              <div key={d.id} className="surface rounded-2xl overflow-hidden">
                <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-lg accent-soft">{d.patient_code}</span>
                      <span className="text-base font-extrabold text-primary-c">{d.full_name}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-secondary-c mt-1">
                      <span className="flex items-center gap-1 font-mono">
                        <Phone className="w-3.5 h-3.5" />
                        {d.phone || 'No Phone'}
                      </span>
                      {d.cnic && (
                        <span className="flex items-center gap-1 font-mono">
                          <CreditCard className="w-3.5 h-3.5" />
                          CNIC: {d.cnic}
                        </span>
                      )}
                      <span>Open Bills: <strong>{(d.entries || []).length}</strong></span>
                      <span>Recoveries: <strong>{(d.recoveryHistory || []).length}</strong></span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="text-right">
                      <div className="text-[10px] uppercase font-bold text-muted-c">Remaining Udhaar</div>
                      <div className={`text-xl font-extrabold ${Number(d.balance_due) > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                        {fmtRs(d.balance_due)}
                      </div>
                    </div>

                    {Number(d.balance_due) > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCollectTarget(d);
                          setCollectAmt(String(d.balance_due));
                          setCollectDate(todayYmd());
                        }}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Collect Payment
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setExpandedId(isExp ? null : d.id)}
                      className="px-2.5 py-2 rounded-xl bg-sky-500/15 text-sky-700 hover:bg-sky-500/25 text-xs font-bold flex items-center gap-1"
                      title="View Complete Credit & Recovery Breakdown"
                      aria-label={`View Udhaar ${d.full_name}`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      {isExp ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEditPerson(d);
                        setEditPersonForm({
                          fullName: d.full_name || '',
                          phone: d.phone || '',
                          cnic: d.cnic || '',
                          notes: d.notes || '',
                        });
                      }}
                      className="px-2.5 py-2 rounded-xl border border-c text-xs font-semibold hover:bg-black/5"
                      title="Edit Person Info (Name / Phone / CNIC)"
                      aria-label={`Edit ${d.full_name}`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => printPersonStatement(d)}
                      className="px-2.5 py-2 rounded-xl border border-c text-xs font-semibold hover:bg-black/5"
                      title="Print Individual Udhaar Statement"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenPatientHistory(d.id)}
                      className="px-2.5 py-2 rounded-xl border border-c text-xs font-bold accent-text hover:bg-black/5 flex items-center gap-1"
                    >
                      <History className="w-3.5 h-3.5" />
                      History
                    </button>
                  </div>
                </div>

                {isExp && (
                  <div className="border-t border-c p-4 surface-muted grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                    {/* Credit Bills */}
                    <div className="space-y-2">
                      <div className="font-extrabold text-primary-c">Credit / Unpaid Bills Breakdown</div>
                      {(d.entries || []).length === 0 ? (
                        <div className="text-muted-c">All itemized bills settled.</div>
                      ) : (
                        <div className="space-y-1.5">
                          {d.entries.map((e: any, idx: number) => (
                            <div key={idx} className="surface rounded-xl p-2.5 border border-c flex items-center justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${DEPT_META[e.department]?.bg || 'bg-amber-500/15 text-amber-700'}`}>
                                    {e.department}
                                  </span>
                                  <span className="font-mono text-[11px] text-muted-c">{e.visit_date}</span>
                                </div>
                                <div className="font-bold text-primary-c mt-0.5">{e.title}</div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <div className="text-right">
                                  <div className="text-[11px] text-secondary-c">Bill {fmtRs(e.net_charges)} · Paid {fmtRs(e.paid_amount)}</div>
                                  <div className="font-extrabold text-red-600">Due {fmtRs(e.due_amount)}</div>
                                </div>
                                {user.role === 'OWNER' && e.department !== 'PHARMACY' && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCreditEntry(e)}
                                    className="p-1.5 rounded-lg border border-red-300 text-red-600 hover:bg-red-500/10"
                                    title="Safe Delete Entry (Owner)"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Later Installment / Recovery Payments History */}
                    <div className="space-y-2">
                      <div className="font-extrabold text-emerald-700">Later Received Payments (Vasooli History)</div>
                      {(d.recoveryHistory || []).length === 0 ? (
                        <div className="text-muted-c">Abhi tak koi baad ki installment vasool nahi hui.</div>
                      ) : (
                        <div className="space-y-1.5">
                          {d.recoveryHistory.map((r: any) => (
                            <div key={r.id} className="surface rounded-xl p-2.5 border border-c flex items-center justify-between gap-2">
                              <div>
                                <div className="font-bold text-primary-c flex items-center gap-1.5">
                                  <Calendar className="w-3 h-3 text-muted-c" />
                                  {r.payment_date} · {r.method}
                                </div>
                                <div className="text-[11px] text-secondary-c">
                                  {r.reference_note || 'Installment received'} · By {r.staff_name}
                                </div>
                              </div>
                              <div className="font-extrabold text-emerald-600 shrink-0">+ {fmtRs(r.amount)}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {debtors.length > visibleLimit && (
            <div className="surface rounded-2xl px-4 py-3 flex items-center justify-between text-xs">
              <span className="text-secondary-c font-semibold">
                Showing <strong>{Math.min(visibleLimit, debtors.length)}</strong> of <strong>{debtors.length.toLocaleString()}</strong> accounts
              </span>
              <button type="button" onClick={() => setVisibleLimit((n) => n + 50)} className="btn-accent px-3.5 py-1.5 rounded-xl font-bold">
                Load Next 50
              </button>
            </div>
          )}
        </div>
      )}

      {/* Edit Udhaar Account Holder Modal */}
      {editPerson && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-3">
          <form onSubmit={handleSaveEditPerson} className="surface rounded-2xl w-full max-w-md p-5 space-y-3 shadow-2xl text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-primary-c">Edit Account — {editPerson.full_name}</h3>
              <button type="button" onClick={() => setEditPerson(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2">
              <div>
                <label className="font-semibold text-secondary-c">Full Name *</label>
                <input required value={editPersonForm.fullName} onChange={(e) => setEditPersonForm({ ...editPersonForm, fullName: e.target.value })} className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
              <div>
                <label className="font-semibold text-secondary-c">Mobile Number</label>
                <input value={editPersonForm.phone} onChange={(e) => setEditPersonForm({ ...editPersonForm, phone: e.target.value })} className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
              <div>
                <label className="font-semibold text-secondary-c">CNIC</label>
                <input value={editPersonForm.cnic} onChange={(e) => setEditPersonForm({ ...editPersonForm, cnic: e.target.value })} className="input-c w-full px-3 py-2 rounded-xl mt-1 font-mono" />
              </div>
              <div>
                <label className="font-semibold text-secondary-c">Notes</label>
                <input value={editPersonForm.notes} onChange={(e) => setEditPersonForm({ ...editPersonForm, notes: e.target.value })} className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditPerson(null)} className="px-4 py-2 rounded-xl border border-c font-semibold">Cancel</button>
              <button type="submit" className="btn-accent px-5 py-2 rounded-xl font-bold">Save Changes</button>
            </div>
          </form>
        </div>
      )}

      {/* Collect Payment Modal */}
      {collectTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-3">
          <form onSubmit={handleCollect} className="surface rounded-2xl w-full max-w-md p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-primary-c">Collect Udhaar — {collectTarget.full_name}</h3>
              <button type="button" onClick={() => setCollectTarget(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="surface-muted rounded-xl p-3 text-xs flex justify-between">
              <span>Current Remaining Udhaar:</span>
              <strong className="text-red-600 text-sm">{fmtRs(collectTarget.balance_due)}</strong>
            </div>
            <div className="space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-secondary-c">Amount Received (Rs.) *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={collectTarget.balance_due}
                    step="0.01"
                    value={collectAmt}
                    onChange={(e) => setCollectAmt(e.target.value)}
                    className="input-c w-full px-3 py-2 rounded-xl mt-1 font-extrabold"
                  />
                </div>
                <div>
                  <label className="font-semibold text-secondary-c">Payment Date *</label>
                  <input
                    type="date"
                    required
                    value={collectDate}
                    onChange={(e) => setCollectDate(e.target.value)}
                    className="input-c w-full px-3 py-2 rounded-xl mt-1"
                  />
                </div>
              </div>
              <div>
                <label className="font-semibold text-secondary-c">Payment Method</label>
                <select value={collectMethod} onChange={(e) => setCollectMethod(e.target.value)} className="input-c w-full px-3 py-2 rounded-xl mt-1">
                  <option value="CASH">Cash</option>
                  <option value="EASYPAISA">EasyPaisa</option>
                  <option value="JAZZCASH">JazzCash</option>
                  <option value="BANK">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-secondary-c">Payment Detail / Note</label>
                <input
                  value={collectNote}
                  onChange={(e) => setCollectNote(e.target.value)}
                  placeholder="e.g. Received 2nd installment via cash"
                  className="input-c w-full px-3 py-2 rounded-xl mt-1"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCollectTarget(null)} className="px-4 py-2 rounded-xl border border-c text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" className="btn-accent px-5 py-2 rounded-xl text-xs font-bold">
                Save Collection (Auto FIFO)
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Manual Udhaar Entry Modal */}
      {showAddUdhaar && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-3">
          <form onSubmit={handleCreateManualUdhaar} className="surface rounded-2xl w-full max-w-lg p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-primary-c">Add New Credit / Udhaar Record</h3>
              <button type="button" onClick={() => setShowAddUdhaar(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="font-semibold text-secondary-c">Person Name *</label>
                <input required value={newUdhaar.patientName} onChange={(e) => setNewUdhaar({ ...newUdhaar, patientName: e.target.value })} className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
              <div>
                <label className="font-semibold text-secondary-c">Mobile Number *</label>
                <input required value={newUdhaar.patientPhone} onChange={(e) => setNewUdhaar({ ...newUdhaar, patientPhone: e.target.value })} placeholder="03XX-XXXXXXX" className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
              <div>
                <label className="font-semibold text-secondary-c">CNIC (Optional)</label>
                <input value={newUdhaar.patientCnic} onChange={(e) => setNewUdhaar({ ...newUdhaar, patientCnic: e.target.value })} placeholder="33201-XXXXXXX-X" className="input-c w-full px-3 py-2 rounded-xl mt-1 font-mono" />
              </div>
              <div>
                <label className="font-semibold text-secondary-c">Udhaar Date *</label>
                <input type="date" required value={newUdhaar.visitDate} onChange={(e) => setNewUdhaar({ ...newUdhaar, visitDate: e.target.value })} className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold text-secondary-c">Reason / Bill Description *</label>
                <input required value={newUdhaar.title} onChange={(e) => setNewUdhaar({ ...newUdhaar, title: e.target.value })} placeholder="e.g. Old Clinic Balance / Ward & Medicine Credit" className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
              <div>
                <label className="font-semibold text-secondary-c">Total Bill / Due Amount (Rs.) *</label>
                <input type="number" required min={1} value={newUdhaar.charges} onChange={(e) => setNewUdhaar({ ...newUdhaar, charges: e.target.value })} className="input-c w-full px-3 py-2 rounded-xl mt-1 font-bold" />
              </div>
              <div>
                <label className="font-semibold text-secondary-c">Cash Received Upfront (Rs.)</label>
                <input type="number" min={0} value={newUdhaar.paidAmount} onChange={(e) => setNewUdhaar({ ...newUdhaar, paidAmount: e.target.value })} className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
            </div>
            <div className="surface-muted rounded-xl p-2.5 text-xs flex justify-between">
              <span>Remaining Udhaar To Add:</span>
              <strong className="text-red-600">{fmtRs(Math.max(0, (Number(newUdhaar.charges) || 0) - (Number(newUdhaar.paidAmount) || 0)))}</strong>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddUdhaar(false)} className="px-4 py-2 rounded-xl border border-c text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" className="btn-accent px-5 py-2 rounded-xl text-xs font-bold">
                Save Udhaar Record
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
