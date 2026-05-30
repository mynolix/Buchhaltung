import { getSessionUser, SESSION_COOKIE } from './sessions.js';
import { runWithContext, isAdmin } from './context.js';

/**
 * Schützt alle Daten-Routen: validiert die Session-Cookie, lädt Benutzer + Mandant
 * und führt den Rest der Anfrage im Mandantenkontext aus (AsyncLocalStorage).
 */
export function requireAuth(req, res, next) {
  const token = req.cookies?.[SESSION_COOKIE];
  const ctx = getSessionUser(token);
  if (!ctx) {
    return res.status(401).json({ error: 'Nicht angemeldet' });
  }
  req.authUser = ctx.user;
  runWithContext(ctx, () => next());
}

/** Nur Super-Admins (mandantenübergreifende Verwaltung). */
export function requireAdmin(req, res, next) {
  if (!isAdmin()) {
    return res.status(403).json({ error: 'Nur für Administratoren' });
  }
  next();
}

/** Mandanten-Inhaber oder Admin (Benutzerverwaltung im eigenen Mandanten). */
export function requireOwnerOrAdmin(req, res, next) {
  const role = req.authUser?.role;
  if (role !== 'admin' && role !== 'owner') {
    return res.status(403).json({ error: 'Nur für Mandanten-Inhaber oder Administratoren' });
  }
  next();
}
