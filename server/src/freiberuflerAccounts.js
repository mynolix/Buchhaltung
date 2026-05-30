/**
 * Standard-Ausgabenkonten für Freiberufler (SKR03).
 * Werden beim Seed und bei jedem Serverstart per UPSERT ergänzt/aktualisiert.
 */
export const freiberuflerAccounts = [
  // Fremdleistungen (SKR03: 3106 mit Vorsteuer, 3109 ohne Vorsteuer / §13b)
  { code: '3106', name: 'Fremdleistungen 19 %', type: 'ausgabe', sort: 268 },
  { code: '3109', name: 'Fremdleistungen 0 %', type: 'ausgabe', sort: 269 },

  // Kfz
  { code: '4535', name: 'Benzin / Kraftstoff', type: 'ausgabe', sort: 348 },

  // Kommunikation & Online
  { code: '4920', name: 'Telefonkosten', type: 'ausgabe', sort: 405 },
  { code: '4925', name: 'Internet', type: 'ausgabe', sort: 410 },
  { code: '4926', name: 'Webhosting / Domains', type: 'ausgabe', sort: 412 },

  // EDV & Software
  { code: '4806', name: 'EDV-Bedarf', type: 'ausgabe', sort: 430 },
  { code: '4807', name: 'Software-Lizenzen (mit Vorsteuer)', type: 'ausgabe', sort: 435 },
  { code: '4808', name: 'Software-Lizenzen (ohne Vorsteuer / EU / §13b)', type: 'ausgabe', sort: 437 },

  // Werbung
  { code: '4980', name: 'Werbekosten', type: 'ausgabe', sort: 450 },
  { code: '4985', name: 'Werbedrucksachen', type: 'ausgabe', sort: 455 }
];

/** Ergänzt die Freiberufler-Standardkonten für einen Mandanten (idempotent). */
export function upsertFreiberuflerAccounts(db, tenantId) {
  const stmt = db.prepare(`
    INSERT INTO accounts (tenant_id, code, name, type, sort, active)
    VALUES (@tenant_id, @code, @name, @type, @sort, 1)
    ON CONFLICT(tenant_id, code) DO UPDATE SET
      name = excluded.name,
      type = excluded.type,
      sort = excluded.sort,
      active = 1
  `);
  const tx = db.transaction((rows) => {
    for (const row of rows) stmt.run({ ...row, tenant_id: tenantId });
  });
  tx(freiberuflerAccounts);
}
