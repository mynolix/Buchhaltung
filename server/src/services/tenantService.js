import crypto from 'node:crypto';
import { db, DEFAULT_TENANT_ID } from '../db.js';
import { hashPassword } from '../auth/passwords.js';
import { seedTenantAccounts } from '../seedGlobal.js';

const DEFAULT_BANKS = [
  { name: 'Geschäftskonto', account_code: '1200' },
  { name: 'Kasse', account_code: '1000' }
];

const DEFAULT_SETTINGS = {
  firma_name: 'Mein Unternehmen',
  firma_nachname: '',
  firma_vorname: '',
  firma_strasse: '',
  firma_plz_ort: '',
  firma_steuernr: '',
  firma_ustid: '',
  firma_finanzamt: '',
  firma_taetigkeit: '',
  datev_berater_nr: '1001',
  datev_mandant_nr: '1',
  datev_skr: '03',
  datev_konto_ust19: '1776',
  datev_konto_ust7: '1771',
  datev_konto_vst19: '1576',
  datev_konto_vst7: '1571'
};

/** Legt Standard-Kontenrahmen, -Banken und -Einstellungen für einen Mandanten an (idempotent). */
export function seedTenantDefaults(tenantId) {
  seedTenantAccounts(db, tenantId);
  const tx = db.transaction(() => {
    const settingStmt = db.prepare(
      `INSERT INTO settings (tenant_id, key, value) VALUES (?, ?, ?)
       ON CONFLICT(tenant_id, key) DO NOTHING`
    );
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      settingStmt.run(tenantId, key, value);
    }

    const hasBank = db.prepare(`SELECT 1 FROM banks WHERE tenant_id = ? LIMIT 1`).get(tenantId);
    if (!hasBank) {
      const bankStmt = db.prepare(
        `INSERT INTO banks (tenant_id, name, account_code) VALUES (?, ?, ?)`
      );
      for (const b of DEFAULT_BANKS) bankStmt.run(tenantId, b.name, b.account_code);
    }
  });
  tx();
}

export function emailExists(email) {
  return !!db.prepare(`SELECT 1 FROM users WHERE LOWER(email) = LOWER(?)`).get(String(email).trim());
}

function normalizeEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error('Ungültige E-Mail-Adresse');
  return e;
}

/** Neuer Mandant inkl. Inhaber-Benutzer. */
export function createTenantWithOwner({ tenantName, email, password, name, role = 'owner' }) {
  const tName = String(tenantName || '').trim();
  if (!tName) throw new Error('Mandantenname erforderlich');
  const mail = normalizeEmail(email);
  if (emailExists(mail)) throw new Error('E-Mail-Adresse ist bereits vergeben');
  const hash = hashPassword(password);

  const tx = db.transaction(() => {
    const tenantId = Number(
      db.prepare(`INSERT INTO tenants (name) VALUES (?)`).run(tName).lastInsertRowid
    );
    seedTenantDefaults(tenantId);
    const userId = Number(
      db
        .prepare(
          `INSERT INTO users (tenant_id, email, password_hash, name, role) VALUES (?, ?, ?, ?, ?)`
        )
        .run(tenantId, mail, hash, String(name || '').trim() || null, role).lastInsertRowid
    );
    return { tenantId, userId };
  });

  const { tenantId, userId } = tx();
  return { tenant: getTenant(tenantId), user: getUser(userId) };
}

/** Weiterer Benutzer in einem bestehenden Mandanten. */
export function createUser({ tenantId, email, password, name, role = 'member' }) {
  const tenant = getTenant(tenantId);
  if (!tenant) throw new Error('Mandant nicht gefunden');
  const mail = normalizeEmail(email);
  if (emailExists(mail)) throw new Error('E-Mail-Adresse ist bereits vergeben');
  if (!['owner', 'member'].includes(role)) throw new Error('Rolle muss owner oder member sein');
  const hash = hashPassword(password);
  const userId = Number(
    db
      .prepare(
        `INSERT INTO users (tenant_id, email, password_hash, name, role) VALUES (?, ?, ?, ?, ?)`
      )
      .run(tenantId, mail, hash, String(name || '').trim() || null, role).lastInsertRowid
  );
  return getUser(userId);
}

export function getTenant(id) {
  return db.prepare(`SELECT id, name, active, created_at FROM tenants WHERE id = ?`).get(id);
}

export function getUser(id) {
  return db
    .prepare(
      `SELECT id, tenant_id, email, name, role, active, created_at, last_login_at
       FROM users WHERE id = ?`
    )
    .get(id);
}

export function listTenants() {
  return db
    .prepare(
      `SELECT t.id, t.name, t.active, t.created_at,
              (SELECT COUNT(*) FROM users u WHERE u.tenant_id = t.id) AS user_count
       FROM tenants t ORDER BY t.id ASC`
    )
    .all();
}

export function listUsers(tenantId) {
  return db
    .prepare(
      `SELECT id, tenant_id, email, name, role, active, created_at, last_login_at
       FROM users WHERE tenant_id = ? ORDER BY id ASC`
    )
    .all(tenantId);
}

export function setUserActive(id, active) {
  db.prepare(`UPDATE users SET active = ? WHERE id = ?`).run(active ? 1 : 0, id);
  return getUser(id);
}

export function deleteUser(id) {
  db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(id);
  db.prepare(`DELETE FROM users WHERE id = ?`).run(id);
  return { ok: true };
}

export function touchLogin(userId) {
  db.prepare(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`).run(userId);
}

/**
 * Erst-Setup: existiert noch kein Benutzer, wird ein Admin im Default-Mandanten angelegt.
 * Zugangsdaten via ADMIN_EMAIL / ADMIN_PASSWORD (sonst Zufallspasswort, einmalig im Log).
 */
export function bootstrapAdminIfNeeded() {
  const count = db.prepare(`SELECT COUNT(*) AS n FROM users`).get().n;
  if (count > 0) return;

  seedTenantDefaults(DEFAULT_TENANT_ID);

  const email = String(process.env.ADMIN_EMAIL || 'admin@buchhaltung.local').trim().toLowerCase();
  const generated = !process.env.ADMIN_PASSWORD;
  const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');

  db.prepare(
    `INSERT INTO users (tenant_id, email, password_hash, name, role) VALUES (?, ?, ?, ?, 'admin')`
  ).run(DEFAULT_TENANT_ID, email, hashPassword(password), 'Administrator');

  console.log('\n===================================================================');
  console.log(' ERSTER START — Administrator-Zugang wurde angelegt:');
  console.log(`   E-Mail:    ${email}`);
  if (generated) {
    console.log(`   Passwort:  ${password}`);
    console.log('   (Zufallspasswort — bitte nach dem ersten Login ändern!)');
  } else {
    console.log('   Passwort:  (aus Umgebungsvariable ADMIN_PASSWORD)');
  }
  console.log('===================================================================\n');
}
