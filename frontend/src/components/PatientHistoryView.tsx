import React, { useEffect, useState } from 'react';
import {
  Search,
  UserPlus,
  Clock,
  Stethoscope,
  FlaskConical,
  ScanLine,
  Scissors,
  Baby,
  Wind,
  Pill,
  Wallet,
  Printer,
  Edit3,
  Trash2,
  Eye,
  X,
  AlertCircle,
  Shield,
  Calendar,
  Phone,
  CreditCard,
  CheckCircle2,
  History,
} from 'lucide-react';
import { apiRequest, fmtRs, canUserViewCnic, type AuthUser } from '../lib/api';
import { usePrintStudio } from '../lib/printContext';
import { DEPT_META } from '../lib/clinicMeta';

export { DEPT_META };

interface Props {
  user: AuthUser;
  initialPatientId?: number | null;
  initialSearch?: string;
  onQuickNavigate?: (tab: string) => void;
  compactModal?: boolean;
  onCloseModal?: () => void;
}

export const PatientHistoryView: React.FC<Props> = ({
  user,
  initialPatientId = null,
  initialSearch = '',
  compactModal = false,
  onCloseModal,
}) => {
  const [patients, setPatients] = useState<any[]>([]);
  const [search, setSearch] = useState(initialSearch);
  const [selectedId, setSelectedId] = useState<number | null>(initialPatientId);
  const [history, setHistory] = useState<any>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingHist, setLoadingHist] = useState(false);
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [activeSubTab, setActiveSubTab] = useState<'timeline' | 'payments'>('timeline');
  const [openVisit, setOpenVisit] = useState<any>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [editingProfile, setEditingProfile] = useState<any>(null);
  const [collectModal, setCollectModal] = useState(false);
  const [collectAmt, setCollectAmt] = useState('');
  const [collectMethod, setCollectMethod] = useState('CASH');
  const [collectNote, setCollectNote] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    cnic: '',
    guardianName: '',
    age: '',
    gender: 'Female',
    bloodGroup: '',
    allergies: '',
    address: '',
    notes: '',
  });
  const { openPrintStudio } = usePrintStudio();
  const showFullCnic = canUserViewCnic(user);

  const loadPatients = async (q = search) => {
    setLoadingList(true);
    try {
      const res = await apiRequest(`/api/core/patients?q=${encodeURIComponent(q)}`);
      const list = res.patients || [];
      setPatients(list);
      if (!selectedId && !initialPatientId && list.length > 0) {
        setSelectedId(list[0].id);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoadingList(false);
    }
  };

  const loadHistory = async (pid: number) => {
    setLoadingHist(true);
    setError('');
    try {
      const res = await apiRequest(`/api/core/patients/${pid}/history`);
      setHistory(res);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoadingHist(false);
    }
  };

  useEffect(() => {
    if (!compactModal) loadPatients(initialSearch);
  }, []);

  useEffect(() => {
    if (initialPatientId) setSelectedId(initialPatientId);
  }, [initialPatientId]);

  useEffect(() => {
    if (selectedId) loadHistory(selectedId);
  }, [selectedId]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadPatients(search);
  };

  const handleSavePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      if (editingProfile) {
        await apiRequest(`/api/core/patients/${editingProfile.id}`, {
          method: 'PATCH',
          body: form,
        });
        setNotice(`Patient profile updated for ${form.fullName}.`);
        setEditingProfile(null);
        setShowNewModal(false);
        await loadPatients(search);
        if (selectedId) await loadHistory(selectedId);
      } else {
        const res = await apiRequest('/api/core/patients', {
          method: 'POST',
          body: form,
        });
        setNotice(`Patient ${res.full_name} (${res.patient_code}) registered.`);
        setShowNewModal(false);
        setForm({ fullName: '', phone: '', cnic: '', guardianName: '', age: '', gender: 'Female', bloodGroup: '', allergies: '', address: '', notes: '' });
        await loadPatients('');
        setSelectedId(res.id);
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleArchivePatient = async () => {
    if (!history?.patient) return;
    if (!window.confirm(`Safe-archive patient profile "${history.patient.full_name}"? Past audit records stay preserved.`)) return;
    setError('');
    try {
      await apiRequest(`/api/core/patients/${history.patient.id}`, { method: 'DELETE' });
      setNotice(`Archived patient profile "${history.patient.full_name}".`);
      setSelectedId(null);
      setHistory(null);
      await loadPatients(search);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleCollectUdhaar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!history?.patient) return;
    setError('');
    try {
      await apiRequest(`/api/core/patients/${history.patient.id}/collect-due`, {
        method: 'POST',
        body: { amount: Number(collectAmt), method: collectMethod, referenceNote: collectNote || 'Udhaar payment received' },
      });
      setNotice(`Received ${fmtRs(Number(collectAmt))} from ${history.patient.full_name}.`);
      setCollectModal(false);
      setCollectAmt('');
      setCollectNote('');
      await loadHistory(history.patient.id);
      if (!compactModal) await loadPatients(search);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const printSingleVisit = (item: any) => {
    if (!history?.patient) return;
    const p = history.patient;
    const d = item.details || {};
    const rows: string[][] = [];

    if (item.department === 'OPD') {
      if (d.complaint) rows.push(['Chief Complaint', d.complaint, '', '']);
      if (d.diagnosis) rows.push(['Diagnosis', d.diagnosis, '', '']);
      if (d.vitals && (d.vitals.bp || d.vitals.temp || d.vitals.pulse || d.vitals.weight)) {
        rows.push([
          'Vitals',
          [d.vitals.bp && `BP: ${d.vitals.bp}`, d.vitals.temp && `Temp: ${d.vitals.temp}`, d.vitals.pulse && `Pulse: ${d.vitals.pulse}`, d.vitals.weight && `Wt: ${d.vitals.weight}`]
            .filter(Boolean)
            .join(' · '),
          '',
          '',
        ]);
      }
      for (const rx of d.prescriptions || []) {
        rows.push([`Rx: ${rx.medicine}`, `Dose: ${rx.dose || '-'}`, `Duration: ${rx.duration || '-'}`, rx.notes || '']);
      }
      if (d.advice) rows.push(['Doctor Advice', d.advice, d.followUpDate ? `Follow-up: ${d.followUpDate}` : '', '']);
    } else if (item.department === 'LAB') {
      for (const t of d.tests || []) {
        rows.push([t.name, t.result || 'Pending', t.normalRange || '-', fmtRs(t.charge)]);
      }
    } else if (item.department === 'ULTRASOUND') {
      rows.push(['Ultrasound Type', d.scanType || item.title, '', fmtRs(item.charges)]);
      if (d.findings) rows.push(['Scan Findings', d.findings, '', '']);
      if (d.impression) rows.push(['Impression', d.impression, '', '']);
    } else if (item.department === 'OPERATION') {
      rows.push(['Operation / Surgery', d.operationName || item.title, d.otRoom || '', fmtRs(item.charges)]);
      if (d.surgeonName) rows.push(['Surgeon / Anesthesia', d.surgeonName, d.anesthetist || d.anesthesiaType || '', '']);
      if (d.preOpNotes) rows.push(['Pre-Op Notes', d.preOpNotes, '', '']);
      if (d.postOpNotes) rows.push(['Post-Op Notes', d.postOpNotes, '', '']);
    } else if (item.department === 'SVD') {
      rows.push(['Delivery Type', d.deliveryType || 'Normal Delivery (SVD)', d.deliveryTime || '', fmtRs(item.charges)]);
      rows.push(['Baby Details', `${d.babyGender || '-'} · ${d.babyWeightKg || '-'}`, `APGAR: ${d.apgarScore || '-'}`, d.wardRoom || '']);
      if (d.deliveryNotes) rows.push(['Delivery Notes', d.deliveryNotes, '', '']);
    } else if (item.department === 'NEBULIZATION') {
      rows.push(['Solution Used', d.solutionUsed || item.title, `${d.sessionsCount || 1} Session(s)`, fmtRs(item.charges)]);
      if (d.notes) rows.push(['Clinical Notes', d.notes, '', '']);
    } else if (item.department === 'PHARMACY') {
      for (const it of d.items || []) {
        rows.push([it.medicine_name, `${it.qty_sold_units} ${it.unit_sold}`, it.batch_no || '-', fmtRs(it.line_total)]);
      }
    }

    openPrintStudio({
      title: `${DEPT_META[item.department]?.label?.toUpperCase() || item.department} RECORD — ${item.recordNo}`,
      subtitle: `Visit Date: ${item.date} · Doctor / Desk: ${item.doctorName || 'Dr. Manzar'}`,
      defaultFormat: item.department === 'OPD' || item.department === 'LAB' || item.department === 'ULTRASOUND' ? 'a4' : 'a5',
      filename: `${item.recordNo}-${p.full_name.replace(/\s+/g, '-')}`,
      meta: [
        { label: 'Patient Name', value: `${p.full_name} (${p.patient_code})` },
        { label: 'Mobile', value: p.phone || '—' },
        { label: 'Age / Gender', value: `${p.age || '-'} / ${p.gender || '-'}` },
        ...(p.cnic ? [{ label: 'CNIC', value: p.cnic }] : []),
        { label: 'Visit Date', value: item.date },
        { label: 'Recorded By', value: item.staffName || 'Clinic Staff' },
      ],
      headers:
        item.department === 'LAB'
          ? ['Test Name', 'Result', 'Normal Range', 'Charges']
          : item.department === 'PHARMACY'
          ? ['Medicine', 'Qty', 'Batch', 'Amount']
          : ['Clinical Section / Medicine', 'Details / Dose', 'Duration / Ref', 'Charges / Note'],
      rows: rows.length > 0 ? rows : [[item.title, item.notes || 'Recorded', item.paymentStatus, fmtRs(item.charges)]],
      summaryLines: [
        { label: 'Total Charges', value: fmtRs(item.charges), bold: true },
        { label: 'Amount Paid', value: fmtRs(item.paidAmount) },
        { label: 'Remaining Due', value: fmtRs(item.dueAmount), bold: item.dueAmount > 0 },
      ],
    });
  };

  const printFullPatientHistory = () => {
    if (!history?.patient) return;
    const p = history.patient;
    openPrintStudio({
      title: `COMPLETE PATIENT MEDICAL HISTORY — ${p.full_name.toUpperCase()}`,
      subtitle: `Unified Timeline across OPD, Lab, Ultrasound, Operation, SVD, Nebulization & Pharmacy`,
      defaultFormat: 'a4',
      filename: `patient-history-${p.patient_code}`,
      meta: [
        { label: 'Patient', value: `${p.full_name} (${p.patient_code})` },
        { label: 'Mobile', value: p.phone || '—' },
        ...(p.guardian_name ? [{ label: 'Guardian', value: p.guardian_name }] : []),
        ...(p.cnic ? [{ label: 'CNIC', value: p.cnic }] : []),
        { label: 'Age / Gender / Blood', value: `${p.age || '-'} / ${p.gender || '-'} / ${p.blood_group || '-'}` },
        { label: 'Allergies', value: p.allergies || 'None' },
      ],
      headers: ['Date', 'Department', 'Complaint / Tests / Medicines / Procedure', 'Billed', 'Paid', 'Due'],
      rows: (history.timeline || []).map((t: any) => [
        t.date,
        DEPT_META[t.department]?.short || t.department,
        `${t.title}${t.details?.diagnosis ? ` | Dx: ${t.details.diagnosis}` : ''}${
          t.details?.prescriptions?.length
            ? ` | Rx: ${t.details.prescriptions.map((r: any) => `${r.medicine} (${r.dose})`).join(', ')}`
            : ''
        }`,
        fmtRs(t.charges),
        fmtRs(t.paidAmount),
        fmtRs(t.dueAmount),
      ]),
      summaryLines: [
        { label: 'Total Visits Recorded', value: String(history.summary.totalVisits), bold: true },
        { label: 'Total Billed', value: fmtRs(history.summary.totalBilled) },
        { label: 'Total Paid', value: fmtRs(history.summary.totalPaid) },
        { label: 'Current Outstanding Udhaar', value: fmtRs(history.summary.balanceDue), bold: true },
      ],
    });
  };

  const filteredTimeline = (history?.timeline || []).filter(
    (item: any) => deptFilter === 'ALL' || item.department === deptFilter
  );

  return (
    <div className="space-y-4">
      {!compactModal && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold text-primary-c flex items-center gap-2">
              <History className="w-5 h-5 accent-text" />
              Patient History &amp; Complete Unified Medical Record
            </h2>
            <p className="text-xs text-secondary-c mt-0.5">
              Mobile number, naam, ya CNIC search karein — OPD, Lab, Ultrasound, Operation, SVD, Nebulization aur Pharmacy ka poora timeline foran samne aayega.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingProfile(null);
              setForm({ fullName: '', phone: '', cnic: '', guardianName: '', age: '', gender: 'Female', bloodGroup: '', allergies: '', address: '', notes: '' });
              setShowNewModal(true);
            }}
            className="btn-accent px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <UserPlus className="w-4 h-4" />
            Register New Patient
          </button>
        </div>
      )}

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

      <div className={compactModal ? 'space-y-4' : 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start'}>
        {/* Left Directory Column */}
        {!compactModal && (
          <div className="lg:col-span-4 surface rounded-2xl p-3.5 space-y-3">
            <form onSubmit={handleSearchSubmit} className="relative">
              <Search className="w-4 h-4 text-muted-c absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  loadPatients(e.target.value);
                }}
                placeholder="Search mobile, name, CNIC, PT-1001..."
                aria-label="Search Patient History"
                className="input-c w-full pl-9 pr-3 py-2 rounded-xl text-xs"
              />
            </form>

            <div className="text-[11px] font-semibold text-muted-c flex items-center justify-between px-1">
              <span>{patients.length} Patient Profile(s)</span>
              <span className="flex items-center gap-1">
                <Shield className="w-3 h-3" />
                {showFullCnic ? 'CNIC Authorized' : 'CNIC Masked'}
              </span>
            </div>

            <div className="space-y-1.5 max-h-[62vh] overflow-y-auto pr-1">
              {loadingList && patients.length === 0 ? (
                <div className="text-center py-8 text-xs text-muted-c">Loading patients...</div>
              ) : patients.length === 0 ? (
                <div className="text-center py-8 text-xs text-muted-c">No matching patients found.</div>
              ) : (
                patients.map((p) => {
                  const active = selectedId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedId(p.id)}
                      className={`w-full text-left p-3 rounded-xl border transition-all ${
                        active
                          ? 'accent-soft border-teal-500/40 shadow-sm'
                          : 'border-c hover:bg-black/5'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-primary-c truncate">{p.full_name}</div>
                          <div className="text-[11px] text-secondary-c flex items-center gap-2 mt-0.5 flex-wrap">
                            <span className="font-mono">{p.phone || 'No Phone'}</span>
                            <span>·</span>
                            <span>{p.patient_code}</span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-700">
                            {p.visit_count || 0} Visit(s)
                          </span>
                          {Number(p.balance_due || 0) > 0 && (
                            <div className="text-[10px] font-bold text-red-600 mt-0.5">
                              Due {fmtRs(p.balance_due)}
                            </div>
                          )}
                        </div>
                      </div>
                      {p.last_visit_date && (
                        <div className="text-[10px] text-muted-c mt-1">Last visit: {p.last_visit_date}</div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Right Complete Patient Profile & Chronological Timeline */}
        <div className={compactModal ? 'space-y-4' : 'lg:col-span-8 space-y-4'}>
          {loadingHist ? (
            <div className="surface rounded-2xl p-10 text-center text-sm text-secondary-c">
              Loading complete patient history timeline...
            </div>
          ) : !history?.patient ? (
            <div className="surface rounded-2xl p-10 text-center text-sm text-secondary-c">
              Select a patient on the left (or search by mobile/name) to view their complete medical timeline across all departments.
            </div>
          ) : (
            <>
              {/* Patient Header Card */}
              <div className="surface rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-lg accent-soft">
                        {history.patient.patient_code}
                      </span>
                      <h3 className="text-lg sm:text-xl font-extrabold text-primary-c">
                        {history.patient.full_name}
                      </h3>
                      {history.patient.blood_group && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700">
                          Blood: {history.patient.blood_group}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-secondary-c mt-1.5">
                      <span className="flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5" />
                        {history.patient.phone || 'No Phone'}
                      </span>
                      <span>
                        Age/Sex: <strong>{history.patient.age || '-'} / {history.patient.gender || '-'}</strong>
                      </span>
                      {history.patient.guardian_name && <span>Guardian: <strong>{history.patient.guardian_name}</strong></span>}
                      {history.patient.cnic && (
                        <span className="flex items-center gap-1">
                          <CreditCard className="w-3.5 h-3.5" />
                          CNIC: <strong className="font-mono">{history.patient.cnic}</strong>
                        </span>
                      )}
                    </div>
                    {history.patient.address && (
                      <div className="text-[11px] text-muted-c mt-1">Address: {history.patient.address}</div>
                    )}
                    {history.patient.allergies && history.patient.allergies !== 'None' && (
                      <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg bg-red-500/10 text-red-600 border border-red-500/20">
                        <AlertCircle className="w-3.5 h-3.5" />
                        Allergy Alert: {history.patient.allergies}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {Number(history.summary.balanceDue) > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCollectAmt(String(history.summary.balanceDue));
                          setCollectModal(true);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        Collect Udhaar
                      </button>
                    )}
                    {!compactModal && (
                      <button
                        type="button"
                        onClick={() => {
                          const p = history.patient;
                          setEditingProfile(p);
                          setForm({
                            fullName: p.full_name || '',
                            phone: p.phone || '',
                            cnic: p.cnic || '',
                            guardianName: p.guardian_name || '',
                            age: p.age ?? '',
                            gender: p.gender || 'Unspecified',
                            bloodGroup: p.blood_group || '',
                            allergies: p.allergies || '',
                            address: p.address || '',
                            notes: p.notes || '',
                          });
                          setShowNewModal(true);
                        }}
                        className="px-3 py-1.5 rounded-xl border border-c text-xs font-semibold text-primary-c hover:bg-black/5 flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit Info
                      </button>
                    )}
                    {!compactModal && user.role === 'OWNER' && (
                      <button
                        type="button"
                        onClick={handleArchivePatient}
                        className="px-3 py-1.5 rounded-xl border border-red-300 text-red-600 text-xs font-semibold hover:bg-red-500/10 flex items-center gap-1"
                        title="Safe Archive Patient Profile (Owner)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={printFullPatientHistory}
                      className="btn-accent px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print Full History
                    </button>
                    {compactModal && onCloseModal && (
                      <button
                        type="button"
                        onClick={onCloseModal}
                        className="px-2.5 py-1.5 rounded-xl border border-c text-xs font-semibold"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Patient KPI Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="surface-muted rounded-xl p-3">
                    <div className="text-[11px] text-muted-c">Total Clinic Visits</div>
                    <div className="text-xl font-extrabold text-primary-c">{history.summary.totalVisits}</div>
                  </div>
                  <div className="surface-muted rounded-xl p-3">
                    <div className="text-[11px] text-muted-c">Total Charges</div>
                    <div className="text-lg font-extrabold text-primary-c">{fmtRs(history.summary.totalBilled)}</div>
                  </div>
                  <div className="surface-muted rounded-xl p-3">
                    <div className="text-[11px] text-muted-c">Total Paid</div>
                    <div className="text-lg font-extrabold text-emerald-600">{fmtRs(history.summary.totalPaid)}</div>
                  </div>
                  <div className="surface-muted rounded-xl p-3">
                    <div className="text-[11px] text-muted-c">Pending Udhaar / Due</div>
                    <div className={`text-lg font-extrabold ${history.summary.balanceDue > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                      {fmtRs(history.summary.balanceDue)}
                    </div>
                  </div>
                </div>

                {/* Sub-tabs & Department Filter Chips */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-c">
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('timeline')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                        activeSubTab === 'timeline' ? 'btn-accent' : 'border border-c text-secondary-c'
                      }`}
                    >
                      Visit Timeline ({history.timeline?.length || 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('payments')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                        activeSubTab === 'payments' ? 'btn-accent' : 'border border-c text-secondary-c'
                      }`}
                    >
                      Payment &amp; Udhaar Ledger ({history.payments?.length || 0})
                    </button>
                  </div>

                  {activeSubTab === 'timeline' && (
                    <div className="flex flex-wrap gap-1">
                      {['ALL', 'OPD', 'LAB', 'ULTRASOUND', 'OPERATION', 'SVD', 'NEBULIZATION', 'PHARMACY'].map((code) => {
                        const cnt = code === 'ALL' ? history.summary.totalVisits : history.summary.departmentCounts?.[code] || 0;
                        if (code !== 'ALL' && cnt === 0) return null;
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => setDeptFilter(code)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors ${
                              deptFilter === code
                                ? 'bg-slate-800 text-white'
                                : 'surface-muted text-secondary-c hover:text-primary-c'
                            }`}
                          >
                            {code === 'ALL' ? 'All' : DEPT_META[code]?.short || code} ({cnt})
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Chronological Visit Timeline */}
              {activeSubTab === 'timeline' ? (
                <div className="space-y-3">
                  {filteredTimeline.length === 0 ? (
                    <div className="surface rounded-2xl p-8 text-center text-xs text-muted-c">
                      No visits recorded yet for this filter.
                    </div>
                  ) : (
                    filteredTimeline.map((item: any) => {
                      const meta = DEPT_META[item.department] || DEPT_META.OPD;
                      const Icon = meta.icon;
                      const d = item.details || {};
                      return (
                        <div key={item.uid} className="surface rounded-2xl p-4 border-l-4 border-l-teal-500 space-y-2.5">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5">
                              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${meta.bg}`}>
                                <Icon className="w-4 h-4" />
                              </div>
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="inline-flex items-center gap-1 text-xs font-extrabold text-primary-c">
                                    <Calendar className="w-3.5 h-3.5 text-muted-c" />
                                    {item.date}
                                  </span>
                                  <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${meta.bg}`}>
                                    {meta.label}
                                  </span>
                                  <span className="text-[11px] font-mono text-muted-c">{item.recordNo}</span>
                                </div>
                                <div className="font-bold text-sm text-primary-c mt-0.5">{item.title}</div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <div className="text-right">
                                <div className="text-xs font-extrabold text-primary-c">{fmtRs(item.charges)}</div>
                                <div className="text-[10px] font-semibold">
                                  <span className="text-emerald-600">Paid {fmtRs(item.paidAmount)}</span>
                                  {item.dueAmount > 0 && (
                                    <span className="text-red-600 ml-1.5">· Due {fmtRs(item.dueAmount)}</span>
                                  )}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setOpenVisit(item)}
                                className="px-2.5 py-1.5 rounded-lg border border-c text-[11px] font-bold text-primary-c hover:bg-black/5 flex items-center gap-1"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Open
                              </button>
                              <button
                                type="button"
                                onClick={() => printSingleVisit(item)}
                                className="px-2.5 py-1.5 rounded-lg border border-c text-[11px] font-semibold text-secondary-c hover:text-primary-c"
                                title="Edit & Print Slip"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Rich Department-Specific Inline Highlights */}
                          {item.department === 'OPD' && (
                            <div className="surface-muted rounded-xl p-3 text-xs space-y-1.5">
                              {d.complaint && (
                                <div>
                                  <span className="font-bold text-secondary-c">Complaint:</span> {d.complaint}
                                </div>
                              )}
                              {d.diagnosis && (
                                <div>
                                  <span className="font-bold text-secondary-c">Diagnosis:</span>{' '}
                                  <span className="font-semibold text-primary-c">{d.diagnosis}</span>
                                </div>
                              )}
                              {Array.isArray(d.prescriptions) && d.prescriptions.length > 0 && (
                                <div className="pt-1">
                                  <div className="font-bold text-[11px] text-teal-700 mb-1">Prescribed Medicines (Rx):</div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                    {d.prescriptions.map((rx: any, idx: number) => (
                                      <div key={idx} className="bg-white/70 dark:bg-black/20 rounded-lg px-2.5 py-1.5 border border-c flex items-center justify-between gap-2">
                                        <span className="font-bold text-primary-c">{rx.medicine}</span>
                                        <span className="text-[11px] text-secondary-c shrink-0">
                                          {rx.dose} · {rx.duration}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {item.department === 'LAB' && Array.isArray(d.tests) && d.tests.length > 0 && (
                            <div className="surface-muted rounded-xl p-3 text-xs space-y-1">
                              <div className="font-bold text-[11px] text-violet-700">Lab Tests &amp; Results:</div>
                              {d.tests.map((t: any, idx: number) => (
                                <div key={idx} className="flex flex-wrap items-center justify-between gap-2 py-0.5 border-b border-c/50 last:border-0">
                                  <span className="font-semibold text-primary-c">{t.name}</span>
                                  <span className={`font-bold ${t.status === 'Abnormal' ? 'text-red-600' : 'text-emerald-700'}`}>
                                    Result: {t.result || 'Pending'}
                                  </span>
                                  <span className="text-[11px] text-muted-c">{fmtRs(t.charge)}</span>
                                </div>
                              ))}
                            </div>
                          )}

                          {item.department === 'ULTRASOUND' && (d.findings || d.impression) && (
                            <div className="surface-muted rounded-xl p-3 text-xs space-y-1">
                              {d.findings && <div><strong>Findings:</strong> {d.findings}</div>}
                              {d.impression && <div className="text-sky-700 font-semibold"><strong>Impression:</strong> {d.impression}</div>}
                            </div>
                          )}

                          {item.department === 'OPERATION' && (
                            <div className="surface-muted rounded-xl p-3 text-xs flex flex-wrap gap-x-4 gap-y-1">
                              {d.surgeonName && <span><strong>Surgeon:</strong> {d.surgeonName}</span>}
                              {d.anesthesiaType && <span><strong>Anesthesia:</strong> {d.anesthesiaType}</span>}
                              {d.postOpNotes && <div className="w-full"><strong>Post-Op:</strong> {d.postOpNotes}</div>}
                            </div>
                          )}

                          {item.department === 'SVD' && (
                            <div className="surface-muted rounded-xl p-3 text-xs flex flex-wrap gap-x-4 gap-y-1">
                              <span><strong>Type:</strong> {d.deliveryType || 'SVD'}</span>
                              {d.babyGender && <span><strong>Baby:</strong> {d.babyGender} ({d.babyWeightKg || '-'})</span>}
                              {d.deliveryTime && <span><strong>Time:</strong> {d.deliveryTime}</span>}
                              {d.deliveryNotes && <div className="w-full"><strong>Notes:</strong> {d.deliveryNotes}</div>}
                            </div>
                          )}

                          {item.department === 'NEBULIZATION' && (
                            <div className="surface-muted rounded-xl p-3 text-xs">
                              <strong>Solution:</strong> {d.solutionUsed || item.title} · <strong>Sessions:</strong> {d.sessionsCount || 1}
                              {d.notes ? ` · ${d.notes}` : ''}
                            </div>
                          )}

                          {item.department === 'PHARMACY' && Array.isArray(d.items) && d.items.length > 0 && (
                            <div className="surface-muted rounded-xl p-3 text-xs flex flex-wrap gap-1.5">
                              {d.items.map((it: any, idx: number) => (
                                <span key={idx} className="px-2 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-700 font-semibold">
                                  {it.medicine_name} × {it.qty_sold_units} {it.unit_sold}
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="flex items-center justify-between text-[11px] text-muted-c pt-0.5">
                            <span>Doctor / Desk: {item.doctorName || 'Dr. Manzar'}</span>
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              Recorded by {item.staffName || 'Staff'}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              ) : (
                /* Payment & Udhaar Recovery Ledger */
                <div className="surface rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="surface-muted text-secondary-c text-left">
                        <tr>
                          <th className="px-3.5 py-2.5">Date</th>
                          <th className="px-3.5 py-2.5">Department</th>
                          <th className="px-3.5 py-2.5">Details</th>
                          <th className="px-3.5 py-2.5">Method</th>
                          <th className="px-3.5 py-2.5">Received By</th>
                          <th className="px-3.5 py-2.5 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-c">
                        {(history.payments || []).length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-4 py-6 text-center text-muted-c">
                              No payments recorded yet.
                            </td>
                          </tr>
                        ) : (
                          history.payments.map((pm: any) => (
                            <tr key={pm.id}>
                              <td className="px-3.5 py-2.5 font-mono">{pm.payment_date}</td>
                              <td className="px-3.5 py-2.5 font-bold">{pm.department || 'PHARMACY'}</td>
                              <td className="px-3.5 py-2.5">{pm.reference_note || 'Payment'}</td>
                              <td className="px-3.5 py-2.5">{pm.method}</td>
                              <td className="px-3.5 py-2.5 text-secondary-c">{pm.staff_name || '-'}</td>
                              <td className="px-3.5 py-2.5 text-right font-extrabold text-emerald-600">
                                {fmtRs(pm.amount)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Previous Visit Full Detail Viewer Modal */}
      {openVisit && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-3">
          <div className="surface rounded-2xl w-full max-w-2xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-c flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold accent-text uppercase">
                  {DEPT_META[openVisit.department]?.label || openVisit.department} · {openVisit.recordNo}
                </div>
                <h3 className="text-base font-extrabold text-primary-c">{openVisit.title}</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => printSingleVisit(openVisit)}
                  className="btn-accent px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Edit &amp; Print
                </button>
                <button
                  type="button"
                  onClick={() => setOpenVisit(null)}
                  className="p-1.5 rounded-lg border border-c hover:bg-black/5"
                  aria-label="Close visit details"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="surface-muted rounded-xl p-2.5">
                  <div className="text-muted-c">Visit Date</div>
                  <div className="font-bold text-primary-c">{openVisit.date}</div>
                </div>
                <div className="surface-muted rounded-xl p-2.5">
                  <div className="text-muted-c">Total Fee</div>
                  <div className="font-bold text-primary-c">{fmtRs(openVisit.charges)}</div>
                </div>
                <div className="surface-muted rounded-xl p-2.5">
                  <div className="text-muted-c">Paid</div>
                  <div className="font-bold text-emerald-600">{fmtRs(openVisit.paidAmount)}</div>
                </div>
                <div className="surface-muted rounded-xl p-2.5">
                  <div className="text-muted-c">Remaining Due</div>
                  <div className={`font-bold ${openVisit.dueAmount > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                    {fmtRs(openVisit.dueAmount)}
                  </div>
                </div>
              </div>

              {openVisit.department === 'OPD' && (
                <div className="space-y-2.5">
                  {openVisit.details?.vitals && (
                    <div className="surface-muted rounded-xl p-3">
                      <div className="font-bold mb-1">Vitals</div>
                      <div className="flex flex-wrap gap-3">
                        <span>BP: <strong>{openVisit.details.vitals.bp || '-'}</strong></span>
                        <span>Temp: <strong>{openVisit.details.vitals.temp || '-'}</strong></span>
                        <span>Pulse: <strong>{openVisit.details.vitals.pulse || '-'}</strong></span>
                        <span>Weight: <strong>{openVisit.details.vitals.weight || '-'}</strong></span>
                      </div>
                    </div>
                  )}
                  <div className="surface-muted rounded-xl p-3 space-y-1">
                    <div><strong>Complaint:</strong> {openVisit.details?.complaint || '—'}</div>
                    <div><strong>Diagnosis:</strong> {openVisit.details?.diagnosis || '—'}</div>
                    <div><strong>Advice:</strong> {openVisit.details?.advice || '—'}</div>
                  </div>
                  {(openVisit.details?.prescriptions || []).length > 0 && (
                    <div className="border border-c rounded-xl overflow-hidden">
                      <table className="w-full text-xs">
                        <thead className="surface-muted text-left">
                          <tr>
                            <th className="px-3 py-2">Medicine Name</th>
                            <th className="px-3 py-2">Dose</th>
                            <th className="px-3 py-2">Duration</th>
                            <th className="px-3 py-2">Instructions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-c">
                          {openVisit.details.prescriptions.map((rx: any, i: number) => (
                            <tr key={i}>
                              <td className="px-3 py-2 font-bold">{rx.medicine}</td>
                              <td className="px-3 py-2">{rx.dose}</td>
                              <td className="px-3 py-2">{rx.duration}</td>
                              <td className="px-3 py-2 text-secondary-c">{rx.notes || '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {openVisit.department === 'LAB' && (openVisit.details?.tests || []).length > 0 && (
                <div className="border border-c rounded-xl overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="surface-muted text-left">
                      <tr>
                        <th className="px-3 py-2">Test Name</th>
                        <th className="px-3 py-2">Result</th>
                        <th className="px-3 py-2">Normal Range</th>
                        <th className="px-3 py-2 text-right">Fee</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-c">
                      {openVisit.details.tests.map((t: any, i: number) => (
                        <tr key={i}>
                          <td className="px-3 py-2 font-bold">{t.name}</td>
                          <td className={`px-3 py-2 font-bold ${t.status === 'Abnormal' ? 'text-red-600' : 'text-emerald-700'}`}>
                            {t.result || 'Pending'}
                          </td>
                          <td className="px-3 py-2 text-secondary-c">{t.normalRange || '-'}</td>
                          <td className="px-3 py-2 text-right">{fmtRs(t.charge)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {openVisit.department !== 'OPD' && openVisit.department !== 'LAB' && openVisit.department !== 'PHARMACY' && (
                <div className="surface-muted rounded-xl p-3 space-y-1.5">
                  {Object.entries(openVisit.details || {}).map(([k, v]) =>
                    v ? (
                      <div key={k}>
                        <strong className="capitalize">{k.replace(/([A-Z])/g, ' $1')}:</strong>{' '}
                        {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                      </div>
                    ) : null
                  )}
                </div>
              )}

              {openVisit.department === 'PHARMACY' && (openVisit.details?.items || []).length > 0 && (
                <div className="border border-c rounded-xl overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="surface-muted text-left">
                      <tr>
                        <th className="px-3 py-2">Medicine</th>
                        <th className="px-3 py-2">Qty Sold</th>
                        <th className="px-3 py-2">Batch</th>
                        <th className="px-3 py-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-c">
                      {openVisit.details.items.map((it: any, i: number) => (
                        <tr key={i}>
                          <td className="px-3 py-2 font-bold">{it.medicine_name}</td>
                          <td className="px-3 py-2">{it.qty_sold_units} {it.unit_sold}</td>
                          <td className="px-3 py-2 font-mono">{it.batch_no || '-'}</td>
                          <td className="px-3 py-2 text-right font-bold">{fmtRs(it.line_total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {openVisit.notes && (
                <div className="surface-muted rounded-xl p-3">
                  <strong>Notes:</strong> {openVisit.notes}
                </div>
              )}
              <div className="text-[11px] text-muted-c flex justify-between">
                <span>Doctor / Desk: {openVisit.doctorName}</span>
                <span>Recorded By: {openVisit.staffName} · {openVisit.createdAt?.slice(0, 19).replace('T', ' ')}</span>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-c flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setOpenVisit(null)}
                className="surface-2 px-4 py-1.5 rounded-xl text-xs font-bold text-primary-c"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New / Edit Patient Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-3">
          <form onSubmit={handleSavePatient} className="surface rounded-2xl w-full max-w-lg p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-primary-c">
                {editingProfile ? 'Edit Unified Patient Profile' : 'Register New Patient Profile'}
              </h3>
              <button type="button" onClick={() => setShowNewModal(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="font-semibold text-secondary-c">Full Name *</label>
                <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
              <div>
                <label className="font-semibold text-secondary-c">Mobile Number</label>
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="03XX-XXXXXXX" className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
              <div>
                <label className="font-semibold text-secondary-c">CNIC (Privacy Protected)</label>
                <input value={form.cnic} onChange={(e) => setForm({ ...form, cnic: e.target.value })} placeholder="33201-XXXXXXX-X" className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
              <div>
                <label className="font-semibold text-secondary-c">Husband / Father Name</label>
                <input value={form.guardianName} onChange={(e) => setForm({ ...form, guardianName: e.target.value })} placeholder="W/O or S/O..." className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
              <div>
                <label className="font-semibold text-secondary-c">Age</label>
                <input type="number" min={0} max={130} value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
              <div>
                <label className="font-semibold text-secondary-c">Gender</label>
                <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="input-c w-full px-3 py-2 rounded-xl mt-1">
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Unspecified">Unspecified</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-secondary-c">Blood Group</label>
                <input value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })} placeholder="e.g. O+, B+, A-" className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
              <div>
                <label className="font-semibold text-secondary-c">Known Allergies</label>
                <input value={form.allergies} onChange={(e) => setForm({ ...form, allergies: e.target.value })} placeholder="e.g. Penicillin / None" className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold text-secondary-c">Address</label>
                <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="input-c w-full px-3 py-2 rounded-xl mt-1" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNewModal(false)} className="px-4 py-2 rounded-xl border border-c text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" className="btn-accent px-5 py-2 rounded-xl text-xs font-bold">
                Save Patient Profile
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Collect Udhaar Payment Modal */}
      {collectModal && history?.patient && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-3">
          <form onSubmit={handleCollectUdhaar} className="surface rounded-2xl w-full max-w-md p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-primary-c">Collect Udhaar — {history.patient.full_name}</h3>
              <button type="button" onClick={() => setCollectModal(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="surface-muted rounded-xl p-3 text-xs">
              Outstanding Balance: <strong className="text-red-600 text-sm">{fmtRs(history.summary.balanceDue)}</strong>
            </div>
            <div className="space-y-2 text-xs">
              <div>
                <label className="font-semibold text-secondary-c">Received Amount (Rs.) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={history.summary.balanceDue}
                  step="0.01"
                  value={collectAmt}
                  onChange={(e) => setCollectAmt(e.target.value)}
                  className="input-c w-full px-3 py-2 rounded-xl mt-1 font-bold"
                />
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
                <label className="font-semibold text-secondary-c">Note / Installment Detail</label>
                <input
                  value={collectNote}
                  onChange={(e) => setCollectNote(e.target.value)}
                  placeholder="e.g. Received cash installment at clinic desk"
                  className="input-c w-full px-3 py-2 rounded-xl mt-1"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCollectModal(false)} className="px-4 py-2 rounded-xl border border-c text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" className="btn-accent px-5 py-2 rounded-xl text-xs font-bold flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" />
                Save Payment
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
