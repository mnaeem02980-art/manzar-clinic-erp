import React, { useEffect, useState } from 'react';
import {
  Printer,
  Download,
  X,
  Edit3,
  Eye,
  Save,
  Plus,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import { apiRequest, type ClinicInfo, type UserRole } from '../lib/api';
import {
  usePrintStudio,
  type PrintMetaField,
  type PrintPaperFormat,
  type PrintSummaryLine,
} from '../lib/printContext';

interface Props {
  clinic: ClinicInfo | null;
  userRole: UserRole;
  staffName: string;
  onClinicSaved?: (next: Partial<ClinicInfo>) => void;
}

function escapeHtml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const PrintStudioModal: React.FC<Props> = ({ clinic, userRole, staffName, onClinicSaved }) => {
  const { activeDoc, closePrintStudio } = usePrintStudio();

  const [format, setFormat] = useState<PrintPaperFormat>('a4');
  const [clinicName, setClinicName] = useState('');
  const [clinicAddress, setClinicAddress] = useState('');
  const [clinicPhone, setClinicPhone] = useState('');
  const [licenseNo, setLicenseNo] = useState('');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [meta, setMeta] = useState<PrintMetaField[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [summaryLines, setSummaryLines] = useState<PrintSummaryLine[]>([]);
  const [customNote, setCustomNote] = useState('');
  const [footerText, setFooterText] = useState('');
  const [showHeaderMeta, setShowHeaderMeta] = useState(true);
  const [showSignature, setShowSignature] = useState(true);
  const [mobilePane, setMobilePane] = useState<'edit' | 'preview'>('preview');
  const [editRowsOpen, setEditRowsOpen] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    if (!activeDoc) return;
    setFormat(activeDoc.defaultFormat || 'a4');
    setClinicName(clinic?.name || 'Manzar General Clinic & Maternity Home');
    setClinicAddress(clinic?.address || 'Main Bazar, Ahmedpur Sial, Dist. Jhang');
    setClinicPhone(clinic?.phone || '0300-1234567');
    setLicenseNo(clinic?.pharmacyLicenseNo || 'DRAP-JHG-0412');
    setTitle(activeDoc.title);
    setSubtitle(activeDoc.subtitle || '');
    setMeta((activeDoc.meta || []).map((m) => ({ ...m })));
    setHeaders([...activeDoc.headers]);
    setRows(activeDoc.rows.map((r) => [...r]));
    setSummaryLines((activeDoc.summaryLines || []).map((s) => ({ ...s })));
    setCustomNote(activeDoc.customNote || '');
    setFooterText(
      activeDoc.footerText !== undefined
        ? activeDoc.footerText
        : clinic?.receiptFooter || 'Shukriya! Dawa doctor ke mashware se istemal karein.'
    );
    setShowSignature(activeDoc.showSignature !== false);
    setShowHeaderMeta(true);
    setEditRowsOpen(false);
    setMobilePane('preview');
    setSavedNotice('');
  }, [activeDoc, clinic]);

  if (!activeDoc) return null;

  const isThermal = format === 'thermal';

  const handleSaveHeaderDefaults = async () => {
    try {
      await apiRequest('/api/core/settings', {
        method: 'PUT',
        body: {
          clinic_name: clinicName,
          clinic_address: clinicAddress,
          clinic_phone: clinicPhone,
          pharmacy_license_no: licenseNo,
          receipt_footer: footerText,
        },
      });
      onClinicSaved?.({
        name: clinicName,
        address: clinicAddress,
        phone: clinicPhone,
        pharmacyLicenseNo: licenseNo,
        receiptFooter: footerText,
      });
      setSavedNotice('Clinic print header & footer defaults saved!');
      setTimeout(() => setSavedNotice(''), 2500);
    } catch {
      setSavedNotice('Could not save defaults (Owner permission required).');
    }
  };

  // Real Direct Print via crisp @page print window (works with Thermal 80mm, A5, A4 Portrait/Landscape!)
  const handleDirectPrint = () => {
    const pageRule =
      format === 'thermal'
        ? '@page { size: 80mm auto; margin: 3mm; }'
        : format === 'a5'
        ? '@page { size: A5 portrait; margin: 10mm; }'
        : format === 'a4-landscape'
        ? '@page { size: A4 landscape; margin: 10mm; }'
        : '@page { size: A4 portrait; margin: 12mm; }';

    const bodyWidth = format === 'thermal' ? '74mm' : '100%';
    const baseFont = format === 'thermal' ? '10px' : '12px';

    const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  ${pageRule}
  * { box-sizing: border-box; }
  body {
    font-family: 'Segoe UI', Arial, sans-serif;
    color: #0f172a;
    background: #ffffff;
    width: ${bodyWidth};
    margin: 0 auto;
    font-size: ${baseFont};
    line-height: 1.4;
  }
  .header { text-align: ${isThermal ? 'center' : 'left'}; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 10px; }
  .clinic-name { font-size: ${isThermal ? '14px' : '20px'}; font-weight: 800; margin: 0; }
  .clinic-sub { font-size: ${isThermal ? '9px' : '11px'}; color: #475569; margin-top: 2px; }
  .doc-title { font-size: ${isThermal ? '11px' : '15px'}; font-weight: 800; margin: 8px 0 2px; text-transform: uppercase; letter-spacing: 0.3px; }
  .doc-subtitle { font-size: ${isThermal ? '9px' : '11px'}; color: #475569; margin-bottom: 8px; }
  .meta-grid { display: ${isThermal ? 'block' : 'grid'}; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 16px; margin-bottom: 10px; font-size: ${isThermal ? '9.5px' : '11.5px'}; }
  .meta-row strong { color: #334155; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0; font-size: ${isThermal ? '9px' : '11px'}; }
  th { background: #f1f5f9; border-top: 1px solid #334155; border-bottom: 1px solid #334155; padding: ${isThermal ? '4px 2px' : '6px 6px'}; text-align: left; font-weight: 700; }
  td { border-bottom: 1px solid #e2e8f0; padding: ${isThermal ? '4px 2px' : '5px 6px'}; vertical-align: top; }
  .summary { margin-top: 10px; margin-left: auto; width: ${isThermal ? '100%' : '260px'}; border-top: 1.5px solid #0f172a; padding-top: 6px; }
  .sum-row { display: flex; justify-content: space-between; padding: 2px 0; font-size: ${isThermal ? '10px' : '12px'}; }
  .sum-row.bold { font-weight: 800; font-size: ${isThermal ? '12px' : '14px'}; border-top: 1px dashed #94a3b8; margin-top: 3px; padding-top: 4px; }
  .note-box { margin-top: 10px; padding: 6px 8px; border: 1px dashed #64748b; border-radius: 4px; font-size: ${isThermal ? '9px' : '11px'}; background: #f8fafc; }
  .sig-row { display: flex; justify-content: space-between; margin-top: 28px; font-size: 11px; }
  .sig-box { border-top: 1px solid #334155; width: 42%; text-align: center; padding-top: 4px; }
  .footer { margin-top: 14px; text-align: center; font-size: ${isThermal ? '8.5px' : '10px'}; color: #475569; border-top: 1px dashed #cbd5e1; padding-top: 6px; }
</style>
</head>
<body>
  <div class="header">
    <div class="clinic-name">${escapeHtml(clinicName)}</div>
    ${
      showHeaderMeta
        ? `<div class="clinic-sub">${escapeHtml(clinicAddress)}${clinicPhone ? ` | Ph: ${escapeHtml(clinicPhone)}` : ''}${
            licenseNo ? ` | Lic: ${escapeHtml(licenseNo)}` : ''
          }</div>`
        : ''
    }
  </div>
  <div class="doc-title">${escapeHtml(title)}</div>
  ${subtitle ? `<div class="doc-subtitle">${escapeHtml(subtitle)}</div>` : ''}
  ${
    meta.length > 0
      ? `<div class="meta-grid">${meta
          .map((m) => `<div class="meta-row"><strong>${escapeHtml(m.label)}:</strong> ${escapeHtml(m.value)}</div>`)
          .join('')}</div>`
      : ''
  }
  <table>
    <thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
    <tbody>
      ${rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}
    </tbody>
  </table>
  ${
    summaryLines.length > 0
      ? `<div class="summary">${summaryLines
          .map(
            (s) =>
              `<div class="sum-row ${s.bold ? 'bold' : ''}"><span>${escapeHtml(s.label)}</span><span>${escapeHtml(s.value)}</span></div>`
          )
          .join('')}</div>`
      : ''
  }
  ${customNote ? `<div class="note-box"><strong>Note / Instructions:</strong> ${escapeHtml(customNote)}</div>` : ''}
  ${
    showSignature && !isThermal
      ? `<div class="sig-row"><div class="sig-box">Prepared By: ${escapeHtml(staffName)}</div><div class="sig-box">Authorized Signature / Clinic Stamp</div></div>`
      : ''
  }
  ${footerText ? `<div class="footer">${escapeHtml(footerText)}</div>` : ''}
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;

    const w = window.open('', '_blank', 'width=900,height=720');
    if (!w) {
      alert('Popup blocked by browser. Please allow popups or click Download PDF.');
      return;
    }
    w.document.open();
    w.document.write(html);
    w.document.close();
  };

  // Real Editable PDF Export matching exact edited fields & selected paper format!
  const handleDownloadPdf = async () => {
    const { jsPDF } = await import('jspdf');
    const fname = `${(activeDoc.filename || title.toLowerCase().replace(/[^a-z0-9]+/g, '-')).slice(0, 50)}-${format}.pdf`;

    if (format === 'thermal') {
      const hMm = Math.max(125, 80 + rows.length * 10 + meta.length * 4 + summaryLines.length * 5);
      const doc = new jsPDF({ unit: 'mm', format: [80, hMm] });
      let y = 8;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(clinicName, 40, y, { align: 'center', maxWidth: 72 });
      y += 6.5;
      if (showHeaderMeta) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        doc.text(`${clinicAddress} | Ph: ${clinicPhone}`, 40, y, { align: 'center', maxWidth: 72 });
        y += 4;
        if (licenseNo) {
          doc.text(`License: ${licenseNo}`, 40, y, { align: 'center' });
          y += 3.5;
        }
      }
      doc.text('------------------------------------------------', 40, y, { align: 'center' });
      y += 4;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text(title, 40, y, { align: 'center', maxWidth: 72 });
      y += 4.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      for (const m of meta) {
        doc.text(`${m.label}: ${m.value}`, 4, y, { maxWidth: 72 });
        y += 3.8;
      }
      doc.text('------------------------------------------------', 40, y, { align: 'center' });
      y += 4;
      for (const r of rows) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.text(String(r[0] || '').slice(0, 36), 4, y);
        y += 3.6;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        const detail = r.slice(1).join(' | ');
        doc.text(detail.slice(0, 48), 5, y);
        y += 4.2;
      }
      doc.text('------------------------------------------------', 40, y, { align: 'center' });
      y += 4;
      for (const s of summaryLines) {
        doc.setFont('helvetica', s.bold ? 'bold' : 'normal');
        doc.setFontSize(s.bold ? 9 : 7.8);
        doc.text(`${s.label}: ${s.value}`, 76, y, { align: 'right' });
        y += 4.2;
      }
      if (customNote) {
        y += 2;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        doc.text(`Note: ${customNote}`, 4, y, { maxWidth: 72 });
        y += 6;
      }
      if (footerText) {
        y += 2;
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7);
        doc.text(footerText, 40, y, { align: 'center', maxWidth: 72 });
      }
      doc.save(fname);
      return;
    }

    const orientation = format === 'a4-landscape' ? 'landscape' : 'portrait';
    const pageFmt = format === 'a5' ? 'a5' : 'a4';
    const doc = new jsPDF({ unit: 'mm', format: pageFmt, orientation });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 12;
    const usableW = pageW - margin * 2;
    let y = 15;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(format === 'a5' ? 13 : 16);
    doc.text(clinicName, margin, y);
    y += 5.5;
    if (showHeaderMeta) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.text(`${clinicAddress}  |  Ph: ${clinicPhone}  |  Lic: ${licenseNo}`, margin, y);
      y += 4;
    }
    doc.line(margin, y, pageW - margin, y);
    y += 6;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(format === 'a5' ? 10.5 : 12.5);
    doc.text(title, margin, y);
    y += 4.5;
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.text(subtitle, margin, y);
      y += 4.5;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    for (let i = 0; i < meta.length; i += 2) {
      const m1 = meta[i];
      const m2 = meta[i + 1];
      doc.text(`${m1.label}: ${m1.value}`, margin, y);
      if (m2) doc.text(`${m2.label}: ${m2.value}`, margin + usableW / 2, y);
      y += 4.5;
    }
    y += 2;

    const colW = usableW / Math.max(1, headers.length);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    headers.forEach((h, i) => doc.text(String(h).slice(0, 22), margin + i * colW, y));
    y += 2;
    doc.line(margin, y, pageW - margin, y);
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    for (const r of rows) {
      r.forEach((cell, i) => doc.text(String(cell ?? '').slice(0, 26), margin + i * colW, y));
      y += 5;
      if (y > pageH - 28) {
        doc.addPage();
        y = 16;
      }
    }

    if (summaryLines.length > 0) {
      y += 2;
      doc.line(pageW - margin - 70, y, pageW - margin, y);
      y += 5;
      for (const s of summaryLines) {
        doc.setFont('helvetica', s.bold ? 'bold' : 'normal');
        doc.setFontSize(s.bold ? 10 : 8.5);
        doc.text(`${s.label}: ${s.value}`, pageW - margin, y, { align: 'right' });
        y += 4.8;
      }
    }

    if (customNote) {
      y += 3;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.text(`Note: ${customNote}`, margin, y, { maxWidth: usableW });
      y += 7;
    }

    if (showSignature) {
      y = Math.min(pageH - 18, y + 12);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.line(margin, y, margin + 55, y);
      doc.text(`Prepared By: ${staffName}`, margin, y + 4);
      doc.line(pageW - margin - 60, y, pageW - margin, y);
      doc.text('Authorized Signature / Stamp', pageW - margin - 60, y + 4);
    }

    if (footerText) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.text(footerText, pageW / 2, pageH - 7, { align: 'center', maxWidth: usableW });
    }

    doc.save(fname);
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Editable Print Studio"
    >
      <div className="surface rounded-2xl sm:rounded-3xl max-w-6xl w-full max-h-[94vh] flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="px-4 py-3 border-b border-c flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Printer className="w-5 h-5 shrink-0" style={{ color: 'var(--accent)' }} />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-primary-c truncate">
                Editable Print &amp; PDF Studio
              </h3>
              <p className="text-[11px] text-muted-c truncate">
                Print ya PDF se pehle Clinic Header, Title, Customer, Notes aur Items edit karein
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Mobile Pane Switch */}
            <div className="flex lg:hidden surface-2 rounded-xl p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setMobilePane('edit')}
                className={`px-2.5 py-1 rounded-lg font-bold inline-flex items-center gap-1 ${
                  mobilePane === 'edit' ? 'btn-accent' : 'text-secondary-c'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" /> Edit
              </button>
              <button
                type="button"
                onClick={() => setMobilePane('preview')}
                className={`px-2.5 py-1 rounded-lg font-bold inline-flex items-center gap-1 ${
                  mobilePane === 'preview' ? 'btn-accent' : 'text-secondary-c'
                }`}
              >
                <Eye className="w-3.5 h-3.5" /> Preview
              </button>
            </div>

            <button
              type="button"
              onClick={handleDirectPrint}
              className="btn-accent px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" /> Print Now
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="surface-2 px-3 py-1.5 rounded-xl text-xs font-bold text-primary-c inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Download PDF
            </button>
            <button
              type="button"
              onClick={closePrintStudio}
              aria-label="Close Print Studio"
              className="surface-2 p-1.5 rounded-xl text-muted-c hover:text-primary-c"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body: Left Editor + Right Live Paper Preview */}
        <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Editor Column */}
          <div
            className={`lg:col-span-5 border-r border-c overflow-y-auto overscroll-contain p-4 space-y-3.5 text-xs ${
              mobilePane === 'edit' ? 'block' : 'hidden lg:block'
            }`}
          >
            {savedNotice && (
              <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-700 font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" /> {savedNotice}
              </div>
            )}

            {/* Paper Size Selector */}
            <div>
              <label className="block font-bold text-primary-c mb-1.5">Paper / Printer Format</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-1.5">
                {[
                  { id: 'thermal', label: 'Thermal 80mm' },
                  { id: 'a4', label: 'A4 Portrait' },
                  { id: 'a4-landscape', label: 'A4 Landscape' },
                  { id: 'a5', label: 'A5 Half-Page' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFormat(f.id as PrintPaperFormat)}
                    className={`py-1.5 px-2.5 rounded-xl font-bold text-xs ${
                      format === f.id ? 'btn-accent' : 'surface-2 text-secondary-c'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Editable Clinic Header */}
            <div className="surface-2 rounded-2xl p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-primary-c">Clinic Header Details (Editable)</span>
                {userRole === 'OWNER' && (
                  <button
                    type="button"
                    onClick={handleSaveHeaderDefaults}
                    className="text-[11px] font-bold inline-flex items-center gap-1 hover:underline"
                    style={{ color: 'var(--accent)' }}
                  >
                    <Save className="w-3 h-3" /> Save Default
                  </button>
                )}
              </div>
              <input
                value={clinicName}
                onChange={(e) => setClinicName(e.target.value)}
                placeholder="Clinic Name"
                aria-label="Print Clinic Name"
                className="input-field py-1.5 text-xs"
              />
              <input
                value={clinicAddress}
                onChange={(e) => setClinicAddress(e.target.value)}
                placeholder="Address"
                className="input-field py-1.5 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={clinicPhone}
                  onChange={(e) => setClinicPhone(e.target.value)}
                  placeholder="Phone"
                  className="input-field py-1.5 text-xs"
                />
                <input
                  value={licenseNo}
                  onChange={(e) => setLicenseNo(e.target.value)}
                  placeholder="Pharmacy License #"
                  className="input-field py-1.5 text-xs"
                />
              </div>
            </div>

            {/* Document Title & Subtitle */}
            <div className="surface-2 rounded-2xl p-3 space-y-2">
              <span className="font-bold text-primary-c block">Document Title &amp; Details</span>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                aria-label="Print Document Title"
                className="input-field py-1.5 text-xs font-semibold"
              />
              <input
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Subtitle (optional)"
                className="input-field py-1.5 text-xs"
              />
              {meta.map((m, idx) => (
                <div key={idx} className="grid grid-cols-5 gap-1.5 items-center">
                  <input
                    value={m.label}
                    onChange={(e) =>
                      setMeta((p) => p.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))
                    }
                    className="input-field py-1 text-[11px] col-span-2 font-semibold"
                  />
                  <input
                    value={m.value}
                    onChange={(e) =>
                      setMeta((p) => p.map((x, i) => (i === idx ? { ...x, value: e.target.value } : x)))
                    }
                    className="input-field py-1 text-[11px] col-span-3"
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() => setMeta((p) => [...p, { label: 'Doctor / Ref', value: 'Dr. Manzar' }])}
                className="text-[11px] font-bold inline-flex items-center gap-1"
                style={{ color: 'var(--accent)' }}
              >
                <Plus className="w-3 h-3" /> Add Custom Field (e.g. Doctor Name)
              </button>
            </div>

            {/* Editable Table Rows Toggle */}
            <div className="surface-2 rounded-2xl p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-primary-c">Edit Print Rows ({rows.length})</span>
                <button
                  type="button"
                  onClick={() => setEditRowsOpen((v) => !v)}
                  className="text-[11px] font-bold"
                  style={{ color: 'var(--accent)' }}
                >
                  {editRowsOpen ? 'Hide Rows' : 'Edit Lines'}
                </button>
              </div>
              {editRowsOpen && (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {rows.map((r, rIdx) => (
                    <div key={rIdx} className="surface rounded-xl p-2 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] text-muted-c">
                        <span>Row #{rIdx + 1}</span>
                        <button
                          type="button"
                          onClick={() => setRows((p) => p.filter((_, i) => i !== rIdx))}
                          className="text-rose-500 inline-flex items-center gap-0.5"
                        >
                          <Trash2 className="w-3 h-3" /> Remove
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {r.map((cell, cIdx) => (
                          <input
                            key={cIdx}
                            value={cell}
                            onChange={(e) =>
                              setRows((p) =>
                                p.map((row, i) =>
                                  i === rIdx ? row.map((v, j) => (j === cIdx ? e.target.value : v)) : row
                                )
                              )
                            }
                            placeholder={headers[cIdx]}
                            className="input-field py-1 text-[11px]"
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Custom Note, Footer & Toggles */}
            <div className="surface-2 rounded-2xl p-3 space-y-2">
              <label className="block font-bold text-primary-c">Custom Print Note / Rx Instructions</label>
              <textarea
                rows={2}
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="e.g. Subah shaam 1 goli khane ke baad / Verified copy"
                aria-label="Custom Print Note"
                className="input-field py-1.5 text-xs"
              />
              <label className="block font-bold text-primary-c pt-1">Receipt / Report Footer</label>
              <input
                value={footerText}
                onChange={(e) => setFooterText(e.target.value)}
                className="input-field py-1.5 text-xs"
              />
              <div className="flex flex-wrap gap-3 pt-1">
                <label className="inline-flex items-center gap-1.5 font-semibold">
                  <input type="checkbox" checked={showHeaderMeta} onChange={(e) => setShowHeaderMeta(e.target.checked)} />
                  Show Address &amp; License
                </label>
                <label className="inline-flex items-center gap-1.5 font-semibold">
                  <input type="checkbox" checked={showSignature} onChange={(e) => setShowSignature(e.target.checked)} />
                  Signature &amp; Stamp Box
                </label>
              </div>
            </div>
          </div>

          {/* Live Paper Preview Column */}
          <div
            className={`lg:col-span-7 bg-slate-200/80 dark:bg-slate-900/80 overflow-auto overscroll-contain p-4 sm:p-6 flex justify-center items-start ${
              mobilePane === 'preview' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            <div
              className="bg-white text-slate-900 shadow-xl rounded-md p-5 sm:p-7 transition-all"
              style={{
                width: isThermal ? '310px' : format === 'a5' ? '480px' : '100%',
                maxWidth: isThermal ? '310px' : format === 'a4-landscape' ? '920px' : '680px',
              }}
            >
              {/* Paper Header */}
              <div className={`border-b-2 border-slate-900 pb-2.5 mb-3 ${isThermal ? 'text-center' : ''}`}>
                <div className={`${isThermal ? 'text-sm' : 'text-lg'} font-extrabold text-slate-900`}>
                  {clinicName}
                </div>
                {showHeaderMeta && (
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    {clinicAddress}
                    {clinicPhone ? ` | Ph: ${clinicPhone}` : ''}
                    {licenseNo ? ` | Lic: ${licenseNo}` : ''}
                  </div>
                )}
              </div>

              <div className={`${isThermal ? 'text-xs text-center' : 'text-sm'} font-extrabold uppercase tracking-wide text-slate-900`}>
                {title}
              </div>
              {subtitle && (
                <div className={`text-[11px] text-slate-600 mb-2 ${isThermal ? 'text-center' : ''}`}>{subtitle}</div>
              )}

              {meta.length > 0 && (
                <div className={`grid ${isThermal ? 'grid-cols-1' : 'grid-cols-2'} gap-x-4 gap-y-1 text-[11px] my-2.5`}>
                  {meta.map((m, i) => (
                    <div key={i}>
                      <span className="font-bold text-slate-700">{m.label}:</span> {m.value}
                    </div>
                  ))}
                </div>
              )}

              {/* Paper Table */}
              <div className="overflow-x-auto my-2.5">
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-y border-slate-700">
                      {headers.map((h, i) => (
                        <th key={i} className="py-1.5 px-1.5 text-left font-bold text-slate-900">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length === 0 ? (
                      <tr>
                        <td colSpan={headers.length} className="py-4 text-center text-slate-500">
                          No rows to print.
                        </td>
                      </tr>
                    ) : (
                      rows.map((r, rIdx) => (
                        <tr key={rIdx} className="border-b border-slate-200">
                          {r.map((cell, cIdx) => (
                            <td key={cIdx} className="py-1.5 px-1.5 text-slate-800">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Paper Summary */}
              {summaryLines.length > 0 && (
                <div className={`${isThermal ? 'w-full' : 'w-64 ml-auto'} border-t-2 border-slate-900 pt-2 mt-3 space-y-1 text-xs`}>
                  {summaryLines.map((s, i) => (
                    <div
                      key={i}
                      className={`flex justify-between ${
                        s.bold ? 'font-extrabold text-sm border-t border-dashed border-slate-400 pt-1 mt-1' : ''
                      }`}
                    >
                      <span>{s.label}</span>
                      <span>{s.value}</span>
                    </div>
                  ))}
                </div>
              )}

              {customNote && (
                <div className="mt-3 p-2.5 rounded border border-dashed border-slate-500 bg-slate-50 text-[11px]">
                  <strong>Note / Instructions:</strong> {customNote}
                </div>
              )}

              {showSignature && !isThermal && (
                <div className="grid grid-cols-2 gap-8 mt-8 text-[11px] text-slate-700">
                  <div className="border-t border-slate-700 pt-1 text-center">Prepared By: {staffName}</div>
                  <div className="border-t border-slate-700 pt-1 text-center">Authorized Signature / Stamp</div>
                </div>
              )}

              {footerText && (
                <div className="mt-4 pt-2 border-t border-dashed border-slate-300 text-center text-[10px] text-slate-600 italic">
                  {footerText}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
