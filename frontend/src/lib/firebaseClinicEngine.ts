import { doc, writeBatch, type Firestore } from 'firebase/firestore';
import type { AuthUser, UserRole } from './api';
import { isNetworkReachable } from './liveUpdater';

export interface FirebaseEngineHelpers {
  getAllDocs: <T = any>(db: Firestore, colName: string) => Promise<T[]>;
  getClinicSettings: (db: Firestore) => Promise<Record<string, any>>;
  commitFast: (wb: ReturnType<typeof writeBatch>) => Promise<void>;
  makeFastId: () => number;
  getPktIsoNow: () => string;
  getPktToday: () => string;
  getPktDateOffset: (daysDelta: number) => string;
  roundMoney: (n: number) => number;
  hashPasswordWeb: (password: string) => Promise<string>;
  buildAuditRecord: (entry: {
    user?: AuthUser | null;
    actorName?: string;
    actorRole?: string;
    module: string;
    action: string;
    entityType: string;
    entityId?: string | number;
    summary: string;
    before?: unknown;
    after?: unknown;
  }) => { id: number; data: Record<string, any> };
  assertRole: (user: AuthUser, roles: UserRole[]) => void;
}

const VALID_DEPARTMENTS = ['OPD', 'LAB', 'ULTRASOUND', 'OPERATION', 'SVD', 'NEBULIZATION', 'GENERAL_UDHAAR'] as const;
const VALID_EXPENSE_DEPTS = ['PHARMACY', 'OPD', 'LAB', 'ULTRASOUND', 'OPERATION', 'SVD', 'NEBULIZATION', 'GENERAL_CLINIC'] as const;
const DEPT_PREFIX: Record<string, string> = {
  OPD: 'OPD',
  LAB: 'LAB',
  ULTRASOUND: 'USG',
  OPERATION: 'OPR',
  SVD: 'SVD',
  NEBULIZATION: 'NEB',
  GENERAL_UDHAAR: 'UDH',
};

export function maskCnicWeb(cnic: string | undefined | null, user: AuthUser): string {
  const clean = String(cnic || '').trim();
  if (!clean) return '';
  if (user.role === 'OWNER' || user.role === 'PARTNER' || user.canViewCnic) {
    return clean;
  }
  return `*****-*******-${clean.slice(-1)}`;
}

function resolveClinicDateRange(
  period: string,
  fromQ: string | null,
  toQ: string | null,
  h: FirebaseEngineHelpers
) {
  const today = h.getPktToday();
  const p = (period || 'monthly').toLowerCase();
  if (p === 'daily' || p === 'today') return { from: today, to: today, label: `Today (${today})` };
  if (p === 'weekly') return { from: h.getPktDateOffset(-6), to: today, label: 'Last 7 Days' };
  if (p === 'yearly') return { from: `${today.slice(0, 4)}-01-01`, to: today, label: `Year ${today.slice(0, 4)}` };
  if (p === 'all') return { from: '2020-01-01', to: '2099-12-31', label: 'All Time' };
  if (p === 'custom' && fromQ && toQ) return { from: fromQ, to: toQ, label: `${fromQ} to ${toQ}` };
  return { from: `${today.slice(0, 7)}-01`, to: today, label: `Month (${today.slice(0, 7)})` };
}

let phase2SeedDone = false;
let phase2SeedPromise: Promise<void> | null = null;

export async function ensurePhase2FirestoreSeeded(db: Firestore, h: FirebaseEngineHelpers): Promise<void> {
  if (phase2SeedDone) return;
  if (!isNetworkReachable()) return;
  if (phase2SeedPromise) return phase2SeedPromise;
  phase2SeedPromise = (async () => {
    try {
      const [users, clinicRecs, settings] = await Promise.all([
        h.getAllDocs(db, 'users'),
        h.getAllDocs(db, 'clinic_records'),
        h.getClinicSettings(db),
      ]);

      const hasPartner = users.some((u) => String(u.username || '').toLowerCase() === 'partner');
      const hasReception = users.some((u) => String(u.username || '').toLowerCase() === 'reception');
      const needsClinicSeed = clinicRecs.length === 0;
      const needsPartnerSettings = !settings.partner_name;

      if (settings.phase2_seeded === true || (hasPartner && hasReception && !needsClinicSeed && !needsPartnerSettings)) {
        phase2SeedDone = true;
        return;
      }
      if (!isNetworkReachable()) {
        phase2SeedPromise = null;
        return;
      }

      const now = h.getPktIsoNow();
      const today = h.getPktToday();
      const wb = writeBatch(db);

      // 1. Update Clinic Settings with Partner Split Defaults + Phase 2 Subtitle
      if (needsPartnerSettings) {
        wb.set(
          doc(db, 'settings', 'clinic'),
          {
            clinic_subtitle: 'Complete Clinic, Maternity Home & Pharmacy ERP',
            partner_name: 'Dr. Tariq (Business Partner)',
            owner_share_pct: 50,
            partner_share_pct: 50,
            phase2_seeded: true,
          },
          { merge: true }
        );
      }

      // 2. Activate All Phase 2 Modules in Registry
      const mods = [
        { code: 'PHARMACY', name: 'Pharmacy & Stock ERP', phase: 1, description: 'FEFO POS, A-Z inventory, purchases, returns & cash closing', is_enabled: 1, enabled_at: now },
        { code: 'OPD', name: 'OPD Management', phase: 2, description: 'Outpatient Parchi, complaint, diagnosis, structured Rx & history', is_enabled: 1, enabled_at: now },
        { code: 'LAB', name: 'Laboratory Management', phase: 2, description: 'Multi-test lab billing, per-test charges, results & reports', is_enabled: 1, enabled_at: now },
        { code: 'ULTRASOUND', name: 'Ultrasound Management', phase: 2, description: 'Obstetric, pelvic & abdominal ultrasound scans & reports', is_enabled: 1, enabled_at: now },
        { code: 'OPERATION', name: 'Operation / Surgery', phase: 2, description: 'Surgeries, CNIC records, charges/paid/due & surgical history', is_enabled: 1, enabled_at: now },
        { code: 'SVD', name: 'Normal Delivery (SVD)', phase: 2, description: 'Spontaneous Vaginal Delivery & maternity records & reports', is_enabled: 1, enabled_at: now },
        { code: 'NEBULIZATION', name: 'Nebulization Management', phase: 2, description: 'Daily nebulization sessions, solution tracking & reports', is_enabled: 1, enabled_at: now },
        { code: 'PATIENTS', name: 'Unified Patient History', phase: 2, description: 'Complete chronological patient timeline across all departments', is_enabled: 1, enabled_at: now },
        { code: 'UDHAAR', name: 'Credit / Udhaar Khata', phase: 2, description: 'Centralized multi-department receivable & installment ledger', is_enabled: 1, enabled_at: now },
        { code: 'EXPENSES', name: 'Expenses & Partner Profit', phase: 2, description: 'Department expenses, combined P&L & Owner/Partner split', is_enabled: 1, enabled_at: now },
      ];
      for (const m of mods) wb.set(doc(db, 'modules', m.code), m, { merge: true });

      // 3. Seed Partner & Clinic Reception accounts if missing
      if (!hasPartner) {
        const partnerPass = await h.hashPasswordWeb('Partner@123');
        wb.set(doc(db, 'users', '4'), {
          id: 4,
          branch_id: 1,
          username: 'partner',
          full_name: 'Dr. Tariq (Business Partner)',
          role: 'PARTNER',
          phone: '0300-4455661',
          password_hash: partnerPass,
          preferred_theme: 'indigo',
          max_discount_pct: 100,
          allowed_modules: [],
          can_view_cnic: 1,
          is_active: 1,
          failed_attempts: 0,
          locked_until: null,
          created_by: 1,
          created_at: now,
          updated_at: now,
        });
      }
      if (!hasReception) {
        const recPass = await h.hashPasswordWeb('Reception@123');
        wb.set(doc(db, 'users', '5'), {
          id: 5,
          branch_id: 1,
          username: 'reception',
          full_name: 'Sana (Clinic Reception)',
          role: 'RECEPTION_CLINIC',
          phone: '0302-7788991',
          password_hash: recPass,
          preferred_theme: 'paper',
          max_discount_pct: 5,
          allowed_modules: [],
          can_view_cnic: 1,
          is_active: 1,
          failed_attempts: 0,
          locked_until: null,
          created_by: 1,
          created_at: now,
          updated_at: now,
        });
      }

      // 4. Seed Sample Clinic Patients, Multi-Visit Timeline Records & Department Expenses if empty
      if (needsClinicSeed) {
        const existingPatients = await h.getAllDocs(db, 'patients');
        const nextPatIdBase = Math.max(10, ...existingPatients.map((p) => Number(p.id || 0))) + 1;

        const seedPatients = [
          {
            id: nextPatIdBase,
            branch_id: 1,
            patient_code: `PT-${1000 + nextPatIdBase}`,
            full_name: 'Amina Bibi',
            phone: '0300-6543210',
            cnic: '33201-4587912-2',
            guardian_name: 'W/O Muhammad Arshad',
            gender: 'Female',
            age: 28,
            address: 'Mohallah Islam Nagar, Ahmedpur Sial',
            blood_group: 'B+',
            allergies: 'None',
            balance_due: 10000,
            notes: 'Maternity & C-Section patient',
            is_active: 1,
            created_by: 1,
            created_at: now,
            updated_at: now,
          },
          {
            id: nextPatIdBase + 1,
            branch_id: 1,
            patient_code: `PT-${1001 + nextPatIdBase}`,
            full_name: 'Muhammad Imran',
            phone: '0301-9876543',
            cnic: '33201-7845123-1',
            guardian_name: 'S/O Abdul Majeed',
            gender: 'Male',
            age: 42,
            address: 'Chak 12, Garh Maharaja Road',
            blood_group: 'O+',
            allergies: 'Penicillin (Mild Rash)',
            balance_due: 300,
            notes: 'Multi-visit OPD + Lab + Ultrasound history',
            is_active: 1,
            created_by: 1,
            created_at: now,
            updated_at: now,
          },
          {
            id: nextPatIdBase + 2,
            branch_id: 1,
            patient_code: `PT-${1002 + nextPatIdBase}`,
            full_name: 'Sadia Parveen',
            phone: '0345-2211334',
            cnic: '33201-9912345-4',
            guardian_name: 'W/O Kamran Ali',
            gender: 'Female',
            age: 26,
            address: 'Main Bazar, Ahmedpur Sial',
            blood_group: 'A+',
            allergies: 'None',
            balance_due: 3000,
            notes: 'Normal Delivery (SVD) patient',
            is_active: 1,
            created_by: 1,
            created_at: now,
            updated_at: now,
          },
          {
            id: nextPatIdBase + 3,
            branch_id: 1,
            patient_code: `PT-${1003 + nextPatIdBase}`,
            full_name: 'Zain Ali (Child)',
            phone: '0321-5544332',
            cnic: '33201-1122334-1',
            guardian_name: 'S/O Tariq Mehmood',
            gender: 'Male',
            age: 6,
            address: 'Shorkot Road, Ahmedpur Sial',
            blood_group: 'O+',
            allergies: 'Dust / Cold Air',
            balance_due: 0,
            notes: 'Pediatric Nebulization & OPD patient',
            is_active: 1,
            created_by: 1,
            created_at: now,
            updated_at: now,
          },
        ];

        for (const sp of seedPatients) {
          wb.set(doc(db, 'patients', String(sp.id)), sp);
        }

        const [pAmina, pImran, pSadia, pZain] = seedPatients;
        const records = [
          {
            id: 2001,
            record_no: `OPD-${h.getPktDateOffset(-10).replace(/-/g, '')}-001`,
            department: 'OPD',
            visit_date: h.getPktDateOffset(-10),
            patient_id: pImran.id,
            patient_name: pImran.full_name,
            patient_phone: pImran.phone,
            patient_cnic: pImran.cnic,
            patient_age: pImran.age,
            patient_gender: pImran.gender,
            title: 'High Fever, Cough & Body Aches — Suspected Enteric Fever',
            doctor_name: 'Dr. Manzar',
            charges: 500,
            discount_amount: 0,
            net_charges: 500,
            paid_amount: 500,
            due_amount: 0,
            payment_method: 'CASH',
            payment_status: 'PAID',
            details: {
              tokenNo: 'OPD-01',
              complaint: 'Fever (102°F) for 3 days, dry cough, body aches',
              diagnosis: 'Acute Febrile Illness / Suspected Enteric Fever',
              vitals: { bp: '125/80', temp: '102 F', pulse: '92 bpm', weight: '74 kg' },
              prescriptions: [
                { medicine: 'Panadol 500mg Tab', dose: '1 + 1 + 1', duration: '5 Days', notes: 'After meal' },
                { medicine: 'Azomax 500mg Cap', dose: '1 OD', duration: '3 Days', notes: 'Before meal' },
                { medicine: 'Risek 20mg Cap', dose: '1 OD', duration: '5 Days', notes: 'Before breakfast' },
              ],
              advice: 'CBC + Typhidot lab test advised if fever persists after 3 days.',
              followUpDate: h.getPktDateOffset(-5),
            },
          },
          {
            id: 2002,
            record_no: `LAB-${h.getPktDateOffset(-5).replace(/-/g, '')}-001`,
            department: 'LAB',
            visit_date: h.getPktDateOffset(-5),
            patient_id: pImran.id,
            patient_name: pImran.full_name,
            patient_phone: pImran.phone,
            patient_cnic: pImran.cnic,
            patient_age: pImran.age,
            patient_gender: pImran.gender,
            title: 'CBC, Typhidot IgM/IgG, Blood Sugar Random',
            doctor_name: 'Dr. Manzar',
            charges: 1800,
            discount_amount: 0,
            net_charges: 1800,
            paid_amount: 1500,
            due_amount: 300,
            payment_method: 'CASH',
            payment_status: 'PARTIAL',
            details: {
              tests: [
                { name: 'CBC (Complete Blood Count)', charge: 600, result: 'Hb 13.8 g/dL, WBC 9,200', normalRange: 'Hb 13-17 / WBC 4-11k', status: 'Normal' },
                { name: 'Typhidot (IgM / IgG)', charge: 1000, result: 'IgM Weakly Positive', normalRange: 'Negative', status: 'Abnormal' },
                { name: 'Blood Sugar Random (BSR)', charge: 200, result: '118 mg/dL', normalRange: '70-140 mg/dL', status: 'Normal' },
              ],
              sampleType: 'Venous Blood',
              referredBy: 'Dr. Manzar',
              reportNotes: 'Reviewed on follow-up visit.',
            },
          },
          {
            id: 2003,
            record_no: `OPD-${today.replace(/-/g, '')}-001`,
            department: 'OPD',
            visit_date: today,
            patient_id: pImran.id,
            patient_name: pImran.full_name,
            patient_phone: pImran.phone,
            patient_cnic: pImran.cnic,
            patient_age: pImran.age,
            patient_gender: pImran.gender,
            title: 'Follow-up Visit — Fever Subsided, Recovery Check',
            doctor_name: 'Dr. Manzar',
            charges: 500,
            discount_amount: 0,
            net_charges: 500,
            paid_amount: 500,
            due_amount: 0,
            payment_method: 'CASH',
            payment_status: 'PAID',
            details: {
              tokenNo: 'OPD-04',
              complaint: 'Follow-up after lab test; fever resolved, mild weakness',
              diagnosis: 'Recovering Enteric Fever',
              vitals: { bp: '120/80', temp: '98.6 F', pulse: '78 bpm', weight: '74 kg' },
              prescriptions: [
                { medicine: 'Surbex-Z Tab', dose: '1 OD', duration: '15 Days', notes: 'After lunch' },
                { medicine: 'ORS Sachet', dose: '1 Sachet in 1L water', duration: '3 Days', notes: 'Oral hydration' },
              ],
              advice: 'Soft diet and complete course.',
            },
          },
          {
            id: 2004,
            record_no: `USG-${h.getPktDateOffset(-3).replace(/-/g, '')}-001`,
            department: 'ULTRASOUND',
            visit_date: h.getPktDateOffset(-3),
            patient_id: pAmina.id,
            patient_name: pAmina.full_name,
            patient_phone: pAmina.phone,
            patient_cnic: pAmina.cnic,
            patient_age: pAmina.age,
            patient_gender: pAmina.gender,
            title: 'Obstetric / Pregnancy Ultrasound (38 Weeks)',
            doctor_name: 'Dr. Manzar',
            charges: 1500,
            discount_amount: 0,
            net_charges: 1500,
            paid_amount: 1500,
            due_amount: 0,
            payment_method: 'CASH',
            payment_status: 'PAID',
            details: {
              scanType: 'Obstetric / Pregnancy Scan',
              findings: 'Single alive intrauterine fetus, cephalic presentation, FHR 144 bpm, adequate liquor.',
              impression: '38 Weeks 2 Days Healthy Pregnancy.',
              referredBy: 'Dr. Manzar',
            },
          },
          {
            id: 2005,
            record_no: `OPR-${today.replace(/-/g, '')}-001`,
            department: 'OPERATION',
            visit_date: today,
            patient_id: pAmina.id,
            patient_name: pAmina.full_name,
            patient_phone: pAmina.phone,
            patient_cnic: pAmina.cnic,
            patient_age: pAmina.age,
            patient_gender: pAmina.gender,
            title: 'C-Section (LSCS) — Elective Lower Segment Caesarean',
            doctor_name: 'Dr. Manzar',
            charges: 45000,
            discount_amount: 0,
            net_charges: 45000,
            paid_amount: 35000,
            due_amount: 10000,
            payment_method: 'CASH',
            payment_status: 'PARTIAL',
            details: {
              operationName: 'C-Section (LSCS)',
              surgeonName: 'Dr. Manzar',
              anesthetist: 'Dr. Salman (Spinal Anesthesia)',
              otRoom: 'OT-1 (Main)',
              anesthesiaType: 'Spinal',
              preOpNotes: 'Previous 1 C-Section; vitals stable.',
              postOpNotes: 'Healthy baby boy delivered (3.2 kg). Mother stable.',
              admissionDate: today,
            },
          },
          {
            id: 2006,
            record_no: `SVD-${today.replace(/-/g, '')}-001`,
            department: 'SVD',
            visit_date: today,
            patient_id: pSadia.id,
            patient_name: pSadia.full_name,
            patient_phone: pSadia.phone,
            patient_cnic: pSadia.cnic,
            patient_age: pSadia.age,
            patient_gender: pSadia.gender,
            title: 'Normal Delivery (SVD) — Healthy Baby Girl',
            doctor_name: 'Dr. Manzar',
            charges: 18000,
            discount_amount: 0,
            net_charges: 18000,
            paid_amount: 15000,
            due_amount: 3000,
            payment_method: 'CASH',
            payment_status: 'PARTIAL',
            details: {
              deliveryType: 'SVD / Normal Delivery',
              husbandName: 'Kamran Ali',
              babyGender: 'Baby Girl',
              babyWeightKg: '3.0 kg',
              deliveryTime: '09:40 AM',
              apgarScore: '9/10',
              wardRoom: 'Maternity Room 2',
              deliveryNotes: 'Uncomplicated spontaneous vaginal delivery.',
            },
          },
          {
            id: 2007,
            record_no: `LAB-${today.replace(/-/g, '')}-001`,
            department: 'LAB',
            visit_date: today,
            patient_id: pSadia.id,
            patient_name: pSadia.full_name,
            patient_phone: pSadia.phone,
            patient_cnic: pSadia.cnic,
            patient_age: pSadia.age,
            patient_gender: pSadia.gender,
            title: 'Hb%, Blood Group, Hepatitis B & C Screening',
            doctor_name: 'Dr. Manzar',
            charges: 1600,
            discount_amount: 0,
            net_charges: 1600,
            paid_amount: 1600,
            due_amount: 0,
            payment_method: 'CASH',
            payment_status: 'PAID',
            details: {
              tests: [
                { name: 'Hemoglobin (Hb%)', charge: 400, result: '11.4 g/dL', normalRange: '11.5-15.5 g/dL', status: 'Normal' },
                { name: 'Blood Grouping (ABO/Rh)', charge: 400, result: 'A Positive', normalRange: '-', status: 'Normal' },
                { name: 'HBsAg & Anti-HCV Screening', charge: 800, result: 'Non-Reactive', normalRange: 'Non-Reactive', status: 'Normal' },
              ],
              sampleType: 'Blood',
              referredBy: 'Dr. Manzar',
            },
          },
          {
            id: 2008,
            record_no: `USG-${today.replace(/-/g, '')}-001`,
            department: 'ULTRASOUND',
            visit_date: today,
            patient_id: pImran.id,
            patient_name: pImran.full_name,
            patient_phone: pImran.phone,
            patient_cnic: pImran.cnic,
            patient_age: pImran.age,
            patient_gender: pImran.gender,
            title: 'Abdominal Ultrasound (Liver, Gallbladder & Kidneys)',
            doctor_name: 'Dr. Manzar',
            charges: 1500,
            discount_amount: 0,
            net_charges: 1500,
            paid_amount: 1500,
            due_amount: 0,
            payment_method: 'CASH',
            payment_status: 'PAID',
            details: {
              scanType: 'Abdominal Ultrasound',
              findings: 'Liver normal size and echotexture. Gallbladder clear. Kidneys normal.',
              impression: 'Normal Abdominal Scan.',
              referredBy: 'Dr. Manzar',
            },
          },
          {
            id: 2009,
            record_no: `NEB-${today.replace(/-/g, '')}-001`,
            department: 'NEBULIZATION',
            visit_date: today,
            patient_id: pZain.id,
            patient_name: pZain.full_name,
            patient_phone: pZain.phone,
            patient_cnic: pZain.cnic,
            patient_age: pZain.age,
            patient_gender: pZain.gender,
            title: 'Ventolin + Normal Saline (2 Sessions)',
            doctor_name: 'Dr. Manzar',
            charges: 400,
            discount_amount: 0,
            net_charges: 400,
            paid_amount: 400,
            due_amount: 0,
            payment_method: 'CASH',
            payment_status: 'PAID',
            details: {
              solutionUsed: 'Ventolin 0.5ml + Normal Saline 2ml',
              sessionsCount: 2,
              chargePerSession: 200,
              durationMins: 15,
              notes: 'Wheezing improved clearly.',
            },
          },
        ];

        for (const r of records) {
          wb.set(doc(db, 'clinic_records', String(r.id)), {
            ...r,
            branch_id: 1,
            details_json: JSON.stringify(r.details),
            notes: '',
            is_deleted: 0,
            deleted_at: null,
            deleted_by: null,
            entered_by: 1,
            entered_by_name: 'Dr. Manzar (Owner)',
            created_at: now,
            updated_at: now,
          });
        }

        const expenses = [
          { id: 3001, expense_date: today, department: 'LAB', category: 'Lab Reagents / Kits', description: 'CBC Reagents & Typhidot Screening Kits', amount: 2400, paid_to: 'Lahore Lab Supplies' },
          { id: 3002, expense_date: today, department: 'OPERATION', category: 'OT / Delivery Consumables', description: 'Sterile OT Gown, Gloves & Suture Pack', amount: 4500, paid_to: 'Al-Shifa Surgical Depot' },
          { id: 3003, expense_date: today, department: 'SVD', category: 'OT / Delivery Consumables', description: 'Maternity Delivery Kit & Sterile Pads', amount: 1800, paid_to: 'Al-Shifa Surgical Depot' },
          { id: 3004, expense_date: today, department: 'GENERAL_CLINIC', category: 'Electricity / Generator / Fuel', description: 'Clinic Generator Diesel & Daily Utility', amount: 2200, paid_to: 'PSO Petrol Pump' },
          { id: 3005, expense_date: h.getPktDateOffset(-2), department: 'ULTRASOUND', category: 'Ultrasound Gel / Paper', description: 'Thermal Sony USG Paper Roll & Gel', amount: 1500, paid_to: 'Multan Med Mart' },
          { id: 3006, expense_date: h.getPktDateOffset(-2), department: 'PHARMACY', category: 'Cleaning & Supplies', description: 'Thermal Printer Rolls & Medicine Envelopes', amount: 950, paid_to: 'Local Stationery' },
        ];
        for (const e of expenses) {
          wb.set(doc(db, 'clinic_expenses', String(e.id)), {
            ...e,
            branch_id: 1,
            payment_method: 'CASH',
            notes: '',
            is_deleted: 0,
            deleted_at: null,
            deleted_by: null,
            entered_by: 1,
            entered_by_name: 'Dr. Manzar (Owner)',
            created_at: now,
          });
        }
      }

      await h.commitFast(wb);
      phase2SeedDone = true;
    } catch (err) {
      console.error('Phase 2 Firestore seed check warning:', err);
      phase2SeedPromise = null;
    }
  })();
  return phase2SeedPromise;
}

async function buildCloudFinancialSummary(
  db: Firestore,
  from: string,
  to: string,
  h: FirebaseEngineHelpers
) {
  const [invoices, clinicRecs, expenses, settings] = await Promise.all([
    h.getAllDocs(db, 'invoices'),
    h.getAllDocs(db, 'clinic_records'),
    h.getAllDocs(db, 'clinic_expenses'),
    h.getClinicSettings(db),
  ]);

  const depts = [
    { code: 'PHARMACY', name: 'Pharmacy & Medicine Sales' },
    { code: 'OPD', name: 'OPD (Outpatient)' },
    { code: 'LAB', name: 'Laboratory Tests' },
    { code: 'ULTRASOUND', name: 'Ultrasound Scans' },
    { code: 'OPERATION', name: 'Operation / Surgery' },
    { code: 'SVD', name: 'Normal Delivery (SVD)' },
    { code: 'NEBULIZATION', name: 'Nebulization' },
    { code: 'GENERAL_CLINIC', name: 'General Clinic Overhead' },
  ];

  const validInvs = invoices.filter(
    (i) => i.sale_type === 'RETAIL' && i.payment_status !== 'CANCELLED' && i.sale_date >= from && i.sale_date <= to
  );
  const validClinic = clinicRecs.filter(
    (r) => !r.is_deleted && r.department !== 'GENERAL_UDHAAR' && r.visit_date >= from && r.visit_date <= to
  );
  const validExp = expenses.filter((e) => !e.is_deleted && e.expense_date >= from && e.expense_date <= to);

  const departments = depts.map((d) => {
    const expense = h.roundMoney(validExp.filter((e) => e.department === d.code).reduce((s, e) => s + Number(e.amount || 0), 0));
    if (d.code === 'PHARMACY') {
      const billed = h.roundMoney(validInvs.reduce((s, i) => s + Number(i.net_total || 0), 0));
      const collected = h.roundMoney(validInvs.reduce((s, i) => s + Number(i.paid_amount || 0), 0));
      const due = h.roundMoney(validInvs.reduce((s, i) => s + Number(i.due_amount || 0), 0));
      const cogs = h.roundMoney(validInvs.reduce((s, i) => s + Number(i.total_cost || 0), 0));
      return { code: d.code, name: d.name, count: validInvs.length, billed, collected, due, cogs, expense, netProfit: h.roundMoney(billed - cogs - expense) };
    }
    if (d.code === 'GENERAL_CLINIC') {
      return { code: d.code, name: d.name, count: 0, billed: 0, collected: 0, due: 0, cogs: 0, expense, netProfit: h.roundMoney(-expense) };
    }
    const rows = validClinic.filter((r) => r.department === d.code);
    const billed = h.roundMoney(rows.reduce((s, r) => s + Number(r.net_charges || 0), 0));
    const collected = h.roundMoney(rows.reduce((s, r) => s + Number(r.paid_amount || 0), 0));
    const due = h.roundMoney(rows.reduce((s, r) => s + Number(r.due_amount || 0), 0));
    return { code: d.code, name: d.name, count: rows.length, billed, collected, due, cogs: 0, expense, netProfit: h.roundMoney(billed - expense) };
  });

  const totals = {
    totalRecords: departments.reduce((s, d) => s + d.count, 0),
    totalBilled: h.roundMoney(departments.reduce((s, d) => s + d.billed, 0)),
    totalCollected: h.roundMoney(departments.reduce((s, d) => s + d.collected, 0)),
    totalDueInPeriod: h.roundMoney(departments.reduce((s, d) => s + d.due, 0)),
    totalCogs: h.roundMoney(departments.reduce((s, d) => s + d.cogs, 0)),
    totalExpenses: h.roundMoney(departments.reduce((s, d) => s + d.expense, 0)),
    totalNetProfit: h.roundMoney(departments.reduce((s, d) => s + d.netProfit, 0)),
  };

  const partnerName = String(settings.partner_name || 'Dr. Tariq (Business Partner)');
  const ownerSharePct = Number(settings.owner_share_pct ?? 50);
  const partnerSharePct = Number(settings.partner_share_pct ?? 50);

  return {
    departments,
    totals,
    partnerSplit: {
      ownerName: 'Dr. Manzar (Owner)',
      partnerName,
      ownerSharePct,
      partnerSharePct,
      ownerShareAmount: h.roundMoney((totals.totalNetProfit * ownerSharePct) / 100),
      partnerShareAmount: h.roundMoney((totals.totalNetProfit * partnerSharePct) / 100),
    },
  };
}

export async function handleFirebaseClinicAndPatientRoute(
  db: Firestore,
  pathname: string,
  method: string,
  qp: URLSearchParams,
  body: any,
  user: AuthUser,
  h: FirebaseEngineHelpers
): Promise<{ handled: boolean; data?: any }> {
  // ============================================================
  // A. UNIFIED PATIENTS + COMPLETE TIMELINE + FIFO MULTI-DEPT UDHAAR
  // ============================================================
  if (pathname === '/api/core/patients' && method === 'GET') {
    const q = (qp.get('q') || '').trim().toLowerCase();
    const onlyDue = qp.get('onlyDue') === '1';
    const [patsRaw, clinicRecs, invoices] = await Promise.all([
      h.getAllDocs(db, 'patients'),
      h.getAllDocs(db, 'clinic_records'),
      h.getAllDocs(db, 'invoices'),
    ]);

    let pats = patsRaw.filter((p) => p.is_active !== 0);
    if (onlyDue) pats = pats.filter((p) => Number(p.balance_due || 0) > 0);
    if (q) {
      pats = pats.filter(
        (p) =>
          String(p.full_name || '').toLowerCase().includes(q) ||
          String(p.phone || '').toLowerCase().includes(q) ||
          String(p.cnic || '').toLowerCase().includes(q) ||
          String(p.guardian_name || '').toLowerCase().includes(q) ||
          String(p.patient_code || '').toLowerCase().includes(q)
      );
    }

    // O(N) Map pre-indexing so even 100,000+ patients & visits compute in <10ms!
    const visitStats = new Map<number, { count: number; lastDate: string }>();
    for (const r of clinicRecs) {
      if (r.is_deleted || !r.patient_id) continue;
      const pid = Number(r.patient_id);
      const st = visitStats.get(pid) || { count: 0, lastDate: '' };
      st.count += 1;
      const d = String(r.visit_date || '');
      if (d > st.lastDate) st.lastDate = d;
      visitStats.set(pid, st);
    }
    for (const i of invoices) {
      if (i.payment_status === 'CANCELLED' || !i.patient_id) continue;
      const pid = Number(i.patient_id);
      const st = visitStats.get(pid) || { count: 0, lastDate: '' };
      st.count += 1;
      const d = String(i.sale_date || '');
      if (d > st.lastDate) st.lastDate = d;
      visitStats.set(pid, st);
    }

    const enriched = pats.map((p) => {
      const st = visitStats.get(Number(p.id));
      const createdDay = String(p.created_at || '').slice(0, 10);
      const lastDate = st?.lastDate && st.lastDate > createdDay ? st.lastDate : createdDay;
      return {
        ...p,
        cnic: maskCnicWeb(p.cnic, user),
        visit_count: st?.count || 0,
        last_visit_date: lastDate,
      };
    });

    enriched.sort(
      (a, b) =>
        Number(b.balance_due || 0) - Number(a.balance_due || 0) ||
        String(b.last_visit_date).localeCompare(String(a.last_visit_date)) ||
        String(a.full_name).localeCompare(String(b.full_name))
    );
    return { handled: true, data: { patients: enriched.slice(0, 300), totalCount: enriched.length } };
  }

  if (pathname === '/api/core/patients' && method === 'POST') {
    const fullName = String(body.fullName || '').trim();
    if (!fullName) throw new Error('Patient/Customer full name is required.');
    const pats = await h.getAllDocs(db, 'patients');
    const id = h.makeFastId();
    const code = `PT-${1001 + pats.length}`;
    const now = h.getPktIsoNow();
    const cnicClean = String(body.cnic || '').includes('*') ? '' : String(body.cnic || '').trim();
    const rec = {
      id,
      branch_id: 1,
      patient_code: code,
      full_name: fullName,
      phone: String(body.phone || '').trim(),
      cnic: cnicClean,
      guardian_name: String(body.guardianName || '').trim(),
      address: String(body.address || '').trim(),
      blood_group: String(body.bloodGroup || '').trim(),
      allergies: String(body.allergies || '').trim(),
      gender: String(body.gender || 'Unspecified'),
      age: body.age !== null && body.age !== '' && body.age !== undefined ? Number(body.age) : null,
      balance_due: 0,
      notes: String(body.notes || '').trim(),
      is_active: 1,
      created_by: user.id,
      created_at: now,
      updated_at: now,
    };
    const wb = writeBatch(db);
    wb.set(doc(db, 'patients', String(id)), rec);
    const aud = h.buildAuditRecord({
      user,
      module: 'CORE',
      action: 'PATIENT_CREATE',
      entityType: 'PATIENT',
      entityId: id,
      summary: `Registered unified patient ${fullName} (${code})`,
      after: { code, fullName, phone: rec.phone },
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await h.commitFast(wb);
    return { handled: true, data: { ...rec, cnic: maskCnicWeb(rec.cnic, user) } };
  }

  const patPatchMatch = pathname.match(/^\/api\/core\/patients\/(\d+)$/);
  if (patPatchMatch && method === 'PATCH') {
    const id = Number(patPatchMatch[1]);
    const pats = await h.getAllDocs(db, 'patients');
    const existing = pats.find((p) => Number(p.id) === id);
    if (!existing) throw new Error('Patient not found.');
    const updates: Record<string, any> = { updated_at: h.getPktIsoNow() };
    if (body.fullName !== undefined) updates.full_name = String(body.fullName).trim();
    if (body.phone !== undefined) updates.phone = String(body.phone).trim();
    if (body.cnic !== undefined && !String(body.cnic).includes('*')) updates.cnic = String(body.cnic).trim();
    if (body.guardianName !== undefined) updates.guardian_name = String(body.guardianName).trim();
    if (body.address !== undefined) updates.address = String(body.address).trim();
    if (body.bloodGroup !== undefined) updates.blood_group = String(body.bloodGroup).trim();
    if (body.allergies !== undefined) updates.allergies = String(body.allergies).trim();
    if (body.gender !== undefined) updates.gender = String(body.gender);
    if (body.age !== undefined) updates.age = body.age === '' || body.age === null ? null : Number(body.age);
    if (body.notes !== undefined) updates.notes = String(body.notes).trim();

    const wb = writeBatch(db);
    wb.update(doc(db, 'patients', String(id)), updates);
    const aud = h.buildAuditRecord({
      user,
      module: 'CORE',
      action: 'PATIENT_UPDATE',
      entityType: 'PATIENT',
      entityId: id,
      summary: `Updated patient profile ${updates.full_name || existing.full_name}`,
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await h.commitFast(wb);
    return { handled: true, data: { ok: true } };
  }

  if (patPatchMatch && method === 'DELETE') {
    h.assertRole(user, ['OWNER']);
    const id = Number(patPatchMatch[1]);
    const pats = await h.getAllDocs(db, 'patients');
    const existing = pats.find((p) => Number(p.id) === id);
    if (!existing) throw new Error('Patient not found.');
    if (Number(existing.balance_due || 0) > 0) {
      throw new Error(`Cannot archive ${existing.full_name} while Rs. ${existing.balance_due} Udhaar balance is still pending.`);
    }
    const wb = writeBatch(db);
    wb.update(doc(db, 'patients', String(id)), { is_active: 0, updated_at: h.getPktIsoNow() });
    const aud = h.buildAuditRecord({
      user,
      module: 'CORE',
      action: 'PATIENT_SOFT_DELETE',
      entityType: 'PATIENT',
      entityId: id,
      summary: `Archived patient profile ${existing.full_name} (${existing.patient_code})`,
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await h.commitFast(wb);
    return { handled: true, data: { ok: true } };
  }

  const patHistoryMatch = pathname.match(/^\/api\/core\/patients\/(\d+)\/history$/);
  if (patHistoryMatch && method === 'GET') {
    const id = Number(patHistoryMatch[1]);
    const [pats, clinicRecs, invoices, saleItems, payments, users] = await Promise.all([
      h.getAllDocs(db, 'patients'),
      h.getAllDocs(db, 'clinic_records'),
      h.getAllDocs(db, 'invoices'),
      h.getAllDocs(db, 'sale_items'),
      h.getAllDocs(db, 'payments'),
      h.getAllDocs(db, 'users'),
    ]);
    const rawPat = pats.find((p) => Number(p.id) === id);
    if (!rawPat) throw new Error('Patient not found.');

    const userMap = new Map(users.map((u) => [Number(u.id), u.full_name]));
    const patient: any = { ...rawPat, cnic: maskCnicWeb(rawPat.cnic, user) };

    const myClinic = clinicRecs
      .filter((r) => Number(r.patient_id) === id && !r.is_deleted)
      .sort((a, b) => String(b.visit_date + b.created_at).localeCompare(String(a.visit_date + a.created_at)))
      .map((r) => {
        let details = r.details || {};
        if (!r.details && r.details_json) {
          try {
            details = JSON.parse(r.details_json);
          } catch {
            details = {};
          }
        }
        return {
          ...r,
          patient_cnic: maskCnicWeb(r.patient_cnic, user),
          staff_name: r.entered_by_name || userMap.get(Number(r.entered_by)) || '',
          details,
        };
      });

    const myInvs = invoices
      .filter((i) => Number(i.patient_id) === id)
      .sort((a, b) => String(b.sale_date + b.created_at).localeCompare(String(a.sale_date + a.created_at)))
      .map((inv) => {
        const items = saleItems
          .filter((si) => Number(si.invoice_id) === Number(inv.id))
          .map((si) => ({
            medicine_name: si.medicine_name_snapshot || si.medicine_name,
            batch_no: si.batch_no_snapshot || si.batch_no || '',
            unit_sold: si.sale_unit || si.unit_sold || 'Unit',
            qty_sold_units: si.qty_sold_units ?? si.qty_base ?? 0,
            qty_sold_base: si.qty_base ?? si.qty_sold_base ?? 0,
            line_total: si.line_total || 0,
          }));
        return { ...inv, staff_name: userMap.get(Number(inv.created_by)) || '', items };
      });

    const myPays = payments
      .filter((p) => Number(p.patient_id) === id)
      .sort((a, b) => String(b.payment_date + b.created_at).localeCompare(String(a.payment_date + a.created_at)))
      .map((p) => ({ ...p, staff_name: userMap.get(Number(p.created_by)) || '' }));

    const timeline: any[] = [];
    const deptCounts: Record<string, number> = {
      OPD: 0,
      LAB: 0,
      ULTRASOUND: 0,
      OPERATION: 0,
      SVD: 0,
      NEBULIZATION: 0,
      PHARMACY: 0,
      GENERAL_UDHAAR: 0,
    };

    for (const r of myClinic) {
      deptCounts[r.department] = (deptCounts[r.department] || 0) + 1;
      timeline.push({
        uid: `clinic-${r.id}`,
        source: 'CLINIC',
        id: r.id,
        recordNo: r.record_no,
        department: r.department,
        date: r.visit_date,
        createdAt: r.created_at,
        title: r.title,
        doctorName: r.doctor_name,
        charges: Number(r.net_charges || 0),
        paidAmount: Number(r.paid_amount || 0),
        dueAmount: Number(r.due_amount || 0),
        paymentStatus: r.payment_status,
        paymentMethod: r.payment_method,
        staffName: r.staff_name,
        notes: r.notes || '',
        details: r.details,
      });
    }

    for (const inv of myInvs) {
      if (inv.payment_status === 'CANCELLED') continue;
      deptCounts.PHARMACY = (deptCounts.PHARMACY || 0) + 1;
      const medSummary = (inv.items || [])
        .map((it: any) => `${it.medicine_name} (${it.qty_sold_units} ${it.unit_sold})`)
        .join(', ');
      timeline.push({
        uid: `pharma-${inv.id}`,
        source: 'PHARMACY',
        id: inv.id,
        recordNo: inv.invoice_no,
        department: 'PHARMACY',
        date: inv.sale_date,
        createdAt: inv.created_at,
        title: medSummary || `Pharmacy Bill ${inv.invoice_no}`,
        doctorName: 'Pharmacy Counter',
        charges: Number(inv.net_total || 0),
        paidAmount: Number(inv.paid_amount || 0),
        dueAmount: Number(inv.due_amount || 0),
        paymentStatus: inv.payment_status,
        paymentMethod: inv.payment_method,
        staffName: inv.staff_name,
        notes: inv.notes || '',
        details: { items: inv.items || [] },
      });
    }

    timeline.sort((a, b) => String(b.date + b.createdAt).localeCompare(String(a.date + a.createdAt)));

    return {
      handled: true,
      data: {
        patient,
        summary: {
          totalVisits: timeline.length,
          totalBilled: h.roundMoney(timeline.reduce((s, t) => s + Number(t.charges || 0), 0)),
          totalPaid: h.roundMoney(timeline.reduce((s, t) => s + Number(t.paidAmount || 0), 0)),
          balanceDue: h.roundMoney(Number(patient.balance_due || 0)),
          departmentCounts: deptCounts,
        },
        timeline,
        clinicRecords: myClinic,
        invoices: myInvs,
        payments: myPays,
      },
    };
  }

  const collectDueMatch = pathname.match(/^\/api\/core\/patients\/(\d+)\/collect-due$/);
  if (collectDueMatch && method === 'POST') {
    const id = Number(collectDueMatch[1]);
    const payAmt = h.roundMoney(Number(body.amount));
    if (!payAmt || payAmt <= 0) throw new Error('Valid positive payment amount required.');

    const [pats, clinicRecs, invoices] = await Promise.all([
      h.getAllDocs(db, 'patients'),
      h.getAllDocs(db, 'clinic_records'),
      h.getAllDocs(db, 'invoices'),
    ]);
    const pat = pats.find((p) => Number(p.id) === id);
    if (!pat) throw new Error('Customer / Patient not found.');
    if (payAmt > h.roundMoney(Number(pat.balance_due || 0)) + 0.01) {
      throw new Error(`Payment Rs. ${payAmt} exceeds outstanding Udhaar balance Rs. ${pat.balance_due}.`);
    }

    const newBal = Math.max(0, h.roundMoney(Number(pat.balance_due || 0) - payAmt));
    const now = h.getPktIsoNow();
    const payDate = body.paymentDate ? String(body.paymentDate).slice(0, 10) : h.getPktToday();
    const wb = writeBatch(db);
    wb.update(doc(db, 'patients', String(id)), { balance_due: newBal, updated_at: now });

    // Apply FIFO to open clinic records first, then open pharmacy invoices
    let remaining = payAmt;
    const openClinic = clinicRecs
      .filter((r) => Number(r.patient_id) === id && !r.is_deleted && Number(r.due_amount || 0) > 0)
      .sort((a, b) => String(a.visit_date).localeCompare(String(b.visit_date)) || Number(a.id) - Number(b.id));

    for (const r of openClinic) {
      if (remaining <= 0) break;
      const apply = h.roundMoney(Math.min(remaining, Number(r.due_amount)));
      const nextPaid = h.roundMoney(Number(r.paid_amount || 0) + apply);
      const nextDue = Math.max(0, h.roundMoney(Number(r.due_amount) - apply));
      wb.update(doc(db, 'clinic_records', String(r.id)), {
        paid_amount: nextPaid,
        due_amount: nextDue,
        payment_status: nextDue <= 0 ? 'PAID' : 'PARTIAL',
        updated_at: now,
      });
      remaining = h.roundMoney(remaining - apply);
    }

    const openInvs = invoices
      .filter((i) => Number(i.patient_id) === id && Number(i.due_amount || 0) > 0 && ['PARTIAL', 'UNPAID'].includes(i.payment_status))
      .sort((a, b) => Number(a.id) - Number(b.id));

    for (const inv of openInvs) {
      if (remaining <= 0) break;
      const apply = h.roundMoney(Math.min(remaining, Number(inv.due_amount)));
      const nextPaid = h.roundMoney(Number(inv.paid_amount || 0) + apply);
      const nextDue = Math.max(0, h.roundMoney(Number(inv.due_amount) - apply));
      wb.update(doc(db, 'invoices', String(inv.id)), {
        paid_amount: nextPaid,
        due_amount: nextDue,
        payment_status: nextDue <= 0 ? 'PAID' : 'PARTIAL',
      });
      remaining = h.roundMoney(remaining - apply);
    }

    const payId = h.makeFastId();
    wb.set(doc(db, 'payments', String(payId)), {
      id: payId,
      branch_id: 1,
      invoice_id: null,
      clinic_record_id: null,
      department: 'UDHAAR',
      patient_id: id,
      amount: payAmt,
      method: String(body.method || 'CASH').toUpperCase(),
      direction: 'IN',
      payment_date: payDate,
      reference_note: String(body.referenceNote || `Udhaar collection from ${pat.full_name}`),
      created_by: user.id,
      created_at: now,
    });

    const aud = h.buildAuditRecord({
      user,
      module: 'UDHAAR',
      action: 'UDHAAR_COLLECTION',
      entityType: 'PATIENT',
      entityId: id,
      summary: `Collected Rs. ${payAmt} Udhaar from ${pat.full_name} (Remaining: Rs. ${newBal})`,
      before: { balance_due: pat.balance_due },
      after: { balance_due: newBal, collected: payAmt, payment_date: payDate },
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await h.commitFast(wb);
    return { handled: true, data: { patientId: id, paid: payAmt, newBalance: newBal, paymentDate: payDate } };
  }

  // ============================================================
  // B. CLINIC DEPARTMENT RECORDS (/api/clinic/records)
  // ============================================================
  if (pathname === '/api/clinic/records' && method === 'GET') {
    const department = String(qp.get('department') || '').toUpperCase();
    const period = String(qp.get('period') || 'monthly');
    const q = (qp.get('q') || '').trim().toLowerCase();
    const patientId = qp.get('patientId') ? Number(qp.get('patientId')) : null;
    const onlyDue = qp.get('onlyDue') === '1';
    const includeDeleted = qp.get('includeDeleted') === '1' && user.role === 'OWNER';

    const range = resolveClinicDateRange(period, qp.get('from'), qp.get('to'), h);
    const today = h.getPktToday();
    const weekFrom = h.getPktDateOffset(-6);
    const monthStart = `${today.slice(0, 7)}-01`;

    const [allRecs, pats] = await Promise.all([h.getAllDocs(db, 'clinic_records'), h.getAllDocs(db, 'patients')]);
    const patMap = new Map(pats.map((p) => [Number(p.id), p]));

    const deptAll = allRecs.filter(
      (r) => !r.is_deleted && (!department || r.department === department)
    );

    const calcStats = (arr: any[]) => ({
      count: arr.length,
      billed: h.roundMoney(arr.reduce((s, r) => s + Number(r.net_charges || 0), 0)),
      collected: h.roundMoney(arr.reduce((s, r) => s + Number(r.paid_amount || 0), 0)),
      due: h.roundMoney(arr.reduce((s, r) => s + Number(r.due_amount || 0), 0)),
    });

    let rows = allRecs.filter((r) => {
      if (!includeDeleted && r.is_deleted) return false;
      if (department && r.department !== department) return false;
      if (period !== 'all' && (r.visit_date < range.from || r.visit_date > range.to)) return false;
      if (patientId && Number(r.patient_id) !== patientId) return false;
      if (onlyDue && Number(r.due_amount || 0) <= 0) return false;
      if (q) {
        const hay = `${r.patient_name || ''} ${r.patient_phone || ''} ${r.patient_cnic || ''} ${r.title || ''} ${r.record_no || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    rows.sort((a, b) => String(b.visit_date + b.created_at).localeCompare(String(a.visit_date + a.created_at)));

    const mapped = rows.slice(0, 500).map((r) => {
      const p = patMap.get(Number(r.patient_id));
      let details = r.details || {};
      if (!r.details && r.details_json) {
        try {
          details = JSON.parse(r.details_json);
        } catch {
          details = {};
        }
      }
      return {
        ...r,
        patient_code: p?.patient_code || '',
        patient_total_due: Number(p?.balance_due || 0),
        patient_cnic: maskCnicWeb(r.patient_cnic, user),
        details,
      };
    });

    return {
      handled: true,
      data: {
        range,
        records: mapped,
        summary: {
          today: calcStats(deptAll.filter((r) => r.visit_date === today)),
          weekly: calcStats(deptAll.filter((r) => r.visit_date >= weekFrom && r.visit_date <= today)),
          monthly: calcStats(deptAll.filter((r) => r.visit_date >= monthStart && r.visit_date <= today)),
          period: calcStats(mapped.filter((r) => !r.is_deleted)),
        },
      },
    };
  }

  if (pathname === '/api/clinic/records' && method === 'POST') {
    const dept = String(body.department || '').toUpperCase();
    if (!(VALID_DEPARTMENTS as readonly string[]).includes(dept)) {
      throw new Error(`Invalid department "${dept}".`);
    }
    const cleanName = String(body.patientName || '').trim();
    const title = String(body.title || '').trim();
    if (!cleanName) throw new Error('Patient full name is required.');
    if (!title) throw new Error('Procedure / Complaint / Test / Operation title is required.');

    const gross = h.roundMoney(Math.max(0, Number(body.charges) || 0));
    const disc = h.roundMoney(Math.max(0, Math.min(gross, Number(body.discountAmount) || 0)));
    const net = h.roundMoney(gross - disc);
    const paid =
      body.paidAmount !== undefined && body.paidAmount !== ''
        ? h.roundMoney(Math.max(0, Math.min(net, Number(body.paidAmount) || 0)))
        : net;
    const due = h.roundMoney(Math.max(0, net - paid));
    const payStatus = due <= 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID';
    const vDate = body.visitDate ? String(body.visitDate).slice(0, 10) : h.getPktToday();
    const now = h.getPktIsoNow();

    const cleanPhone = String(body.patientPhone || '').trim();
    const cleanCnic = String(body.patientCnic || '').includes('*') ? '' : String(body.patientCnic || '').trim();
    const cleanAge = body.patientAge !== null && body.patientAge !== '' && body.patientAge !== undefined ? Number(body.patientAge) : null;
    const cleanGender = String(body.patientGender || 'Unspecified');
    const cleanGuardian = String(body.guardianName || '').trim();

    const [pats, allRecs] = await Promise.all([h.getAllDocs(db, 'patients'), h.getAllDocs(db, 'clinic_records')]);
    let existingPat: any = body.patientId ? pats.find((p) => Number(p.id) === Number(body.patientId)) : null;
    if (!existingPat && cleanPhone) {
      existingPat = pats.find(
        (p) => p.is_active !== 0 && String(p.phone || '').trim() === cleanPhone && String(p.full_name || '').toLowerCase() === cleanName.toLowerCase()
      );
    }

    const wb = writeBatch(db);
    let resolvedPatId: number;
    if (existingPat) {
      resolvedPatId = Number(existingPat.id);
      wb.update(doc(db, 'patients', String(resolvedPatId)), {
        phone: cleanPhone || existingPat.phone || '',
        cnic: cleanCnic || existingPat.cnic || '',
        guardian_name: cleanGuardian || existingPat.guardian_name || '',
        age: cleanAge ?? existingPat.age ?? null,
        gender: cleanGender !== 'Unspecified' ? cleanGender : existingPat.gender || 'Unspecified',
        balance_due: h.roundMoney(Number(existingPat.balance_due || 0) + due),
        updated_at: now,
      });
    } else {
      resolvedPatId = h.makeFastId();
      const code = `PT-${1001 + pats.length}`;
      wb.set(doc(db, 'patients', String(resolvedPatId)), {
        id: resolvedPatId,
        branch_id: 1,
        patient_code: code,
        full_name: cleanName,
        phone: cleanPhone,
        cnic: cleanCnic,
        guardian_name: cleanGuardian,
        address: '',
        blood_group: '',
        allergies: '',
        gender: cleanGender,
        age: cleanAge,
        balance_due: due,
        notes: '',
        is_active: 1,
        created_by: user.id,
        created_at: now,
        updated_at: now,
      });
    }

    const countToday = allRecs.filter((r) => r.department === dept && r.visit_date === vDate).length;
    const recNo = `${DEPT_PREFIX[dept] || dept}-${vDate.replace(/-/g, '')}-${String(countToday + 1).padStart(3, '0')}`;
    const id = h.makeFastId();
    const detailsObj = body.details || {};

    wb.set(doc(db, 'clinic_records', String(id)), {
      id,
      branch_id: 1,
      record_no: recNo,
      department: dept,
      visit_date: vDate,
      patient_id: resolvedPatId,
      patient_name: cleanName,
      patient_phone: cleanPhone || existingPat?.phone || '',
      patient_cnic: cleanCnic || existingPat?.cnic || '',
      patient_age: cleanAge ?? existingPat?.age ?? null,
      patient_gender: cleanGender,
      title,
      doctor_name: String(body.doctorName || 'Dr. Manzar').trim(),
      charges: gross,
      discount_amount: disc,
      net_charges: net,
      paid_amount: paid,
      due_amount: due,
      payment_method: due > 0 && paid === 0 ? 'CREDIT' : String(body.paymentMethod || 'CASH').toUpperCase(),
      payment_status: payStatus,
      details: detailsObj,
      details_json: JSON.stringify(detailsObj),
      notes: String(body.notes || '').trim(),
      is_deleted: 0,
      deleted_at: null,
      deleted_by: null,
      entered_by: user.id,
      entered_by_name: user.fullName,
      created_at: now,
      updated_at: now,
    });

    if (paid > 0) {
      const payId = h.makeFastId();
      wb.set(doc(db, 'payments', String(payId)), {
        id: payId,
        branch_id: 1,
        invoice_id: null,
        clinic_record_id: id,
        department: dept,
        patient_id: resolvedPatId,
        amount: paid,
        method: String(body.paymentMethod || 'CASH').toUpperCase(),
        direction: 'IN',
        payment_date: vDate,
        reference_note: `${dept} Payment (${recNo})`,
        created_by: user.id,
        created_at: now,
      });
    }

    const aud = h.buildAuditRecord({
      user,
      module: dept,
      action: `${dept}_CREATE`,
      entityType: 'CLINIC_RECORD',
      entityId: id,
      summary: `${dept} record ${recNo} for ${cleanName}: ${title} | Charges Rs. ${net}, Paid Rs. ${paid}, Due Rs. ${due}`,
      after: { record_no: recNo, department: dept, patient_name: cleanName, title, net_charges: net, paid_amount: paid, due_amount: due },
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await h.commitFast(wb);
    return { handled: true, data: { id, record_no: recNo, patient_id: resolvedPatId, net_charges: net, paid_amount: paid, due_amount: due } };
  }

  const recIdMatch = pathname.match(/^\/api\/clinic\/records\/(\d+)$/);
  if (recIdMatch && method === 'PATCH') {
    const id = Number(recIdMatch[1]);
    const [allRecs, pats] = await Promise.all([h.getAllDocs(db, 'clinic_records'), h.getAllDocs(db, 'patients')]);
    const existing = allRecs.find((r) => Number(r.id) === id);
    if (!existing) throw new Error('Clinic record not found.');

    const gross = body.charges !== undefined ? h.roundMoney(Math.max(0, Number(body.charges) || 0)) : Number(existing.charges || 0);
    const disc = body.discountAmount !== undefined ? h.roundMoney(Math.max(0, Math.min(gross, Number(body.discountAmount) || 0))) : Number(existing.discount_amount || 0);
    const net = h.roundMoney(gross - disc);
    const paid = body.paidAmount !== undefined ? h.roundMoney(Math.max(0, Math.min(net, Number(body.paidAmount) || 0))) : Math.min(net, Number(existing.paid_amount || 0));
    const due = h.roundMoney(Math.max(0, net - paid));
    const payStatus = due <= 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID';
    const dueDelta = h.roundMoney(due - Number(existing.due_amount || 0));
    const now = h.getPktIsoNow();

    const wb = writeBatch(db);
    const nextDetails = body.details !== undefined ? body.details : existing.details || {};
    wb.update(doc(db, 'clinic_records', String(id)), {
      title: body.title !== undefined ? String(body.title).trim() : existing.title,
      doctor_name: body.doctorName !== undefined ? String(body.doctorName).trim() : existing.doctor_name,
      visit_date: body.visitDate !== undefined ? String(body.visitDate).slice(0, 10) : existing.visit_date,
      charges: gross,
      discount_amount: disc,
      net_charges: net,
      paid_amount: paid,
      due_amount: due,
      payment_status: payStatus,
      details: nextDetails,
      details_json: JSON.stringify(nextDetails),
      notes: body.notes !== undefined ? String(body.notes).trim() : existing.notes,
      updated_at: now,
    });

    if (dueDelta !== 0 && existing.patient_id) {
      const p = pats.find((x) => Number(x.id) === Number(existing.patient_id));
      if (p) {
        wb.update(doc(db, 'patients', String(p.id)), {
          balance_due: Math.max(0, h.roundMoney(Number(p.balance_due || 0) + dueDelta)),
          updated_at: now,
        });
      }
    }

    const aud = h.buildAuditRecord({
      user,
      module: existing.department,
      action: `${existing.department}_UPDATE`,
      entityType: 'CLINIC_RECORD',
      entityId: id,
      summary: `Updated ${existing.department} record ${existing.record_no} (${existing.patient_name})`,
      before: { title: existing.title, net_charges: existing.net_charges, paid_amount: existing.paid_amount, due_amount: existing.due_amount },
      after: { title: body.title ?? existing.title, net_charges: net, paid_amount: paid, due_amount: due },
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await h.commitFast(wb);
    return { handled: true, data: { ok: true, net_charges: net, paid_amount: paid, due_amount: due } };
  }

  if (recIdMatch && method === 'DELETE') {
    h.assertRole(user, ['OWNER']);
    const id = Number(recIdMatch[1]);
    const [allRecs, pats] = await Promise.all([h.getAllDocs(db, 'clinic_records'), h.getAllDocs(db, 'patients')]);
    const existing = allRecs.find((r) => Number(r.id) === id);
    if (!existing) throw new Error('Record not found.');
    if (existing.is_deleted) return { handled: true, data: { ok: true } };

    const now = h.getPktIsoNow();
    const wb = writeBatch(db);
    wb.update(doc(db, 'clinic_records', String(id)), { is_deleted: 1, deleted_at: now, deleted_by: user.id, updated_at: now });
    if (Number(existing.due_amount || 0) > 0 && existing.patient_id) {
      const p = pats.find((x) => Number(x.id) === Number(existing.patient_id));
      if (p) {
        wb.update(doc(db, 'patients', String(p.id)), {
          balance_due: Math.max(0, h.roundMoney(Number(p.balance_due || 0) - Number(existing.due_amount))),
          updated_at: now,
        });
      }
    }
    const aud = h.buildAuditRecord({
      user,
      module: existing.department,
      action: `${existing.department}_SOFT_DELETE`,
      entityType: 'CLINIC_RECORD',
      entityId: id,
      summary: `Soft-deleted ${existing.department} record ${existing.record_no} (${existing.patient_name})`,
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await h.commitFast(wb);
    return { handled: true, data: { ok: true } };
  }

  if (patPatchMatch && method === 'DELETE') {
    h.assertRole(user, ['OWNER']);
    const id = Number(patPatchMatch[1]);
    const pats = await h.getAllDocs(db, 'patients');
    const existing = pats.find((p) => Number(p.id) === id);
    if (!existing) throw new Error('Patient not found.');
    if (Number(existing.balance_due || 0) > 0) {
      throw new Error(`Cannot archive ${existing.full_name} while Rs. ${existing.balance_due} Udhaar balance is still pending.`);
    }
    const wb = writeBatch(db);
    wb.update(doc(db, 'patients', String(id)), { is_active: 0, updated_at: h.getPktIsoNow() });
    const aud = h.buildAuditRecord({
      user,
      module: 'CORE',
      action: 'PATIENT_SOFT_DELETE',
      entityType: 'PATIENT',
      entityId: id,
      summary: `Archived patient profile ${existing.full_name} (${existing.patient_code})`,
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await h.commitFast(wb);
    return { handled: true, data: { ok: true } };
  }

  const recRecoverMatch = pathname.match(/^\/api\/clinic\/records\/(\d+)\/recover$/);
  if (recRecoverMatch && method === 'POST') {
    h.assertRole(user, ['OWNER']);
    const id = Number(recRecoverMatch[1]);
    const [allRecs, pats] = await Promise.all([h.getAllDocs(db, 'clinic_records'), h.getAllDocs(db, 'patients')]);
    const existing = allRecs.find((r) => Number(r.id) === id);
    if (!existing) throw new Error('Record not found.');
    const now = h.getPktIsoNow();
    const wb = writeBatch(db);
    wb.update(doc(db, 'clinic_records', String(id)), { is_deleted: 0, deleted_at: null, deleted_by: null, updated_at: now });
    if (Number(existing.due_amount || 0) > 0 && existing.patient_id) {
      const p = pats.find((x) => Number(x.id) === Number(existing.patient_id));
      if (p) {
        wb.update(doc(db, 'patients', String(p.id)), {
          balance_due: h.roundMoney(Number(p.balance_due || 0) + Number(existing.due_amount)),
          updated_at: now,
        });
      }
    }
    const aud = h.buildAuditRecord({
      user,
      module: existing.department,
      action: `${existing.department}_RECOVER`,
      entityType: 'CLINIC_RECORD',
      entityId: id,
      summary: `Recovered ${existing.department} record ${existing.record_no}`,
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await h.commitFast(wb);
    return { handled: true, data: { ok: true } };
  }

  if (patPatchMatch && method === 'DELETE') {
    h.assertRole(user, ['OWNER']);
    const id = Number(patPatchMatch[1]);
    const pats = await h.getAllDocs(db, 'patients');
    const existing = pats.find((p) => Number(p.id) === id);
    if (!existing) throw new Error('Patient not found.');
    if (Number(existing.balance_due || 0) > 0) {
      throw new Error(`Cannot archive ${existing.full_name} while Rs. ${existing.balance_due} Udhaar balance is still pending.`);
    }
    const wb = writeBatch(db);
    wb.update(doc(db, 'patients', String(id)), { is_active: 0, updated_at: h.getPktIsoNow() });
    const aud = h.buildAuditRecord({
      user,
      module: 'CORE',
      action: 'PATIENT_SOFT_DELETE',
      entityType: 'PATIENT',
      entityId: id,
      summary: `Archived patient profile ${existing.full_name} (${existing.patient_code})`,
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await h.commitFast(wb);
    return { handled: true, data: { ok: true } };
  }

  // ============================================================
  // C. DEPARTMENT EXPENSES (/api/clinic/expenses)
  // ============================================================
  if (pathname === '/api/clinic/expenses' && method === 'GET') {
    const period = String(qp.get('period') || 'monthly');
    const dept = String(qp.get('department') || '').toUpperCase();
    const range = resolveClinicDateRange(period, qp.get('from'), qp.get('to'), h);
    const allExp = (await h.getAllDocs(db, 'clinic_expenses')).filter((e) => !e.is_deleted);
    const filtered = allExp
      .filter((e) => {
        if (period !== 'all' && (e.expense_date < range.from || e.expense_date > range.to)) return false;
        if (dept && e.department !== dept) return false;
        return true;
      })
      .sort((a, b) => String(b.expense_date + b.created_at).localeCompare(String(a.expense_date + a.created_at)));

    const totalAmount = h.roundMoney(filtered.reduce((s, e) => s + Number(e.amount || 0), 0));
    const byDepartment: Record<string, number> = {};
    for (const e of filtered) {
      byDepartment[e.department] = h.roundMoney((byDepartment[e.department] || 0) + Number(e.amount || 0));
    }
    return { handled: true, data: { range, expenses: filtered.slice(0, 400), totalAmount, byDepartment } };
  }

  if (pathname === '/api/clinic/expenses' && method === 'POST') {
    h.assertRole(user, ['OWNER', 'PARTNER']);
    const dept = String(body.department || 'GENERAL_CLINIC').toUpperCase();
    const amt = h.roundMoney(Number(body.amount));
    if (!(VALID_EXPENSE_DEPTS as readonly string[]).includes(dept)) throw new Error('Invalid expense department.');
    if (!body.category || !body.description || !amt || amt <= 0) {
      throw new Error('Category, description, and positive amount are required.');
    }
    const id = h.makeFastId();
    const now = h.getPktIsoNow();
    const eDate = body.expenseDate ? String(body.expenseDate).slice(0, 10) : h.getPktToday();
    const wb = writeBatch(db);
    wb.set(doc(db, 'clinic_expenses', String(id)), {
      id,
      branch_id: 1,
      expense_date: eDate,
      department: dept,
      category: String(body.category).trim(),
      description: String(body.description).trim(),
      amount: amt,
      paid_to: String(body.paidTo || '').trim(),
      payment_method: String(body.paymentMethod || 'CASH').toUpperCase(),
      notes: String(body.notes || '').trim(),
      is_deleted: 0,
      deleted_at: null,
      deleted_by: null,
      entered_by: user.id,
      entered_by_name: user.fullName,
      created_at: now,
    });
    const aud = h.buildAuditRecord({
      user,
      module: 'EXPENSES',
      action: 'EXPENSE_CREATE',
      entityType: 'EXPENSE',
      entityId: id,
      summary: `Recorded ${dept} expense (${body.category}): ${body.description} — Rs. ${amt}`,
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await h.commitFast(wb);
    return { handled: true, data: { id, amount: amt } };
  }

  const expDelMatch = pathname.match(/^\/api\/clinic\/expenses\/(\d+)$/);
  if (expDelMatch && method === 'PATCH') {
    h.assertRole(user, ['OWNER', 'PARTNER']);
    const id = Number(expDelMatch[1]);
    const allExp = await h.getAllDocs(db, 'clinic_expenses');
    const ex = allExp.find((e) => Number(e.id) === id);
    if (!ex || ex.is_deleted) throw new Error('Expense not found.');
    const nextDept = body.department !== undefined ? String(body.department).toUpperCase() : ex.department;
    if (!(VALID_EXPENSE_DEPTS as readonly string[]).includes(nextDept)) throw new Error('Invalid expense department.');
    const nextAmt = body.amount !== undefined ? h.roundMoney(Number(body.amount)) : Number(ex.amount);
    if (!nextAmt || nextAmt <= 0) throw new Error('Positive expense amount is required.');
    const updates = {
      expense_date: body.expenseDate ? String(body.expenseDate).slice(0, 10) : ex.expense_date,
      department: nextDept,
      category: body.category !== undefined ? String(body.category).trim() : ex.category,
      description: body.description !== undefined ? String(body.description).trim() : ex.description,
      amount: nextAmt,
      paid_to: body.paidTo !== undefined ? String(body.paidTo).trim() : ex.paid_to,
      payment_method: body.paymentMethod !== undefined ? String(body.paymentMethod).toUpperCase() : ex.payment_method,
      notes: body.notes !== undefined ? String(body.notes).trim() : ex.notes,
    };
    const wb = writeBatch(db);
    wb.update(doc(db, 'clinic_expenses', String(id)), updates);
    const aud = h.buildAuditRecord({
      user,
      module: 'EXPENSES',
      action: 'EXPENSE_UPDATE',
      entityType: 'EXPENSE',
      entityId: id,
      summary: `Updated expense #${id}: ${updates.description} (Rs. ${ex.amount} -> Rs. ${updates.amount})`,
      before: { department: ex.department, description: ex.description, amount: ex.amount },
      after: updates,
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await h.commitFast(wb);
    return { handled: true, data: { ok: true } };
  }

  if (expDelMatch && method === 'DELETE') {
    h.assertRole(user, ['OWNER']);
    const id = Number(expDelMatch[1]);
    const allExp = await h.getAllDocs(db, 'clinic_expenses');
    const ex = allExp.find((e) => Number(e.id) === id);
    if (!ex) throw new Error('Expense not found.');
    const wb = writeBatch(db);
    wb.update(doc(db, 'clinic_expenses', String(id)), { is_deleted: 1, deleted_at: h.getPktIsoNow(), deleted_by: user.id });
    const aud = h.buildAuditRecord({
      user,
      module: 'EXPENSES',
      action: 'EXPENSE_SOFT_DELETE',
      entityType: 'EXPENSE',
      entityId: id,
      summary: `Soft-deleted expense #${id}: ${ex.description} (Rs. ${ex.amount})`,
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await h.commitFast(wb);
    return { handled: true, data: { ok: true } };
  }

  if (patPatchMatch && method === 'DELETE') {
    h.assertRole(user, ['OWNER']);
    const id = Number(patPatchMatch[1]);
    const pats = await h.getAllDocs(db, 'patients');
    const existing = pats.find((p) => Number(p.id) === id);
    if (!existing) throw new Error('Patient not found.');
    if (Number(existing.balance_due || 0) > 0) {
      throw new Error(`Cannot archive ${existing.full_name} while Rs. ${existing.balance_due} Udhaar balance is still pending.`);
    }
    const wb = writeBatch(db);
    wb.update(doc(db, 'patients', String(id)), { is_active: 0, updated_at: h.getPktIsoNow() });
    const aud = h.buildAuditRecord({
      user,
      module: 'CORE',
      action: 'PATIENT_SOFT_DELETE',
      entityType: 'PATIENT',
      entityId: id,
      summary: `Archived patient profile ${existing.full_name} (${existing.patient_code})`,
    });
    wb.set(doc(db, 'audit_logs', String(aud.id)), aud.data);
    await h.commitFast(wb);
    return { handled: true, data: { ok: true } };
  }

  // ============================================================
  // D. DEDICATED MULTI-DEPARTMENT CREDIT / UDHAAR KHATA (/api/clinic/udhaar)
  // ============================================================
  if (pathname === '/api/clinic/udhaar' && method === 'GET') {
    const q = (qp.get('q') || '').trim().toLowerCase();
    const onlyDue = qp.get('onlyDue') !== '0';
    const [pats, clinicRecs, invoices, payments, users] = await Promise.all([
      h.getAllDocs(db, 'patients'),
      h.getAllDocs(db, 'clinic_records'),
      h.getAllDocs(db, 'invoices'),
      h.getAllDocs(db, 'payments'),
      h.getAllDocs(db, 'users'),
    ]);
    const userMap = new Map(users.map((u) => [Number(u.id), u.full_name]));
    const activePats = pats.filter((p) => p.is_active !== 0);
    const allDuePats = activePats.filter((p) => Number(p.balance_due || 0) > 0);

    let filtered = onlyDue ? allDuePats : activePats;
    if (q) {
      filtered = filtered.filter((p) =>
        `${p.full_name || ''} ${p.phone || ''} ${p.cnic || ''} ${p.patient_code || ''}`.toLowerCase().includes(q)
      );
    }

    // O(N) Map pre-indexing for massive Udhaar Khata datasets
    const clinicEntByPat = new Map<number, any[]>();
    for (const r of clinicRecs) {
      if (r.is_deleted || !r.patient_id) continue;
      if (Number(r.due_amount || 0) <= 0 && r.department !== 'GENERAL_UDHAAR') continue;
      const pid = Number(r.patient_id);
      const arr = clinicEntByPat.get(pid) || [];
      arr.push({
        id: r.id,
        record_no: r.record_no,
        department: r.department,
        visit_date: r.visit_date,
        title: r.title,
        net_charges: Number(r.net_charges || 0),
        paid_amount: Number(r.paid_amount || 0),
        due_amount: Number(r.due_amount || 0),
        entered_by_name: r.entered_by_name || '',
      });
      clinicEntByPat.set(pid, arr);
    }

    const pharmEntByPat = new Map<number, any[]>();
    for (const i of invoices) {
      if (!i.patient_id || !['PARTIAL', 'UNPAID'].includes(i.payment_status) || Number(i.due_amount || 0) <= 0) continue;
      const pid = Number(i.patient_id);
      const arr = pharmEntByPat.get(pid) || [];
      arr.push({
        id: i.id,
        record_no: i.invoice_no,
        department: 'PHARMACY',
        visit_date: i.sale_date,
        title: `Pharmacy Bill ${i.invoice_no}`,
        net_charges: Number(i.net_total || 0),
        paid_amount: Number(i.paid_amount || 0),
        due_amount: Number(i.due_amount || 0),
        entered_by_name: userMap.get(Number(i.created_by)) || '',
      });
      pharmEntByPat.set(pid, arr);
    }

    const payHistByPat = new Map<number, any[]>();
    for (const pm of payments) {
      if (!pm.patient_id || pm.direction !== 'IN' || (pm.department !== 'UDHAAR' && pm.invoice_id)) continue;
      const pid = Number(pm.patient_id);
      const arr = payHistByPat.get(pid) || [];
      arr.push({ ...pm, staff_name: userMap.get(Number(pm.created_by)) || '' });
      payHistByPat.set(pid, arr);
    }

    const debtors = filtered
      .map((p) => {
        const pid = Number(p.id);
        const entries = [...(clinicEntByPat.get(pid) || []), ...(pharmEntByPat.get(pid) || [])].sort((a, b) =>
          String(b.visit_date).localeCompare(String(a.visit_date))
        );
        const recoveryHistory = (payHistByPat.get(pid) || [])
          .sort((a, b) => String(b.payment_date + b.created_at).localeCompare(String(a.payment_date + a.created_at)))
          .slice(0, 50);

        return {
          ...p,
          cnic: maskCnicWeb(p.cnic, user),
          totalCreditBilled: h.roundMoney(entries.reduce((s, e) => s + e.net_charges, 0)),
          totalPaidSoFar: h.roundMoney(entries.reduce((s, e) => s + e.paid_amount, 0)),
          entries,
          recoveryHistory,
        };
      })
      .sort((a, b) => Number(b.balance_due || 0) - Number(a.balance_due || 0));

    const today = h.getPktToday();
    const monthStart = `${today.slice(0, 7)}-01`;
    const udhaarPays = payments.filter((pm) => pm.direction === 'IN' && (pm.department === 'UDHAAR' || (!pm.invoice_id && !pm.clinic_record_id)));

    return {
      handled: true,
      data: {
        summary: {
          totalOutstanding: h.roundMoney(allDuePats.reduce((s, p) => s + Number(p.balance_due || 0), 0)),
          debtorCount: allDuePats.length,
          todayRecovered: h.roundMoney(udhaarPays.filter((p) => p.payment_date === today).reduce((s, p) => s + Number(p.amount || 0), 0)),
          monthRecovered: h.roundMoney(udhaarPays.filter((p) => p.payment_date >= monthStart).reduce((s, p) => s + Number(p.amount || 0), 0)),
        },
        debtors,
      },
    };
  }

  // ============================================================
  // E. COMBINED FINANCIAL & PARTNER PROFIT REPORT (/api/clinic/financial-report)
  // ============================================================
  if (pathname === '/api/clinic/financial-report' && method === 'GET') {
    h.assertRole(user, ['OWNER', 'PARTNER']);
    const period = String(qp.get('period') || 'monthly');
    const range = resolveClinicDateRange(period, qp.get('from'), qp.get('to'), h);
    const [summary, pats] = await Promise.all([
      buildCloudFinancialSummary(db, range.from, range.to, h),
      h.getAllDocs(db, 'patients'),
    ]);
    const totalOutstandingUdhaar = h.roundMoney(
      pats.filter((p) => p.is_active !== 0).reduce((s, p) => s + Number(p.balance_due || 0), 0)
    );
    return { handled: true, data: { range, ...summary, totalOutstandingUdhaar } };
  }

  // ============================================================
  // F. UNIFIED MAIN OWNER & PARTNER DASHBOARD (/api/clinic/dashboard)
  // ============================================================
  if (pathname === '/api/clinic/dashboard' && method === 'GET') {
    const today = h.getPktToday();
    const monthStart = `${today.slice(0, 7)}-01`;
    const canSeeProfit = user.role === 'OWNER' || user.role === 'PARTNER';

    const [todayFin, monthFin, pats, invoices, clinicRecs] = await Promise.all([
      buildCloudFinancialSummary(db, today, today, h),
      buildCloudFinancialSummary(db, monthStart, today, h),
      h.getAllDocs(db, 'patients'),
      h.getAllDocs(db, 'invoices'),
      h.getAllDocs(db, 'clinic_records'),
    ]);

    const activePats = pats.filter((p) => p.is_active !== 0);
    const duePats = activePats.filter((p) => Number(p.balance_due || 0) > 0);

    const departmentCards = ['PHARMACY', 'OPD', 'LAB', 'ULTRASOUND', 'OPERATION', 'SVD', 'NEBULIZATION'].map((code) => {
      const t = todayFin.departments.find((d) => d.code === code)!;
      const m = monthFin.departments.find((d) => d.code === code)!;
      return {
        code,
        name: t.name,
        todayCount: t.count,
        todayBilled: t.billed,
        todayCollected: t.collected,
        todayExpense: canSeeProfit ? t.expense : null,
        todayNetProfit: canSeeProfit ? t.netProfit : null,
        monthCount: m.count,
        monthBilled: m.billed,
        monthCollected: m.collected,
        monthExpense: canSeeProfit ? m.expense : null,
        monthNetProfit: canSeeProfit ? m.netProfit : null,
      };
    });

    const trend: Array<{ date: string; total: number; pharmacy: number; clinic: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = h.getPktDateOffset(-i);
      const pSum = h.roundMoney(
        invoices
          .filter((inv) => inv.sale_type === 'RETAIL' && inv.payment_status !== 'CANCELLED' && inv.sale_date === d)
          .reduce((s, inv) => s + Number(inv.paid_amount || 0), 0)
      );
      const cSum = h.roundMoney(
        clinicRecs
          .filter((r) => !r.is_deleted && r.department !== 'GENERAL_UDHAAR' && r.visit_date === d)
          .reduce((s, r) => s + Number(r.paid_amount || 0), 0)
      );
      trend.push({ date: d, pharmacy: pSum, clinic: cSum, total: h.roundMoney(pSum + cSum) });
    }

    const recentClinic = clinicRecs
      .filter((r) => !r.is_deleted && r.department !== 'GENERAL_UDHAAR')
      .sort((a, b) => String(b.visit_date + b.created_at).localeCompare(String(a.visit_date + a.created_at)))
      .slice(0, 12);

    return {
      handled: true,
      data: {
        today,
        monthLabel: today.slice(0, 7),
        overview: {
          totalDailyCollection: todayFin.totals.totalCollected,
          totalDailyBilled: todayFin.totals.totalBilled,
          totalDailyExpenses: canSeeProfit ? todayFin.totals.totalExpenses : null,
          totalDailyNetProfit: canSeeProfit ? todayFin.totals.totalNetProfit : null,
          totalMonthlyCollection: monthFin.totals.totalCollected,
          totalMonthlyBilled: monthFin.totals.totalBilled,
          totalMonthlyExpenses: canSeeProfit ? monthFin.totals.totalExpenses : null,
          totalMonthlyNetProfit: canSeeProfit ? monthFin.totals.totalNetProfit : null,
          totalOutstandingUdhaar: h.roundMoney(duePats.reduce((s, p) => s + Number(p.balance_due || 0), 0)),
          udhaarDebtorsCount: duePats.length,
          totalRegisteredPatients: activePats.length,
          todayTotalVisits: todayFin.totals.totalRecords,
          monthTotalVisits: monthFin.totals.totalRecords,
        },
        partnerSplit: canSeeProfit ? monthFin.partnerSplit : null,
        departmentCards,
        trend,
        recentClinic,
      },
    };
  }

  return { handled: false };
}
