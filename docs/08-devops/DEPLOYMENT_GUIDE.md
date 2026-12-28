# Deployment Guide — Manzar General Clinic & Maternity Home ERP

> **Role:** R12 — DevOps / Cloud Engineer
> **Tareekh:** 24 Dec 2026 · **Status:** ✅ Live on Firebase Hosting + Cloud Firestore

---

## 1. Live Production Environment (Cloud Mode)

| Item | Value |
|---|---|
| **Live Web App URL** | https://manzar-clinic-erp-pk.web.app |
| **Firebase Project ID** | `manzar-clinic-erp-pk` |
| **Firebase Console** | https://console.firebase.google.com/project/manzar-clinic-erp-pk/overview |
| **Database** | Google Cloud Firestore `(default)` with Offline `persistentLocalCache` (`persistentMultipleTabManager`) |
| **Security Rules** | `firestore.rules` — server-enforced append-only `audit_logs` & `stock_movements`, zero hard-delete on financial/clinical collections |

### Why Cloud Firestore + Offline Cache fits a Busy Clinic
- **Multi-Device Live Sync:** Counter PC (Bilal / Ahmed) aur Owner mobile (Dr. Manzar) real-time sync par rehte hain.
- **Offline / Load-Shedding Resilience:** Agar clinic ka internet band ho jaye to Firestore local IndexedDB cache par kaam jari rehta hai aur net aate hi auto-sync ho jata hai.
- **Atomic Counter Locking:** POS FEFO batch deduction Firestore `runTransaction` mein hoti hai taake 2 busy counters ek hi aakhri strip oversell na kar sakein.

---

## 2. Re-Deploy After Future Updates

```bash
cd C:\Users\AGPKOHAT\.gemini\antigravity\scratch\manzar-clinic-erp
npm run deploy:firebase
```

---

## 3. Local Clinic Mode (Optional SQLite WAL Server)

Agar clinic PC par bina cloud ke chalana ho:
```bash
npm run build
npm start
# Opens on http://localhost:4100
```

---

## 4. Backup & Restore Policy
- Owner login → **Owner Audit & Staff** → **Backup JSON** button se full database snapshot (saari collections + audit trail) 1-click download hota hai.
- Rozana din ke aakhir mein (Daily Cash Closing ke saath) JSON backup download kar ke Google Drive / USB mein mehfooz rakhne ki tajweez hai.
