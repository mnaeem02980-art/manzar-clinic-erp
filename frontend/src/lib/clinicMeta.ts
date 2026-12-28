import type React from 'react';
import {
  Stethoscope,
  FlaskConical,
  ScanLine,
  Scissors,
  Baby,
  Wind,
  Pill,
  Wallet,
} from 'lucide-react';

export const DEPT_META: Record<
  string,
  { label: string; short: string; color: string; bg: string; icon: React.ComponentType<any> }
> = {
  OPD: { label: 'OPD Visit', short: 'OPD', color: 'text-teal-700', bg: 'bg-teal-500/15 text-teal-700', icon: Stethoscope },
  LAB: { label: 'Laboratory', short: 'Lab', color: 'text-violet-700', bg: 'bg-violet-500/15 text-violet-700', icon: FlaskConical },
  ULTRASOUND: { label: 'Ultrasound', short: 'USG', color: 'text-sky-700', bg: 'bg-sky-500/15 text-sky-700', icon: ScanLine },
  OPERATION: { label: 'Operation / Surgery', short: 'Surgery', color: 'text-rose-700', bg: 'bg-rose-500/15 text-rose-700', icon: Scissors },
  SVD: { label: 'Normal Delivery (SVD)', short: 'SVD', color: 'text-pink-700', bg: 'bg-pink-500/15 text-pink-700', icon: Baby },
  NEBULIZATION: { label: 'Nebulization', short: 'Neb', color: 'text-cyan-700', bg: 'bg-cyan-500/15 text-cyan-700', icon: Wind },
  PHARMACY: { label: 'Pharmacy', short: 'Pharmacy', color: 'text-emerald-700', bg: 'bg-emerald-500/15 text-emerald-700', icon: Pill },
  GENERAL_UDHAAR: { label: 'Credit / Udhaar', short: 'Udhaar', color: 'text-amber-700', bg: 'bg-amber-500/15 text-amber-700', icon: Wallet },
};
