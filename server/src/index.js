import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db } from './db.js';
import { seedGlobalMasterData } from './seedGlobal.js';
import { bootstrapAdminIfNeeded } from './services/tenantService.js';
import { cleanupExpiredSessions } from './auth/sessions.js';
import { requireAuth } from './auth/middleware.js';

import authRoute from './routes/auth.js';
import tenantsRoute from './routes/tenants.js';
import usersRoute from './routes/users.js';
import accountsRoute from './routes/accounts.js';
import banksRoute    from './routes/banks.js';
import taxCodesRoute from './routes/taxcodes.js';
import expensesRoute from './routes/expenses.js';
import invoicesRoute from './routes/invoices.js';
import directIncomesRoute from './routes/directIncomes.js';
import paymentsRoute from './routes/payments.js';
import reportRoute   from './routes/report.js';
import settingsRoute from './routes/settings.js';
import ratesRoute    from './routes/rates.js';
import customersRoute from './routes/customers.js';
import checklistNotesRoute from './routes/checklistNotes.js';
import girostarRoute from './routes/girostar.js';
import dataRoute from './routes/data.js';

// Globale Stammdaten (SKR03-Konten + Steuersätze) idempotent sicherstellen.
seedGlobalMasterData(db);

// sort-Feld an Kontonummer angleichen (Anzeige läuft über ORDER BY code)
db.prepare(`
  UPDATE accounts SET sort = CAST(code AS INTEGER)
  WHERE code GLOB '[0-9][0-9]*' OR code GLOB '[0-9]'
`).run();

// Erst-Setup: Admin-Zugang anlegen, falls noch kein Benutzer existiert.
bootstrapAdminIfNeeded();
cleanupExpiredSessions();

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

// Produktions-Setup (z. B. Plesk): gebautes Frontend (client/dist) aus demselben
// Origin ausliefern, damit /api relativ funktioniert (keine CORS-/Cookie-Probleme).
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDist = path.resolve(__dirname, '..', '..', 'client', 'dist');
const hasClient = fs.existsSync(path.join(clientDist, 'index.html'));
if (hasClient) {
  app.use(express.static(clientDist));
}

/** Root: Weboberfläche (falls gebaut), sonst API-Hinweis. */
app.get('/', (req, res) => {
  if (hasClient) return res.sendFile(path.join(clientDist, 'index.html'));
  res.type('text/plain; charset=utf-8').send(
    'Buchhaltung-API (keine Webseite gebaut).\n' +
      '- Oberfläche bauen: im Ordner client „npm run build“ ausführen.\n' +
      '- Entwicklung: im Ordner client „npm run dev“ starten (Vite, Port 5173).\n' +
      '- API prüfen: GET /api/health\n'
  );
});

app.get('/api/health', (req, res) => res.json({ ok: true }));

// Öffentliche Authentifizierung (Login/Logout); /me & /change-password sind selbst geschützt.
app.use('/api/auth', authRoute);

// SPA-Fallback: alle Nicht-/api-GET-Routen liefern index.html (Client-Routing),
// noch bevor die Auth-Pflicht greift, damit Deep-Links/Login-Seite laden.
if (hasClient) {
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

// Ab hier ist Anmeldung Pflicht. Jede Anfrage läuft im Mandantenkontext.
app.use(requireAuth);

app.use('/api/tenants', tenantsRoute);
app.use('/api/users',   usersRoute);
app.use('/api/accounts',  accountsRoute);
app.use('/api/banks',     banksRoute);
app.use('/api/tax-codes', taxCodesRoute);
app.use('/api/expenses',  expensesRoute);
app.use('/api/invoices',  invoicesRoute);
app.use('/api/direct-incomes', directIncomesRoute);
app.use('/api/payments', paymentsRoute);
app.use('/api/report',    reportRoute);
app.use('/api/settings',  settingsRoute);
app.use('/api/rate',      ratesRoute);
app.use('/api/customers', customersRoute);
app.use('/api/checklist-notes', checklistNotesRoute);
app.use('/api/girostar', girostarRoute);
app.use('/api/data', dataRoute);

const PORT = Number(process.env.PORT) || 4000;
const server = app.listen(PORT, () => {
  console.log(`Buchhaltung-Server läuft auf http://localhost:${PORT}`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(
      `\nPort ${PORT} ist bereits belegt (anderer Server läuft noch).\n` +
        `  → Alten Prozess beenden:  taskkill /PID <pid> /F\n` +
        `  → PID ermitteln:        netstat -ano | findstr :${PORT}\n` +
        `  → Oder anderen Port:    set PORT=4001 && npm run dev\n`
    );
    process.exit(1);
  }
  throw err;
});
