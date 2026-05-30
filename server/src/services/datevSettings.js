import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';

const DEFAULTS = {
  datev_berater_nr: '1001',
  datev_mandant_nr: '1',
  datev_skr: '03',
  datev_konto_ust19: '1776',
  datev_konto_ust7: '1771',
  datev_konto_vst19: '1576',
  datev_konto_vst7: '1571',
  datev_bu_ust19: '',
  datev_bu_ust7: '',
  datev_bu_vst19: '',
  datev_bu_vst7: ''
};

export function loadDatevSettings() {
  const rows = db.prepare(`SELECT key, value FROM settings WHERE tenant_id = ?`).all(getTenantId());
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { ...DEFAULTS, ...map };
}

export const DATEV_SETTING_KEYS = Object.keys(DEFAULTS);
