import React, { useEffect, useMemo, useState } from 'react';
import {
  Package,
  Search,
  Plus,
  ChevronDown,
  ChevronRight,
  Download,
  Upload,
  FileText,
  History,
  ClipboardCheck,
  GitMerge,
  Eye,
  Edit3,
  AlertCircle,
  SlidersHorizontal,
  Trash2,
  RotateCcw,
  Printer,
  UserCheck,
  Calendar,
} from 'lucide-react';
import { apiRequest, triggerDownload, fmtRs, type AuthUser } from '../lib/api';
import { usePrintStudio } from '../lib/printContext';

interface Props {
  user: AuthUser;
  initialFilter?: string;
  autoOpenAdd?: boolean;
  onAutoOpenConsumed?: () => void;
}

export const StockView: React.FC<Props> = ({
  user,
  initialFilter = 'ALL',
  autoOpenAdd = false,
  onAutoOpenConsumed,
}) => {
  const [data, setData] = useState<any>(null);
  const [deletedData, setDeletedData] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [filter, setFilter] = useState(initialFilter);
  const [sort, setSort] = useState('NAME_AZ');
  const [staffFilter, setStaffFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(50);
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [modalError, setModalError] = useState('');
  const [notice, setNotice] = useState('');

  // Modals
  const [showAddMed, setShowAddMed] = useState(false);
  const [similarMeds, setSimilarMeds] = useState<any[]>([]);
  const [newMed, setNewMed] = useState({
    name: '',
    genericName: '',
    strength: '',
    dosageForm: 'Tablet',
    category: 'MEDICINE',
    companyId: '',
    companyMode: 'LIST' as 'LIST' | 'MANUAL',
    manualCompanyName: '',
    baseUnit: 'Tablet',
    stripUnit: 'Strip',
    boxUnit: 'Box',
    unitsPerStrip: '10',
    stripsPerBox: '10',
    minStockLevel: '30',
    rackNo: '',
    isControlled: false,
    isFridgeItem: false,
    entryDate: new Date().toISOString().slice(0, 10),
    batchNo: '',
    expiryDate: '2028-06-30',
    qtyBase: '',
    purchasePriceBase: '',
    salePriceBase: '',
  });

  const [addBatchMed, setAddBatchMed] = useState<any>(null);
  const [newBatch, setNewBatch] = useState({
    batchNo: '',
    expiryDate: '2028-06-30',
    qtyBase: '',
    purchasePriceBase: '',
    salePriceBase: '',
  });

  const [priceBatch, setPriceBatch] = useState<any>(null);
  const [editSalePrice, setEditSalePrice] = useState('');

  const [adjustBatch, setAdjustBatch] = useState<any>(null);
  const [adjustType, setAdjustType] = useState<'STOCK_ADJUSTMENT' | 'EXPIRED_WRITE_OFF' | 'SUPPLIER_RETURN'>('STOCK_ADJUSTMENT');
  const [adjustDelta, setAdjustDelta] = useState('-10');
  const [adjustReason, setAdjustReason] = useState('');

  const [showLedger, setShowLedger] = useState(false);
  const [ledgerRows, setLedgerRows] = useState<any[]>([]);

  const [showMerge, setShowMerge] = useState(false);
  const [mergeSource, setMergeSource] = useState('');
  const [mergeTarget, setMergeTarget] = useState('');

  const [showAudit, setShowAudit] = useState(false);
  const [auditCounts, setAuditCounts] = useState<Record<number, string>>({});

  // View, Edit & Soft-Delete / Recover Medicine states
  const [viewMed, setViewMed] = useState<any>(null);
  const [editMed, setEditMed] = useState<any>(null);
  const [deleteConfirmMed, setDeleteConfirmMed] = useState<any>(null);
  const { openPrintStudio } = usePrintStudio();

  const canSeeCost = user.role === 'OWNER' || user.role === 'PURCHASE_STAFF';
  const isOwner = user.role === 'OWNER';

  const load = async (_f?: string, _s?: string, _q?: string) => {
    if (!data) setLoading(true);
    setError('');
    try {
      const reqs: Promise<any>[] = [
        apiRequest('/api/pharmacy/medicines?filter=ALL&sort=NAME_AZ'),
        apiRequest('/api/pharmacy/companies'),
      ];
      if (isOwner) {
        reqs.push(apiRequest('/api/pharmacy/medicines?filter=DELETED&sort=NAME_AZ'));
      }
      const [medRes, compRes, delRes] = await Promise.all(reqs);
      setData(medRes);
      setCompanies(compRes.companies || []);
      if (delRes) setDeletedData(delRes.medicines || []);
      if (!newMed.companyId && compRes.companies?.length > 0) {
        setNewMed((prev) => ({ ...prev, companyId: String(compRes.companies[0].id) }));
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter]);

  useEffect(() => {
    if (autoOpenAdd) {
      setModalError('');
      setShowAddMed(true);
      onAutoOpenConsumed?.();
    }
  }, [autoOpenAdd]);

  useEffect(() => {
    load();
  }, []);

  // Zero-latency instant similar-medicine duplicate warning from RAM (0ms, 0 network calls!)
  const checkSimilar = (val: string) => {
    setNewMed((p) => ({ ...p, name: val }));
    const q = val.trim().toLowerCase();
    if (q.length < 2) {
      setSimilarMeds([]);
      return;
    }
    const pool = data?.medicines || [];
    const hits = pool
      .filter(
        (m: any) =>
          String(m.name || '').toLowerCase().includes(q) ||
          String(m.generic_name || '').toLowerCase().includes(q)
      )
      .slice(0, 8)
      .map((m: any) => ({
        id: m.id,
        name: m.name,
        strength: m.strength,
        dosage_form: m.dosage_form,
        company_name: m.company_name || '',
      }));
    setSimilarMeds(hits);
  };

  // Helper: either use selected company OR automatically create/match manually typed company!
  const resolveCompanyId = async (mode: 'LIST' | 'MANUAL', selectedId: string, manualName: string): Promise<number> => {
    if (mode === 'MANUAL' || selectedId === '__MANUAL__') {
      const clean = manualName.trim();
      if (!clean) {
        throw new Error('Please type a Company (Manufacturer) name.');
      }
      const existing = companies.find((c) => String(c.name || '').trim().toLowerCase() === clean.toLowerCase());
      if (existing) return Number(existing.id);
      const created = await apiRequest('/api/pharmacy/companies', {
        method: 'POST',
        body: { name: clean, shortCode: clean.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'CMP' },
      });
      setCompanies((prev) => [...prev, { id: created.id, name: created.name || clean }].sort((a, b) => a.name.localeCompare(b.name)));
      return Number(created.id);
    }
    return Number(selectedId || companies[0]?.id || 0);
  };

  const handleAddMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setModalError('');
    if (!newMed.name.trim()) {
      setModalError('Medicine name is required.');
      return;
    }
    setSaving(true);
    try {
      const resolvedCompanyId = await resolveCompanyId(newMed.companyMode, newMed.companyId, newMed.manualCompanyName);
      if (!resolvedCompanyId) {
        setModalError('Please select or type a Company (Manufacturer).');
        setSaving(false);
        return;
      }
      const qtyNum = Number(newMed.qtyBase) || 0;
      const buyNum = Number(newMed.purchasePriceBase) || 0;
      const saleNum = Number(newMed.salePriceBase) || 0;
      const hasStockOrPrice = newMed.batchNo.trim() !== '' || qtyNum > 0 || saleNum > 0 || buyNum > 0;
      const res = await apiRequest('/api/pharmacy/medicines', {
        method: 'POST',
        body: {
          ...newMed,
          companyId: resolvedCompanyId,
          unitsPerStrip: Math.max(1, Number(newMed.unitsPerStrip) || 1),
          stripsPerBox: Math.max(1, Number(newMed.stripsPerBox) || 1),
          minStockLevel: Math.max(0, Number(newMed.minStockLevel) || 0),
          initialBatch: hasStockOrPrice
            ? {
                batchNo: newMed.batchNo.trim(),
                expiryDate: newMed.expiryDate,
                qtyBase: qtyNum,
                purchasePriceBase: buyNum,
                salePriceBase: saleNum,
              }
            : undefined,
        },
      });
      const addedName = newMed.name.trim();
      setShowAddMed(false);
      setModalError('');
      setFilter('ALL');
      setSearch('');
      setNotice(
        `Medicine "${addedName}" added & auto-sorted A–Z${
          res.batchNo ? ` (Batch ${res.batchNo}, Qty: ${qtyNum} ${newMed.baseUnit})` : ''
        } — ready in Stock & POS!`
      );
      setNewMed((p) => ({
        ...p,
        name: '',
        genericName: '',
        strength: '',
        rackNo: '',
        batchNo: '',
        qtyBase: '',
        purchasePriceBase: '',
        salePriceBase: '',
        companyMode: 'LIST',
        manualCompanyName: '',
        companyId: String(resolvedCompanyId),
      }));
      setSimilarMeds([]);
      await load('ALL', sort, '');
    } catch (err: any) {
      setModalError(err.message || 'Failed to add medicine.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addBatchMed) return;
    setError('');
    setModalError('');
    setSaving(true);
    try {
      await apiRequest(`/api/pharmacy/medicines/${addBatchMed.id}/batches`, {
        method: 'POST',
        body: {
          batchNo: newBatch.batchNo,
          expiryDate: newBatch.expiryDate,
          qtyBase: Number(newBatch.qtyBase) || 0,
          purchasePriceBase: Number(newBatch.purchasePriceBase) || 0,
          salePriceBase: Number(newBatch.salePriceBase) || 0,
        },
      });
      setNotice(`Added batch ${newBatch.batchNo} under ${addBatchMed.name} (no duplicate medicine).`);
      setAddBatchMed(null);
      setNewBatch({ batchNo: '', expiryDate: '2028-06-30', qtyBase: '', purchasePriceBase: '', salePriceBase: '' });
      await load();
    } catch (err: any) {
      setModalError(err.message || 'Failed to add batch.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdatePrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!priceBatch) return;
    setError('');
    try {
      const res = await apiRequest(`/api/pharmacy/batches/${priceBatch.id}/price`, {
        method: 'PATCH',
        body: { salePriceBase: Number(editSalePrice) },
      });
      setNotice(
        `Updated Batch ${priceBatch.batch_no} sale price to Rs. ${editSalePrice} (audit logged).${
          res.warning ? ` ${res.warning}` : ''
        }`
      );
      setPriceBatch(null);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustBatch || !adjustReason.trim()) {
      setError('Mandatory reason is required.');
      return;
    }
    setError('');
    try {
      const res = await apiRequest('/api/pharmacy/approvals', {
        method: 'POST',
        body: {
          requestType: adjustType,
          entityType: 'BATCH',
          entityId: adjustBatch.id,
          summary: `${adjustType} on ${adjustBatch.medName} (${adjustBatch.batch_no}): ${adjustDelta} base`,
          reason: adjustReason,
          payload: {
            batchId: adjustBatch.id,
            qtyDeltaBase: Number(adjustDelta),
            qtyRemoveBase: Math.abs(Number(adjustDelta)),
          },
        },
      });
      setNotice(
        res.executed
          ? `${adjustType} executed and logged in Stock Ledger.`
          : `${adjustType} submitted to Owner Approval Queue.`
      );
      setAdjustBatch(null);
      setAdjustReason('');
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiRequest('/api/pharmacy/medicines/import-excel', {
        method: 'POST',
        body: fd,
        isFormData: true,
      });
      setNotice(
        `Excel Import Done: ${res.createdMeds} new medicines, ${res.createdBatches} new batches, ${res.updatedBatches} updated.`
      );
      load();
    } catch (err: any) {
      setError(err.message);
    }
    e.target.value = '';
  };

  const openLedger = async (medicineId?: number) => {
    try {
      const qs = medicineId ? `?medicineId=${medicineId}` : '';
      const res = await apiRequest(`/api/pharmacy/stock-movements${qs}`);
      setLedgerRows(res.movements || []);
      setShowLedger(true);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleMerge = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/pharmacy/medicines/merge', {
        method: 'POST',
        body: { sourceMedicineId: Number(mergeSource), targetMedicineId: Number(mergeTarget) },
      });
      setNotice(`Merged "${res.mergedFrom}" into "${res.mergedInto}" (${res.movedBatches} batches moved).`);
      setShowMerge(false);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleStockAuditSubmit = async () => {
    const items = Object.entries(auditCounts)
      .filter(([, v]) => v !== '')
      .map(([batchId, physicalQtyBase]) => ({ batchId: Number(batchId), physicalQtyBase: Number(physicalQtyBase) }));
    if (items.length === 0) {
      setError('Enter at least one physical count.');
      return;
    }
    try {
      const res = await apiRequest('/api/pharmacy/stock-audits', {
        method: 'POST',
        body: { notes: 'Routine physical stock verification', items },
      });
      setNotice(`Stock Audit #${res.auditId} saved: ${res.totalChecked} checked, ${res.mismatchCount} mismatch(es).`);
      setShowAudit(false);
      setAuditCounts({});
    } catch (e: any) {
      setError(e.message);
    }
  };

  const openEditMedicine = (m: any) => {
    setModalError('');
    setEditMed({
      id: m.id,
      name: m.name || '',
      genericName: m.generic_name || '',
      strength: m.strength || '',
      dosageForm: m.dosage_form || 'Tablet',
      category: m.category || 'MEDICINE',
      companyId: String(m.company_id || companies[0]?.id || ''),
      companyMode: 'LIST' as 'LIST' | 'MANUAL',
      manualCompanyName: '',
      baseUnit: m.base_unit || 'Tablet',
      stripUnit: m.strip_unit || 'Strip',
      boxUnit: m.box_unit || 'Box',
      unitsPerStrip: String(m.units_per_strip || 10),
      stripsPerBox: String(m.strips_per_box || 10),
      minStockLevel: String(m.min_stock_level ?? 20),
      rackNo: m.rack_no || '',
      barcode: m.barcode || '',
      isControlled: Boolean(m.is_controlled),
      isFridgeItem: Boolean(m.is_fridge_item),
    });
  };

  const handleSaveEditMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editMed) return;
    setModalError('');
    setSaving(true);
    try {
      const resolvedCompanyId = await resolveCompanyId(
        editMed.companyMode || 'LIST',
        String(editMed.companyId || ''),
        String(editMed.manualCompanyName || '')
      );
      await apiRequest(`/api/pharmacy/medicines/${editMed.id}`, {
        method: 'PATCH',
        body: {
          ...editMed,
          companyId: resolvedCompanyId,
          unitsPerStrip: Math.max(1, Number(editMed.unitsPerStrip) || 1),
          stripsPerBox: Math.max(1, Number(editMed.stripsPerBox) || 1),
          minStockLevel: Math.max(0, Number(editMed.minStockLevel) || 0),
        },
      });
      setNotice(`Medicine "${editMed.name}" updated & audit logged.`);
      setEditMed(null);
      await load();
    } catch (err: any) {
      setModalError(err.message || 'Failed to update medicine.');
    } finally {
      setSaving(false);
    }
  };

  const handleSoftDeleteMedicine = async () => {
    if (!deleteConfirmMed) return;
    setModalError('');
    setSaving(true);
    try {
      await apiRequest(`/api/pharmacy/medicines/${deleteConfirmMed.id}`, {
        method: 'PATCH',
        body: { isActive: false },
      });
      setNotice(
        `Medicine "${deleteConfirmMed.name}" moved to Deleted / Recover bin. Historical sales remain 100% safe and you can recover it anytime.`
      );
      setDeleteConfirmMed(null);
      await load();
    } catch (err: any) {
      setModalError(err.message || 'Failed to delete medicine.');
    } finally {
      setSaving(false);
    }
  };

  const handleRecoverMedicine = async (m: any) => {
    setError('');
    try {
      await apiRequest(`/api/pharmacy/medicines/${m.id}`, {
        method: 'PATCH',
        body: { isActive: true },
      });
      setNotice(`Recovered "${m.name}" back to Available Medicine Stock (A–Z) & POS!`);
      await load(filter, sort, search);
    } catch (err: any) {
      setError(err.message || 'Failed to recover medicine.');
    }
  };

  const handlePrintStockList = () => {
    const activeLabel = filterTabs.find((f) => f.id === filter)?.label || filter;
    openPrintStudio({
      title: `AVAILABLE MEDICINE STOCK (A–Z) — ${activeLabel.toUpperCase()}`,
      subtitle: `Date: ${data?.today || ''} · Sort: ${sort}`,
      defaultFormat: canSeeCost ? 'a4-landscape' : 'a4',
      filename: `manzar-medicine-stock-${filter.toLowerCase()}`,
      meta: [
        { label: 'Filter', value: activeLabel },
        { label: 'Items Listed', value: String(medicines.length) },
        { label: 'Printed By', value: user.fullName },
        { label: 'Near Expiry Rule', value: `${data?.nearExpiryDays || 90} days` },
      ],
      headers: canSeeCost
        ? ['Medicine (A-Z)', 'Company / Rack', 'Available Stock', 'Buy / Sale', 'FEFO Batch & Exp', 'Entered By & Date', 'Status']
        : ['Medicine (A-Z)', 'Company / Rack', 'Available Stock', 'Sale Price', 'FEFO Batch & Exp', 'Entered By & Date', 'Status'],
      rows: medicines.map((m: any) => [
        `${m.name}${m.generic_name ? ` (${m.generic_name})` : ''}`,
        `${m.company_name}${m.rack_no ? ` · ${m.rack_no}` : ''}`,
        `${m.qty_human} (${m.total_qty_base} ${m.base_unit})`,
        canSeeCost ? `Rs.${m.purchase_price_base} / Rs.${m.sale_price_base}` : `Rs.${m.sale_price_base}`,
        m.next_expiry ? `${m.fefo_batch_no || ''} · ${m.next_expiry}` : '—',
        `${m.entered_by_name || 'Staff'} (${m.entry_date || String(m.created_at || '').slice(0, 10) || '—'})`,
        filter === 'DELETED'
          ? 'DELETED'
          : m.is_out_of_stock
          ? 'OUT OF STOCK'
          : m.is_low_stock
          ? 'LOW STOCK'
          : 'IN STOCK',
      ]),
      summaryLines: [
        { label: 'Total Active Medicines', value: String(counts.all ?? 0) },
        { label: 'Low Stock / Out of Stock', value: `${counts.low ?? 0} Low · ${counts.out ?? 0} Out` },
        { label: 'Near Expiry / Expired', value: `${counts.nearExpiry ?? 0} Near · ${counts.expired ?? 0} Exp`, bold: true },
      ],
    });
  };

  const handlePrintLedger = () => {
    openPrintStudio({
      title: 'STOCK MOVEMENT LEDGER REPORT',
      subtitle: 'Complete audit of every stock IN/OUT transaction',
      defaultFormat: 'a4-landscape',
      filename: 'manzar-stock-movement-ledger',
      meta: [
        { label: 'Entries Shown', value: String(ledgerRows.length) },
        { label: 'Printed By', value: user.fullName },
      ],
      headers: ['Date & Time', 'Medicine & Batch', 'Movement', 'Delta', 'Balance', 'Staff & Reason'],
      rows: ledgerRows.map((r: any) => [
        String(r.created_at || '').replace('T', ' ').slice(0, 19),
        `${r.medicine_name} [${r.batch_no}]`,
        r.movement_type,
        r.qty_delta_base >= 0 ? `+${r.qty_delta_base}` : String(r.qty_delta_base),
        `${r.balance_after_base} ${r.base_unit || ''}`,
        `${r.staff_name} — ${r.reason}`,
      ]),
    });
  };

  const counts = data?.counts || {};

  // Distinct staff names who entered medicines (for Owner "Filter by Staff" dropdown)
  const enteredStaffOptions = useMemo(() => {
    const names = new Set<string>();
    for (const m of [...(data?.medicines || []), ...deletedData]) {
      if (m.entered_by_name) names.add(m.entered_by_name);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [data, deletedData]);

  // Instant 0ms client-side search, filter, staff filter & sort (ZERO network calls!)
  const medicines = useMemo(() => {
    const baseList: any[] = filter === 'DELETED' ? deletedData : data?.medicines || [];
    const q = search.trim().toLowerCase();
    let list = baseList;
    if (staffFilter !== 'ALL') {
      list = list.filter((m: any) => m.entered_by_name === staffFilter);
    }
    if (q) {
      list = list.filter(
        (m: any) =>
          String(m.name || '').toLowerCase().includes(q) ||
          String(m.generic_name || '').toLowerCase().includes(q) ||
          String(m.company_name || '').toLowerCase().includes(q) ||
          String(m.rack_no || '').toLowerCase().includes(q) ||
          String(m.barcode || '').toLowerCase().includes(q) ||
          String(m.entered_by_name || '').toLowerCase().includes(q)
      );
    }
    if (filter === 'AVAILABLE') list = list.filter((i: any) => !i.is_out_of_stock);
    else if (filter === 'LOW') list = list.filter((i: any) => i.is_low_stock);
    else if (filter === 'OUT') list = list.filter((i: any) => i.is_out_of_stock);
    else if (filter === 'NEAR_EXPIRY') list = list.filter((i: any) => i.has_near_expiry);
    else if (filter === 'EXPIRED') list = list.filter((i: any) => i.has_expired);
    else if (filter === 'FRIDGE') list = list.filter((i: any) => i.is_fridge_item);
    else if (filter === 'CONTROLLED') list = list.filter((i: any) => i.is_controlled);
    else if (filter === 'SURGICAL') list = list.filter((i: any) => i.category === 'SURGICAL');

    const sorted = [...list];
    if (sort === 'DATE_DESC')
      sorted.sort(
        (a, b) =>
          String(b.entry_date || b.created_at || '').localeCompare(String(a.entry_date || a.created_at || '')) ||
          b.id - a.id
      );
    else if (sort === 'QTY_ASC') sorted.sort((a, b) => a.total_qty_base - b.total_qty_base || a.name.localeCompare(b.name));
    else if (sort === 'QTY_DESC') sorted.sort((a, b) => b.total_qty_base - a.total_qty_base || a.name.localeCompare(b.name));
    else if (sort === 'EXPIRY_ASC') sorted.sort((a, b) => (a.next_expiry || '9999-12-31').localeCompare(b.next_expiry || '9999-12-31'));
    else if (sort === 'COMPANY_AZ') sorted.sort((a, b) => a.company_name.localeCompare(b.company_name) || a.name.localeCompare(b.name));
    else sorted.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    return sorted;
  }, [data, deletedData, filter, sort, search, staffFilter]);

  useEffect(() => {
    setVisibleLimit(50);
  }, [search, filter, sort, staffFilter]);

  const visibleMedicines = useMemo(() => medicines.slice(0, visibleLimit), [medicines, visibleLimit]);

  const filterTabs = [
    { id: 'ALL', label: `All (${counts.all ?? 0})` },
    { id: 'AVAILABLE', label: `Available (${counts.available ?? 0})` },
    { id: 'LOW', label: `Low Stock (${counts.low ?? 0})` },
    { id: 'OUT', label: `Out of Stock (${counts.out ?? 0})` },
    { id: 'NEAR_EXPIRY', label: `Near Expiry (${counts.nearExpiry ?? 0})` },
    { id: 'EXPIRED', label: `Expired (${counts.expired ?? 0})` },
    { id: 'FRIDGE', label: `Fridge (${counts.fridge ?? 0})` },
    { id: 'CONTROLLED', label: `Controlled (${counts.controlled ?? 0})` },
    { id: 'SURGICAL', label: `Surgical (${counts.surgical ?? 0})` },
    ...(isOwner ? [{ id: 'DELETED', label: `Deleted / Recover (${counts.deleted ?? 0})` }] : []),
  ];

  return (
    <div className="space-y-3 pb-6">
      {/* Compact Enterprise Header Bar */}
      <div className="surface rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Package className="w-5 h-5 shrink-0" style={{ color: 'var(--accent)' }} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-primary-c leading-tight">Available Medicine Stock (A–Z)</h2>
              <span className="badge-accent px-2 py-0.5 rounded-full text-[10px] font-bold">
                {medicines.length} shown
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setModalError('');
              if (!newMed.companyId && companies.length > 0) {
                setNewMed((p) => ({ ...p, companyId: String(companies[0].id) }));
              }
              setShowAddMed(true);
            }}
            className="btn-accent px-3 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Add Medicine
          </button>
          <button
            type="button"
            onClick={() => openLedger()}
            className="surface-2 px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-primary-c inline-flex items-center gap-1"
          >
            <History className="w-3.5 h-3.5" /> Ledger
          </button>
          <button
            type="button"
            onClick={() => setShowAudit(true)}
            className="surface-2 px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-primary-c inline-flex items-center gap-1"
          >
            <ClipboardCheck className="w-3.5 h-3.5" /> Audit
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => setShowMerge(true)}
              className="surface-2 px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-primary-c inline-flex items-center gap-1"
            >
              <GitMerge className="w-3.5 h-3.5" /> Merge
            </button>
          )}
          {canSeeCost && (
            <>
              <button
                type="button"
                onClick={() => triggerDownload('/api/pharmacy/medicines/template.xlsx')}
                className="surface-2 px-2 py-1.5 rounded-xl text-[11px] font-semibold text-secondary-c inline-flex items-center gap-1"
                title="Download Excel Opening Stock Template"
              >
                <Download className="w-3.5 h-3.5" /> Template
              </button>
              <label className="surface-2 px-2 py-1.5 rounded-xl text-[11px] font-semibold text-primary-c inline-flex items-center gap-1 cursor-pointer">
                <Upload className="w-3.5 h-3.5" /> Import
                <input type="file" accept=".xlsx" className="hidden" onChange={handleExcelUpload} />
              </label>
            </>
          )}
          <button
            type="button"
            onClick={handlePrintStockList}
            className="surface-2 px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-primary-c inline-flex items-center gap-1"
          >
            <Printer className="w-3.5 h-3.5" /> Edit &amp; Print
          </button>
          <button
            type="button"
            onClick={() => triggerDownload('/api/pharmacy/reports/export/excel?type=stock')}
            className="surface-2 px-2 py-1.5 rounded-xl text-[11px] font-semibold text-primary-c inline-flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={() => triggerDownload('/api/pharmacy/reports/export/pdf?type=stock')}
            className="surface-2 px-2 py-1.5 rounded-xl text-[11px] font-semibold text-primary-c inline-flex items-center gap-1"
          >
            <FileText className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 text-xs font-semibold">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Compact Search + By-Name/Date Switcher + Single-Row Filter Strip */}
      <div className="surface rounded-2xl p-2.5 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-muted-c absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search medicine, formula, company, rack, or staff..."
              className="input-field pl-8 py-1.5 text-xs"
              aria-label="Search Medicine Stock"
            />
          </div>

          {/* Quick By-Name / By-Date View Switcher */}
          <div className="flex items-center surface-2 rounded-xl p-0.5 text-[11px] shrink-0">
            <button
              type="button"
              onClick={() => setSort('NAME_AZ')}
              className={`px-2 py-1 rounded-lg font-bold whitespace-nowrap ${sort === 'NAME_AZ' ? 'btn-accent' : 'text-secondary-c'}`}
            >
              By Name (A–Z)
            </button>
            <button
              type="button"
              onClick={() => setSort('DATE_DESC')}
              className={`px-2 py-1 rounded-lg font-bold inline-flex items-center gap-1 whitespace-nowrap ${
                sort === 'DATE_DESC' ? 'btn-accent' : 'text-secondary-c'
              }`}
            >
              <Calendar className="w-3 h-3" /> By Entry Date
            </button>
            <button
              type="button"
              onClick={() => setSort('EXPIRY_ASC')}
              className={`px-2 py-1 rounded-lg font-bold whitespace-nowrap ${sort === 'EXPIRY_ASC' ? 'btn-accent' : 'text-secondary-c'}`}
            >
              By Expiry
            </button>
          </div>

          {/* Filter by Entered Staff */}
          <div className="flex items-center gap-1">
            <UserCheck className="w-3.5 h-3.5 text-muted-c shrink-0" />
            <select
              value={staffFilter}
              onChange={(e) => setStaffFilter(e.target.value)}
              className="input-field py-1.5 text-xs w-40"
              aria-label="Filter Stock by Entered Staff"
            >
              <option value="ALL">Entered By: All Staff</option>
              {enteredStaffOptions.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1">
            <SlidersHorizontal className="w-3.5 h-3.5 text-muted-c shrink-0" />
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="input-field py-1.5 text-xs w-40"
              aria-label="Sort Medicines"
            >
              <option value="NAME_AZ">Sort: Name (A–Z)</option>
              <option value="DATE_DESC">Sort: Latest Entry Date</option>
              <option value="EXPIRY_ASC">Sort: Earliest Expiry</option>
              <option value="QTY_ASC">Sort: Lowest Stock</option>
              <option value="QTY_DESC">Sort: Highest Stock</option>
              <option value="COMPANY_AZ">Sort: Company (A–Z)</option>
            </select>
          </div>
        </div>

        {/* Horizontal Single-Row Filter Strip (Never bloats vertically!) */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 flex-nowrap">
          {filterTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                filter === t.id ? 'btn-accent' : 'surface-2 text-secondary-c'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Deleted / Recover Notice Banner */}
      {filter === 'DELETED' && (
        <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-700 text-xs font-semibold flex flex-wrap items-center justify-between gap-2">
          <span>
            Deleted / Recover Bin: Yahan soft-deleted medicines mehfooz hain (purani sales 100% safe hain). Kisi bhi dawa ko 1 click par Recover karein.
          </span>
          <button
            type="button"
            onClick={() => setFilter('ALL')}
            className="surface px-3 py-1 rounded-lg font-bold text-primary-c"
          >
            Back to Active Stock
          </button>
        </div>
      )}

      {/* Mobile & Tablet Responsive Card Grid (< lg: 1-col on Phones, 2-col on Tablets!) */}
      <div className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-3">
        {loading ? (
          <div className="surface rounded-2xl p-6 text-center text-xs text-muted-c sm:col-span-2">Loading medicine inventory...</div>
        ) : medicines.length === 0 ? (
          <div className="surface rounded-2xl p-6 text-center text-xs text-muted-c sm:col-span-2">
            {filter === 'DELETED' ? 'No deleted medicines in Recover bin.' : 'No medicines match the selected filter.'}
          </div>
        ) : (
          visibleMedicines.map((m: any) => {
            const isOpen = !!expanded[m.id];
            return (
              <div key={`mob-${m.id}`} className="surface rounded-2xl p-3.5 space-y-2.5 text-xs flex flex-col justify-between">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-extrabold text-sm text-primary-c">{m.name}</div>
                      <div className="text-[11px] text-muted-c">
                        {m.generic_name || m.dosage_form} · {m.company_name}{m.rack_no ? ` · Rack ${m.rack_no}` : ''}
                      </div>
                    </div>
                    <div className="shrink-0">
                      {filter === 'DELETED' ? (
                        <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 font-bold text-[10px]">
                          Deleted
                        </span>
                      ) : m.is_out_of_stock ? (
                        <span className="px-2 py-0.5 rounded-full bg-red-500/15 text-red-600 font-bold text-[10px]">
                          Out of Stock
                        </span>
                      ) : m.is_low_stock ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 font-bold text-[10px]">
                          Low Stock
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 font-bold text-[10px]">
                          In Stock
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 surface-2 rounded-xl p-2.5 text-[11px]">
                    <div>
                      <div className="text-muted-c">Stock</div>
                      <div className="font-bold text-primary-c">{m.qty_human}</div>
                    </div>
                    <div>
                      <div className="text-muted-c">{canSeeCost ? 'Buy / Sale' : 'Sale Price'}</div>
                      <div className="font-bold text-primary-c">
                        {canSeeCost ? `${fmtRs(m.purchase_price_base)} / ${fmtRs(m.sale_price_base)}` : fmtRs(m.sale_price_base)}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted-c">FEFO Exp</div>
                      <div className="font-mono font-semibold">{m.next_expiry || '—'}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-c px-0.5">
                    <span className="inline-flex items-center gap-1 font-semibold text-secondary-c">
                      <UserCheck className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                      <strong className="text-primary-c">{m.entered_by_name || 'System'}</strong>
                    </span>
                    <span className="font-mono">{m.entry_date || String(m.created_at || '').slice(0, 10) || '—'}</span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {filter === 'DELETED' ? (
                    <button
                      type="button"
                      onClick={() => handleRecoverMedicine(m)}
                      className="btn-accent flex-1 py-2 rounded-xl font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Recover Medicine
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setViewMed(m)}
                        className="px-2.5 py-1.5 rounded-xl bg-sky-500/15 text-sky-700 font-bold inline-flex items-center gap-1"
                        title="View Full Medicine Details"
                      >
                        <Eye className="w-3 h-3" /> View
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpanded((p) => ({ ...p, [m.id]: !p[m.id] }))}
                        className="surface-2 px-2.5 py-1.5 rounded-xl font-semibold text-primary-c"
                      >
                        {isOpen ? 'Hide Batches' : `Batches (${m.batch_count})`}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditMedicine(m)}
                        className="surface-2 px-2.5 py-1.5 rounded-xl font-semibold text-primary-c inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3 h-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setModalError('');
                          setAddBatchMed(m);
                          setNewBatch({
                            batchNo: '',
                            expiryDate: '2028-06-30',
                            qtyBase: '',
                            purchasePriceBase: m.purchase_price_base ? String(m.purchase_price_base) : '',
                            salePriceBase: m.sale_price_base ? String(m.sale_price_base) : '',
                          });
                        }}
                        className="surface-2 px-2.5 py-1.5 rounded-xl font-semibold text-primary-c"
                      >
                        + Batch
                      </button>
                      <button
                        type="button"
                        onClick={() => openLedger(m.id)}
                        className="surface-2 px-2.5 py-1.5 rounded-xl font-semibold text-secondary-c"
                      >
                        Ledger
                      </button>
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => {
                            setModalError('');
                            setDeleteConfirmMed(m);
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-rose-500/15 text-rose-600 font-bold inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" /> Delete
                        </button>
                      )}
                    </>
                  )}
                </div>

                {isOpen && m.batches.length > 0 && (
                  <div className="surface-2 rounded-xl p-2.5 space-y-2 border-t border-c">
                    {m.batches.map((b: any) => (
                      <div key={b.id} className="surface rounded-lg p-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div>
                          <div className="font-mono font-bold text-primary-c">{b.batch_no} · Exp {b.expiry_date}</div>
                          <div className="text-muted-c">Qty: {b.qty_base} {m.base_unit} · Sale: {fmtRs(b.sale_price_base)}</div>
                        </div>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => { setPriceBatch({ ...b, medName: m.name }); setEditSalePrice(String(b.sale_price_base)); }}
                            className="surface-2 px-2 py-1 rounded font-semibold"
                          >
                            Price
                          </button>
                          <button
                            type="button"
                            onClick={() => { setAdjustBatch({ ...b, medName: m.name }); setAdjustType(b.is_expired ? 'EXPIRED_WRITE_OFF' : 'STOCK_ADJUSTMENT'); setAdjustDelta(b.is_expired ? String(-b.qty_base) : '-5'); }}
                            className="px-2 py-1 rounded bg-amber-500/15 text-amber-700 font-semibold"
                          >
                            Adjust
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Laptop & Desktop A-Z Medicine Master Table (lg+ — Adaptive 5/6 Columns, ZERO Border Spill!) */}
      <div className="hidden lg:block surface rounded-2xl overflow-x-clip">
        <div className="w-full overflow-x-auto xl:overflow-visible">
          <table className="w-full text-xs">
            <thead className="sticky -top-2.5 sm:-top-4 z-10 surface-2 shadow-sm">
              <tr className="border-b border-c text-muted-c text-left">
                <th className="py-2.5 px-3 first:rounded-tl-2xl">Medicine (A–Z), Company &amp; Status</th>
                <th className="py-2.5 px-2 text-right whitespace-nowrap">Stock</th>
                <th className="py-2.5 px-2 text-right whitespace-nowrap">
                  {canSeeCost ? 'Buy / Sale' : 'Sale Price'}
                </th>
                <th className="py-2.5 px-2 whitespace-nowrap">FEFO Exp</th>
                <th className="hidden xl:table-cell py-2.5 px-2 whitespace-nowrap">Entered By</th>
                <th className="py-2.5 px-3 text-right last:rounded-tr-2xl whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-muted-c">
                    Loading medicine inventory...
                  </td>
                </tr>
              ) : medicines.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-muted-c">
                    No medicines match the selected filter.
                  </td>
                </tr>
              ) : (
                visibleMedicines.map((m: any) => {
                  const isOpen = !!expanded[m.id];
                  const shortStaff = String(m.entered_by_name || 'System').replace(/\s*\([^)]*\)\s*/g, '').trim() || 'System';
                  const entryDateStr = m.entry_date || String(m.created_at || '').slice(0, 10) || '—';
                  return (
                    <React.Fragment key={m.id}>
                      <tr className="border-b border-c hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                        <td className="py-2 px-3">
                          <button
                            type="button"
                            onClick={() => setExpanded((p) => ({ ...p, [m.id]: !p[m.id] }))}
                            className="flex items-start gap-1.5 text-left w-full min-w-0"
                          >
                            {isOpen ? (
                              <ChevronDown className="w-3.5 h-3.5 mt-0.5 text-muted-c shrink-0" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 mt-0.5 text-muted-c shrink-0" />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="font-bold text-primary-c flex flex-wrap items-center gap-1 leading-snug">
                                <span className="text-[12.5px]">{m.name}</span>
                                {filter === 'DELETED' ? (
                                  <span className="px-1.5 py-0.5 rounded-full bg-rose-500/15 text-rose-600 font-bold text-[10px]">
                                    Deleted
                                  </span>
                                ) : m.is_out_of_stock ? (
                                  <span className="px-1.5 py-0.5 rounded-full bg-red-500/15 text-red-600 font-bold text-[10px]">
                                    Out
                                  </span>
                                ) : m.is_low_stock ? (
                                  <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 font-bold text-[10px]">
                                    Low
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 font-bold text-[10px]">
                                    In Stock
                                  </span>
                                )}
                                {m.has_near_expiry && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-orange-500/15 text-orange-600 font-bold text-[10px]">
                                    Near Exp
                                  </span>
                                )}
                                {m.has_expired && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-rose-600/15 text-rose-600 font-bold text-[10px]">
                                    {m.expired_qty_base} Exp
                                  </span>
                                )}
                                {m.is_controlled && (
                                  <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-600 text-[10px]">
                                    Ctrl
                                  </span>
                                )}
                                {m.is_fridge_item && (
                                  <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-600 text-[10px]">
                                    Fridge
                                  </span>
                                )}
                                {m.category === 'SURGICAL' && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-500/15 text-secondary-c text-[10px]">
                                    Surgical
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-muted-c leading-snug mt-0.5">
                                <span>{m.generic_name || m.dosage_form}</span>
                                {' · '}
                                <span className="text-secondary-c font-medium">{m.company_name}</span>
                                {m.rack_no ? ` · Rack ${m.rack_no}` : ''}
                                <span className="xl:hidden"> · By {shortStaff} ({entryDateStr})</span>
                              </div>
                            </div>
                          </button>
                        </td>
                        <td className="py-2 px-2 text-right whitespace-nowrap">
                          <div className="font-extrabold text-primary-c">{m.qty_human}</div>
                          <div className="text-[10px] text-muted-c">{m.total_qty_base} {m.base_unit}</div>
                        </td>
                        <td className="py-2 px-2 text-right whitespace-nowrap">
                          {canSeeCost ? (
                            <div>
                              <span className="text-muted-c">{fmtRs(m.purchase_price_base)}</span> /{' '}
                              <span className="font-bold text-primary-c">{fmtRs(m.sale_price_base)}</span>
                            </div>
                          ) : (
                            <div className="font-bold text-primary-c">{fmtRs(m.sale_price_base)}</div>
                          )}
                          {m.units_per_strip > 1 && (
                            <div className="text-[10px] text-muted-c">
                              Strip: {fmtRs(m.sale_price_strip)}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2 font-mono text-[11px] whitespace-nowrap">
                          <div>{m.next_expiry || '—'}</div>
                          {m.fefo_batch_no && <div className="text-muted-c text-[10px]">{m.fefo_batch_no}</div>}
                        </td>
                        <td className="hidden xl:table-cell py-2 px-2 whitespace-nowrap" title={m.entered_by_name || 'System'}>
                          <div className="inline-flex items-center gap-1 font-semibold text-primary-c text-[11px]">
                            <UserCheck className="w-3 h-3 shrink-0" style={{ color: 'var(--accent)' }} />
                            <span>{shortStaff}</span>
                          </div>
                          <div className="text-[10px] font-mono text-muted-c">{entryDateStr}</div>
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            {filter === 'DELETED' ? (
                              <button
                                type="button"
                                onClick={() => handleRecoverMedicine(m)}
                                className="btn-accent px-2.5 py-1 rounded-lg font-bold inline-flex items-center gap-1"
                              >
                                <RotateCcw className="w-3 h-3" /> Recover
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setViewMed(m)}
                                  className="p-1 rounded-lg bg-sky-500/15 text-sky-700 hover:bg-sky-500/25 inline-flex items-center"
                                  title="View Complete Medicine & Batch Details"
                                  aria-label={`View ${m.name}`}
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditMedicine(m)}
                                  className="surface-2 px-1.5 py-1 rounded-lg text-[11px] font-semibold text-primary-c inline-flex items-center gap-0.5"
                                  title="Edit Medicine Details"
                                >
                                  <Edit3 className="w-3 h-3" /> Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalError('');
                                    setAddBatchMed(m);
                                    setNewBatch({
                                      batchNo: '',
                                      expiryDate: '2028-06-30',
                                      qtyBase: '',
                                      purchasePriceBase: m.purchase_price_base ? String(m.purchase_price_base) : '',
                                      salePriceBase: m.sale_price_base ? String(m.sale_price_base) : '',
                                    });
                                  }}
                                  className="surface-2 px-1.5 py-1 rounded-lg text-[11px] font-semibold text-primary-c"
                                >
                                  +Batch
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openLedger(m.id)}
                                  className="surface-2 px-1.5 py-1 rounded-lg text-[11px] font-semibold text-secondary-c"
                                >
                                  Ledger
                                </button>
                                {isOwner && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setModalError('');
                                      setDeleteConfirmMed(m);
                                    }}
                                    className="px-1.5 py-1 rounded-lg text-[11px] bg-rose-500/15 text-rose-600 font-bold inline-flex items-center gap-0.5"
                                    title="Soft-Delete (Move to Recover Bin)"
                                  >
                                    <Trash2 className="w-3 h-3" /> Delete
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>

                      {/* Expanded Batches Sub-table */}
                      {isOpen && (
                        <tr className="surface-2 border-b border-c">
                          <td colSpan={6} className="p-3 pl-10">
                            <div className="text-[11px] font-bold text-secondary-c mb-2">
                              Batches for {m.name} (Ordered by FEFO Expiry)
                            </div>
                            <table className="w-full text-[11px]">
                              <thead>
                                <tr className="text-muted-c text-left border-b border-c">
                                  <th className="py-1.5 pr-3">Batch #</th>
                                  <th className="py-1.5 px-2">Expiry Date</th>
                                  <th className="py-1.5 px-2 text-right">Remaining Qty</th>
                                  {canSeeCost && <th className="py-1.5 px-2 text-right">Buy Price</th>}
                                  <th className="py-1.5 px-3 text-right">Sale Price</th>
                                  <th className="py-1.5 pl-3 pr-2">Entered By</th>
                                  <th className="py-1.5 pl-2 text-right">Batch Actions</th>
                                </tr>
                              </thead>
                              <tbody>
                                {m.batches.map((b: any) => (
                                  <tr key={b.id} className="border-b border-c last:border-0">
                                    <td className="py-1.5 pr-3 font-mono font-bold text-primary-c">
                                      {b.batch_no}
                                      {b.is_expired && (
                                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-rose-600/15 text-rose-600 text-[10px]">
                                          EXPIRED
                                        </span>
                                      )}
                                      {b.is_near_expiry && (
                                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 text-[10px]">
                                          FEFO Priority
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-1.5 px-2 font-mono">{b.expiry_date}</td>
                                    <td className="py-1.5 px-2 text-right font-bold">
                                      {b.qty_base} {m.base_unit}
                                    </td>
                                    {canSeeCost && (
                                      <td className="py-1.5 px-2 text-right text-muted-c">
                                        {fmtRs(b.purchase_price_base)}
                                      </td>
                                    )}
                                    <td className="py-1.5 px-3 text-right font-bold">{fmtRs(b.sale_price_base)}</td>
                                    <td className="py-1.5 pl-3 pr-2 text-muted-c">{b.entered_by_name}</td>
                                    <td className="py-1.5 pl-2 text-right space-x-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setPriceBatch({ ...b, medName: m.name });
                                          setEditSalePrice(String(b.sale_price_base));
                                        }}
                                        className="surface px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1"
                                      >
                                        <Edit3 className="w-3 h-3" /> Price
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setAdjustBatch({ ...b, medName: m.name });
                                          setAdjustType(b.is_expired ? 'EXPIRED_WRITE_OFF' : 'STOCK_ADJUSTMENT');
                                          setAdjustDelta(b.is_expired ? String(-b.qty_base) : '-5');
                                        }}
                                        className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 font-semibold"
                                      >
                                        Adjust / Write-off
                                      </button>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* High-Scale Progressive Pagination Bar (Keeps DOM 60fps even with 100,000+ medicines!) */}
      {medicines.length > visibleLimit && (
        <div className="surface rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-secondary-c font-semibold">
            Showing <strong>{visibleMedicines.length}</strong> of <strong>{medicines.length.toLocaleString()}</strong> medicines (Search scans 100% instantly)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setVisibleLimit((n) => n + 50)}
              className="btn-accent px-3.5 py-1.5 rounded-xl font-bold"
            >
              Load Next 50
            </button>
            <button
              type="button"
              onClick={() => setVisibleLimit((n) => n + 250)}
              className="surface-2 px-3 py-1.5 rounded-xl font-bold text-primary-c"
            >
              +250
            </button>
          </div>
        </div>
      )}

      {/* Add Medicine Modal (3 Clear Numbered Slots + Auto Staff Tagging + Duplicate Guard!) */}
      {showAddMed && (
        <div className="fixed inset-0 bg-black/55 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4">
          <form onSubmit={handleAddMedicine} className="surface rounded-2xl sm:rounded-3xl max-w-2xl w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 sm:px-6 py-3.5 border-b border-c flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div>
                <h3 className="text-base font-extrabold text-primary-c">Add New Medicine</h3>
                <p className="text-[11px] text-muted-c mt-0.5">
                  3 slots fill karein — medicine khud <strong>A–Z</strong> aur <strong>Entry Date</strong> par save ho jati hai!
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="badge-accent px-2.5 py-1 rounded-full text-[10px] sm:text-[11px] font-bold inline-flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5" /> {user.fullName}
                </span>
                <button type="button" onClick={() => { setShowAddMed(false); setModalError(''); }} className="surface-2 px-2.5 py-1 rounded-lg text-xs font-bold text-muted-c">
                  Close
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto overscroll-contain flex-1 space-y-4">
            {modalError && (
              <div role="alert" className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-600 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            {/* SLOT 1: Medicine Identity (By Name, Formula, Company & Shelf/Rack Slot) */}
            <div className="surface-2 rounded-2xl p-3.5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-primary-c">Slot 1 · Medicine Name, Company &amp; Rack/Shelf</span>
                <span className="text-[10px] text-muted-c">Auto-sorted A–Z automatically</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Medicine Name *</label>
                  <input
                    required
                    value={newMed.name}
                    onChange={(e) => checkSimilar(e.target.value)}
                    className="input-field"
                    placeholder="e.g. Disprin 300mg"
                  />
                  {similarMeds.length > 0 && (
                    <div className="mt-1.5 p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-700">
                      <div className="font-bold">Similar medicines already exist (avoid duplicate):</div>
                      {similarMeds.slice(0, 3).map((s) => (
                        <div key={s.id}>• {s.name} ({s.strength} {s.dosage_form}) — {s.company_name}</div>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block font-semibold mb-1">Generic / Formula</label>
                  <input
                    value={newMed.genericName}
                    onChange={(e) => setNewMed((p) => ({ ...p, genericName: e.target.value }))}
                    className="input-field"
                    placeholder="e.g. Aspirin"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Strength</label>
                  <input
                    value={newMed.strength}
                    onChange={(e) => setNewMed((p) => ({ ...p, strength: e.target.value }))}
                    className="input-field"
                    placeholder="e.g. 500mg"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold">Company (Manufacturer) *</label>
                    <button
                      type="button"
                      onClick={() =>
                        setNewMed((p) => ({
                          ...p,
                          companyMode: p.companyMode === 'MANUAL' ? 'LIST' : 'MANUAL',
                          manualCompanyName: '',
                        }))
                      }
                      className="text-[11px] font-bold accent-text hover:underline"
                    >
                      {newMed.companyMode === 'MANUAL' ? '← Pick From List' : '+ Type Manual'}
                    </button>
                  </div>
                  {newMed.companyMode === 'MANUAL' ? (
                    <>
                      <input
                        required
                        list="pharma-companies-datalist"
                        value={newMed.manualCompanyName}
                        onChange={(e) => setNewMed((p) => ({ ...p, manualCompanyName: e.target.value }))}
                        placeholder="Type any company (e.g. Bosch, Pfizer, Highnoon)..."
                        aria-label="Manual Company Name"
                        className="input-field"
                        autoFocus
                      />
                      <datalist id="pharma-companies-datalist">
                        {companies.map((c) => (
                          <option key={c.id} value={c.name} />
                        ))}
                      </datalist>
                    </>
                  ) : (
                    <select
                      required
                      value={newMed.companyId}
                      onChange={(e) => {
                        if (e.target.value === '__MANUAL__') {
                          setNewMed((p) => ({ ...p, companyMode: 'MANUAL', manualCompanyName: '' }));
                        } else {
                          setNewMed((p) => ({ ...p, companyId: e.target.value }));
                        }
                      }}
                      className="input-field"
                      aria-label="Company Manufacturer"
                    >
                      <option value="__MANUAL__">+ Type New Company Manually...</option>
                      {companies.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  )}
                </div>
                <div>
                  <label className="block font-semibold mb-1">Category &amp; Dosage Form</label>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={newMed.category}
                      onChange={(e) => setNewMed((p) => ({ ...p, category: e.target.value }))}
                      className="input-field"
                    >
                      <option value="MEDICINE">Medicine</option>
                      <option value="SURGICAL">Surgical</option>
                      <option value="OTHER">Other</option>
                    </select>
                    <select
                      value={newMed.dosageForm}
                      onChange={(e) => {
                        const form = e.target.value;
                        if (form === 'Syrup') {
                          setNewMed((p) => ({ ...p, dosageForm: form, baseUnit: 'Bottle', stripUnit: 'Bottle', boxUnit: 'Carton', unitsPerStrip: '1', stripsPerBox: '12' }));
                        } else if (form === 'Injection') {
                          setNewMed((p) => ({ ...p, dosageForm: form, baseUnit: 'Vial', stripUnit: 'Vial', boxUnit: 'Box', unitsPerStrip: '1', stripsPerBox: '10' }));
                        } else if (form === 'Piece') {
                          setNewMed((p) => ({ ...p, dosageForm: form, baseUnit: 'Piece', stripUnit: 'Pack', boxUnit: 'Box', unitsPerStrip: '1', stripsPerBox: '50' }));
                        } else {
                          setNewMed((p) => ({ ...p, dosageForm: form, baseUnit: form, stripUnit: 'Strip', boxUnit: 'Box', unitsPerStrip: '10', stripsPerBox: '10' }));
                        }
                      }}
                      className="input-field"
                    >
                      <option value="Tablet">Tablet</option>
                      <option value="Capsule">Capsule</option>
                      <option value="Syrup">Syrup</option>
                      <option value="Injection">Injection</option>
                      <option value="Piece">Piece</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Rack / Shelf Slot &amp; Min Stock Alert</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={newMed.rackNo}
                      onChange={(e) => setNewMed((p) => ({ ...p, rackNo: e.target.value }))}
                      className="input-field"
                      placeholder="Rack A-01"
                    />
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={newMed.minStockLevel}
                      onChange={(e) => setNewMed((p) => ({ ...p, minStockLevel: e.target.value }))}
                      placeholder="Min alert (e.g. 30)"
                      className="input-field"
                      title="Minimum Stock Alert Level"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* SLOT 2: Packing & Special Storage */}
            <div className="surface-2 rounded-2xl p-3.5 space-y-2.5 text-xs">
              <div className="font-extrabold text-primary-c">Slot 2 · Packing Units &amp; Special Tags</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Units per Strip / Strips per Box</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={newMed.unitsPerStrip}
                      onChange={(e) => setNewMed((p) => ({ ...p, unitsPerStrip: e.target.value }))}
                      placeholder="e.g. 10"
                      className="input-field"
                    />
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={newMed.stripsPerBox}
                      onChange={(e) => setNewMed((p) => ({ ...p, stripsPerBox: e.target.value }))}
                      placeholder="e.g. 10"
                      className="input-field"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-4 pt-4">
                  <label className="inline-flex items-center gap-1.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={newMed.isControlled}
                      onChange={(e) => setNewMed((p) => ({ ...p, isControlled: e.target.checked }))}
                    />
                    Controlled Drug
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={newMed.isFridgeItem}
                      onChange={(e) => setNewMed((p) => ({ ...p, isFridgeItem: e.target.checked }))}
                    />
                    Fridge Item
                  </label>
                </div>
              </div>
            </div>

            {/* SLOT 3: Entry Date, Opening Stock & Pricing */}
            <div className="surface-2 rounded-2xl p-3.5 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="font-extrabold text-primary-c">Slot 3 · Entry Date, Opening Stock &amp; Pricing (POS Ready)</span>
                <span className="text-[11px] text-muted-c">Batch # auto-generates if left blank</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold text-secondary-c mb-0.5">Entry Date (By Date)</label>
                  <input
                    type="date"
                    value={newMed.entryDate}
                    onChange={(e) => setNewMed((p) => ({ ...p, entryDate: e.target.value }))}
                    className="input-field"
                    aria-label="Medicine Entry Date"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-muted-c mb-0.5">Batch # (Auto)</label>
                  <input
                    value={newMed.batchNo}
                    onChange={(e) => setNewMed((p) => ({ ...p, batchNo: e.target.value }))}
                    placeholder="Auto (e.g. B-01)"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-muted-c mb-0.5">Expiry Date *</label>
                  <input
                    type="date"
                    value={newMed.expiryDate}
                    onChange={(e) => setNewMed((p) => ({ ...p, expiryDate: e.target.value }))}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-muted-c mb-0.5">Qty ({newMed.baseUnit})</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={newMed.qtyBase}
                    onChange={(e) => setNewMed((p) => ({ ...p, qtyBase: e.target.value }))}
                    placeholder="Enter Qty"
                    aria-label="Opening Stock Quantity"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-muted-c mb-0.5">Buy Price/{newMed.baseUnit}</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    value={newMed.purchasePriceBase}
                    onChange={(e) => setNewMed((p) => ({ ...p, purchasePriceBase: e.target.value }))}
                    placeholder="Enter Buy Price"
                    aria-label="Buy Price Per Unit"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-muted-c mb-0.5">Sale Price/{newMed.baseUnit}</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    value={newMed.salePriceBase}
                    onChange={(e) => setNewMed((p) => ({ ...p, salePriceBase: e.target.value }))}
                    placeholder="Enter Sale Price"
                    aria-label="Sale Price Per Unit"
                    className="input-field"
                  />
                </div>
              </div>
            </div>
            </div>

            <div className="px-4 sm:px-6 py-3 border-t border-c flex justify-end gap-2 shrink-0 surface">
              <button type="button" disabled={saving} onClick={() => { setShowAddMed(false); setModalError(''); }} className="surface-2 px-4 py-2 rounded-xl text-xs font-bold">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-accent px-5 py-2 rounded-xl text-xs font-bold">
                {saving ? 'Saving Medicine...' : 'Save Medicine'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Batch Modal */}
      {addBatchMed && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleAddBatch} className="surface rounded-3xl max-w-md w-full p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold text-primary-c">Add Batch to {addBatchMed.name}</h3>
            {modalError && (
              <div role="alert" className="p-2.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-600 text-xs font-bold">
                {modalError}
              </div>
            )}
            <input
              required
              placeholder="Batch Number"
              value={newBatch.batchNo}
              onChange={(e) => setNewBatch((p) => ({ ...p, batchNo: e.target.value }))}
              className="input-field"
            />
            <input
              required
              type="date"
              value={newBatch.expiryDate}
              onChange={(e) => setNewBatch((p) => ({ ...p, expiryDate: e.target.value }))}
              className="input-field"
            />
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block mb-1 text-muted-c">Qty ({addBatchMed.base_unit})</label>
                <input
                  type="number"
                  inputMode="numeric"
                  required
                  min={0}
                  value={newBatch.qtyBase}
                  onChange={(e) => setNewBatch((p) => ({ ...p, qtyBase: e.target.value }))}
                  placeholder="Enter Qty"
                  className="input-field"
                />
              </div>
              <div>
                <label className="block mb-1 text-muted-c">Buy / Base</label>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  value={newBatch.purchasePriceBase}
                  onChange={(e) => setNewBatch((p) => ({ ...p, purchasePriceBase: e.target.value }))}
                  placeholder="Buy Rs."
                  className="input-field"
                />
              </div>
              <div>
                <label className="block mb-1 text-muted-c">Sale / Base</label>
                <input
                  type="number"
                  inputMode="decimal"
                  required
                  min={0}
                  step="0.01"
                  value={newBatch.salePriceBase}
                  onChange={(e) => setNewBatch((p) => ({ ...p, salePriceBase: e.target.value }))}
                  placeholder="Sale Rs."
                  className="input-field"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAddBatchMed(null)} className="surface-2 px-4 py-2 rounded-xl font-bold">
                Cancel
              </button>
              <button type="submit" className="btn-accent px-4 py-2 rounded-xl font-bold">
                Add Batch
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Price Modal */}
      {priceBatch && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleUpdatePrice} className="surface rounded-3xl max-w-sm w-full p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold text-primary-c">
              Update Price — {priceBatch.medName} ({priceBatch.batch_no})
            </h3>
            <p className="text-muted-c">Current Sale Price: {fmtRs(priceBatch.sale_price_base)} / base unit. Before → After value will be saved in Audit Log.</p>
            <input
              required
              type="number"
              step="0.01"
              value={editSalePrice}
              onChange={(e) => setEditSalePrice(e.target.value)}
              className="input-field"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPriceBatch(null)} className="surface-2 px-4 py-2 rounded-xl font-bold">Cancel</button>
              <button type="submit" className="btn-accent px-4 py-2 rounded-xl font-bold">Save Price</button>
            </div>
          </form>
        </div>
      )}

      {/* Stock Adjustment / Write-off Modal */}
      {adjustBatch && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleAdjustment} className="surface rounded-3xl max-w-md w-full p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold text-primary-c">
              Stock Adjustment — {adjustBatch.medName} ({adjustBatch.batch_no})
            </h3>
            <p className="text-muted-c">
              Current Qty: {adjustBatch.qty_base}. {isOwner ? 'Owner executes immediately.' : 'Requires Owner approval.'}
            </p>
            <select
              value={adjustType}
              onChange={(e) => setAdjustType(e.target.value as any)}
              className="input-field"
            >
              <option value="STOCK_ADJUSTMENT">Stock Adjustment (Damage / Count Correction)</option>
              <option value="EXPIRED_WRITE_OFF">Expired Write-off (Remove Expired Stock)</option>
              <option value="SUPPLIER_RETURN">Supplier Return (Send Back to Distributor)</option>
            </select>
            <input
              type="number"
              value={adjustDelta}
              onChange={(e) => setAdjustDelta(e.target.value)}
              placeholder="Quantity delta (e.g. -10 or +5)"
              className="input-field"
            />
            <input
              required
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              placeholder="Mandatory Reason (e.g. Broken bottle / Expired)"
              className="input-field"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAdjustBatch(null)} className="surface-2 px-4 py-2 rounded-xl font-bold">Cancel</button>
              <button type="submit" className="btn-accent px-4 py-2 rounded-xl font-bold">Submit</button>
            </div>
          </form>
        </div>
      )}

      {/* Stock Ledger Modal */}
      {showLedger && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="surface rounded-3xl max-w-4xl w-full p-6 space-y-3 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-extrabold text-primary-c">Stock Movement Ledger (Har Dana ka Hisaab)</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrintLedger}
                  className="btn-accent px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" /> Edit &amp; Print
                </button>
                <button type="button" onClick={() => setShowLedger(false)} className="text-xs font-bold text-muted-c">Close</button>
              </div>
            </div>
            <div className="overflow-auto flex-1">
              <table className="w-full text-xs">
                <thead>
                  <tr className="surface-2 border-b border-c text-muted-c text-left">
                    <th className="py-2 px-3">Date/Time</th>
                    <th className="py-2 px-3">Medicine &amp; Batch</th>
                    <th className="py-2 px-3">Type</th>
                    <th className="py-2 px-3 text-right">Delta</th>
                    <th className="py-2 px-3 text-right">Balance</th>
                    <th className="py-2 px-3">Staff &amp; Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {ledgerRows.map((r) => (
                    <tr key={r.id} className="border-b border-c">
                      <td className="py-2 px-3 font-mono text-[11px]">{r.created_at.replace('T', ' ').slice(0, 19)}</td>
                      <td className="py-2 px-3 font-semibold">{r.medicine_name} [{r.batch_no}]</td>
                      <td className="py-2 px-3"><span className="badge-accent px-2 py-0.5 rounded-full text-[10px] font-bold">{r.movement_type}</span></td>
                      <td className={`py-2 px-3 text-right font-bold ${r.qty_delta_base >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {r.qty_delta_base >= 0 ? `+${r.qty_delta_base}` : r.qty_delta_base}
                      </td>
                      <td className="py-2 px-3 text-right font-bold">{r.balance_after_base}</td>
                      <td className="py-2 px-3 text-muted-c">{r.staff_name} — {r.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Owner Medicine Merge Modal */}
      {showMerge && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleMerge} className="surface rounded-3xl max-w-md w-full p-6 space-y-3 text-xs">
            <h3 className="text-base font-extrabold text-primary-c">Merge Duplicate Medicine (Owner Tool)</h3>
            <p className="text-muted-c">Moves all batches from duplicate medicine into target medicine without losing historical sales.</p>
            <select required value={mergeSource} onChange={(e) => setMergeSource(e.target.value)} className="input-field">
              <option value="">Select Duplicate (Source) Medicine</option>
              {medicines.map((m: any) => (
                <option key={m.id} value={m.id}>{m.name} ({m.company_name})</option>
              ))}
            </select>
            <select required value={mergeTarget} onChange={(e) => setMergeTarget(e.target.value)} className="input-field">
              <option value="">Select Main (Target) Medicine</option>
              {medicines.map((m: any) => (
                <option key={m.id} value={m.id}>{m.name} ({m.company_name})</option>
              ))}
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowMerge(false)} className="surface-2 px-4 py-2 rounded-xl font-bold">Cancel</button>
              <button type="submit" className="btn-accent px-4 py-2 rounded-xl font-bold">Merge Medicines</button>
            </div>
          </form>
        </div>
      )}

      {/* Physical Stock Audit Modal */}
      {showAudit && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="surface rounded-3xl max-w-2xl w-full p-6 space-y-3 max-h-[85vh] flex flex-col text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-primary-c">Physical Stock Count Audit (System vs Physical)</h3>
              <button type="button" onClick={() => setShowAudit(false)} className="font-bold text-muted-c">Close</button>
            </div>
            <div className="overflow-auto flex-1 space-y-2">
              {medicines.flatMap((m: any) =>
                m.batches.map((b: any) => (
                  <div key={b.id} className="surface-2 rounded-xl p-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-primary-c">{m.name} [{b.batch_no}]</div>
                      <div className="text-[11px] text-muted-c">System Qty: {b.qty_base} {m.base_unit}</div>
                    </div>
                    <input
                      type="number"
                      min={0}
                      placeholder="Physical count"
                      value={auditCounts[b.id] ?? ''}
                      onChange={(e) => setAuditCounts((p) => ({ ...p, [b.id]: e.target.value }))}
                      className="input-field w-32 py-1"
                    />
                  </div>
                ))
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-c">
              <button type="button" onClick={() => setShowAudit(false)} className="surface-2 px-4 py-2 rounded-xl font-bold">Cancel</button>
              <button type="button" onClick={handleStockAuditSubmit} className="btn-accent px-4 py-2 rounded-xl font-bold">Save Stock Audit</button>
            </div>
          </div>
        </div>
      )}

      {/* Medicine Full Profile View (Eye) Modal */}
      {viewMed && (
        <div className="fixed inset-0 bg-black/55 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4">
          <div className="surface rounded-2xl sm:rounded-3xl max-w-2xl w-full max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl text-xs">
            <div className="px-5 py-3.5 border-b border-c flex items-center justify-between gap-2 shrink-0">
              <div>
                <div className="text-[11px] font-bold accent-text uppercase">
                  {viewMed.company_name} · {viewMed.dosage_form} · {viewMed.category}
                </div>
                <h3 className="text-base font-extrabold text-primary-c">{viewMed.name}</h3>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const target = viewMed;
                    setViewMed(null);
                    openEditMedicine(target);
                  }}
                  className="surface-2 px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => setViewMed(null)}
                  className="surface-2 px-2.5 py-1.5 rounded-xl font-bold text-muted-c"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="surface-2 rounded-xl p-2.5">
                  <div className="text-muted-c">Available Stock</div>
                  <div className="font-extrabold text-primary-c">{viewMed.qty_human}</div>
                  <div className="text-[10px] text-muted-c">{viewMed.total_qty_base} {viewMed.base_unit}</div>
                </div>
                <div className="surface-2 rounded-xl p-2.5">
                  <div className="text-muted-c">{canSeeCost ? 'Buy / Sale (Base)' : 'Sale Price'}</div>
                  <div className="font-extrabold text-primary-c">
                    {canSeeCost ? `${fmtRs(viewMed.purchase_price_base)} / ${fmtRs(viewMed.sale_price_base)}` : fmtRs(viewMed.sale_price_base)}
                  </div>
                  <div className="text-[10px] text-muted-c">Strip: {fmtRs(viewMed.sale_price_strip)}</div>
                </div>
                <div className="surface-2 rounded-xl p-2.5">
                  <div className="text-muted-c">Rack / Min Alert</div>
                  <div className="font-bold text-primary-c">{viewMed.rack_no || '—'} / Min {viewMed.min_stock_level}</div>
                  <div className="text-[10px] text-muted-c">Pack: {viewMed.units_per_strip}×{viewMed.strips_per_box}</div>
                </div>
                <div className="surface-2 rounded-xl p-2.5">
                  <div className="text-muted-c">Entered By</div>
                  <div className="font-bold text-primary-c">{viewMed.entered_by_name || 'System'}</div>
                  <div className="text-[10px] font-mono text-muted-c">{viewMed.entry_date || String(viewMed.created_at || '').slice(0, 10)}</div>
                </div>
              </div>

              <div className="surface-2 rounded-xl p-3 flex flex-wrap gap-3">
                <span>Formula: <strong>{viewMed.generic_name || '—'}</strong></span>
                <span>Strength: <strong>{viewMed.strength || '—'}</strong></span>
                <span>Next FEFO Expiry: <strong className="font-mono">{viewMed.next_expiry || '—'}</strong></span>
                {viewMed.is_controlled && <span className="px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-700 font-bold">Controlled Drug</span>}
                {viewMed.is_fridge_item && <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-700 font-bold">Fridge Item</span>}
              </div>

              <div>
                <div className="font-bold text-primary-c mb-1.5">Active Batches ({(viewMed.batches || []).length})</div>
                <div className="border border-c rounded-xl overflow-hidden overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="surface-2 text-left text-muted-c">
                      <tr>
                        <th className="px-3 py-2">Batch #</th>
                        <th className="px-3 py-2">Expiry</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        {canSeeCost && <th className="px-3 py-2 text-right">Buy</th>}
                        <th className="px-3 py-2 text-right">Sale</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-c">
                      {(viewMed.batches || []).map((b: any) => (
                        <tr key={b.id}>
                          <td className="px-3 py-2 font-mono font-bold">{b.batch_no}</td>
                          <td className="px-3 py-2 font-mono">{b.expiry_date}</td>
                          <td className="px-3 py-2 text-right font-bold">{b.qty_base} {viewMed.base_unit}</td>
                          {canSeeCost && <td className="px-3 py-2 text-right">{fmtRs(b.purchase_price_base)}</td>}
                          <td className="px-3 py-2 text-right font-bold">{fmtRs(b.sale_price_base)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Medicine Modal */}
      {editMed && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <form onSubmit={handleSaveEditMedicine} className="surface rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-primary-c">Edit Medicine — {editMed.name}</h3>
              <button type="button" onClick={() => { setEditMed(null); setModalError(''); }} className="text-xs font-bold text-muted-c">
                Close
              </button>
            </div>

            {modalError && (
              <div role="alert" className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-600 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Medicine Name *</label>
                <input
                  required
                  value={editMed.name}
                  onChange={(e) => setEditMed((p: any) => ({ ...p, name: e.target.value }))}
                  className="input-field"
                  aria-label="Edit Medicine Name"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Generic / Formula</label>
                <input
                  value={editMed.genericName}
                  onChange={(e) => setEditMed((p: any) => ({ ...p, genericName: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Strength</label>
                <input
                  value={editMed.strength}
                  onChange={(e) => setEditMed((p: any) => ({ ...p, strength: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold">Company (Manufacturer) *</label>
                  <button
                    type="button"
                    onClick={() =>
                      setEditMed((p: any) => ({
                        ...p,
                        companyMode: p.companyMode === 'MANUAL' ? 'LIST' : 'MANUAL',
                        manualCompanyName: '',
                      }))
                    }
                    className="text-[11px] font-bold accent-text hover:underline"
                  >
                    {editMed.companyMode === 'MANUAL' ? '← Pick From List' : '+ Type Manual'}
                  </button>
                </div>
                {editMed.companyMode === 'MANUAL' ? (
                  <input
                    required
                    value={editMed.manualCompanyName || ''}
                    onChange={(e) => setEditMed((p: any) => ({ ...p, manualCompanyName: e.target.value }))}
                    placeholder="Type new company name..."
                    className="input-field"
                    autoFocus
                  />
                ) : (
                  <select
                    required
                    value={editMed.companyId}
                    onChange={(e) => {
                      if (e.target.value === '__MANUAL__') {
                        setEditMed((p: any) => ({ ...p, companyMode: 'MANUAL', manualCompanyName: '' }));
                      } else {
                        setEditMed((p: any) => ({ ...p, companyId: e.target.value }));
                      }
                    }}
                    className="input-field"
                  >
                    <option value="__MANUAL__">+ Type New Company Manually...</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                )}
              </div>
              <div>
                <label className="block font-semibold mb-1">Category &amp; Dosage Form</label>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={editMed.category}
                    onChange={(e) => setEditMed((p: any) => ({ ...p, category: e.target.value }))}
                    className="input-field"
                  >
                    <option value="MEDICINE">Medicine</option>
                    <option value="SURGICAL">Surgical</option>
                    <option value="OTHER">Other</option>
                  </select>
                  <select
                    value={editMed.dosageForm}
                    onChange={(e) => setEditMed((p: any) => ({ ...p, dosageForm: e.target.value }))}
                    className="input-field"
                  >
                    <option value="Tablet">Tablet</option>
                    <option value="Capsule">Capsule</option>
                    <option value="Syrup">Syrup</option>
                    <option value="Injection">Injection</option>
                    <option value="Piece">Piece</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Min Reorder Level &amp; Rack No</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={editMed.minStockLevel}
                    onChange={(e) => setEditMed((p: any) => ({ ...p, minStockLevel: e.target.value }))}
                    placeholder="e.g. 20"
                    className="input-field"
                  />
                  <input
                    value={editMed.rackNo}
                    onChange={(e) => setEditMed((p: any) => ({ ...p, rackNo: e.target.value }))}
                    className="input-field"
                    aria-label="Edit Rack No"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Units/Strip &amp; Strips/Box</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={editMed.unitsPerStrip}
                    onChange={(e) => setEditMed((p: any) => ({ ...p, unitsPerStrip: e.target.value }))}
                    placeholder="e.g. 10"
                    className="input-field"
                  />
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={editMed.stripsPerBox}
                    onChange={(e) => setEditMed((p: any) => ({ ...p, stripsPerBox: e.target.value }))}
                    placeholder="e.g. 10"
                    className="input-field"
                  />
                </div>
              </div>
              <div className="flex items-center gap-4 pt-4">
                <label className="inline-flex items-center gap-1.5 font-semibold">
                  <input
                    type="checkbox"
                    checked={editMed.isControlled}
                    onChange={(e) => setEditMed((p: any) => ({ ...p, isControlled: e.target.checked }))}
                  />
                  Controlled Drug
                </label>
                <label className="inline-flex items-center gap-1.5 font-semibold">
                  <input
                    type="checkbox"
                    checked={editMed.isFridgeItem}
                    onChange={(e) => setEditMed((p: any) => ({ ...p, isFridgeItem: e.target.checked }))}
                  />
                  Fridge Item
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" disabled={saving} onClick={() => { setEditMed(null); setModalError(''); }} className="surface-2 px-4 py-2 rounded-xl text-xs font-bold">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-accent px-5 py-2 rounded-xl text-xs font-bold">
                {saving ? 'Updating...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Soft-Delete Confirmation Modal (Move to Recover Bin — Sales History Preserved!) */}
      {deleteConfirmMed && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="surface rounded-3xl max-w-md w-full p-6 space-y-4 text-xs">
            <div className="flex items-center gap-2 text-rose-600">
              <Trash2 className="w-5 h-5 shrink-0" />
              <h3 className="text-base font-extrabold text-primary-c">Delete Medicine (Safe Recoverable)?</h3>
            </div>
            <p className="text-secondary-c leading-relaxed">
              Kya aap <strong>{deleteConfirmMed.name}</strong> ko Available Stock se hata kar <strong>Deleted / Recover Bin</strong> mein move karna chahte hain?
            </p>
            <div className="surface-2 rounded-xl p-3 text-[11px] text-muted-c">
              • Purani saari sales aur audit history 100% mehfooz rahengi.<br />
              • Aap kisi bhi waqt <strong>Deleted / Recover</strong> tab se ise 1 click par wapas restore kar sakte hain.
            </div>
            {modalError && (
              <div role="alert" className="p-2.5 rounded-xl bg-red-500/15 text-red-600 font-bold">
                {modalError}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" disabled={saving} onClick={() => setDeleteConfirmMed(null)} className="surface-2 px-4 py-2 rounded-xl font-bold">
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSoftDeleteMedicine}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white font-bold"
              >
                {saving ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
