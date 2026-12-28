// Server-side Asia/Karachi (PKT, UTC+5) date & timestamp utilities
// Never trust client clock for financial or audit records (Solutions A3)

const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;

export function nowPktDate(): Date {
  return new Date(Date.now() + PKT_OFFSET_MS);
}

export function getPktIsoNow(): string {
  const d = nowPktDate();
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}+05:00`;
}

export function getPktToday(): string {
  return getPktIsoNow().slice(0, 10);
}

export function getPktDateOffset(daysDelta: number): string {
  const d = new Date(Date.now() + PKT_OFFSET_MS + daysDelta * 86400000);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function addDaysToYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function normalizeMedicineKey(parts: {
  name: string;
  strength?: string;
  dosageForm?: string;
  companyId: number;
}): string {
  const norm = (s = '') => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return `${norm(parts.name)}|${norm(parts.strength)}|${norm(parts.dosageForm)}|${parts.companyId}`;
}

export function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
