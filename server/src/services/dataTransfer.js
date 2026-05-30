/**
 * Vollständiger Datenexport/-import pro Mandant.
 *
 * Export: liefert alle mandantenbezogenen Tabellen + die (globalen) Steuersätze
 * als JSON. Import: spielt ein solches JSON in den aktuell angemeldeten Mandanten
 * ein. IDs werden neu vergeben und Fremdschlüssel (bank_id, invoice_id) korrekt
 * neu verknüpft. Standardmäßig wird der Zielmandant vorher geleert (Restore).
 */
import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';

const EXPORT_FORMAT = 'buchhaltung-export';
const EXPORT_VERSION = 1;

/**
 * Reihenfolge ist wichtig für den Import: Tabellen, auf die andere per
 * Fremdschlüssel verweisen (banks, invoices), müssen zuerst eingefügt werden.
 */
const TENANT_TABLES = [
  'accounts',
  'banks',
  'settings',
  'customers',
  'checklist_notes',
  'invoices',
  'payments',
  'expenses',
  'direct_incomes'
];

function columns(table) {
  return db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
}

function tableExists(name) {
  return !!db
    .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name = ?`)
    .get(name);
}

/** Sammelt alle Daten des aktuellen Mandanten als serialisierbares Objekt. */
export function exportTenantData() {
  const tenantId = getTenantId();
  const tenant = db.prepare(`SELECT id, name FROM tenants WHERE id = ?`).get(tenantId);

  const data = {};
  for (const t of TENANT_TABLES) {
    if (!tableExists(t)) continue;
    data[t] = db.prepare(`SELECT * FROM ${t} WHERE tenant_id = ?`).all(tenantId);
  }

  // Steuersätze sind global, werden aber mitgegeben, damit der Import auf einer
  // anderen Instanz auch eigene/abweichende Codes sicher referenzieren kann.
  const tax_codes = tableExists('tax_codes')
    ? db.prepare(`SELECT * FROM tax_codes`).all()
    : [];

  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exported_at: new Date().toISOString(),
    tenant: { name: tenant?.name || null },
    tax_codes,
    data
  };
}

function upsertTaxCodes(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return;
  const cols = columns('tax_codes');
  const updateCols = cols.filter((c) => c !== 'code');
  const stmt = db.prepare(
    `INSERT INTO tax_codes (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})
     ON CONFLICT(code) DO UPDATE SET ${updateCols.map((c) => `${c} = excluded.${c}`).join(', ')}`
  );
  for (const r of rows) stmt.run(...cols.map((c) => r[c] ?? null));
}

/**
 * Spielt ein Export-JSON in den aktuellen Mandanten ein.
 * @param {object} payload  Das Export-Objekt (Format „buchhaltung-export“).
 * @param {{replace?: boolean}} opts  replace=true (Standard) leert den Mandanten vorher.
 */
export function importTenantData(payload, { replace = true } = {}) {
  if (!payload || typeof payload !== 'object' || payload.format !== EXPORT_FORMAT) {
    throw new Error('Ungültiges Format – erwartet wird eine Buchhaltung-Export-Datei (JSON).');
  }
  if (Number(payload.version) !== EXPORT_VERSION) {
    throw new Error(`Nicht unterstützte Export-Version: ${payload.version}`);
  }

  const tenantId = getTenantId();
  const data = payload.data || {};
  const fkPrev = db.pragma('foreign_keys', { simple: true });

  const run = db.transaction(() => {
    // Globale Steuersätze sicherstellen (für gültige Fremdschlüssel).
    upsertTaxCodes(payload.tax_codes);

    if (replace) {
      for (const t of [...TENANT_TABLES].reverse()) {
        if (tableExists(t)) db.prepare(`DELETE FROM ${t} WHERE tenant_id = ?`).run(tenantId);
      }
    }

    const bankMap = new Map();
    const invoiceMap = new Map();
    const counts = {};

    for (const table of TENANT_TABLES) {
      if (!tableExists(table)) continue;
      const rows = Array.isArray(data[table]) ? data[table] : [];
      // id neu vergeben lassen → aus dem Insert ausschließen.
      const insertCols = columns(table).filter((c) => c !== 'id');
      const stmt = db.prepare(
        `INSERT INTO ${table} (${insertCols.join(', ')}) VALUES (${insertCols
          .map(() => '?')
          .join(', ')})`
      );

      let n = 0;
      for (const row of rows) {
        const values = insertCols.map((c) => {
          if (c === 'tenant_id') return tenantId;
          if (c === 'bank_id') return bankMap.get(row.bank_id) ?? row.bank_id ?? null;
          if (c === 'invoice_id') return invoiceMap.get(row.invoice_id) ?? row.invoice_id ?? null;
          return row[c] ?? null;
        });
        const info = stmt.run(...values);
        if (table === 'banks') bankMap.set(row.id, Number(info.lastInsertRowid));
        if (table === 'invoices') invoiceMap.set(row.id, Number(info.lastInsertRowid));
        n++;
      }
      counts[table] = n;
    }

    return counts;
  });

  try {
    return run();
  } finally {
    // Sicherheitshalber den ursprünglichen FK-Zustand wiederherstellen.
    db.pragma(`foreign_keys = ${fkPrev ? 'ON' : 'OFF'}`);
  }
}
