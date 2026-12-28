import { getDb, setSetting, withTransaction } from './database.js';
import { hashPassword } from '../auth/security.js';
import { getPktIsoNow, getPktToday, getPktDateOffset, roundMoney } from '../utils/time.js';

export function seedPhase2ClinicIfEmpty(): void {
  const db = getDb();
  const now = getPktIsoNow();
  const today = getPktToday();

  // 1. Ensure Partner & Clinic Reception accounts exist (idempotent)
  const owner = db.prepare("SELECT id FROM users WHERE username = 'owner'").get() as { id: number } | undefined;
  const ownerId = owner?.id || 1;

  const partnerExists = db.prepare("SELECT id FROM users WHERE username = 'partner'").get();
  if (!partnerExists) {
    db.prepare(
      `INSERT INTO users (branch_id, username, full_name, role, phone, password_hash, preferred_theme, max_discount_pct, allowed_modules, can_view_cnic, is_active, created_by, created_at, updated_at)
       VALUES (1, 'partner', 'Dr. Tariq (Business Partner)', 'PARTNER', '0300-4455661', ?, 'indigo', 100, '', 1, 1, ?, ?, ?)`
    ).run(hashPassword('Partner@123'), ownerId, now, now);
  }

  const receptionExists = db.prepare("SELECT id FROM users WHERE username = 'reception'").get();
  if (!receptionExists) {
    db.prepare(
      `INSERT INTO users (branch_id, username, full_name, role, phone, password_hash, preferred_theme, max_discount_pct, allowed_modules, can_view_cnic, is_active, created_by, created_at, updated_at)
       VALUES (1, 'reception', 'Sana (Clinic Reception)', 'RECEPTION_CLINIC', '0302-7788991', ?, 'paper', 5, '', 1, 1, ?, ?, ?)`
    ).run(hashPassword('Reception@123'), ownerId, now, now);
  }

  // Ensure partner split settings exist
  if (!db.prepare("SELECT value FROM settings WHERE branch_id = 1 AND key = 'partner_name'").get()) {
    setSetting('partner_name', 'Dr. Tariq (Business Partner)');
    setSetting('owner_share_pct', '50');
    setSetting('partner_share_pct', '50');
    setSetting('clinic_subtitle', 'Complete Clinic, Maternity Home & Pharmacy ERP');
  }

  // 2. Seed realistic multi-department clinic records & expenses if clinic_records is empty
  const recCount = (db.prepare('SELECT COUNT(*) AS c FROM clinic_records').get() as { c: number }).c;
  if (recCount > 0) return;

  withTransaction(() => {
    // Enrich existing patients or add sample clinic patients with CNIC & full history
    const ensurePatient = (p: {
      name: string;
      phone: string;
      cnic: string;
      guardian: string;
      gender: string;
      age: number;
      address: string;
      bloodGroup: string;
      allergies: string;
    }): number => {
      const ex = db.prepare('SELECT id FROM patients WHERE phone = ? AND lower(full_name) = lower(?)').get(p.phone, p.name) as
        | { id: number }
        | undefined;
      if (ex) {
        db.prepare(
          'UPDATE patients SET cnic = ?, guardian_name = ?, address = ?, blood_group = ?, allergies = ?, updated_at = ? WHERE id = ?'
        ).run(p.cnic, p.guardian, p.address, p.bloodGroup, p.allergies, now, ex.id);
        return ex.id;
      }
      const m = (db.prepare('SELECT COALESCE(MAX(id), 0) AS m FROM patients').get() as { m: number }).m;
      return Number(
        db
          .prepare(
            `INSERT INTO patients (branch_id, patient_code, full_name, phone, cnic, guardian_name, address, blood_group, allergies, gender, age, balance_due, notes, created_by, created_at, updated_at)
             VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '', ?, ?, ?)`
          )
          .run(`PT-${1001 + m}`, p.name, p.phone, p.cnic, p.guardian, p.address, p.bloodGroup, p.allergies, p.gender, p.age, ownerId, now, now)
          .lastInsertRowid
      );
    };

    const pAmina = ensurePatient({
      name: 'Amina Bibi',
      phone: '0300-6543210',
      cnic: '33201-4587912-2',
      guardian: 'W/O Muhammad Arshad',
      gender: 'Female',
      age: 28,
      address: 'Mohallah Islam Nagar, Ahmedpur Sial',
      bloodGroup: 'B+',
      allergies: 'None',
    });
    const pImran = ensurePatient({
      name: 'Muhammad Imran',
      phone: '0301-9876543',
      cnic: '33201-7845123-1',
      guardian: 'S/O Abdul Majeed',
      gender: 'Male',
      age: 42,
      address: 'Chak 12, Garh Maharaja Road',
      bloodGroup: 'O+',
      allergies: 'Penicillin (Mild Rash)',
    });
    const pSadia = ensurePatient({
      name: 'Sadia Parveen',
      phone: '0345-2211334',
      cnic: '33201-9912345-4',
      guardian: 'W/O Kamran Ali',
      gender: 'Female',
      age: 26,
      address: 'Main Bazar, Ahmedpur Sial',
      bloodGroup: 'A+',
      allergies: 'None',
    });
    const pZain = ensurePatient({
      name: 'Zain Ali (Child)',
      phone: '0321-5544332',
      cnic: '33201-1122334-1',
      guardian: 'S/O Tariq Mehmood',
      gender: 'Male',
      age: 6,
      address: 'Shorkot Road, Ahmedpur Sial',
      bloodGroup: 'O+',
      allergies: 'Dust / Cold Air',
    });

    const addRec = (r: {
      no: string;
      dept: string;
      date: string;
      patientId: number;
      name: string;
      phone: string;
      cnic: string;
      age: number;
      gender: string;
      title: string;
      doctor: string;
      charges: number;
      paid: number;
      details: any;
      notes?: string;
    }) => {
      const due = roundMoney(Math.max(0, r.charges - r.paid));
      const status = due <= 0 ? 'PAID' : r.paid > 0 ? 'PARTIAL' : 'UNPAID';
      const recId = Number(
        db
          .prepare(
            `INSERT INTO clinic_records (
               branch_id, record_no, department, visit_date, patient_id,
               patient_name, patient_phone, patient_cnic, patient_age, patient_gender,
               title, doctor_name, charges, discount_amount, net_charges,
               paid_amount, due_amount, payment_method, payment_status,
               details_json, notes, is_deleted, entered_by, entered_by_name, created_at, updated_at
             ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'Dr. Manzar (Owner)', ?, ?)`
          )
          .run(
            r.no,
            r.dept,
            r.date,
            r.patientId,
            r.name,
            r.phone,
            r.cnic,
            r.age,
            r.gender,
            r.title,
            r.doctor,
            r.charges,
            r.charges,
            r.paid,
            due,
            due > 0 && r.paid === 0 ? 'CREDIT' : 'CASH',
            status,
            JSON.stringify(r.details),
            r.notes || '',
            ownerId,
            now,
            now
          ).lastInsertRowid
      );
      if (due > 0) {
        db.prepare('UPDATE patients SET balance_due = balance_due + ?, updated_at = ? WHERE id = ?').run(due, now, r.patientId);
      }
      if (r.paid > 0) {
        db.prepare(
          `INSERT INTO payments (branch_id, invoice_id, clinic_record_id, department, patient_id, amount, method, direction, payment_date, reference_note, created_by, created_at)
           VALUES (1, NULL, ?, ?, ?, ?, 'CASH', 'IN', ?, ?, ?, ?)`
        ).run(recId, r.dept, r.patientId, r.paid, r.date, `${r.dept} Payment (${r.no})`, ownerId, now);
      }
    };

    // Multi-visit patient timeline for Muhammad Imran (shows chronological Timeline cleanly!)
    addRec({
      no: `OPD-${getPktDateOffset(-10).replace(/-/g, '')}-001`,
      dept: 'OPD',
      date: getPktDateOffset(-10),
      patientId: pImran,
      name: 'Muhammad Imran',
      phone: '0301-9876543',
      cnic: '33201-7845123-1',
      age: 42,
      gender: 'Male',
      title: 'High Fever, Cough & Body Aches — Suspected Enteric Fever',
      doctor: 'Dr. Manzar',
      charges: 500,
      paid: 500,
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
        followUpDate: getPktDateOffset(-5),
      },
    });

    addRec({
      no: `LAB-${getPktDateOffset(-5).replace(/-/g, '')}-001`,
      dept: 'LAB',
      date: getPktDateOffset(-5),
      patientId: pImran,
      name: 'Muhammad Imran',
      phone: '0301-9876543',
      cnic: '33201-7845123-1',
      age: 42,
      gender: 'Male',
      title: 'CBC, Typhidot IgM/IgG, Blood Sugar Random',
      doctor: 'Dr. Manzar',
      charges: 1800,
      paid: 1500,
      details: {
        tests: [
          { name: 'CBC (Complete Blood Count)', charge: 600, result: 'Hb 13.8 g/dL, WBC 9,200', normalRange: 'Hb 13-17 / WBC 4-11k', status: 'Normal' },
          { name: 'Typhidot (IgM / IgG)', charge: 1000, result: 'IgM Weakly Positive', normalRange: 'Negative', status: 'Abnormal' },
          { name: 'Blood Sugar Random (BSR)', charge: 200, result: '118 mg/dL', normalRange: '70-140 mg/dL', status: 'Normal' },
        ],
        sampleType: 'Venous Blood',
        referredBy: 'Dr. Manzar',
        reportNotes: 'Reviewed with patient on follow-up visit.',
      },
    });

    addRec({
      no: `OPD-${today.replace(/-/g, '')}-001`,
      dept: 'OPD',
      date: today,
      patientId: pImran,
      name: 'Muhammad Imran',
      phone: '0301-9876543',
      cnic: '33201-7845123-1',
      age: 42,
      gender: 'Male',
      title: 'Follow-up Visit — Fever Subsided, Recovery Check',
      doctor: 'Dr. Manzar',
      charges: 500,
      paid: 500,
      details: {
        tokenNo: 'OPD-04',
        complaint: 'Follow-up after lab test; fever resolved, mild weakness',
        diagnosis: 'Recovering Enteric Fever',
        vitals: { bp: '120/80', temp: '98.6 F', pulse: '78 bpm', weight: '74 kg' },
        prescriptions: [
          { medicine: 'Surbex-Z Tab', dose: '1 OD', duration: '15 Days', notes: 'After lunch' },
          { medicine: 'ORS Sachet', dose: '1 Sachet in 1L water', duration: '3 Days', notes: 'Oral hydration' },
        ],
        advice: 'Soft diet and complete antibiotic course.',
      },
    });

    // Maternity Journey for Amina Bibi (Ultrasound + C-Section Operation)
    addRec({
      no: `USG-${getPktDateOffset(-3).replace(/-/g, '')}-001`,
      dept: 'ULTRASOUND',
      date: getPktDateOffset(-3),
      patientId: pAmina,
      name: 'Amina Bibi',
      phone: '0300-6543210',
      cnic: '33201-4587912-2',
      age: 28,
      gender: 'Female',
      title: 'Obstetric / Pregnancy Ultrasound (38 Weeks)',
      doctor: 'Dr. Manzar',
      charges: 1500,
      paid: 1500,
      details: {
        scanType: 'Obstetric / Pregnancy Scan',
        findings: 'Single alive intrauterine fetus, cephalic presentation, FHR 144 bpm, placenta fundal-anterior, adequate liquor.',
        impression: '38 Weeks 2 Days Healthy Pregnancy — Ready for delivery planning.',
        referredBy: 'Dr. Manzar',
      },
    });

    addRec({
      no: `OPR-${today.replace(/-/g, '')}-001`,
      dept: 'OPERATION',
      date: today,
      patientId: pAmina,
      name: 'Amina Bibi',
      phone: '0300-6543210',
      cnic: '33201-4587912-2',
      age: 28,
      gender: 'Female',
      title: 'C-Section (LSCS) — Elective Lower Segment Caesarean',
      doctor: 'Dr. Manzar',
      charges: 45000,
      paid: 35000,
      details: {
        operationName: 'C-Section (LSCS)',
        surgeonName: 'Dr. Manzar',
        anesthetist: 'Dr. Salman (Spinal Anesthesia)',
        otRoom: 'OT-1 (Main)',
        anesthesiaType: 'Spinal',
        preOpNotes: 'Previous 1 C-Section; vitals stable, blood arranged.',
        postOpNotes: 'Healthy baby boy delivered (3.2 kg). Mother stable in recovery ward.',
        admissionDate: today,
      },
    });

    // Normal Delivery (SVD) for Sadia Parveen
    addRec({
      no: `SVD-${today.replace(/-/g, '')}-001`,
      dept: 'SVD',
      date: today,
      patientId: pSadia,
      name: 'Sadia Parveen',
      phone: '0345-2211334',
      cnic: '33201-9912345-4',
      age: 26,
      gender: 'Female',
      title: 'Normal Delivery (SVD) — Healthy Baby Girl',
      doctor: 'Dr. Manzar',
      charges: 18000,
      paid: 15000,
      details: {
        deliveryType: 'SVD / Normal Delivery',
        husbandName: 'Kamran Ali',
        babyGender: 'Baby Girl',
        babyWeightKg: '3.0 kg',
        deliveryTime: '09:40 AM',
        apgarScore: '9/10',
        wardRoom: 'Maternity Room 2',
        deliveryNotes: 'Uncomplicated spontaneous vaginal delivery. Both mother and newborn stable.',
      },
    });

    // Today's Lab & Ultrasound & Nebulization records
    addRec({
      no: `LAB-${today.replace(/-/g, '')}-001`,
      dept: 'LAB',
      date: today,
      patientId: pSadia,
      name: 'Sadia Parveen',
      phone: '0345-2211334',
      cnic: '33201-9912345-4',
      age: 26,
      gender: 'Female',
      title: 'Hb%, Blood Group, Hepatitis B & C Screening',
      doctor: 'Dr. Manzar',
      charges: 1600,
      paid: 1600,
      details: {
        tests: [
          { name: 'Hemoglobin (Hb%)', charge: 400, result: '11.4 g/dL', normalRange: '11.5-15.5 g/dL', status: 'Normal' },
          { name: 'Blood Grouping (ABO/Rh)', charge: 400, result: 'A Positive', normalRange: '-', status: 'Normal' },
          { name: 'HBsAg & Anti-HCV Screening', charge: 800, result: 'Non-Reactive', normalRange: 'Non-Reactive', status: 'Normal' },
        ],
        sampleType: 'Blood',
        referredBy: 'Dr. Manzar',
      },
    });

    addRec({
      no: `USG-${today.replace(/-/g, '')}-001`,
      dept: 'ULTRASOUND',
      date: today,
      patientId: pImran,
      name: 'Muhammad Imran',
      phone: '0301-9876543',
      cnic: '33201-7845123-1',
      age: 42,
      gender: 'Male',
      title: 'Abdominal Ultrasound (Liver, Gallbladder & Kidneys)',
      doctor: 'Dr. Manzar',
      charges: 1500,
      paid: 1500,
      details: {
        scanType: 'Abdominal Ultrasound',
        findings: 'Liver normal size and echotexture. Gallbladder clear, no calculus. Both kidneys normal.',
        impression: 'Normal Abdominal Scan.',
        referredBy: 'Dr. Manzar',
      },
    });

    addRec({
      no: `NEB-${today.replace(/-/g, '')}-001`,
      dept: 'NEBULIZATION',
      date: today,
      patientId: pZain,
      name: 'Zain Ali (Child)',
      phone: '0321-5544332',
      cnic: '33201-1122334-1',
      age: 6,
      gender: 'Male',
      title: 'Ventolin + Normal Saline (2 Sessions)',
      doctor: 'Dr. Manzar',
      charges: 400,
      paid: 400,
      details: {
        solutionUsed: 'Ventolin 0.5ml + Normal Saline 2ml',
        sessionsCount: 2,
        chargePerSession: 200,
        durationMins: 15,
        notes: 'Wheezing improved clearly after nebulization.',
      },
    });

    // 3. Seed Sample Department-Wise Expenses (so Partner Profit Split shows immediately!)
    const expStmt = db.prepare(
      `INSERT INTO clinic_expenses (branch_id, expense_date, department, category, description, amount, paid_to, payment_method, notes, is_deleted, entered_by, entered_by_name, created_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, 'CASH', '', 0, ?, 'Dr. Manzar (Owner)', ?)`
    );
    expStmt.run(today, 'LAB', 'Lab Reagents / Kits', 'CBC Reagents & Typhidot Screening Kits', 2400, 'Lahore Lab Supplies', ownerId, now);
    expStmt.run(today, 'OPERATION', 'OT / Delivery Consumables', 'Sterile OT Gown, Gloves & Suture Pack', 4500, 'Al-Shifa Surgical Depot', ownerId, now);
    expStmt.run(today, 'SVD', 'OT / Delivery Consumables', 'Maternity Delivery Kit & Sterile Pads', 1800, 'Al-Shifa Surgical Depot', ownerId, now);
    expStmt.run(today, 'GENERAL_CLINIC', 'Electricity / Generator / Fuel', 'Clinic Generator Diesel & Daily Utility', 2200, 'PSO Petrol Pump', ownerId, now);
    expStmt.run(getPktDateOffset(-2), 'ULTRASOUND', 'Ultrasound Gel / Paper', 'Thermal Sony USG Paper Roll & Gel', 1500, 'Multan Med Mart', ownerId, now);
    expStmt.run(getPktDateOffset(-2), 'PHARMACY', 'Cleaning & Supplies', 'Thermal Printer Rolls & Medicine Envelopes', 950, 'Local Stationery', ownerId, now);
  });
}
