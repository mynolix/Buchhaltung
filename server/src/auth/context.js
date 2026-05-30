import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Pro-Request-Kontext mit dem angemeldeten Benutzer und seinem Mandanten.
 * Wird von der Auth-Middleware via `runWithContext` gesetzt und in allen
 * Datenbank-Services über `getTenantId()` ausgelesen.
 *
 * Sicherheitsprinzip: Jede mandantenbezogene Query MUSS nach tenant_id filtern.
 * Fehlt der Kontext, wirft `getTenantId()` (fail-closed) — es werden niemals
 * unbeabsichtigt Daten anderer Mandanten zurückgegeben.
 */
const store = new AsyncLocalStorage();

export function runWithContext(ctx, fn) {
  return store.run(ctx, fn);
}

export function getContext() {
  return store.getStore() || null;
}

export function getTenantId() {
  const ctx = store.getStore();
  if (!ctx || !ctx.tenantId) {
    throw Object.assign(new Error('Kein Mandantenkontext (nicht angemeldet)'), { status: 401 });
  }
  return ctx.tenantId;
}

export function getUser() {
  const ctx = store.getStore();
  return ctx?.user || null;
}

export function getRole() {
  return store.getStore()?.user?.role || null;
}

export function isAdmin() {
  return getRole() === 'admin';
}
