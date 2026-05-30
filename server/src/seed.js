import { db } from './db.js';
import { freiberuflerAccounts, upsertFreiberuflerAccounts } from './freiberuflerAccounts.js';

const accounts = [
  // Bestandskonten (Bank / Kasse)
  { code: '1000', name: 'Kasse',                          type: 'bestand',  sort: 10 },
  { code: '1200', name: 'Bank',                           type: 'bestand',  sort: 20 },
  { code: '1360', name: 'Geldtransit',                    type: 'bestand',  sort: 30 },
  { code: '1390', name: 'Sonstige Geldkonten',            type: 'bestand',  sort: 40 },

  // Einnahmen (Erlöse)
  { code: '8400', name: 'Erlöse 19 % USt',                type: 'einnahme', sort: 100 },
  { code: '8300', name: 'Erlöse 7 % USt',                 type: 'einnahme', sort: 110 },
  { code: '8200', name: 'Erlöse (steuerfrei)',            type: 'einnahme', sort: 120 },
  { code: '8125', name: 'Steuerfreie Ausfuhrlieferungen Drittland', type: 'einnahme', sort: 130 },
  { code: '8120', name: 'Steuerfreie innergemeinschaftliche Lieferungen', type: 'einnahme', sort: 140 },
  { code: '8338', name: 'Erlöse Reverse-Charge (§13b UStG)', type: 'einnahme', sort: 150 },
  { code: '8500', name: 'Erlöse aus sonstigen Leistungen', type: 'einnahme', sort: 160 },
  { code: '2700', name: 'Sonstige Erträge',               type: 'einnahme', sort: 200 },

  // Ausgaben — Fremdleistungen (SKR03 Materialaufwand)
  { code: '3106', name: 'Fremdleistungen 19 %',           type: 'ausgabe',  sort: 268 },
  { code: '3109', name: 'Fremdleistungen 0 %',            type: 'ausgabe',  sort: 269 },

  // Ausgaben — Personal
  { code: '4100', name: 'Löhne',                          type: 'ausgabe',  sort: 300 },
  { code: '4120', name: 'Gehälter',                       type: 'ausgabe',  sort: 305 },
  { code: '4140', name: 'Soziale Abgaben',                type: 'ausgabe',  sort: 310 },

  // Ausgaben — Raum
  { code: '4210', name: 'Miete (Geschäftsräume)',         type: 'ausgabe',  sort: 320 },
  { code: '4240', name: 'Gas, Strom, Wasser',             type: 'ausgabe',  sort: 325 },
  { code: '4250', name: 'Reinigung',                      type: 'ausgabe',  sort: 330 },

  // Ausgaben — Kfz
  { code: '4500', name: 'Kfz-Steuer',                     type: 'ausgabe',  sort: 340 },
  { code: '4530', name: 'Kfz-Versicherung',               type: 'ausgabe',  sort: 345 },
  { code: '4535', name: 'Benzin / Kraftstoff',            type: 'ausgabe',  sort: 348 },
  { code: '4540', name: 'Kfz-Kosten (laufend)',           type: 'ausgabe',  sort: 350 },

  // Ausgaben — Reisen, Bewirtung
  { code: '4660', name: 'Reisekosten Unternehmer',        type: 'ausgabe',  sort: 360 },
  { code: '4670', name: 'Reisekosten Arbeitnehmer',       type: 'ausgabe',  sort: 365 },
  { code: '4650', name: 'Bewirtungskosten',               type: 'ausgabe',  sort: 370 },

  // Ausgaben — Versicherungen & Beiträge
  { code: '4360', name: 'Versicherungen',                 type: 'ausgabe',  sort: 380 },
  { code: '4380', name: 'Beiträge',                       type: 'ausgabe',  sort: 385 },

  // Ausgaben — Büro & Kommunikation
  { code: '4910', name: 'Porto',                          type: 'ausgabe',  sort: 400 },
  { code: '4920', name: 'Telefonkosten',                  type: 'ausgabe',  sort: 405 },
  { code: '4925', name: 'Internet',                       type: 'ausgabe',  sort: 410 },
  { code: '4926', name: 'Webhosting / Domains',           type: 'ausgabe',  sort: 412 },
  { code: '4930', name: 'Bürobedarf',                     type: 'ausgabe',  sort: 415 },
  { code: '4940', name: 'Zeitschriften, Bücher',          type: 'ausgabe',  sort: 420 },

  // Ausgaben — EDV
  { code: '4806', name: 'EDV-Bedarf',                     type: 'ausgabe',  sort: 430 },
  { code: '4807', name: 'Software-Lizenzen (mit Vorsteuer)', type: 'ausgabe', sort: 435 },
  { code: '4808', name: 'Software-Lizenzen (ohne Vorsteuer / EU / §13b)', type: 'ausgabe', sort: 437 },

  // Ausgaben — Werbung
  { code: '4980', name: 'Werbekosten',                    type: 'ausgabe',  sort: 450 },
  { code: '4985', name: 'Werbedrucksachen',               type: 'ausgabe',  sort: 455 },

  // Ausgaben — Sonstiges
  { code: '4830', name: 'Abschreibungen Sachanlagen',     type: 'ausgabe',  sort: 470 },
  { code: '4955', name: 'Nebenkosten Geldverkehr',        type: 'ausgabe',  sort: 480 },
  { code: '4957', name: 'Buchführungskosten',             type: 'ausgabe',  sort: 485 },
  { code: '4950', name: 'Rechts- und Beratungskosten',    type: 'ausgabe',  sort: 490 },
  { code: '4970', name: 'Fortbildung',                    type: 'ausgabe',  sort: 495 },
  { code: '4760', name: 'Verpackungsmaterial',            type: 'ausgabe',  sort: 500 },
  { code: '4730', name: 'Ausgangsfrachten',               type: 'ausgabe',  sort: 505 },
  { code: '4900', name: 'Sonstige betriebliche Aufwendungen', type: 'ausgabe', sort: 600 }
];

const insertAccount = db.prepare(`
  INSERT INTO accounts (code, name, type, sort)
  VALUES (@code, @name, @type, @sort)
  ON CONFLICT(code) DO UPDATE SET name = excluded.name, type = excluded.type, sort = excluded.sort
`);

const seedAccounts = db.transaction((rows) => {
  for (const row of rows) insertAccount.run(row);
});
seedAccounts(accounts);
upsertFreiberuflerAccounts(db);

const banks = [
  { name: 'Geschäftskonto', account_code: '1200' },
  { name: 'Kasse',          account_code: '1000' }
];

const insertBank = db.prepare(`
  INSERT INTO banks (name, account_code) VALUES (@name, @account_code)
`);
for (const b of banks) insertBank.run(b);

const taxCodes = [
  { code: 'USt19',  label: 'Umsatzsteuer 19 %', rate: 0.19, kind: 'ust' },
  { code: 'USt7',   label: 'Umsatzsteuer 7 %',  rate: 0.07, kind: 'ust' },
  { code: 'VSt19',  label: 'Vorsteuer 19 %',    rate: 0.19, kind: 'vorsteuer' },
  { code: 'VSt7',   label: 'Vorsteuer 7 %',     rate: 0.07, kind: 'vorsteuer' },
  { code: 'Frei',   label: 'Steuerfrei',         rate: 0.00, kind: 'frei' }
];

const insertTax = db.prepare(`
  INSERT INTO tax_codes (code, label, rate, kind)
  VALUES (@code, @label, @rate, @kind)
  ON CONFLICT(code) DO UPDATE SET label = excluded.label, rate = excluded.rate, kind = excluded.kind
`);
for (const t of taxCodes) insertTax.run(t);

const insertSetting = db.prepare(`
  INSERT INTO settings (key, value) VALUES (?, ?)
  ON CONFLICT(key) DO NOTHING
`);
insertSetting.run('firma_name',     'Mein Unternehmen');
insertSetting.run('firma_nachname', '');
insertSetting.run('firma_vorname',  '');
insertSetting.run('firma_strasse',  '');
insertSetting.run('firma_plz_ort',  '');
insertSetting.run('firma_steuernr', '');
insertSetting.run('firma_ustid',    '');
insertSetting.run('firma_finanzamt', '');
insertSetting.run('firma_taetigkeit', '');
insertSetting.run('datev_berater_nr', '1001');
insertSetting.run('datev_mandant_nr', '1');
insertSetting.run('datev_skr', '03');
insertSetting.run('datev_konto_ust19', '1776');
insertSetting.run('datev_konto_ust7', '1771');
insertSetting.run('datev_konto_vst19', '1576');
insertSetting.run('datev_konto_vst7', '1571');

console.log('Seed abgeschlossen: SKR03-Kontenrahmen, Banken, Steuersätze.');
