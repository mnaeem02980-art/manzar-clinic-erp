import { getDb, withTransaction, setSetting } from './database.js';
import { hashPassword } from '../auth/security.js';
import { getPktIsoNow, getPktToday, getPktDateOffset, normalizeMedicineKey, roundMoney } from '../utils/time.js';

export const ALLOWED_THEMES = [
  'teal',
  'sage',
  'paper',
  'sky',
  'sand',
  'navy',
  'indigo',
  'obsidian',
  'slatedark',
  'forestdark',
] as const;

export function seedIfEmpty(): { seeded: boolean } {
  const db = getDb();
  const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  if (userCount > 0) {
    return { seeded: false };
  }

  withTransaction(() => {
    const now = getPktIsoNow();
    const today = getPktToday();

    // 1. Default Branch
    db.prepare(
      `INSERT INTO branches (id, code, name, address, phone, pharmacy_license_no)
       VALUES (1, 'BR-01', 'Manzar General Clinic & Maternity Home', 'Main Bazar, Ahmedpur Sial, Jhang', '0300-1234567', 'PH-JHG-2026-0412')`
    ).run();

    // 2. Module Registry (Phase 1 = PHARMACY ON; future modules OFF)
    const modules = [
      ['PHARMACY', 'Pharmacy Management & POS', 1, 'Medicine master, FEFO batches, POS, Today Sold, Purchases, Audit, Reports', 1, now],
      ['OPD', 'OPD & Doctor Consultations', 3, 'Token queue, doctor prescriptions, follow-up alerts (Future Phase)', 0, null],
      ['LAB', 'Laboratory Billing & Reports', 4, 'Lab tests, results, PDF slips, separate lab P&L (Future Phase)', 0, null],
      ['MATERNITY', 'Maternity & Delivery Home', 5, 'Delivery packages, ward charges, post-op follow-ups (Future Phase)', 0, null],
    ];
    const modStmt = db.prepare(
      'INSERT OR IGNORE INTO modules (code, name, phase, description, is_enabled, enabled_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const m of modules) modStmt.run(...m);

    // 3. Default Settings
    setSetting('clinic_name', 'Manzar General Clinic & Maternity Home');
    setSetting('clinic_subtitle', 'Medical ERP — Core + Pharmacy Module');
    setSetting('clinic_address', 'Main Bazar, Ahmedpur Sial, Dist. Jhang');
    setSetting('clinic_phone', '0300-1234567');
    setSetting('pharmacy_license_no', 'DRAP-JHG-0412');
    setSetting('near_expiry_days', '90');
    setSetting('auto_logout_minutes', '30');
    setSetting('receipt_footer', 'Shukriya! Dawa doctor ke mashware se istemal karein. Khuli dawa wapas nahi hogi.');
    setSetting('default_theme', 'teal');
    setSetting('currency_symbol', 'Rs.');

    // 4. Staff Users (Individual logins — NO shared accounts)
    const ownerPass = hashPassword('Owner@123');
    const bilalPass = hashPassword('Bilal@123');
    const ahmedPass = hashPassword('Ahmed@123');

    const ownerId = Number(
      db
        .prepare(
          `INSERT INTO users (branch_id, username, full_name, role, phone, password_hash, preferred_theme, max_discount_pct, created_at, updated_at)
           VALUES (1, 'owner', 'Dr. Manzar (Owner)', 'OWNER', '0300-1234567', ?, 'teal', 100, ?, ?)`
        )
        .run(ownerPass, now, now).lastInsertRowid
    );

    const bilalId = Number(
      db
        .prepare(
          `INSERT INTO users (branch_id, username, full_name, role, phone, password_hash, preferred_theme, max_discount_pct, created_by, created_at, updated_at)
           VALUES (1, 'bilal', 'Bilal (Pharmacy Staff)', 'PHARMACIST', '0301-7654321', ?, 'sage', 5, ?, ?, ?)`
        )
        .run(bilalPass, ownerId, now, now).lastInsertRowid
    );

    const ahmedId = Number(
      db
        .prepare(
          `INSERT INTO users (branch_id, username, full_name, role, phone, password_hash, preferred_theme, max_discount_pct, created_by, created_at, updated_at)
           VALUES (1, 'ahmed', 'Ahmed (Purchase Staff)', 'PURCHASE_STAFF', '0345-9988776', ?, 'sky', 0, ?, ?, ?)`
        )
        .run(ahmedPass, ownerId, now, now).lastInsertRowid
    );

    // 5. Pharmaceutical Companies (Manufacturers — separate from Suppliers)
    const companyNames = [
      ['GSK Pakistan', 'GSK'],
      ['Getz Pharma', 'GTZ'],
      ['Searle Pakistan', 'SRL'],
      ['Sami Pharmaceuticals', 'SAM'],
      ['Abbott Laboratories', 'ABT'],
      ['Hilton Pharma', 'HLT'],
      ['Martin Dow', 'MDW'],
      ['Sanofi Aventis', 'SNF'],
      ['B. Braun / Surgical', 'SRG'],
    ];
    const companyIds: Record<string, number> = {};
    for (const [name, code] of companyNames) {
      const id = Number(
        db
          .prepare('INSERT INTO companies (branch_id, name, short_code) VALUES (1, ?, ?)')
          .run(name, code).lastInsertRowid
      );
      companyIds[code] = id;
    }

    // 6. Suppliers (Distributors)
    const supplierData = [
      ['Muller & Phipps Pakistan', 'Tariq Mahmood', '0300-8811223', 'Jhang Road Distribution Hub', 14500],
      ['Sami Pharma Distributors', 'Rashid Ali', '0321-4455667', 'Multan Main Depot', 6200],
      ['UDL Medical Distribution', 'Kamran Khan', '0333-5566778', 'Faisalabad Medical Market', 0],
      ['Al-Shifa Surgical Depot', 'Imran Siddiqui', '0302-9900112', 'Lahore Surgical Bazar', 3500],
    ];
    const supplierIds: number[] = [];
    for (const [name, person, phone, addr, payable] of supplierData) {
      const id = Number(
        db
          .prepare(
            `INSERT INTO suppliers (branch_id, name, contact_person, phone, address, balance_payable, created_by)
             VALUES (1, ?, ?, ?, ?, ?, ?)`
          )
          .run(name, person, phone, addr, payable, ownerId).lastInsertRowid
      );
      supplierIds.push(id);
    }

    // 7. Patients / Customers (Unified Core table — shared family phone allowed)
    const patientsData = [
      ['PT-1001', 'Muhammad Ali', '0300-1234567', 'Male', 34, 0, 'Regular OPD & Pharmacy patient'],
      ['PT-1002', 'Fatima Bibi', '0301-7654321', 'Female', 27, 450, 'Maternity follow-up — Rs. 450 udhaar balance'],
      ['PT-1003', 'Usman Ghani', '0345-9988776', 'Male', 42, 0, 'Hypertension regular prescriptions'],
      ['PT-1004', 'Zainab Bibi', '0301-7654321', 'Female', 5, 0, 'Daughter of Fatima Bibi (shared family phone)'],
    ];
    const patientIds: number[] = [];
    for (const [code, name, phone, gender, age, due, notes] of patientsData) {
      const id = Number(
        db
          .prepare(
            `INSERT INTO patients (branch_id, patient_code, full_name, phone, gender, age, balance_due, notes, created_by, created_at, updated_at)
             VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(code, name, phone, gender, age, due, notes, bilalId, now, now).lastInsertRowid
      );
      patientIds.push(id);
    }

    // 8. Medicines (A–Z realistic Pakistani clinic inventory + surgical + controlled + fridge)
    interface SeedMed {
      name: string;
      generic: string;
      strength: string;
      form: string;
      cat: 'MEDICINE' | 'SURGICAL' | 'OTHER';
      comp: string;
      base: string;
      strip: string;
      box: string;
      ups: number;
      spb: number;
      minLevel: number;
      rack: string;
      controlled?: boolean;
      fridge?: boolean;
      batches: Array<{
        batchNo: string;
        expiryDays: number;
        qtyBase: number;
        buyBase: number;
        sellBase: number;
        supplierIdx: number;
      }>;
    }

    const seedMeds: SeedMed[] = [
      {
        name: 'Augmentin 625mg',
        generic: 'Co-Amoxiclav',
        strength: '625mg',
        form: 'Tablet',
        cat: 'MEDICINE',
        comp: 'GSK',
        base: 'Tablet',
        strip: 'Strip',
        box: 'Box',
        ups: 6,
        spb: 2,
        minLevel: 36,
        rack: 'A-01',
        batches: [
          { batchNo: 'AUG-26A', expiryDays: 55, qtyBase: 24, buyBase: 42, sellBase: 55, supplierIdx: 0 }, // Near expiry!
          { batchNo: 'AUG-27B', expiryDays: 320, qtyBase: 120, buyBase: 43, sellBase: 56, supplierIdx: 0 },
        ],
      },
      {
        name: 'Brufen Syrup 120ml',
        generic: 'Ibuprofen',
        strength: '100mg/5ml',
        form: 'Syrup',
        cat: 'MEDICINE',
        comp: 'ABT',
        base: 'Bottle',
        strip: 'Bottle',
        box: 'Carton',
        ups: 1,
        spb: 12,
        minLevel: 10,
        rack: 'B-03',
        batches: [
          { batchNo: 'BRF-55', expiryDays: 290, qtyBase: 32, buyBase: 95, sellBase: 135, supplierIdx: 0 },
        ],
      },
      {
        name: 'Calpol 6+ Syrup',
        generic: 'Paracetamol',
        strength: '250mg/5ml',
        form: 'Syrup',
        cat: 'MEDICINE',
        comp: 'GSK',
        base: 'Bottle',
        strip: 'Bottle',
        box: 'Carton',
        ups: 1,
        spb: 12,
        minLevel: 10,
        rack: 'C-01',
        batches: [
          { batchNo: 'CLP-12', expiryDays: 45, qtyBase: 5, buyBase: 110, sellBase: 150, supplierIdx: 0 }, // Low stock + near expiry
        ],
      },
      {
        name: 'Ceftriaxone 1g Injection',
        generic: 'Ceftriaxone Sodium',
        strength: '1g',
        form: 'Injection',
        cat: 'MEDICINE',
        comp: 'SAM',
        base: 'Vial',
        strip: 'Vial',
        box: 'Box',
        ups: 1,
        spb: 10,
        minLevel: 10,
        rack: 'C-04',
        batches: [
          { batchNo: 'CEF-08', expiryDays: 38, qtyBase: 6, buyBase: 180, sellBase: 250, supplierIdx: 1 }, // Low + near expiry
          { batchNo: 'CEF-OLD', expiryDays: -15, qtyBase: 4, buyBase: 175, sellBase: 240, supplierIdx: 1 }, // EXPIRED (blocked from sale!)
        ],
      },
      {
        name: 'Disposable Syringe 5cc',
        generic: 'Sterile 5ml Syringe',
        strength: '5cc',
        form: 'Piece',
        cat: 'SURGICAL',
        comp: 'SRG',
        base: 'Piece',
        strip: 'Pack',
        box: 'Box',
        ups: 10,
        spb: 10,
        minLevel: 50,
        rack: 'S-01',
        batches: [
          { batchNo: 'SYR-901', expiryDays: 540, qtyBase: 350, buyBase: 14, sellBase: 25, supplierIdx: 3 },
        ],
      },
      {
        name: 'Flagyl 400mg',
        generic: 'Metronidazole',
        strength: '400mg',
        form: 'Tablet',
        cat: 'MEDICINE',
        comp: 'SNF',
        base: 'Tablet',
        strip: 'Strip',
        box: 'Box',
        ups: 10,
        spb: 20,
        minLevel: 50,
        rack: 'F-02',
        batches: [
          { batchNo: 'FLG-101', expiryDays: 400, qtyBase: 0, buyBase: 3.5, sellBase: 5.0, supplierIdx: 2 }, // OUT OF STOCK!
        ],
      },
      {
        name: 'IV Cannula 22G',
        generic: 'Venflon Cannula',
        strength: '22G Blue',
        form: 'Piece',
        cat: 'SURGICAL',
        comp: 'SRG',
        base: 'Piece',
        strip: 'Piece',
        box: 'Box',
        ups: 1,
        spb: 50,
        minLevel: 15,
        rack: 'S-02',
        batches: [
          { batchNo: 'CAN-22B', expiryDays: 480, qtyBase: 45, buyBase: 75, sellBase: 120, supplierIdx: 3 },
        ],
      },
      {
        name: 'Lexotanil 3mg',
        generic: 'Bromazepam',
        strength: '3mg',
        form: 'Tablet',
        cat: 'MEDICINE',
        comp: 'MDW',
        base: 'Tablet',
        strip: 'Strip',
        box: 'Box',
        ups: 10,
        spb: 3,
        minLevel: 20,
        rack: 'CTRL-1',
        controlled: true,
        batches: [
          { batchNo: 'LEX-03A', expiryDays: 260, qtyBase: 60, buyBase: 12, sellBase: 18, supplierIdx: 2 },
        ],
      },
      {
        name: 'Oxytocin 5 IU Injection',
        generic: 'Oxytocin (Cold Chain)',
        strength: '5 IU/ml',
        form: 'Injection',
        cat: 'MEDICINE',
        comp: 'HLT',
        base: 'Ampoule',
        strip: 'Ampoule',
        box: 'Box',
        ups: 1,
        spb: 10,
        minLevel: 10,
        rack: 'FRIDGE-1',
        fridge: true,
        batches: [
          { batchNo: 'OXY-77F', expiryDays: 210, qtyBase: 30, buyBase: 48, sellBase: 75, supplierIdx: 1 },
        ],
      },
      {
        name: 'Panadol 500mg',
        generic: 'Paracetamol',
        strength: '500mg',
        form: 'Tablet',
        cat: 'MEDICINE',
        comp: 'GSK',
        base: 'Tablet',
        strip: 'Strip',
        box: 'Box',
        ups: 10,
        spb: 20,
        minLevel: 100,
        rack: 'P-01',
        batches: [
          { batchNo: 'PAN-A', expiryDays: 60, qtyBase: 50, buyBase: 2.2, sellBase: 3.0, supplierIdx: 0 }, // 5 strips, FEFO first!
          { batchNo: 'PAN-B', expiryDays: 300, qtyBase: 1500, buyBase: 2.3, sellBase: 3.2, supplierIdx: 0 }, // 150 strips
        ],
      },
      {
        name: 'Risek 40mg',
        generic: 'Omeprazole',
        strength: '40mg',
        form: 'Capsule',
        cat: 'MEDICINE',
        comp: 'GTZ',
        base: 'Capsule',
        strip: 'Strip',
        box: 'Box',
        ups: 7,
        spb: 2,
        minLevel: 28,
        rack: 'R-02',
        batches: [
          { batchNo: 'RSK-19', expiryDays: 250, qtyBase: 280, buyBase: 20.5, sellBase: 28.0, supplierIdx: 0 },
        ],
      },
      {
        name: 'Zestril 10mg',
        generic: 'Lisinopril',
        strength: '10mg',
        form: 'Tablet',
        cat: 'MEDICINE',
        comp: 'SRL',
        base: 'Tablet',
        strip: 'Strip',
        box: 'Box',
        ups: 14,
        spb: 2,
        minLevel: 28,
        rack: 'Z-01',
        batches: [
          { batchNo: 'ZST-41', expiryDays: 340, qtyBase: 140, buyBase: 14.0, sellBase: 20.0, supplierIdx: 2 },
        ],
      },
    ];

    const medMap: Record<string, { id: number; firstBatchId: number; sellBase: number; buyBase: number; ups: number; compName: string }> = {};

    for (const m of seedMeds) {
      const compId = companyIds[m.comp];
      const compName = companyNames.find((c) => c[1] === m.comp)![0];
      const normKey = normalizeMedicineKey({
        name: m.name,
        strength: m.strength,
        dosageForm: m.form,
        companyId: compId,
      });

      const medId = Number(
        db
          .prepare(
            `INSERT INTO medicines (
               branch_id, name, generic_name, strength, dosage_form, category, company_id,
               normalized_key, base_unit, strip_unit, box_unit, units_per_strip, strips_per_box,
               min_stock_level, rack_no, is_controlled, is_fridge_item, created_by, created_at, updated_at
             ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            m.name,
            m.generic,
            m.strength,
            m.form,
            m.cat,
            compId,
            normKey,
            m.base,
            m.strip,
            m.box,
            m.ups,
            m.spb,
            m.minLevel,
            m.rack,
            m.controlled ? 1 : 0,
            m.fridge ? 1 : 0,
            ahmedId,
            now,
            now
          ).lastInsertRowid
      );

      let firstBatchId = 0;
      for (const b of m.batches) {
        const expDate = getPktDateOffset(b.expiryDays);
        const batchId = Number(
          db
            .prepare(
              `INSERT INTO batches (
                 branch_id, medicine_id, batch_no, expiry_date, qty_base,
                 purchase_price_base, sale_price_base, supplier_id, created_by, created_at, updated_at
               ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              medId,
              b.batchNo,
              expDate,
              b.qtyBase,
              b.buyBase,
              b.sellBase,
              supplierIds[b.supplierIdx],
              ahmedId,
              now,
              now
            ).lastInsertRowid
        );
        if (!firstBatchId) firstBatchId = batchId;

        if (b.qtyBase > 0) {
          db.prepare(
            `INSERT INTO stock_movements (
               branch_id, medicine_id, batch_id, movement_type, qty_delta_base, balance_after_base,
               unit_cost_base, ref_type, ref_id, reason, created_by, created_at
             ) VALUES (1, ?, ?, 'OPENING', ?, ?, ?, 'OPENING', 'INIT', 'Initial clinic opening stock', ?, ?)`
          ).run(medId, batchId, b.qtyBase, b.qtyBase, b.buyBase, ahmedId, now);
        }
      }

      medMap[m.name] = {
        id: medId,
        firstBatchId,
        sellBase: m.batches[0].sellBase,
        buyBase: m.batches[0].buyBase,
        ups: m.ups,
        compName,
      };
    }

    // 9. Sample Purchase Invoice (Today)
    const purchId = Number(
      db
        .prepare(
          `INSERT INTO purchases (
             branch_id, purchase_no, supplier_invoice_no, supplier_id, purchase_date,
             subtotal, trade_discount_amount, net_total, paid_amount, due_amount,
             payment_status, notes, created_by, created_at
           ) VALUES (1, 'PUR-2026-000001', 'MP-88421', ?, ?, 10250, 250, 10000, 6000, 4000, 'PARTIAL', 'Routine weekly stock replenishment (with 10+1 bonus)', ?, ?)`
        )
        .run(supplierIds[0], today, ahmedId, now).lastInsertRowid
    );

    const panInfo = medMap['Panadol 500mg'];
    db.prepare(
      `INSERT INTO purchase_items (
         purchase_id, medicine_id, batch_id, batch_no, expiry_date, unit_type,
         qty_paid_units, bonus_units, qty_base_total, cost_per_unit, trade_discount_pct,
         effective_cost_base, sale_price_base, line_total
       ) VALUES (?, ?, ?, 'PAN-B', ?, 'BOX', 10, 1, 2200, 460, 0, 2.09, 3.2, 4600)`
    ).run(purchId, panInfo.id, panInfo.firstBatchId, getPktDateOffset(300));

    // 10. Sample Sales (Previous 5 days + Today's sales for Live Dashboard & Today's Sold Medicines)
    let invSeq = 1;
    const createSeedSale = (
      daysAgo: number,
      staffId: number,
      patientIdx: number | null,
      custName: string,
      custPhone: string,
      items: Array<{ medName: string; qtyBase: number; sellUnit: 'BASE' | 'STRIP' | 'BOX'; qtyInput: number }>,
      paidRatio = 1
    ) => {
      const sDate = getPktDateOffset(-daysAgo);
      const sTime = `${sDate}T11:${String(10 + invSeq).padStart(2, '0')}:00+05:00`;
      const invNo = `PH-2026-${String(invSeq++).padStart(6, '0')}`;

      let subtotal = 0;
      let totalCost = 0;
      for (const it of items) {
        const info = medMap[it.medName];
        subtotal += roundMoney(it.qtyBase * info.sellBase);
        totalCost += roundMoney(it.qtyBase * info.buyBase);
      }
      subtotal = roundMoney(subtotal);
      totalCost = roundMoney(totalCost);
      const profit = roundMoney(subtotal - totalCost);
      const paid = roundMoney(subtotal * paidRatio);
      const due = roundMoney(subtotal - paid);
      const status = due <= 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID';

      const invId = Number(
        db
          .prepare(
            `INSERT INTO invoices (
               branch_id, invoice_no, module, sale_type, sale_date, patient_id,
               customer_name, customer_phone, subtotal, discount_pct, discount_amount,
               tax_amount, net_total, total_cost, total_profit, paid_amount, due_amount,
               payment_status, payment_method, created_by, created_at
             ) VALUES (1, ?, 'PHARMACY', 'RETAIL', ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?, ?, ?, ?, 'CASH', ?, ?)`
          )
          .run(
            invNo,
            sDate,
            patientIdx !== null ? patientIds[patientIdx] : null,
            custName,
            custPhone,
            subtotal,
            subtotal,
            totalCost,
            profit,
            paid,
            due,
            status,
            staffId,
            sTime
          ).lastInsertRowid
      );

      for (const it of items) {
        const info = medMap[it.medName];
        const lineTotal = roundMoney(it.qtyBase * info.sellBase);
        const lineCost = roundMoney(it.qtyBase * info.buyBase);
        const lineProfit = roundMoney(lineTotal - lineCost);
        const unitSalePrice = roundMoney(lineTotal / it.qtyInput);
        const batchRow = db.prepare('SELECT batch_no, expiry_date FROM batches WHERE id = ?').get(info.firstBatchId) as {
          batch_no: string;
          expiry_date: string;
        };

        db.prepare(
          `INSERT INTO sale_items (
             invoice_id, medicine_id, medicine_name_snapshot, company_name_snapshot,
             batch_id, batch_no_snapshot, expiry_date_snapshot, sell_unit, qty_input, qty_base,
             unit_sale_price, sale_price_base, cost_price_base, line_total, line_cost, line_profit
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          invId,
          info.id,
          it.medName,
          info.compName,
          info.firstBatchId,
          batchRow.batch_no,
          batchRow.expiry_date,
          it.sellUnit,
          it.qtyInput,
          it.qtyBase,
          unitSalePrice,
          info.sellBase,
          info.buyBase,
          lineTotal,
          lineCost,
          lineProfit
        );
      }

      if (paid > 0) {
        db.prepare(
          `INSERT INTO payments (branch_id, invoice_id, patient_id, amount, method, direction, payment_date, reference_note, created_by, created_at)
           VALUES (1, ?, ?, ?, 'CASH', 'IN', ?, ?, ?, ?)`
        ).run(invId, patientIdx !== null ? patientIds[patientIdx] : null, paid, sDate, `Payment for ${invNo}`, staffId, sTime);
      }
      return invId;
    };

    // Past 5 days sales (so 7-day chart & weekly/monthly reports are live and genuine)
    createSeedSale(5, bilalId, 0, 'Muhammad Ali', '0300-1234567', [
      { medName: 'Augmentin 625mg', qtyBase: 12, sellUnit: 'STRIP', qtyInput: 2 },
      { medName: 'Panadol 500mg', qtyBase: 20, sellUnit: 'STRIP', qtyInput: 2 },
    ]);
    createSeedSale(4, bilalId, 2, 'Usman Ghani', '0345-9988776', [
      { medName: 'Zestril 10mg', qtyBase: 28, sellUnit: 'STRIP', qtyInput: 2 },
      { medName: 'Risek 40mg', qtyBase: 14, sellUnit: 'STRIP', qtyInput: 2 },
    ]);
    createSeedSale(3, ownerId, null, 'Walk-in Customer', '', [
      { medName: 'Brufen Syrup 120ml', qtyBase: 2, sellUnit: 'BASE', qtyInput: 2 },
      { medName: 'Flagyl 400mg', qtyBase: 30, sellUnit: 'STRIP', qtyInput: 3 }, // Stock is now 0, sales history preserved!
    ]);
    createSeedSale(2, bilalId, 1, 'Fatima Bibi', '0301-7654321', [
      { medName: 'Ceftriaxone 1g Injection', qtyBase: 3, sellUnit: 'BASE', qtyInput: 3 },
      { medName: 'Disposable Syringe 5cc', qtyBase: 5, sellUnit: 'BASE', qtyInput: 5 },
    ]);
    createSeedSale(1, bilalId, null, 'Haji Akram', '0304-5511223', [
      { medName: 'Risek 40mg', qtyBase: 21, sellUnit: 'STRIP', qtyInput: 3 },
      { medName: 'Panadol 500mg', qtyBase: 30, sellUnit: 'STRIP', qtyInput: 3 },
    ]);

    // Today's sales (shows up immediately in Today's Sold Medicines & Owner Dashboard)
    createSeedSale(0, bilalId, 0, 'Muhammad Ali', '0300-1234567', [
      { medName: 'Panadol 500mg', qtyBase: 20, sellUnit: 'STRIP', qtyInput: 2 },
      { medName: 'Augmentin 625mg', qtyBase: 6, sellUnit: 'STRIP', qtyInput: 1 },
    ]);
    createSeedSale(0, bilalId, 1, 'Fatima Bibi', '0301-7654321', [
      { medName: 'Calpol 6+ Syrup', qtyBase: 1, sellUnit: 'BASE', qtyInput: 1 },
      { medName: 'Risek 40mg', qtyBase: 14, sellUnit: 'STRIP', qtyInput: 2 },
      { medName: 'Disposable Syringe 5cc', qtyBase: 4, sellUnit: 'BASE', qtyInput: 4 },
    ], 0.7); // Partial payment -> Udhaar
    createSeedSale(0, ownerId, 2, 'Usman Ghani', '0345-9988776', [
      { medName: 'Zestril 10mg', qtyBase: 14, sellUnit: 'STRIP', qtyInput: 1 },
      { medName: 'Brufen Syrup 120ml', qtyBase: 1, sellUnit: 'BASE', qtyInput: 1 },
    ]);

    // 11. Sample Pending Approval Request (so Owner Approval Queue is live)
    const panBatch = db
      .prepare("SELECT id, qty_base FROM batches WHERE batch_no = 'PAN-A'")
      .get() as { id: number; qty_base: number };
    db.prepare(
      `INSERT INTO approval_requests (
         branch_id, request_type, status, entity_type, entity_id,
         summary, reason, payload_json, requested_by, requested_at
       ) VALUES (1, 'STOCK_ADJUSTMENT', 'PENDING', 'BATCH', ?, ?, ?, ?, ?, ?)`
    ).run(
      panBatch.id,
      'Adjust Panadol 500mg (Batch PAN-A): -10 Tablets (1 damaged strip)',
      '1 strip torn during shelf arrangement',
      JSON.stringify({ batchId: panBatch.id, medicineId: panInfo.id, qtyDeltaBase: -10 }),
      bilalId,
      now
    );

    // 12. Initial Audit Log entries
    const auditEntries = [
      [ownerId, 'Dr. Manzar (Owner)', 'OWNER', 'CORE', 'SYSTEM_INIT', 'BRANCH', '1', 'Initialized Manzar General Clinic & Maternity Home ERP (Phase 1: Core + Pharmacy)', null, JSON.stringify({ modules: ['PHARMACY'] })],
      [ahmedId, 'Ahmed (Purchase Staff)', 'PURCHASE_STAFF', 'PHARMACY', 'PURCHASE_CREATE', 'PURCHASE', String(purchId), 'Recorded Purchase Invoice PUR-2026-000001 (Muller & Phipps Pakistan, Rs. 10,000)', null, JSON.stringify({ purchaseNo: 'PUR-2026-000001', netTotal: 10000 })],
      [bilalId, 'Bilal (Pharmacy Staff)', 'PHARMACIST', 'PHARMACY', 'APPROVAL_REQUEST', 'BATCH', String(panBatch.id), 'Requested stock adjustment (-10 Tablets) on Panadol 500mg Batch PAN-A', JSON.stringify({ qty_base: panBatch.qty_base }), JSON.stringify({ requested_qty_base: panBatch.qty_base - 10 })],
    ];
    const audStmt = db.prepare(
      `INSERT INTO audit_logs (branch_id, user_id, actor_name, actor_role, module, action, entity_type, entity_id, summary, before_json, after_json, ip_address, created_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '127.0.0.1', ?)`
    );
    for (const a of auditEntries) audStmt.run(...a, now);
  });

  return { seeded: true };
}

// Allow direct execution: npm run seed
if (process.argv[1] && process.argv[1].endsWith('seed.ts')) {
  const res = seedIfEmpty();
  console.log(res.seeded ? 'Seeded Manzar Clinic ERP database.' : 'Database already seeded.');
}
