import crypto from 'node:crypto';
import { db } from '../db.js';

/** Gültigkeitsdauer einer Sitzung (30 Tage), Verlängerung bei Aktivität. */
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const SESSION_COOKIE = 'sid';

function nowMs() {
  return Date.now();
}

export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const created = nowMs();
  const expires = created + SESSION_TTL_MS;
  db.prepare(
    `INSERT INTO sessions (token, user_id, created_at, expires_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(token, userId, created, expires, created);
  return { token, expiresAt: expires };
}

/** Liefert den angemeldeten Benutzer inkl. Mandant – oder null bei ungültiger/abgelaufener Sitzung. */
export function getSessionUser(token) {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT s.token, s.expires_at,
              u.id AS user_id, u.email, u.name, u.role, u.active AS user_active,
              t.id AS tenant_id, t.name AS tenant_name, t.active AS tenant_active
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN tenants t ON t.id = u.tenant_id
       WHERE s.token = ?`
    )
    .get(token);

  if (!row) return null;
  if (row.expires_at < nowMs()) {
    deleteSession(token);
    return null;
  }
  if (!row.user_active || !row.tenant_active) return null;

  // Gleitende Verlängerung
  db.prepare(`UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE token = ?`).run(
    nowMs(),
    nowMs() + SESSION_TTL_MS,
    token
  );

  return {
    tenantId: row.tenant_id,
    user: {
      id: row.user_id,
      email: row.email,
      name: row.name,
      role: row.role,
      tenantId: row.tenant_id,
      tenantName: row.tenant_name
    }
  };
}

export function deleteSession(token) {
  if (!token) return;
  db.prepare(`DELETE FROM sessions WHERE token = ?`).run(token);
}

export function deleteSessionsForUser(userId) {
  db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(userId);
}

export function cleanupExpiredSessions() {
  db.prepare(`DELETE FROM sessions WHERE expires_at < ?`).run(nowMs());
}
