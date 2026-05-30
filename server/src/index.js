import express from 'express';
import cors from 'cors';
import { db } from './db.js';
import { upsertFreiberuflerAccounts } from './freiberuflerAccounts.js';
import { DATEV_SETTING_KEYS } from './services/datevSettings.js';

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

// Freiberufler-Standardkonten (auch in bestehenden DBs ergänzen/aktualisieren)
upsertFreiberuflerAccounts(db);

const ensureSetting = db.prepare(`
  INSERT INTO settings (key, value) VALUES (?, '')
  ON CONFLICT(key) DO NOTHING
`);
for (const key of [
  'firma_nachname',
  'firma_vorname',
  'firma_finanzamt',
  'firma_taetigkeit',
  ...DATEV_SETTING_KEYS
]) {
  ensureSetting.run(key);
}

// sort-Feld an Kontonummer angleichen (Anzeige läuft über ORDER BY code)
db.prepare(`
  UPDATE accounts SET sort = CAST(code AS INTEGER)
  WHERE code GLOB '[0-9][0-9]*' OR code GLOB '[0-9]'
`).run();

// Beim ersten Start: Seed laufen lassen, falls noch keine Konten da sind.
const count = db.prepare(`SELECT COUNT(*) AS n FROM accounts`).get().n;
if (count === 0) {
  console.log('Datenbank leer — lade SKR03-Seed...');
  await import('./seed.js');
}

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

/** Root: nur API — die Weboberfläche startet separat (Vite, meist Port 5173). */
app.get('/', (req, res) => {
  res.type('text/plain; charset=utf-8').send(
    'Buchhaltung-API (keine Webseite).\n' +
      '- Oberfläche: im Ordner client „npm run dev“ starten, dann z. B. http://localhost:5173 öffnen.\n' +
      '- API prüfen: GET /api/health\n'
  );
});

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

app.get('/api/health', (req, res) => res.json({ ok: true }));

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
