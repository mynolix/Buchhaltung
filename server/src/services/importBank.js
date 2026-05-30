import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';

const BANK_NAME_ALIASES = {
  paypal: 'PayPal',
  'pay pal': 'PayPal',
  n26: 'N26',
  wise: 'Wise',
  transferwise: 'Wise'
};

function normalizeBankLookupName(name) {
  const t = String(name || '').trim();
  if (!t) return t;
  const key = t.toLowerCase();
  return BANK_NAME_ALIASES[key] || t;
}

export function resolveBankId(bankNameRaw, bankIdRaw) {
  const tenantId = getTenantId();
  if (bankIdRaw !== '' && bankIdRaw != null && String(bankIdRaw).trim()) {
    const id = Number(String(bankIdRaw).trim());
    if (!Number.isFinite(id)) throw new Error('bank_id ist keine Zahl');
    const b = db.prepare(`SELECT id FROM banks WHERE id = ? AND tenant_id = ? AND active = 1`).get(id, tenantId);
    if (!b) throw new Error(`Keine aktive Bank mit id=${id}`);
    return id;
  }
  const name = normalizeBankLookupName(bankNameRaw);
  if (!name) throw new Error('Bank fehlt (Spalte „bank“ oder „bank_id“)');
  let b = db
    .prepare(`SELECT id FROM banks WHERE tenant_id = ? AND TRIM(LOWER(name)) = TRIM(LOWER(?)) AND active = 1`)
    .get(tenantId, name);
  if (!b && name !== String(bankNameRaw || '').trim()) {
    b = db
      .prepare(`SELECT id FROM banks WHERE tenant_id = ? AND TRIM(LOWER(name)) = TRIM(LOWER(?)) AND active = 1`)
      .get(tenantId, String(bankNameRaw).trim());
  }
  if (!b) throw new Error(`Unbekannte Bank: „${name}“ (in Einstellungen → Banken anlegen)`);
  return b.id;
}
