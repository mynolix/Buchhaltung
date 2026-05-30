import { db } from '../db.js';

export function resolveBankId(bankNameRaw, bankIdRaw) {
  if (bankIdRaw !== '' && bankIdRaw != null && String(bankIdRaw).trim()) {
    const id = Number(String(bankIdRaw).trim());
    if (!Number.isFinite(id)) throw new Error('bank_id ist keine Zahl');
    const b = db.prepare(`SELECT id FROM banks WHERE id = ? AND active = 1`).get(id);
    if (!b) throw new Error(`Keine aktive Bank mit id=${id}`);
    return id;
  }
  const name = String(bankNameRaw || '').trim();
  if (!name) throw new Error('Bank fehlt (Spalte „bank“ oder „bank_id“)');
  const b = db
    .prepare(`SELECT id FROM banks WHERE TRIM(LOWER(name)) = TRIM(LOWER(?)) AND active = 1`)
    .get(name);
  if (!b) throw new Error(`Unbekannte Bank: „${name}“`);
  return b.id;
}
