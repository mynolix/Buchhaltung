import { Router } from 'express';
import { db } from '../db.js';
import { verifyPassword, hashPassword } from '../auth/passwords.js';
import {
  createSession,
  deleteSession,
  deleteSessionsForUser,
  SESSION_COOKIE
} from '../auth/sessions.js';
import { requireAuth } from '../auth/middleware.js';
import { getUser as ctxUser } from '../auth/context.js';
import { touchLogin } from '../services/tenantService.js';

const router = Router();

function cookieOptions(expiresAt) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === '1' || process.env.COOKIE_SECURE === 'true',
    path: '/',
    expires: new Date(expiresAt)
  };
}

function publicUser(u) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    tenantId: u.tenantId ?? u.tenant_id,
    tenantName: u.tenantName ?? u.tenant_name
  };
}

router.post('/login', (req, res) => {
  const email = String(req.body?.email || '').trim();
  const password = String(req.body?.password || '');
  if (!email || !password) {
    return res.status(400).json({ error: 'E-Mail und Passwort erforderlich' });
  }
  const row = db
    .prepare(
      `SELECT u.*, t.active AS tenant_active, t.name AS tenant_name
       FROM users u JOIN tenants t ON t.id = u.tenant_id
       WHERE LOWER(u.email) = LOWER(?)`
    )
    .get(email);

  if (!row || !row.active || !row.tenant_active || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: 'E-Mail oder Passwort ist falsch' });
  }

  const { token, expiresAt } = createSession(row.id);
  touchLogin(row.id);
  res.cookie(SESSION_COOKIE, token, cookieOptions(expiresAt));
  res.json({
    user: publicUser({
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      tenant_id: row.tenant_id,
      tenant_name: row.tenant_name
    })
  });
});

router.post('/logout', (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) deleteSession(token);
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(ctxUser()) });
});

router.post('/change-password', requireAuth, (req, res) => {
  try {
    const user = ctxUser();
    const oldPw = String(req.body?.old_password || '');
    const newPw = String(req.body?.new_password || '');
    const row = db.prepare(`SELECT password_hash FROM users WHERE id = ?`).get(user.id);
    if (!verifyPassword(oldPw, row?.password_hash)) {
      return res.status(400).json({ error: 'Aktuelles Passwort ist falsch' });
    }
    const hash = hashPassword(newPw);
    db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(hash, user.id);
    // Andere Sitzungen verwerfen, aktuelle erneuern.
    deleteSessionsForUser(user.id);
    const { token, expiresAt } = createSession(user.id);
    res.cookie(SESSION_COOKIE, token, cookieOptions(expiresAt));
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

export default router;
