import React, { useEffect, useState } from 'react';
import { Search, History, AlertCircle, UserCheck, X } from 'lucide-react';
import { apiRequest, fmtRs, type AuthUser } from '../lib/api';
import { PatientHistoryView } from './PatientHistoryView';
import { DEPT_META } from '../lib/clinicMeta';

export interface SelectedPatientInfo {
  id: number | null;
  fullName: string;
  phone: string;
  cnic: string;
  age: string;
  gender: string;
  guardianName: string;
}

interface Props {
  user: AuthUser;
  value: SelectedPatientInfo;
  onChange: (next: SelectedPatientInfo) => void;
  showCnic?: boolean;
  showGuardian?: boolean;
  showAgeGender?: boolean;
}

export const PatientAutoPicker: React.FC<Props> = ({
  user,
  value,
  onChange,
  showCnic = true,
  showGuardian = false,
  showAgeGender = true,
}) => {
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<any[]>([]);
  const [showDrop, setShowDrop] = useState(false);
  const [returningHistory, setReturningHistory] = useState<any>(null);
  const [showFullModal, setShowFullModal] = useState(false);

  // Instant search across unified patient master
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setMatches([]);
      return;
    }
    const t = window.setTimeout(() => {
      apiRequest(`/api/core/patients?q=${encodeURIComponent(q)}`)
        .then((res) => {
          setMatches((res.patients || []).slice(0, 6));
          setShowDrop(true);
        })
        .catch(() => {});
    }, 180);
    return () => window.clearTimeout(t);
  }, [query]);

  // Automatically load returning patient's previous history as soon as linked!
  useEffect(() => {
    if (!value.id) {
      setReturningHistory(null);
      return;
    }
    apiRequest(`/api/core/patients/${value.id}/history`)
      .then((res) => setReturningHistory(res))
      .catch(() => setReturningHistory(null));
  }, [value.id]);

  const pickPatient = (p: any) => {
    onChange({
      id: p.id,
      fullName: p.full_name || '',
      phone: p.phone || '',
      cnic: p.cnic || '',
      age: p.age !== null && p.age !== undefined ? String(p.age) : '',
      gender: p.gender || 'Unspecified',
      guardianName: p.guardian_name || '',
    });
    setQuery('');
    setShowDrop(false);
  };

  return (
    <div className="space-y-3">
      {/* Instant Returning Patient Auto-Lookup Bar */}
      <div className="relative">
        <label className="text-[11px] font-bold uppercase tracking-wider accent-text flex items-center gap-1.5 mb-1">
          <Search className="w-3.5 h-3.5" />
          Auto-Search Existing Patient (Mobile / Name / CNIC) — Old History Auto-Load!
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => matches.length > 0 && setShowDrop(true)}
              placeholder="Purane mareez ka mobile number ya naam likhein (e.g. 0301-9876543 ya Imran)..."
              className="input-c w-full px-3 py-2 rounded-xl text-xs"
            />
            {showDrop && matches.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 z-30 surface rounded-xl shadow-xl border border-c divide-y divide-c max-h-56 overflow-y-auto">
                {matches.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => pickPatient(p)}
                    className="w-full text-left px-3 py-2 hover:bg-black/5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-primary-c">{p.full_name}</div>
                      <div className="text-[11px] text-secondary-c">
                        {p.phone || 'No phone'} · {p.patient_code} {p.age ? `· ${p.age}y ${p.gender}` : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-700">
                        {p.visit_count || 0} Visits
                      </span>
                      {Number(p.balance_due || 0) > 0 && (
                        <div className="text-[10px] font-bold text-red-600 mt-0.5">
                          Due {fmtRs(p.balance_due)}
                        </div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
          {value.id && (
            <button
              type="button"
              onClick={() =>
                onChange({ id: null, fullName: '', phone: '', cnic: '', age: '', gender: 'Female', guardianName: '' })
              }
              className="px-2.5 py-1.5 rounded-xl border border-c text-xs font-semibold text-secondary-c hover:text-primary-c flex items-center gap-1"
              title="Unlink and enter a brand new patient"
            >
              <X className="w-3.5 h-3.5" />
              New
            </button>
          )}
        </div>
      </div>

      {/* Automatic Returning Patient Previous History Preview Banner! */}
      {returningHistory?.patient && (
        <div className="rounded-xl border border-teal-500/35 bg-teal-500/10 p-3 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-teal-800 dark:text-teal-300">
              <UserCheck className="w-4 h-4 shrink-0" />
              <span>
                Returning Patient Linked: {returningHistory.patient.full_name} ({returningHistory.patient.patient_code}) ·{' '}
                <strong>{returningHistory.summary.totalVisits} Previous Visit(s)</strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              {returningHistory.summary.balanceDue > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold">
                  Pending Udhaar: {fmtRs(returningHistory.summary.balanceDue)}
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowFullModal(true)}
                className="px-2.5 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-bold flex items-center gap-1"
              >
                <History className="w-3 h-3" />
                View Full Timeline
              </button>
            </div>
          </div>

          {returningHistory.patient.allergies && returningHistory.patient.allergies !== 'None' && (
            <div className="inline-flex items-center gap-1 text-[11px] font-bold text-red-600 bg-red-500/10 px-2 py-0.5 rounded-md">
              <AlertCircle className="w-3.5 h-3.5" />
              Allergy Warning: {returningHistory.patient.allergies}
            </div>
          )}

          {(returningHistory.timeline || []).length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 pt-0.5">
              {returningHistory.timeline.slice(0, 3).map((t: any) => (
                <div key={t.uid} className="surface rounded-lg px-2.5 py-1.5 text-[11px] border border-c">
                  <div className="flex items-center justify-between font-bold text-primary-c">
                    <span>{t.date}</span>
                    <span className="text-[10px] accent-text">{DEPT_META[t.department]?.short || t.department}</span>
                  </div>
                  <div className="text-secondary-c truncate mt-0.5">{t.title}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Patient Identity Input Fields (Auto-Filled or New Entry) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <div>
          <label className="font-semibold text-secondary-c">Patient Full Name *</label>
          <input
            required
            value={value.fullName}
            onChange={(e) => onChange({ ...value, fullName: e.target.value })}
            placeholder="Mareeza / Mareez ka naam"
            className="input-c w-full px-3 py-2 rounded-xl mt-1"
          />
        </div>
        <div>
          <label className="font-semibold text-secondary-c">Mobile Number *</label>
          <input
            required
            value={value.phone}
            onChange={(e) => onChange({ ...value, phone: e.target.value })}
            placeholder="03XX-XXXXXXX"
            className="input-c w-full px-3 py-2 rounded-xl mt-1"
          />
        </div>
        {showCnic && (
          <div>
            <label className="font-semibold text-secondary-c">CNIC Number</label>
            <input
              value={value.cnic}
              onChange={(e) => onChange({ ...value, cnic: e.target.value })}
              placeholder="33201-XXXXXXX-X"
              className="input-c w-full px-3 py-2 rounded-xl mt-1 font-mono"
            />
          </div>
        )}
        {showGuardian && (
          <div>
            <label className="font-semibold text-secondary-c">Husband / Father Name</label>
            <input
              value={value.guardianName}
              onChange={(e) => onChange({ ...value, guardianName: e.target.value })}
              placeholder="W/O or S/O..."
              className="input-c w-full px-3 py-2 rounded-xl mt-1"
            />
          </div>
        )}
        {showAgeGender && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-semibold text-secondary-c">Age</label>
              <input
                type="number"
                min={0}
                max={130}
                value={value.age}
                onChange={(e) => onChange({ ...value, age: e.target.value })}
                placeholder="Yrs"
                className="input-c w-full px-2.5 py-2 rounded-xl mt-1"
              />
            </div>
            <div>
              <label className="font-semibold text-secondary-c">Gender</label>
              <select
                value={value.gender}
                onChange={(e) => onChange({ ...value, gender: e.target.value })}
                className="input-c w-full px-2 py-2 rounded-xl mt-1"
              >
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Unspecified">Other</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Full Timeline Modal Triggered Right Inside Any Department Form */}
      {showFullModal && value.id && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3">
          <div className="surface rounded-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto p-4 sm:p-5 shadow-2xl">
            <PatientHistoryView
              user={user}
              initialPatientId={value.id}
              compactModal
              onCloseModal={() => setShowFullModal(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
