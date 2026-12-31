import React, { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Printer,
  Eye,
  Edit3,
  Trash2,
  RotateCcw,
  History,
  CheckCircle2,
  X,
  FileSpreadsheet,
  Wallet,
} from 'lucide-react';
import { apiRequest, fmtRs, type AuthUser, type ClinicDepartment } from '../lib/api';
import { usePrintStudio } from '../lib/printContext';
import { PatientAutoPicker, type SelectedPatientInfo } from './PatientAutoPicker';
import { DEPT_META } from '../lib/clinicMeta';

interface Props {
  user: AuthUser;
  department: ClinicDepartment;
  onOpenPatientHistory: (patientId: number) => void;
}

const LAB_TEST_PRESETS: Array<{ name: string; charge: number; normalRange: string }> = [
  { name: 'CBC (Complete Blood Count)', charge: 600, normalRange: 'Hb 12-17 / WBC 4-11k' },
  { name: 'Blood Sugar Random (BSR)', charge: 200, normalRange: '70-140 mg/dL' },
  { name: 'Blood Sugar Fasting (BSF)', charge: 200, normalRange: '70-100 mg/dL' },
  { name: 'LFT (Liver Function Test)', charge: 1200, normalRange: 'Bilirubin <1.2 / ALT <40' },
  { name: 'RFT (Renal Function Test)', charge: 1000, normalRange: 'Creatinine 0.6-1.3' },
  { name: 'Urine R/E (Complete)', charge: 300, normalRange: 'Clear / Nil' },
  { name: 'Typhidot (IgM / IgG)', charge: 1000, normalRange: 'Negative' },
  { name: 'Hemoglobin (Hb%)', charge: 400, normalRange: '11.5-16.5 g/dL' },
  { name: 'Blood Grouping (ABO/Rh)', charge: 400, normalRange: '-' },
  { name: 'HBsAg & Anti-HCV Screening', charge: 800, normalRange: 'Non-Reactive' },
  { name: 'Pregnancy Test (Urine/Serum)', charge: 300, normalRange: 'Neg / Pos' },
  { name: 'Lipid Profile', charge: 1500, normalRange: 'Chol <200 mg/dL' },
  { name: 'HbA1c (3-Month Sugar)', charge: 1400, normalRange: '<5.7%' },
];

const USG_TYPES = [
  { name: 'Obstetric / Pregnancy Scan', fee: 1500 },
  { name: 'Pelvic Ultrasound', fee: 1200 },
  { name: 'Abdominal Ultrasound', fee: 1500 },
  { name: 'KUB (Kidney, Ureter, Bladder)', fee: 1200 },
  { name: 'Anomaly Scan (2nd Trimester)', fee: 2500 },
  { name: 'Color Doppler Ultrasound', fee: 3000 },
  { name: 'Thyroid / Neck Ultrasound', fee: 1500 },
];

const OPERATION_PRESETS = [
  { name: 'C-Section (LSCS)', fee: 45000 },
  { name: 'D&C (Dilatation & Curettage)', fee: 12000 },
  { name: 'Appendectomy', fee: 35000 },
  { name: 'Hernia Repair', fee: 30000 },
  { name: 'Hysterectomy (TAH / TVH)', fee: 55000 },
  { name: 'Ovarian Cystectomy', fee: 40000 },
  { name: 'Minor Surgical Procedure / Suturing', fee: 5000 },
];

const SVD_TYPES = [
  { name: 'SVD / Normal Delivery', fee: 18000 },
  { name: 'SVD with Episiotomy', fee: 20000 },
  { name: 'Assisted Vaginal Delivery', fee: 24000 },
];

const NEB_SOLUTIONS = [
  'Ventolin 0.5ml + Normal Saline 2ml',
  'Clenil Compositum + Normal Saline',
  'Atrovent + Ventolin + Normal Saline',
  'Normal Saline Steam Nebulization',
];

const DEPT_TITLES: Record<ClinicDepartment, { title: string; subtitle: string; addLabel: string }> = {
  OPD: {
    title: 'OPD Management (Outpatient Department)',
    subtitle: 'OPD parchi, symptoms, diagnosis, structured Rx (Medicine, Dose, Duration), auto-loaded previous visits aur fees record.',
    addLabel: 'New OPD Visit / Parchi',
  },
  LAB: {
    title: 'Laboratory Management',
    subtitle: 'Daily, weekly & monthly lab patients, multi-test charges, individual test results aur complete lab revenue reports.',
    addLabel: 'New Lab Test Entry',
  },
  ULTRASOUND: {
    title: 'Ultrasound Management',
    subtitle: 'Daily & monthly ultrasound counts, scan types, findings/impression, fees, received/due aur printable USG reports.',
    addLabel: 'New Ultrasound Scan',
  },
  OPERATION: {
    title: 'Operation / Surgery Management',
    subtitle: 'Complete patient surgical records, CNIC, operation type, agreed charges, received & remaining Udhaar balance.',
    addLabel: 'New Operation / Surgery',
  },
  SVD: {
    title: 'Normal Delivery (SVD) Management',
    subtitle: 'Spontaneous Vaginal Delivery (SVD) maternity records, mother CNIC, baby details, daily/weekly/monthly delivery count & revenue.',
    addLabel: 'New Normal Delivery (SVD)',
  },
  NEBULIZATION: {
    title: 'Nebulization Management',
    subtitle: 'Daily nebulization patients, sessions count, solution used, per-session fee aur daily/monthly reports.',
    addLabel: 'New Nebulization Session',
  },
};

function todayYmd(): string {
  const d = new Date(Date.now() + 5 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export const ClinicDepartmentView: React.FC<Props> = ({ user, department, onOpenPatientHistory }) => {
  const [records, setRecords] = useState<any[]>([]);
  const [visibleLimit, setVisibleLimit] = useState(50);
  const [summary, setSummary] = useState<any>(null);
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'all' | 'custom'>('monthly');
  const [fromDate, setFromDate] = useState(todayYmd());
  const [toDate, setToDate] = useState(todayYmd());
  const [search, setSearch] = useState('');
  const [onlyDue, setOnlyDue] = useState(false);
  const [showDeleted, setShowDeleted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [viewingRecord, setViewingRecord] = useState<any>(null);
  const [editingRecord, setEditingRecord] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Unified Patient state
  const [patient, setPatient] = useState<SelectedPatientInfo>({
    id: null,
    fullName: '',
    phone: '',
    cnic: '',
    age: '',
    gender: department === 'SVD' ? 'Female' : 'Female',
    guardianName: '',
  });

  // Core Visit / Billing fields
  const [visitDate, setVisitDate] = useState(todayYmd());
  const [doctorName, setDoctorName] = useState('Dr. Manzar');
  const [charges, setCharges] = useState('500');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [paidAmount, setPaidAmount] = useState('500');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [notes, setNotes] = useState('');

  // OPD-specific fields
  const [opdComplaint, setOpdComplaint] = useState('');
  const [opdDiagnosis, setOpdDiagnosis] = useState('');
  const [opdVitals, setOpdVitals] = useState({ bp: '', temp: '', pulse: '', weight: '' });
  const [opdRx, setOpdRx] = useState<Array<{ medicine: string; dose: string; duration: string; notes: string }>>([
    { medicine: '', dose: '1 + 1 + 1', duration: '5 Days', notes: '' },
  ]);
  const [opdAdvice, setOpdAdvice] = useState('');
  const [opdFollowUp, setOpdFollowUp] = useState('');

  // Lab-specific fields
  const [labTests, setLabTests] = useState<
    Array<{ name: string; charge: number; result: string; normalRange: string; status: string }>
  >([]);
  const [labSampleType, setLabSampleType] = useState('Blood');
  const [labCustomName, setLabCustomName] = useState('');
  const [labCustomCharge, setLabCustomCharge] = useState('500');

  // Ultrasound-specific fields
  const [usgType, setUsgType] = useState(USG_TYPES[0].name);
  const [usgFindings, setUsgFindings] = useState('');
  const [usgImpression, setUsgImpression] = useState('');

  // Operation-specific fields
  const [opName, setOpName] = useState(OPERATION_PRESETS[0].name);
  const [opAnesthetist, setOpAnesthetist] = useState('');
  const [opAnesthesiaType, setOpAnesthesiaType] = useState('Spinal');
  const [opOtRoom, setOpOtRoom] = useState('OT-1');
  const [opPreNotes, setOpPreNotes] = useState('');
  const [opPostNotes, setOpPostNotes] = useState('');

  // SVD-specific fields
  const [svdType, setSvdType] = useState(SVD_TYPES[0].name);
  const [svdBabyGender, setSvdBabyGender] = useState('Baby Boy');
  const [svdBabyWeight, setSvdBabyWeight] = useState('3.0 kg');
  const [svdTime, setSvdTime] = useState('');
  const [svdApgar, setSvdApgar] = useState('9/10');
  const [svdWard, setSvdWard] = useState('Maternity Room 1');
  const [svdNotes, setSvdNotes] = useState('');

  // Nebulization-specific fields
  const [nebSolution, setNebSolution] = useState(NEB_SOLUTIONS[0]);
  const [nebSessions, setNebSessions] = useState('1');
  const [nebRate, setNebRate] = useState('200');
  const [nebDuration, setNebDuration] = useState('15');

  const { openPrintStudio } = usePrintStudio();
  const isOwner = user.role === 'OWNER';
  const meta = DEPT_META[department];
  const DeptIcon = meta.icon;
  const info = DEPT_TITLES[department];

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        department,
        period,
        ...(period === 'custom' ? { from: fromDate, to: toDate } : {}),
        ...(search.trim() ? { q: search.trim() } : {}),
        ...(onlyDue ? { onlyDue: '1' } : {}),
        ...(showDeleted && isOwner ? { includeDeleted: '1' } : {}),
      });
      const res = await apiRequest(`/api/clinic/records?${qs.toString()}`);
      setRecords(res.records || []);
      setSummary(res.summary || null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setShowForm(false);
    setEditingRecord(null);
    load();
  }, [department, period, onlyDue, showDeleted]);

  const resetFormForNew = () => {
    setEditingRecord(null);
    setPatient({ id: null, fullName: '', phone: '', cnic: '', age: '', gender: department === 'SVD' ? 'Female' : 'Female', guardianName: '' });
    setVisitDate(todayYmd());
    setDoctorName('Dr. Manzar');
    setDiscountAmount('0');
    setPaymentMethod('CASH');
    setNotes('');

    if (department === 'OPD') {
      setCharges('500');
      setPaidAmount('500');
      setOpdComplaint('');
      setOpdDiagnosis('');
      setOpdVitals({ bp: '', temp: '', pulse: '', weight: '' });
      setOpdRx([{ medicine: '', dose: '1 + 1 + 1', duration: '5 Days', notes: '' }]);
      setOpdAdvice('');
      setOpdFollowUp('');
    } else if (department === 'LAB') {
      setLabTests([
        { name: 'CBC (Complete Blood Count)', charge: 600, result: '', normalRange: 'Hb 12-17 / WBC 4-11k', status: 'Normal' },
      ]);
      setLabSampleType('Blood');
      setCharges('600');
      setPaidAmount('600');
    } else if (department === 'ULTRASOUND') {
      setUsgType(USG_TYPES[0].name);
      setUsgFindings('');
      setUsgImpression('');
      setCharges(String(USG_TYPES[0].fee));
      setPaidAmount(String(USG_TYPES[0].fee));
    } else if (department === 'OPERATION') {
      setOpName(OPERATION_PRESETS[0].name);
      setOpAnesthetist('');
      setOpAnesthesiaType('Spinal');
      setOpOtRoom('OT-1');
      setOpPreNotes('');
      setOpPostNotes('');
      setCharges(String(OPERATION_PRESETS[0].fee));
      setPaidAmount(String(OPERATION_PRESETS[0].fee));
    } else if (department === 'SVD') {
      setSvdType(SVD_TYPES[0].name);
      setSvdBabyGender('Baby Boy');
      setSvdBabyWeight('3.0 kg');
      setSvdTime('');
      setSvdApgar('9/10');
      setSvdWard('Maternity Room 1');
      setSvdNotes('');
      setCharges(String(SVD_TYPES[0].fee));
      setPaidAmount(String(SVD_TYPES[0].fee));
    } else if (department === 'NEBULIZATION') {
      setNebSolution(NEB_SOLUTIONS[0]);
      setNebSessions('1');
      setNebRate('200');
      setNebDuration('15');
      setCharges('200');
      setPaidAmount('200');
    }
    setShowForm(true);
  };

  const openEditRecord = (rec: any) => {
    setEditingRecord(rec);
    const d = rec.details || {};
    setPatient({
      id: rec.patient_id,
      fullName: rec.patient_name || '',
      phone: rec.patient_phone || '',
      cnic: rec.patient_cnic || '',
      age: rec.patient_age ?? '',
      gender: rec.patient_gender || 'Female',
      guardianName: d.husbandName || '',
    });
    setVisitDate(rec.visit_date || todayYmd());
    setDoctorName(rec.doctor_name || 'Dr. Manzar');
    setCharges(String(rec.charges ?? 0));
    setDiscountAmount(String(rec.discount_amount ?? 0));
    setPaidAmount(String(rec.paid_amount ?? 0));
    setPaymentMethod(rec.payment_method || 'CASH');
    setNotes(rec.notes || '');

    if (department === 'OPD') {
      setOpdComplaint(d.complaint || '');
      setOpdDiagnosis(d.diagnosis || '');
      setOpdVitals(d.vitals || { bp: '', temp: '', pulse: '', weight: '' });
      setOpdRx(
        Array.isArray(d.prescriptions) && d.prescriptions.length > 0
          ? d.prescriptions
          : [{ medicine: '', dose: '1 + 1 + 1', duration: '5 Days', notes: '' }]
      );
      setOpdAdvice(d.advice || '');
      setOpdFollowUp(d.followUpDate || '');
    } else if (department === 'LAB') {
      setLabTests(Array.isArray(d.tests) ? d.tests : []);
      setLabSampleType(d.sampleType || 'Blood');
    } else if (department === 'ULTRASOUND') {
      setUsgType(d.scanType || rec.title || '');
      setUsgFindings(d.findings || '');
      setUsgImpression(d.impression || '');
    } else if (department === 'OPERATION') {
      setOpName(d.operationName || rec.title || '');
      setOpAnesthetist(d.anesthetist || '');
      setOpAnesthesiaType(d.anesthesiaType || 'Spinal');
      setOpOtRoom(d.otRoom || 'OT-1');
      setOpPreNotes(d.preOpNotes || '');
      setOpPostNotes(d.postOpNotes || '');
    } else if (department === 'SVD') {
      setSvdType(d.deliveryType || rec.title || '');
      setSvdBabyGender(d.babyGender || 'Baby Boy');
      setSvdBabyWeight(d.babyWeightKg || '');
      setSvdTime(d.deliveryTime || '');
      setSvdApgar(d.apgarScore || '');
      setSvdWard(d.wardRoom || '');
      setSvdNotes(d.deliveryNotes || '');
    } else if (department === 'NEBULIZATION') {
      setNebSolution(d.solutionUsed || rec.title || '');
      setNebSessions(String(d.sessionsCount || 1));
      setNebRate(String(d.chargePerSession || 200));
      setNebDuration(String(d.durationMins || 15));
    }
    setShowForm(true);
  };

  // Auto-sum lab test fees
  const syncLabTotal = (nextTests: typeof labTests) => {
    setLabTests(nextTests);
    const total = nextTests.reduce((s, t) => s + Number(t.charge || 0), 0);
    setCharges(String(total));
    if (!editingRecord) setPaidAmount(String(total));
  };

  const addPresetLabTest = (preset: { name: string; charge: number; normalRange: string }) => {
    if (labTests.some((t) => t.name === preset.name)) return;
    syncLabTotal([...labTests, { ...preset, result: '', status: 'Normal' }]);
  };

  const addCustomLabTest = () => {
    if (!labCustomName.trim()) return;
    syncLabTotal([
      ...labTests,
      { name: labCustomName.trim(), charge: Number(labCustomCharge) || 0, result: '', normalRange: '-', status: 'Normal' },
    ]);
    setLabCustomName('');
  };

  const netChargesCalc = Math.max(0, (Number(charges) || 0) - (Number(discountAmount) || 0));
  const duePreview = Math.max(0, netChargesCalc - (Number(paidAmount) || 0));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');

    let title = '';
    let details: Record<string, any> = {};

    if (department === 'OPD') {
      const cleanRx = opdRx.filter((r) => r.medicine.trim());
      title = [opdComplaint.trim(), opdDiagnosis.trim()].filter(Boolean).join(' — ') || 'OPD Consultation';
      details = {
        complaint: opdComplaint.trim(),
        diagnosis: opdDiagnosis.trim(),
        vitals: opdVitals,
        prescriptions: cleanRx,
        advice: opdAdvice.trim(),
        followUpDate: opdFollowUp,
      };
    } else if (department === 'LAB') {
      if (labTests.length === 0) {
        setError('Kam az kam 1 Laboratory test add karein.');
        setSaving(false);
        return;
      }
      title = labTests.map((t) => t.name.split('(')[0].trim()).join(', ');
      details = { tests: labTests, sampleType: labSampleType, referredBy: doctorName };
    } else if (department === 'ULTRASOUND') {
      title = usgType.trim() || 'Ultrasound Scan';
      details = { scanType: usgType.trim(), findings: usgFindings.trim(), impression: usgImpression.trim(), referredBy: doctorName };
    } else if (department === 'OPERATION') {
      title = opName.trim() || 'Surgical Operation';
      details = {
        operationName: opName.trim(),
        surgeonName: doctorName,
        anesthetist: opAnesthetist.trim(),
        anesthesiaType: opAnesthesiaType,
        otRoom: opOtRoom.trim(),
        preOpNotes: opPreNotes.trim(),
        postOpNotes: opPostNotes.trim(),
        admissionDate: visitDate,
      };
    } else if (department === 'SVD') {
      title = `${svdType} — ${svdBabyGender}${svdBabyWeight ? ` (${svdBabyWeight})` : ''}`;
      details = {
        deliveryType: svdType,
        husbandName: patient.guardianName.trim(),
        babyGender: svdBabyGender,
        babyWeightKg: svdBabyWeight.trim(),
        deliveryTime: svdTime.trim(),
        apgarScore: svdApgar.trim(),
        wardRoom: svdWard.trim(),
        deliveryNotes: svdNotes.trim(),
      };
    } else if (department === 'NEBULIZATION') {
      const sess = Math.max(1, Number(nebSessions) || 1);
      title = `${nebSolution} (${sess} Session${sess > 1 ? 's' : ''})`;
      details = {
        solutionUsed: nebSolution,
        sessionsCount: sess,
        chargePerSession: Number(nebRate) || 0,
        durationMins: Number(nebDuration) || 15,
        notes: notes.trim(),
      };
    }

    try {
      if (editingRecord) {
        await apiRequest(`/api/clinic/records/${editingRecord.id}`, {
          method: 'PATCH',
          body: {
            title,
            doctorName,
            visitDate,
            charges: Number(charges) || 0,
            discountAmount: Number(discountAmount) || 0,
            paidAmount: Number(paidAmount) || 0,
            details,
            notes,
          },
        });
        setNotice(`${meta.label} record ${editingRecord.record_no} updated cleanly!`);
      } else {
        const res = await apiRequest('/api/clinic/records', {
          method: 'POST',
          body: {
            department,
            visitDate,
            patientId: patient.id,
            patientName: patient.fullName,
            patientPhone: patient.phone,
            patientCnic: patient.cnic,
            patientAge: patient.age,
            patientGender: patient.gender,
            guardianName: patient.guardianName,
            title,
            doctorName,
            charges: Number(charges) || 0,
            discountAmount: Number(discountAmount) || 0,
            paidAmount: Number(paidAmount) || 0,
            paymentMethod,
            details,
            notes,
          },
        });
        setNotice(`${meta.label} record ${res.record_no} saved & linked to Patient Profile!`);
      }
      setShowForm(false);
      setEditingRecord(null);
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSoftDelete = async (rec: any) => {
    if (!window.confirm(`Safe-delete ${rec.record_no} (${rec.patient_name})? Record stays recoverable for Owner.`)) return;
    try {
      await apiRequest(`/api/clinic/records/${rec.id}`, { method: 'DELETE' });
      setNotice(`Record ${rec.record_no} moved to Deleted / Recover list.`);
      load();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleRecover = async (rec: any) => {
    try {
      await apiRequest(`/api/clinic/records/${rec.id}/recover`, { method: 'POST' });
      setNotice(`Record ${rec.record_no} recovered back to active records.`);
      load();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const printSingleRecord = (rec: any) => {
    const d = rec.details || {};
    const rows: string[][] = [];
    if (department === 'OPD') {
      if (d.complaint) rows.push(['Complaint', d.complaint, '-', '-']);
      if (d.diagnosis) rows.push(['Diagnosis', d.diagnosis, '-', '-']);
      for (const rx of d.prescriptions || []) {
        rows.push([`Rx: ${rx.medicine}`, rx.dose || '-', rx.duration || '-', rx.notes || '-']);
      }
      if (d.advice) rows.push(['Advice', d.advice, d.followUpDate || '-', '-']);
    } else if (department === 'LAB') {
      for (const t of d.tests || []) {
        rows.push([t.name, t.result || 'Pending', t.normalRange || '-', fmtRs(t.charge)]);
      }
    } else if (department === 'ULTRASOUND') {
      rows.push(['Ultrasound Type', d.scanType || rec.title, '-', fmtRs(rec.net_charges)]);
      if (d.findings) rows.push(['Findings', d.findings, '-', '-']);
      if (d.impression) rows.push(['Impression', d.impression, '-', '-']);
    } else if (department === 'OPERATION') {
      rows.push(['Operation / Surgery', d.operationName || rec.title, d.otRoom || '-', fmtRs(rec.net_charges)]);
      if (d.anesthetist || d.anesthesiaType) rows.push(['Anesthesia', d.anesthesiaType || '-', d.anesthetist || '-', '-']);
      if (d.preOpNotes) rows.push(['Pre-Op Notes', d.preOpNotes, '-', '-']);
      if (d.postOpNotes) rows.push(['Post-Op Notes', d.postOpNotes, '-', '-']);
    } else if (department === 'SVD') {
      rows.push(['Delivery Type', d.deliveryType || 'SVD', d.deliveryTime || '-', fmtRs(rec.net_charges)]);
      rows.push(['Baby Info', `${d.babyGender || '-'} (${d.babyWeightKg || '-'})`, `APGAR ${d.apgarScore || '-'}`, d.wardRoom || '-']);
      if (d.deliveryNotes) rows.push(['Delivery Notes', d.deliveryNotes, '-', '-']);
    } else {
      rows.push(['Nebulization', d.solutionUsed || rec.title, `${d.sessionsCount || 1} Session(s)`, fmtRs(rec.net_charges)]);
    }

    openPrintStudio({
      title: `${meta.label.toUpperCase()} — ${rec.record_no}`,
      subtitle: `Date: ${rec.visit_date} · Doctor: ${rec.doctor_name}`,
      defaultFormat: department === 'OPD' || department === 'LAB' || department === 'ULTRASOUND' ? 'a4' : 'a5',
      filename: `${rec.record_no}-${rec.patient_name.replace(/\s+/g, '-')}`,
      meta: [
        { label: 'Patient Name', value: rec.patient_name },
        { label: 'Mobile', value: rec.patient_phone || '—' },
        ...(rec.patient_cnic ? [{ label: 'CNIC', value: rec.patient_cnic }] : []),
        { label: 'Age / Sex', value: `${rec.patient_age || '-'} / ${rec.patient_gender || '-'}` },
        { label: 'Visit Date', value: rec.visit_date },
        { label: 'Entered By', value: rec.entered_by_name || '-' },
      ],
      headers:
        department === 'LAB'
          ? ['Test Name', 'Result', 'Normal Range', 'Charge']
          : ['Item / Clinical Detail', 'Dose / Findings', 'Duration / Ref', 'Charges / Notes'],
      rows: rows.length ? rows : [[rec.title, rec.notes || '-', rec.payment_status, fmtRs(rec.net_charges)]],
      summaryLines: [
        { label: 'Agreed Charges', value: fmtRs(rec.net_charges), bold: true },
        { label: 'Amount Received', value: fmtRs(rec.paid_amount) },
        { label: 'Remaining Balance (Udhaar)', value: fmtRs(rec.due_amount), bold: rec.due_amount > 0 },
      ],
    });
  };

  const printPeriodReport = () => {
    openPrintStudio({
      title: `${meta.label.toUpperCase()} REPORT (${period.toUpperCase()})`,
      subtitle: `Total Entries: ${records.length} · Generated by ${user.fullName}`,
      defaultFormat: 'a4-landscape',
      filename: `${department.toLowerCase()}-report-${period}-${todayYmd()}`,
      meta: [
        { label: 'Department', value: meta.label },
        { label: 'Period', value: period.toUpperCase() },
        { label: 'Today Count / Income', value: `${summary?.today?.count || 0} / ${fmtRs(summary?.today?.collected)}` },
        { label: 'Monthly Count / Income', value: `${summary?.monthly?.count || 0} / ${fmtRs(summary?.monthly?.collected)}` },
      ],
      headers: ['Date', 'Record #', 'Patient', 'Mobile / CNIC', 'Details', 'Charges', 'Paid', 'Due', 'Staff'],
      rows: records.map((r) => [
        r.visit_date,
        r.record_no,
        r.patient_name,
        `${r.patient_phone || '-'}${r.patient_cnic ? ` / ${r.patient_cnic}` : ''}`,
        r.title,
        fmtRs(r.net_charges),
        fmtRs(r.paid_amount),
        fmtRs(r.due_amount),
        r.entered_by_name || '-',
      ]),
      summaryLines: [
        { label: 'Total Billed', value: fmtRs(summary?.period?.billed), bold: true },
        { label: 'Total Received', value: fmtRs(summary?.period?.collected), bold: true },
        { label: 'Total Remaining Due', value: fmtRs(summary?.period?.due) },
      ],
    });
  };

  useEffect(() => {
    setVisibleLimit(50);
  }, [department, period, onlyDue, showDeleted, search]);

  const visibleRecords = records.slice(0, visibleLimit);

  const exportExcel = async () => {
    const { exportRowsToExcel } = await import('../lib/browserExports');
    exportRowsToExcel(
      meta.short,
      `manzar-${department.toLowerCase()}-${period}-${todayYmd()}.xlsx`,
      ['Date', 'Record #', 'Patient Name', 'Mobile', 'CNIC', 'Procedure / Details', 'Doctor', 'Charges', 'Paid', 'Due', 'Entered By'],
      records.map((r) => [
        r.visit_date,
        r.record_no,
        r.patient_name,
        r.patient_phone || '',
        r.patient_cnic || '',
        r.title,
        r.doctor_name || '',
        r.net_charges,
        r.paid_amount,
        r.due_amount,
        r.entered_by_name || '',
      ])
    );
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-primary-c flex items-center gap-2">
            <span className={`w-8 h-8 rounded-xl inline-flex items-center justify-center ${meta.bg}`}>
              <DeptIcon className="w-4 h-4" />
            </span>
            {info.title}
          </h2>
          <p className="text-xs text-secondary-c mt-0.5">{info.subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={printPeriodReport}
            className="px-3 py-2 rounded-xl border border-c text-xs font-bold text-primary-c hover:bg-black/5 flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            Edit &amp; Print Report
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
            onClick={resetFormForNew}
            className="btn-accent px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            {info.addLabel}
          </button>
        </div>
      </div>

      {/* Live Daily / Weekly / Monthly KPI Strip */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="surface rounded-2xl p-3.5">
            <div className="text-[11px] font-semibold text-muted-c">Today&apos;s {meta.short}</div>
            <div className="text-xl font-extrabold text-primary-c mt-0.5">{summary.today?.count || 0} Patient(s)</div>
            <div className="text-xs font-bold text-emerald-600 mt-0.5">Collected: {fmtRs(summary.today?.collected)}</div>
          </div>
          <div className="surface rounded-2xl p-3.5">
            <div className="text-[11px] font-semibold text-muted-c">Last 7 Days (Weekly)</div>
            <div className="text-xl font-extrabold text-primary-c mt-0.5">{summary.weekly?.count || 0} Record(s)</div>
            <div className="text-xs font-bold text-teal-600 mt-0.5">Income: {fmtRs(summary.weekly?.collected)}</div>
          </div>
          <div className="surface rounded-2xl p-3.5">
            <div className="text-[11px] font-semibold text-muted-c">This Month Total</div>
            <div className="text-xl font-extrabold text-primary-c mt-0.5">{summary.monthly?.count || 0} Record(s)</div>
            <div className="text-xs font-extrabold text-emerald-600 mt-0.5">Monthly Income: {fmtRs(summary.monthly?.collected)}</div>
          </div>
          <div className="surface rounded-2xl p-3.5">
            <div className="text-[11px] font-semibold text-muted-c">Period Pending Udhaar</div>
            <div className={`text-xl font-extrabold mt-0.5 ${(summary.period?.due || 0) > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
              {fmtRs(summary.period?.due)}
            </div>
            <div className="text-xs text-secondary-c mt-0.5">Billed: {fmtRs(summary.period?.billed)}</div>
          </div>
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

      {/* Filter & Search Bar */}
      <div className="surface rounded-2xl p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="flex flex-wrap gap-1">
          {(['daily', 'weekly', 'monthly', 'all', 'custom'] as const).map((p) => (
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
            <button type="button" onClick={load} className="btn-accent px-2.5 py-1 rounded-lg font-bold">
              Apply
            </button>
          </div>
        )}

        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-muted-c absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
            placeholder="Search patient name, mobile, CNIC, record #..."
            className="input-c w-full pl-8 pr-3 py-1.5 rounded-xl text-xs"
          />
        </div>

        <button
          type="button"
          onClick={load}
          className="px-3 py-1.5 rounded-xl border border-c text-xs font-bold text-primary-c hover:bg-black/5"
        >
          Search
        </button>

        <button
          type="button"
          onClick={() => setOnlyDue((v) => !v)}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 ${
            onlyDue ? 'bg-amber-600 text-white' : 'border border-c text-secondary-c'
          }`}
        >
          <Wallet className="w-3.5 h-3.5" />
          Udhaar Only
        </button>

        {isOwner && (
          <button
            type="button"
            onClick={() => setShowDeleted((v) => !v)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
              showDeleted ? 'bg-red-600 text-white' : 'border border-c text-secondary-c'
            }`}
          >
            {showDeleted ? 'Showing Deleted' : 'Deleted Bin'}
          </button>
        )}
      </div>

      {/* Responsive Records List: Mobile Cards (<1024px) & Clean Desktop Table (1024px+) */}
      {loading ? (
        <div className="surface rounded-2xl p-8 text-center text-xs text-muted-c">Loading {meta.label} records...</div>
      ) : records.length === 0 ? (
        <div className="surface rounded-2xl p-8 text-center text-xs text-muted-c">
          Is period mein koi {meta.label} record nahi mila. Naya record add karne ke liye <strong>{info.addLabel}</strong> click karein.
        </div>
      ) : (
        <>
          {/* Mobile & Tablet Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:hidden">
            {visibleRecords.map((rec) => (
              <div key={rec.id} className={`surface rounded-2xl p-4 space-y-2.5 ${rec.is_deleted ? 'opacity-65 border-red-400' : ''}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono text-muted-c">
                      {rec.visit_date} · {rec.record_no}
                    </div>
                    <div className="font-extrabold text-sm text-primary-c">{rec.patient_name}</div>
                    <div className="text-[11px] text-secondary-c">
                      {rec.patient_phone || 'No Phone'} {rec.patient_cnic ? `· CNIC: ${rec.patient_cnic}` : ''}
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                      rec.due_amount > 0 ? 'bg-amber-500/15 text-amber-700' : 'bg-emerald-500/15 text-emerald-700'
                    }`}
                  >
                    {rec.due_amount > 0 ? `Due ${fmtRs(rec.due_amount)}` : 'PAID'}
                  </span>
                </div>
                <div className="text-xs font-semibold text-primary-c surface-muted rounded-xl p-2.5">{rec.title}</div>
                <div className="flex items-center justify-between text-xs">
                  <span>Fee: <strong>{fmtRs(rec.net_charges)}</strong></span>
                  <span className="text-emerald-600 font-bold">Paid: {fmtRs(rec.paid_amount)}</span>
                  <span className="text-[11px] text-muted-c">By {rec.entered_by_name}</span>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-c">
                  <button
                    type="button"
                    onClick={() => setViewingRecord(rec)}
                    className="px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-700 text-[11px] font-bold flex items-center gap-1"
                    title="View Full Record"
                    aria-label={`View ${rec.record_no}`}
                  >
                    <Eye className="w-3 h-3" /> View
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPatientHistory(rec.patient_id)}
                    className="px-2.5 py-1 rounded-lg accent-soft text-[11px] font-bold flex items-center gap-1"
                  >
                    <History className="w-3 h-3" /> History
                  </button>
                  <button
                    type="button"
                    onClick={() => printSingleRecord(rec)}
                    className="px-2.5 py-1 rounded-lg border border-c text-[11px] font-semibold flex items-center gap-1"
                  >
                    <Printer className="w-3 h-3" /> Print
                  </button>
                  {!rec.is_deleted && (
                    <button
                      type="button"
                      onClick={() => openEditRecord(rec)}
                      className="px-2.5 py-1 rounded-lg border border-c text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Edit3 className="w-3 h-3" /> Edit
                    </button>
                  )}
                  {isOwner && !rec.is_deleted && (
                    <button
                      type="button"
                      onClick={() => handleSoftDelete(rec)}
                      className="px-2.5 py-1 rounded-lg border border-red-300 text-red-600 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" /> Delete
                    </button>
                  )}
                  {isOwner && rec.is_deleted === 1 && (
                    <button
                      type="button"
                      onClick={() => handleRecover(rec)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" /> Recover
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden lg:block surface rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="surface-muted text-secondary-c text-left">
                  <tr>
                    <th className="px-3.5 py-2.5">Date &amp; Record #</th>
                    <th className="px-3.5 py-2.5">Patient / Mobile / CNIC</th>
                    <th className="px-3.5 py-2.5">Clinical Details / Tests / Procedure</th>
                    <th className="px-3.5 py-2.5 text-right">Charges</th>
                    <th className="px-3.5 py-2.5 text-right">Paid / Due</th>
                    <th className="px-3.5 py-2.5">Entered By</th>
                    <th className="px-3.5 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-c">
                  {visibleRecords.map((rec) => (
                    <tr key={rec.id} className={`hover:bg-black/[0.02] ${rec.is_deleted ? 'opacity-60' : ''}`}>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <div className="font-bold text-primary-c">{rec.visit_date}</div>
                        <div className="text-[10px] font-mono text-muted-c">{rec.record_no}</div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-bold text-primary-c">{rec.patient_name}</div>
                        <div className="text-[11px] text-secondary-c font-mono">
                          {rec.patient_phone || '—'} {rec.patient_cnic ? `· ${rec.patient_cnic}` : ''}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 max-w-[300px]">
                        <div className="font-semibold text-primary-c line-clamp-2">{rec.title}</div>
                        <div className="text-[10px] text-muted-c mt-0.5">Dr: {rec.doctor_name || 'Dr. Manzar'}</div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-bold text-primary-c whitespace-nowrap">
                        {fmtRs(rec.net_charges)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div className="font-bold text-emerald-600">{fmtRs(rec.paid_amount)}</div>
                        {rec.due_amount > 0 ? (
                          <div className="text-[10px] font-extrabold text-red-600">Due: {fmtRs(rec.due_amount)}</div>
                        ) : (
                          <div className="text-[10px] text-emerald-600">Paid</div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-[11px] text-secondary-c whitespace-nowrap">
                        {rec.entered_by_name || '-'}
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewingRecord(rec)}
                            className="p-1.5 rounded-lg bg-sky-500/15 text-sky-700 hover:bg-sky-500/25"
                            title="View Full Record Details"
                            aria-label={`View ${rec.record_no}`}
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenPatientHistory(rec.patient_id)}
                            className="px-2 py-1 rounded-lg accent-soft text-[11px] font-bold"
                            title="Open Complete Patient History Timeline"
                          >
                            History
                          </button>
                          <button
                            type="button"
                            onClick={() => printSingleRecord(rec)}
                            className="p-1.5 rounded-lg border border-c hover:bg-black/5"
                            title="Edit & Print Slip"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {!rec.is_deleted && (
                            <button
                              type="button"
                              onClick={() => openEditRecord(rec)}
                              className="p-1.5 rounded-lg border border-c hover:bg-black/5"
                              title="Edit / Add Results"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isOwner && !rec.is_deleted && (
                            <button
                              type="button"
                              onClick={() => handleSoftDelete(rec)}
                              className="p-1.5 rounded-lg border border-red-300 text-red-600 hover:bg-red-500/10"
                              title="Safe Delete (Owner)"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isOwner && rec.is_deleted === 1 && (
                            <button
                              type="button"
                              onClick={() => handleRecover(rec)}
                              className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold"
                            >
                              Recover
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

          {records.length > visibleLimit && (
            <div className="surface rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-secondary-c font-semibold">
                Showing <strong>{visibleRecords.length}</strong> of <strong>{records.length.toLocaleString()}</strong> records
              </span>
              <button
                type="button"
                onClick={() => setVisibleLimit((n) => n + 50)}
                className="btn-accent px-3.5 py-1.5 rounded-xl font-bold"
              >
                Load Next 50
              </button>
            </div>
          )}
        </>
      )}

      {/* Full Record View (Eye) Modal */}
      {viewingRecord && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
          <div className="surface rounded-2xl w-full max-w-2xl max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden text-xs">
            <div className="px-5 py-3.5 border-b border-c flex items-center justify-between gap-2 shrink-0">
              <div>
                <div className="text-[11px] font-bold accent-text uppercase">
                  {meta.label} · {viewingRecord.record_no} · {viewingRecord.visit_date}
                </div>
                <h3 className="text-base font-extrabold text-primary-c">{viewingRecord.patient_name}</h3>
              </div>
              <div className="flex items-center gap-1.5">
                {!viewingRecord.is_deleted && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewingRecord;
                      setViewingRecord(null);
                      openEditRecord(target);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-c font-bold inline-flex items-center gap-1 hover:bg-black/5"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => printSingleRecord(viewingRecord)}
                  className="btn-accent px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
                <button type="button" onClick={() => setViewingRecord(null)} className="p-1.5 rounded-lg border border-c">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="surface-muted rounded-xl p-2.5">
                  <div className="text-muted-c">Mobile / CNIC</div>
                  <div className="font-bold font-mono">{viewingRecord.patient_phone || '—'}</div>
                  {viewingRecord.patient_cnic && <div className="text-[10px] font-mono text-secondary-c">{viewingRecord.patient_cnic}</div>}
                </div>
                <div className="surface-muted rounded-xl p-2.5">
                  <div className="text-muted-c">Agreed Charges</div>
                  <div className="font-extrabold text-primary-c">{fmtRs(viewingRecord.net_charges)}</div>
                </div>
                <div className="surface-muted rounded-xl p-2.5">
                  <div className="text-muted-c">Paid</div>
                  <div className="font-extrabold text-emerald-600">{fmtRs(viewingRecord.paid_amount)}</div>
                </div>
                <div className="surface-muted rounded-xl p-2.5">
                  <div className="text-muted-c">Remaining Due</div>
                  <div className={`font-extrabold ${viewingRecord.due_amount > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                    {fmtRs(viewingRecord.due_amount)}
                  </div>
                </div>
              </div>

              <div className="surface-muted rounded-xl p-3 space-y-1">
                <div className="font-bold text-primary-c">{viewingRecord.title}</div>
                <div className="text-secondary-c">Doctor: <strong>{viewingRecord.doctor_name || 'Dr. Manzar'}</strong> · Entered By: <strong>{viewingRecord.entered_by_name}</strong></div>
              </div>

              {department === 'OPD' && (
                <div className="space-y-2">
                  {viewingRecord.details?.vitals && (
                    <div className="surface-muted rounded-xl p-3 flex flex-wrap gap-4">
                      <span>BP: <strong>{viewingRecord.details.vitals.bp || '—'}</strong></span>
                      <span>Temp: <strong>{viewingRecord.details.vitals.temp || '—'}</strong></span>
                      <span>Pulse: <strong>{viewingRecord.details.vitals.pulse || '—'}</strong></span>
                      <span>Weight: <strong>{viewingRecord.details.vitals.weight || '—'}</strong></span>
                    </div>
                  )}
                  <div className="surface-muted rounded-xl p-3 space-y-1">
                    <div><strong>Complaint:</strong> {viewingRecord.details?.complaint || '—'}</div>
                    <div><strong>Diagnosis:</strong> {viewingRecord.details?.diagnosis || '—'}</div>
                    <div><strong>Advice:</strong> {viewingRecord.details?.advice || '—'}</div>
                  </div>
                  {(viewingRecord.details?.prescriptions || []).length > 0 && (
                    <div className="border border-c rounded-xl overflow-hidden">
                      <table className="w-full text-xs">
                        <thead className="surface-muted text-left">
                          <tr>
                            <th className="px-3 py-2">Medicine</th>
                            <th className="px-3 py-2">Dose</th>
                            <th className="px-3 py-2">Duration</th>
                            <th className="px-3 py-2">Notes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-c">
                          {viewingRecord.details.prescriptions.map((rx: any, i: number) => (
                            <tr key={i}>
                              <td className="px-3 py-2 font-bold">{rx.medicine}</td>
                              <td className="px-3 py-2">{rx.dose}</td>
                              <td className="px-3 py-2">{rx.duration}</td>
                              <td className="px-3 py-2 text-secondary-c">{rx.notes || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {department === 'LAB' && (viewingRecord.details?.tests || []).length > 0 && (
                <div className="border border-c rounded-xl overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="surface-muted text-left">
                      <tr>
                        <th className="px-3 py-2">Test Name</th>
                        <th className="px-3 py-2">Result</th>
                        <th className="px-3 py-2">Normal Range</th>
                        <th className="px-3 py-2 text-right">Charge</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-c">
                      {viewingRecord.details.tests.map((t: any, i: number) => (
                        <tr key={i}>
                          <td className="px-3 py-2 font-bold">{t.name}</td>
                          <td className={`px-3 py-2 font-bold ${t.status === 'Abnormal' ? 'text-red-600' : 'text-emerald-700'}`}>{t.result || 'Pending'}</td>
                          <td className="px-3 py-2 text-secondary-c">{t.normalRange || '—'}</td>
                          <td className="px-3 py-2 text-right">{fmtRs(t.charge)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {department !== 'OPD' && department !== 'LAB' && (
                <div className="surface-muted rounded-xl p-3 space-y-1.5">
                  {Object.entries(viewingRecord.details || {}).map(([k, v]) =>
                    v ? (
                      <div key={k}>
                        <strong className="capitalize">{k.replace(/([A-Z])/g, ' $1')}:</strong>{' '}
                        {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                      </div>
                    ) : null
                  )}
                </div>
              )}

              {viewingRecord.notes && (
                <div className="surface-muted rounded-xl p-3">
                  <strong>Notes:</strong> {viewingRecord.notes}
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-c flex items-center justify-between shrink-0">
              <button
                type="button"
                onClick={() => {
                  const pid = viewingRecord.patient_id;
                  setViewingRecord(null);
                  onOpenPatientHistory(pid);
                }}
                className="text-xs font-bold accent-text hover:underline inline-flex items-center gap-1"
              >
                <History className="w-3.5 h-3.5" /> Open Full Patient Timeline →
              </button>
              <button type="button" onClick={() => setViewingRecord(null)} className="px-4 py-1.5 rounded-xl border border-c font-bold">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Department Record Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
          <form
            onSubmit={handleSubmit}
            className="surface rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-c flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={`w-7 h-7 rounded-lg inline-flex items-center justify-center ${meta.bg}`}>
                  <DeptIcon className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-base font-extrabold text-primary-c">
                    {editingRecord ? `Edit ${meta.label} — ${editingRecord.record_no}` : `New ${meta.label} Entry`}
                  </h3>
                  <div className="text-[11px] text-secondary-c">
                    Auto-Tagged Staff: <strong>{user.fullName}</strong> · Linked directly to Unified Patient History
                  </div>
                </div>
              </div>
              <button type="button" onClick={() => setShowForm(false)} className="p-1.5 rounded-lg border border-c">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {/* Slot 1: Unified Patient Auto-Lookup (disabled changing patient identity when editing existing record) */}
              {!editingRecord ? (
                <div className="surface-muted rounded-2xl p-3.5 border border-c">
                  <PatientAutoPicker
                    user={user}
                    value={patient}
                    onChange={setPatient}
                    showCnic={department === 'OPERATION' || department === 'SVD' || department === 'OPD' || department === 'LAB'}
                    showGuardian={department === 'SVD' || department === 'OPERATION'}
                    showAgeGender={true}
                  />
                </div>
              ) : (
                <div className="surface-muted rounded-xl p-3 text-xs flex flex-wrap gap-4">
                  <span>Patient: <strong>{patient.fullName}</strong></span>
                  <span>Mobile: <strong>{patient.phone}</strong></span>
                  {patient.cnic && <span>CNIC: <strong className="font-mono">{patient.cnic}</strong></span>}
                </div>
              )}

              {/* Slot 2: Date & Doctor */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-semibold text-secondary-c">Visit / Procedure Date *</label>
                  <input
                    type="date"
                    required
                    value={visitDate}
                    onChange={(e) => setVisitDate(e.target.value)}
                    className="input-c w-full px-3 py-2 rounded-xl mt-1"
                  />
                </div>
                <div>
                  <label className="font-semibold text-secondary-c">
                    {department === 'OPERATION' ? 'Surgeon / Doctor Name' : 'Attending Doctor / Specialist'}
                  </label>
                  <input
                    value={doctorName}
                    onChange={(e) => setDoctorName(e.target.value)}
                    className="input-c w-full px-3 py-2 rounded-xl mt-1"
                  />
                </div>
              </div>

              {/* Slot 3: Department-Specific Clinical Form */}
              {department === 'OPD' && (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className="font-semibold text-secondary-c">BP</label>
                      <input value={opdVitals.bp} onChange={(e) => setOpdVitals({ ...opdVitals, bp: e.target.value })} placeholder="120/80" className="input-c w-full px-2.5 py-1.5 rounded-xl mt-1" />
                    </div>
                    <div>
                      <label className="font-semibold text-secondary-c">Temp (°F)</label>
                      <input value={opdVitals.temp} onChange={(e) => setOpdVitals({ ...opdVitals, temp: e.target.value })} placeholder="98.6 F" className="input-c w-full px-2.5 py-1.5 rounded-xl mt-1" />
                    </div>
                    <div>
                      <label className="font-semibold text-secondary-c">Pulse</label>
                      <input value={opdVitals.pulse} onChange={(e) => setOpdVitals({ ...opdVitals, pulse: e.target.value })} placeholder="78 bpm" className="input-c w-full px-2.5 py-1.5 rounded-xl mt-1" />
                    </div>
                    <div>
                      <label className="font-semibold text-secondary-c">Weight</label>
                      <input value={opdVitals.weight} onChange={(e) => setOpdVitals({ ...opdVitals, weight: e.target.value })} placeholder="68 kg" className="input-c w-full px-2.5 py-1.5 rounded-xl mt-1" />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-secondary-c">Chief Complaint (مریض کی شکایت) *</label>
                      <input required value={opdComplaint} onChange={(e) => setOpdComplaint(e.target.value)} placeholder="e.g. Fever, cough, body aches for 2 days" className="input-c w-full px-3 py-2 rounded-xl mt-1" />
                    </div>
                    <div>
                      <label className="font-semibold text-secondary-c">Diagnosis (تشخیص)</label>
                      <input value={opdDiagnosis} onChange={(e) => setOpdDiagnosis(e.target.value)} placeholder="e.g. Viral URI / Enteric Fever" className="input-c w-full px-3 py-2 rounded-xl mt-1" />
                    </div>
                  </div>
                  {/* Structured Prescription Builder */}
                  <div className="surface-muted rounded-xl p-3 space-y-2 border border-c">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-teal-700">Prescribed Medicines (Medicine Name, Dose, Duration)</span>
                      <button
                        type="button"
                        onClick={() => setOpdRx([...opdRx, { medicine: '', dose: '1 + 0 + 1', duration: '5 Days', notes: '' }])}
                        className="px-2.5 py-1 rounded-lg btn-accent text-[11px] font-bold"
                      >
                        + Add Medicine
                      </button>
                    </div>
                    {opdRx.map((rx, idx) => (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center">
                        <input
                          value={rx.medicine}
                          onChange={(e) => {
                            const next = [...opdRx];
                            next[idx] = { ...rx, medicine: e.target.value };
                            setOpdRx(next);
                          }}
                          placeholder="Medicine (e.g. Panadol 500mg)"
                          className="input-c sm:col-span-4 px-2.5 py-1.5 rounded-lg"
                        />
                        <input
                          value={rx.dose}
                          onChange={(e) => {
                            const next = [...opdRx];
                            next[idx] = { ...rx, dose: e.target.value };
                            setOpdRx(next);
                          }}
                          placeholder="Dose (1+1+1)"
                          className="input-c sm:col-span-3 px-2.5 py-1.5 rounded-lg"
                        />
                        <input
                          value={rx.duration}
                          onChange={(e) => {
                            const next = [...opdRx];
                            next[idx] = { ...rx, duration: e.target.value };
                            setOpdRx(next);
                          }}
                          placeholder="Duration (5 Days)"
                          className="input-c sm:col-span-2 px-2.5 py-1.5 rounded-lg"
                        />
                        <input
                          value={rx.notes}
                          onChange={(e) => {
                            const next = [...opdRx];
                            next[idx] = { ...rx, notes: e.target.value };
                            setOpdRx(next);
                          }}
                          placeholder="Note (After meal)"
                          className="input-c sm:col-span-2 px-2.5 py-1.5 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => setOpdRx(opdRx.filter((_, i) => i !== idx))}
                          className="sm:col-span-1 text-red-500 hover:bg-red-500/10 rounded-lg p-1.5 flex justify-center"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="sm:col-span-2">
                      <label className="font-semibold text-secondary-c">Doctor Advice / Lab Advised</label>
                      <input value={opdAdvice} onChange={(e) => setOpdAdvice(e.target.value)} placeholder="Rest, hydration, lab test if needed..." className="input-c w-full px-3 py-2 rounded-xl mt-1" />
                    </div>
                    <div>
                      <label className="font-semibold text-secondary-c">Next Follow-Up Date</label>
                      <input type="date" value={opdFollowUp} onChange={(e) => setOpdFollowUp(e.target.value)} className="input-c w-full px-3 py-2 rounded-xl mt-1" />
                    </div>
                  </div>
                </div>
              )}

              {department === 'LAB' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <div className="font-bold text-secondary-c mb-1.5">1-Click Common Lab Tests (Har test ka alag charge auto-add hota hai):</div>
                    <div className="flex flex-wrap gap-1.5">
                      {LAB_TEST_PRESETS.map((pr) => (
                        <button
                          key={pr.name}
                          type="button"
                          onClick={() => addPresetLabTest(pr)}
                          className="px-2.5 py-1 rounded-full surface-muted border border-c hover:border-violet-500 text-[11px] font-semibold"
                        >
                          + {pr.name.split('(')[0].trim()} ({fmtRs(pr.charge)})
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 items-end">
                    <div className="flex-1 min-w-[180px]">
                      <label className="font-semibold text-secondary-c">Custom Test Name</label>
                      <input value={labCustomName} onChange={(e) => setLabCustomName(e.target.value)} placeholder="Any other lab test..." className="input-c w-full px-3 py-1.5 rounded-xl mt-1" />
                    </div>
                    <div className="w-28">
                      <label className="font-semibold text-secondary-c">Charge (Rs.)</label>
                      <input type="number" value={labCustomCharge} onChange={(e) => setLabCustomCharge(e.target.value)} className="input-c w-full px-2.5 py-1.5 rounded-xl mt-1" />
                    </div>
                    <button type="button" onClick={addCustomLabTest} className="btn-accent px-3 py-1.5 rounded-xl font-bold">
                      + Add Test
                    </button>
                    <div className="w-32">
                      <label className="font-semibold text-secondary-c">Sample Type</label>
                      <input value={labSampleType} onChange={(e) => setLabSampleType(e.target.value)} className="input-c w-full px-2.5 py-1.5 rounded-xl mt-1" />
                    </div>
                  </div>

                  <div className="surface-muted rounded-xl p-3 space-y-2 border border-c">
                    <div className="font-extrabold text-violet-700">Selected Lab Tests, Individual Charges &amp; Results ({labTests.length})</div>
                    {labTests.map((t, idx) => (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center">
                        <input
                          value={t.name}
                          onChange={(e) => {
                            const next = [...labTests];
                            next[idx] = { ...t, name: e.target.value };
                            setLabTests(next);
                          }}
                          className="input-c sm:col-span-4 px-2 py-1.5 rounded-lg font-semibold"
                        />
                        <input
                          type="number"
                          inputMode="numeric"
                          value={t.charge === 0 ? '' : t.charge}
                          onChange={(e) => {
                            const next = [...labTests];
                            next[idx] = { ...t, charge: e.target.value === '' ? 0 : Number(e.target.value) || 0 };
                            syncLabTotal(next);
                          }}
                          className="input-c sm:col-span-2 px-2 py-1.5 rounded-lg font-bold"
                          placeholder="Rs."
                        />
                        <input
                          value={t.result}
                          onChange={(e) => {
                            const next = [...labTests];
                            next[idx] = { ...t, result: e.target.value };
                            setLabTests(next);
                          }}
                          placeholder="Test Result (optional now)"
                          className="input-c sm:col-span-3 px-2 py-1.5 rounded-lg"
                        />
                        <select
                          value={t.status}
                          onChange={(e) => {
                            const next = [...labTests];
                            next[idx] = { ...t, status: e.target.value };
                            setLabTests(next);
                          }}
                          className="input-c sm:col-span-2 px-2 py-1.5 rounded-lg"
                        >
                          <option value="Normal">Normal</option>
                          <option value="Abnormal">Abnormal</option>
                          <option value="Pending">Pending</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => syncLabTotal(labTests.filter((_, i) => i !== idx))}
                          className="sm:col-span-1 text-red-500 p-1 flex justify-center"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {department === 'ULTRASOUND' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="font-semibold text-secondary-c">Ultrasound Type *</label>
                    <div className="flex flex-wrap gap-1.5 my-1.5">
                      {USG_TYPES.map((u) => (
                        <button
                          key={u.name}
                          type="button"
                          onClick={() => {
                            setUsgType(u.name);
                            setCharges(String(u.fee));
                            if (!editingRecord) setPaidAmount(String(u.fee));
                          }}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                            usgType === u.name ? 'btn-accent border-transparent' : 'surface-muted border-c'
                          }`}
                        >
                          {u.name} ({fmtRs(u.fee)})
                        </button>
                      ))}
                    </div>
                    <input required value={usgType} onChange={(e) => setUsgType(e.target.value)} placeholder="Ultrasound type..." className="input-c w-full px-3 py-2 rounded-xl" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-secondary-c">Scan Findings</label>
                      <textarea rows={2} value={usgFindings} onChange={(e) => setUsgFindings(e.target.value)} placeholder="Detailed ultrasound observations..." className="input-c w-full px-3 py-2 rounded-xl mt-1" />
                    </div>
                    <div>
                      <label className="font-semibold text-secondary-c">Impression / Conclusion</label>
                      <textarea rows={2} value={usgImpression} onChange={(e) => setUsgImpression(e.target.value)} placeholder="Final clinical impression..." className="input-c w-full px-3 py-2 rounded-xl mt-1" />
                    </div>
                  </div>
                </div>
              )}

              {department === 'OPERATION' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="font-semibold text-secondary-c">Operation Type / Operation Name *</label>
                    <div className="flex flex-wrap gap-1.5 my-1.5">
                      {OPERATION_PRESETS.map((o) => (
                        <button
                          key={o.name}
                          type="button"
                          onClick={() => {
                            setOpName(o.name);
                            setCharges(String(o.fee));
                            if (!editingRecord) setPaidAmount(String(o.fee));
                          }}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                            opName === o.name ? 'btn-accent border-transparent' : 'surface-muted border-c'
                          }`}
                        >
                          {o.name} ({fmtRs(o.fee)})
                        </button>
                      ))}
                    </div>
                    <input required value={opName} onChange={(e) => setOpName(e.target.value)} placeholder="Operation / Surgery Name" className="input-c w-full px-3 py-2 rounded-xl" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="font-semibold text-secondary-c">Anesthesia Type</label>
                      <select value={opAnesthesiaType} onChange={(e) => setOpAnesthesiaType(e.target.value)} className="input-c w-full px-3 py-2 rounded-xl mt-1">
                        <option value="Spinal">Spinal</option>
                        <option value="General">General</option>
                        <option value="Local">Local</option>
                        <option value="Epidural">Epidural</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold text-secondary-c">Anesthetist Name</label>
                      <input value={opAnesthetist} onChange={(e) => setOpAnesthetist(e.target.value)} placeholder="Dr. ..." className="input-c w-full px-3 py-2 rounded-xl mt-1" />
                    </div>
                    <div>
                      <label className="font-semibold text-secondary-c">OT Room / Ward</label>
                      <input value={opOtRoom} onChange={(e) => setOpOtRoom(e.target.value)} className="input-c w-full px-3 py-2 rounded-xl mt-1" />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-secondary-c">Pre-Op History &amp; Notes</label>
                      <textarea rows={2} value={opPreNotes} onChange={(e) => setOpPreNotes(e.target.value)} className="input-c w-full px-3 py-2 rounded-xl mt-1" />
                    </div>
                    <div>
                      <label className="font-semibold text-secondary-c">Post-Op / Recovery Notes</label>
                      <textarea rows={2} value={opPostNotes} onChange={(e) => setOpPostNotes(e.target.value)} className="input-c w-full px-3 py-2 rounded-xl mt-1" />
                    </div>
                  </div>
                </div>
              )}

              {department === 'SVD' && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="font-semibold text-secondary-c">Delivery Type (SVD / Normal Delivery) *</label>
                    <div className="flex flex-wrap gap-1.5 my-1.5">
                      {SVD_TYPES.map((s) => (
                        <button
                          key={s.name}
                          type="button"
                          onClick={() => {
                            setSvdType(s.name);
                            setCharges(String(s.fee));
                            if (!editingRecord) setPaidAmount(String(s.fee));
                          }}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                            svdType === s.name ? 'btn-accent border-transparent' : 'surface-muted border-c'
                          }`}
                        >
                          {s.name} ({fmtRs(s.fee)})
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <div>
                      <label className="font-semibold text-secondary-c">Baby Gender</label>
                      <select value={svdBabyGender} onChange={(e) => setSvdBabyGender(e.target.value)} className="input-c w-full px-2.5 py-2 rounded-xl mt-1">
                        <option value="Baby Boy">Baby Boy</option>
                        <option value="Baby Girl">Baby Girl</option>
                        <option value="Twins">Twins</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold text-secondary-c">Baby Weight</label>
                      <input value={svdBabyWeight} onChange={(e) => setSvdBabyWeight(e.target.value)} placeholder="3.0 kg" className="input-c w-full px-2.5 py-2 rounded-xl mt-1" />
                    </div>
                    <div>
                      <label className="font-semibold text-secondary-c">Delivery Time</label>
                      <input value={svdTime} onChange={(e) => setSvdTime(e.target.value)} placeholder="10:30 AM" className="input-c w-full px-2.5 py-2 rounded-xl mt-1" />
                    </div>
                    <div>
                      <label className="font-semibold text-secondary-c">APGAR Score</label>
                      <input value={svdApgar} onChange={(e) => setSvdApgar(e.target.value)} placeholder="9/10" className="input-c w-full px-2.5 py-2 rounded-xl mt-1" />
                    </div>
                    <div>
                      <label className="font-semibold text-secondary-c">Ward / Room</label>
                      <input value={svdWard} onChange={(e) => setSvdWard(e.target.value)} className="input-c w-full px-2.5 py-2 rounded-xl mt-1" />
                    </div>
                  </div>
                  <div>
                    <label className="font-semibold text-secondary-c">Maternity / Delivery Notes</label>
                    <textarea rows={2} value={svdNotes} onChange={(e) => setSvdNotes(e.target.value)} placeholder="Mother & newborn condition..." className="input-c w-full px-3 py-2 rounded-xl mt-1" />
                  </div>
                </div>
              )}

              {department === 'NEBULIZATION' && (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <div className="sm:col-span-2">
                      <label className="font-semibold text-secondary-c">Nebulization Solution Used *</label>
                      <select value={nebSolution} onChange={(e) => setNebSolution(e.target.value)} className="input-c w-full px-3 py-2 rounded-xl mt-1">
                        {NEB_SOLUTIONS.map((sol) => (
                          <option key={sol} value={sol}>
                            {sol}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold text-secondary-c">Sessions Count</label>
                      <input
                        type="number"
                        min={1}
                        value={nebSessions}
                        onChange={(e) => {
                          setNebSessions(e.target.value);
                          const tot = (Number(e.target.value) || 1) * (Number(nebRate) || 0);
                          setCharges(String(tot));
                          if (!editingRecord) setPaidAmount(String(tot));
                        }}
                        className="input-c w-full px-3 py-2 rounded-xl mt-1"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-secondary-c">Charge / Session (Rs.)</label>
                      <input
                        type="number"
                        min={0}
                        value={nebRate}
                        onChange={(e) => {
                          setNebRate(e.target.value);
                          const tot = (Number(nebSessions) || 1) * (Number(e.target.value) || 0);
                          setCharges(String(tot));
                          if (!editingRecord) setPaidAmount(String(tot));
                        }}
                        className="input-c w-full px-3 py-2 rounded-xl mt-1"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Slot 4: Billing, Received, Remaining Udhaar Balance */}
              <div className="surface-muted rounded-2xl p-3.5 border border-c space-y-2.5 text-xs">
                <div className="font-extrabold text-primary-c">Charges, Received Payment &amp; Remaining Balance (Udhaar)</div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  <div>
                    <label className="font-semibold text-secondary-c">Agreed Charges (Rs.) *</label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={charges}
                      onChange={(e) => setCharges(e.target.value)}
                      className="input-c w-full px-3 py-2 rounded-xl mt-1 font-extrabold"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-secondary-c">Discount (Rs.)</label>
                    <input
                      type="number"
                      min={0}
                      value={discountAmount}
                      onChange={(e) => setDiscountAmount(e.target.value)}
                      className="input-c w-full px-3 py-2 rounded-xl mt-1"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-secondary-c">Amount Received (Rs.) *</label>
                    <input
                      type="number"
                      required
                      min={0}
                      max={netChargesCalc}
                      value={paidAmount}
                      onChange={(e) => setPaidAmount(e.target.value)}
                      className="input-c w-full px-3 py-2 rounded-xl mt-1 font-extrabold text-emerald-700"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-secondary-c">Remaining Udhaar</label>
                    <div
                      className={`px-3 py-2 rounded-xl mt-1 font-extrabold border border-c ${
                        duePreview > 0 ? 'bg-red-500/10 text-red-600' : 'bg-emerald-500/10 text-emerald-700'
                      }`}
                    >
                      {fmtRs(duePreview)}
                    </div>
                  </div>
                  <div>
                    <label className="font-semibold text-secondary-c">Payment Method</label>
                    <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="input-c w-full px-2.5 py-2 rounded-xl mt-1">
                      <option value="CASH">Cash</option>
                      <option value="EASYPAISA">EasyPaisa</option>
                      <option value="JAZZCASH">JazzCash</option>
                      <option value="BANK">Bank Transfer</option>
                      <option value="CREDIT">Full Udhaar</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="font-semibold text-secondary-c">Additional Notes (Optional)</label>
                  <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Any remark..." className="input-c w-full px-3 py-1.5 rounded-xl mt-1" />
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-c flex items-center justify-between gap-2">
              <div className="text-[11px] text-muted-c">
                {duePreview > 0
                  ? `Baqaya ${fmtRs(duePreview)} khud-ba-khud Credit / Udhaar Khata mein add ho jayega.`
                  : 'Full payment received — Patient Timeline & Daily Collection update hogi.'}
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl border border-c text-xs font-semibold">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-accent px-5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  {saving ? 'Saving...' : editingRecord ? 'Save Changes' : `Save ${meta.short} Record`}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
