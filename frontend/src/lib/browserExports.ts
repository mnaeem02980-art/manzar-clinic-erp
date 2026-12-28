import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function downloadJsonBackup(snapshot: Record<string, unknown>, dateStr: string) {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  triggerBlobDownload(blob, `manzar-clinic-erp-backup-${dateStr}.json`);
}

export function downloadOpeningStockTemplate() {
  const rows = [
    {
      'Medicine Name': 'Disprin 300mg',
      'Generic / Formula': 'Aspirin',
      Strength: '300mg',
      'Form (Tablet/Syrup/Injection)': 'Tablet',
      Company: 'GSK Pakistan',
      'Base Unit': 'Tablet',
      'Units Per Strip': 10,
      'Strips Per Box': 10,
      'Min Stock (Base)': 50,
      'Rack No': 'D-01',
      'Batch No': 'DSP-2027',
      'Expiry Date (YYYY-MM-DD)': '2027-10-31',
      'Opening Qty (Base Units)': 200,
      'Purchase Price (Base)': 2.0,
      'Sale Price (Base)': 3.0,
    },
  ];
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Opening Stock');
  XLSX.writeFile(wb, 'manzar-opening-stock-template.xlsx');
}

export function exportRowsToExcel(
  sheetName: string,
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>
) {
  const aoa = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = headers.map(() => ({ wch: 20 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename);
}

export function parseOpeningStockWorkbook(buffer: ArrayBuffer): Array<Record<string, any>> {
  const wb = XLSX.read(buffer, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) return [];
  const aoa = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1 });
  const out: Array<Record<string, any>> = [];
  for (let i = 1; i < aoa.length; i++) {
    const r = aoa[i] || [];
    const name = String(r[0] ?? '').trim();
    if (!name) continue;
    out.push({
      rowNumber: i + 1,
      name,
      generic: String(r[1] ?? '').trim(),
      strength: String(r[2] ?? '').trim(),
      form: String(r[3] ?? 'Tablet').trim() || 'Tablet',
      companyName: String(r[4] ?? 'General Pharma').trim() || 'General Pharma',
      baseUnit: String(r[5] ?? 'Tablet').trim() || 'Tablet',
      ups: Math.max(1, Number(r[6]) || 1),
      spb: Math.max(1, Number(r[7]) || 1),
      minLevel: Math.max(0, Number(r[8]) || 20),
      rack: String(r[9] ?? '').trim(),
      batchNo: String(r[10] ?? '').trim(),
      expiryDate: String(r[11] ?? '').trim(),
      qtyBase: Math.max(0, Math.round(Number(r[12]) || 0)),
      buyBase: Math.max(0, Number(r[13]) || 0),
      sellBase: Math.max(0, Number(r[14]) || 0),
    });
  }
  return out;
}

export function generateInvoicePdf(
  inv: Record<string, any>,
  items: Array<Record<string, any>>,
  clinic: Record<string, any>,
  format: 'thermal' | 'a4'
) {
  const clinicName = clinic.clinic_name || 'Manzar General Clinic & Maternity Home';
  const clinicAddr = clinic.clinic_address || 'Main Bazar, Ahmedpur Sial';
  const clinicPhone = clinic.clinic_phone || '';
  const licenseNo = clinic.pharmacy_license_no || '';
  const footer = clinic.receipt_footer || 'Thank you for visiting!';

  if (format === 'thermal') {
    const heightMm = Math.max(115, 76 + items.length * 10);
    const doc = new jsPDF({ unit: 'mm', format: [80, heightMm] });
    let y = 8;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(clinicName, 40, y, { align: 'center', maxWidth: 72 });
    y += 7;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(clinicAddr, 40, y, { align: 'center', maxWidth: 72 });
    y += 4;
    if (clinicPhone || licenseNo) {
      doc.text(`Ph: ${clinicPhone} | Lic: ${licenseNo}`, 40, y, { align: 'center' });
      y += 4;
    }
    doc.text('------------------------------------------------', 40, y, { align: 'center' });
    y += 4;

    doc.setFontSize(8);
    doc.text(`Invoice: ${inv.invoice_no}`, 4, y);
    y += 4;
    doc.text(`Date: ${String(inv.created_at || '').replace('T', ' ').slice(0, 19)}`, 4, y);
    y += 4;
    doc.text(`Customer: ${inv.customer_name}`, 4, y);
    y += 4;
    doc.text(`Staff: ${inv.staff_name}`, 4, y);
    y += 3.5;
    doc.text('------------------------------------------------', 40, y, { align: 'center' });
    y += 4;

    for (const it of items) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text(`${it.medicine_name} [${it.batch_no}]`, 4, y, { maxWidth: 72 });
      y += 3.8;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.text(`${it.qty_input} ${it.sell_unit} x Rs.${it.unit_sale_price}`, 6, y);
      doc.text(`Rs.${it.line_total}`, 76, y, { align: 'right' });
      y += 4.5;
    }

    doc.text('------------------------------------------------', 40, y, { align: 'center' });
    y += 4;
    doc.setFontSize(8);
    doc.text(`Subtotal: Rs. ${inv.subtotal}`, 76, y, { align: 'right' });
    y += 4;
    if (inv.discount_amount > 0) {
      doc.text(`Discount (${inv.discount_pct}%): -Rs. ${inv.discount_amount}`, 76, y, { align: 'right' });
      y += 4;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(`NET TOTAL: Rs. ${inv.net_total}`, 76, y, { align: 'right' });
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`Paid (${inv.payment_method}): Rs. ${inv.paid_amount}`, 76, y, { align: 'right' });
    y += 4;
    if (inv.due_amount > 0) {
      doc.setFont('helvetica', 'bold');
      doc.text(`UDHAAR DUE: Rs. ${inv.due_amount}`, 76, y, { align: 'right' });
      y += 4;
    }
    y += 3;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    doc.text(footer, 40, y, { align: 'center', maxWidth: 72 });

    doc.save(`${inv.invoice_no}-thermal-80mm.pdf`);
  } else {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    let y = 18;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(clinicName, 14, y);
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(`${clinicAddr}  |  Phone: ${clinicPhone}  |  License: ${licenseNo}`, 14, y);
    y += 4;
    doc.line(14, y, 196, y);
    y += 8;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(`PHARMACY INVOICE — ${inv.invoice_no}`, 14, y);
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(`Date & Time: ${String(inv.created_at || '').replace('T', ' ').slice(0, 19)} (PKT)`, 14, y);
    y += 5;
    doc.text(`Customer: ${inv.customer_name}   Phone: ${inv.customer_phone || 'N/A'}`, 14, y);
    y += 5;
    doc.text(`Cashier / Staff: ${inv.staff_name}   Status: ${inv.payment_status} (${inv.payment_method})`, 14, y);
    y += 8;

    // Header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('#', 14, y);
    doc.text('Medicine', 22, y);
    doc.text('Batch / Exp', 92, y);
    doc.text('Qty', 132, y);
    doc.text('Rate', 160, y, { align: 'right' });
    doc.text('Total', 196, y, { align: 'right' });
    y += 2;
    doc.line(14, y, 196, y);
    y += 6;

    doc.setFont('helvetica', 'normal');
    items.forEach((it, idx) => {
      doc.text(String(idx + 1), 14, y);
      doc.text(String(it.medicine_name).slice(0, 36), 22, y);
      doc.text(`${it.batch_no} (${it.expiry_date})`, 92, y);
      doc.text(`${it.qty_input} ${it.sell_unit}`, 132, y);
      doc.text(`Rs.${it.unit_sale_price}`, 160, y, { align: 'right' });
      doc.text(`Rs.${it.line_total}`, 196, y, { align: 'right' });
      y += 6;
      if (y > 265) {
        doc.addPage();
        y = 20;
      }
    });

    y += 3;
    doc.line(120, y, 196, y);
    y += 6;
    doc.text(`Subtotal: Rs. ${inv.subtotal}`, 196, y, { align: 'right' });
    y += 5;
    if (inv.discount_amount > 0) {
      doc.text(`Discount (${inv.discount_pct}%): -Rs. ${inv.discount_amount}`, 196, y, { align: 'right' });
      y += 5;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.text(`Net Payable: Rs. ${inv.net_total}`, 196, y, { align: 'right' });
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(`Amount Paid: Rs. ${inv.paid_amount}`, 196, y, { align: 'right' });
    y += 5;
    if (inv.due_amount > 0) {
      doc.setFont('helvetica', 'bold');
      doc.text(`Balance Due (Udhaar): Rs. ${inv.due_amount}`, 196, y, { align: 'right' });
      y += 5;
    }

    y += 12;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.text(footer, 105, y, { align: 'center' });
    doc.save(`${inv.invoice_no}-A4.pdf`);
  }
}

export function generateTableReportPdf(
  title: string,
  subtitle: string,
  clinic: Record<string, any>,
  headers: string[],
  rows: Array<Array<string | number>>,
  footerSummary: string,
  filename: string
) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = 16;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(clinic.clinic_name || 'Manzar General Clinic & Maternity Home', 14, y);
  y += 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`${clinic.clinic_address || 'Ahmedpur Sial'}  |  Lic: ${clinic.pharmacy_license_no || ''}`, 14, y);
  y += 4;
  doc.line(14, y, 196, y);
  y += 7;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(title, 14, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(subtitle, 14, y);
  y += 7;

  const colW = 182 / Math.max(1, headers.length);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  headers.forEach((h, i) => doc.text(String(h).slice(0, 18), 14 + i * colW, y));
  y += 2;
  doc.line(14, y, 196, y);
  y += 5.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  for (const r of rows) {
    r.forEach((cell, i) => doc.text(String(cell ?? '').slice(0, 22), 14 + i * colW, y));
    y += 5.2;
    if (y > 272) {
      doc.addPage();
      y = 18;
    }
  }

  if (footerSummary) {
    y += 3;
    doc.line(14, y, 196, y);
    y += 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(footerSummary, 196, y, { align: 'right' });
  }

  doc.save(filename);
}
