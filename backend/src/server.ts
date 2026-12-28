import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import { getDb } from './core/db/database.js';
import { seedIfEmpty } from './core/db/seed.js';
import { seedPhase2ClinicIfEmpty } from './core/db/seedPhase2.js';
import { authRouter } from './core/auth/auth.routes.js';
import { usersRouter } from './core/users/users.routes.js';
import { patientsRouter } from './core/patients/patients.routes.js';
import { auditRouter } from './core/audit/audit.service.js';
import { coreRouter } from './core/settings/settings.routes.js';
import { medicinesRouter } from './modules/pharmacy/medicines.routes.js';
import { purchasesRouter } from './modules/pharmacy/purchases.routes.js';
import { salesRouter } from './modules/pharmacy/sales.routes.js';
import { approvalsRouter } from './modules/pharmacy/approvals.routes.js';
import { reportsRouter } from './modules/pharmacy/reports.routes.js';
import { clinicRouter } from './modules/clinic/clinic.routes.js';
import { getPktIsoNow } from './core/utils/time.js';

export function createApp() {
  // Ensure DB schema is initialized and seeded on fresh boot
  getDb();
  seedIfEmpty();
  seedPhase2ClinicIfEmpty();

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '4mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      app: 'Manzar General Clinic & Maternity Home — Medical ERP',
      phase: 'Phase 1: Core + Pharmacy Module',
      serverTimePkt: getPktIsoNow(),
    });
  });

  // Core Layer Routes
  app.use('/api/auth', authRouter);
  app.use('/api/core/users', usersRouter);
  app.use('/api/core/patients', patientsRouter);
  app.use('/api/core/audit', auditRouter);
  app.use('/api/core', coreRouter);

  // Pharmacy Module Routes (Phase 1 Active)
  app.use('/api/pharmacy', medicinesRouter);
  app.use('/api/pharmacy', purchasesRouter);
  app.use('/api/pharmacy', salesRouter);
  app.use('/api/pharmacy', approvalsRouter);
  app.use('/api/pharmacy', reportsRouter);

  // Full Clinic & Maternity Home Routes (Phase 2 Active: OPD, Lab, Ultrasound, Operation, SVD, Nebulization, Udhaar, Expenses, Partner Profit)
  app.use('/api/clinic', clinicRouter);

  // Serve built React frontend if available
  const distDir = path.resolve(import.meta.dirname, '../../dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Centralized error handler
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = typeof err?.status === 'number' ? err.status : 500;
    const message = err?.message || 'Internal server error';
    if (status >= 500) {
      console.error('[ERP Server Error]', err);
    }
    res.status(status).json({ error: message });
  });

  return app;
}

// Start server when run directly
const isDirect =
  process.argv[1] &&
  (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.js'));

if (isDirect) {
  const port = Number(process.env.PORT || 4100);
  const host = process.env.HOST || '127.0.0.1';
  const app = createApp();
  app.listen(port, host, () => {
    console.log(`Manzar Clinic ERP running at http://localhost:${port}`);
  });
}
