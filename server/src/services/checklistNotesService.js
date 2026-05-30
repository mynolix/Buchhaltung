import { db } from '../db.js';
import { getTenantId } from '../auth/context.js';
import { listEurYears } from './filterYears.js';

export const CHECKLIST_STATUSES = ['offen', 'in_arbeit', 'erledigt'];

function validYears(rows) {
  return rows
    .map((r) => Number(r.year))
    .filter((y) => Number.isInteger(y) && y >= 2000 && y <= 2100);
}

function normalizeStatus(status) {
  if (!CHECKLIST_STATUSES.includes(status)) {
    throw new Error(`Ungültiger Status: ${status}`);
  }
  return status;
}

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function normalizeAngelegtAm(value, fallback = todayIsoDate()) {
  const s = String(value ?? fallback).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    throw new Error('angelegt_am ungültig (Format: YYYY-MM-DD)');
  }
  return s;
}

function mapRow(row) {
  if (!row) return null;
  return { ...row, checked: !!row.checked };
}

/** Jahre für die Sidebar: Notizen + alle EÜR-Jahre mit Buchungen + aktuelles Jahr. */
export function listChecklistYears() {
  const fromNotes = validYears(
    db
      .prepare(
        `
    SELECT DISTINCT year
    FROM checklist_notes
    WHERE tenant_id = ?
    ORDER BY year DESC
  `
      )
      .all(getTenantId())
  );
  const fromEur = listEurYears();
  const cal = new Date().getFullYear();
  return [...new Set([cal, ...fromNotes, ...fromEur])].sort((a, b) => b - a);
}

export function listChecklistNotes(year) {
  const y = Number(year);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) {
    throw new Error('year erforderlich (2000–2100)');
  }
  const rows = db
    .prepare(
      `
    SELECT id, year, title, notiz, angelegt_am, checked, status, sort, created_at, updated_at
    FROM checklist_notes
    WHERE tenant_id = ? AND year = ?
    ORDER BY checked ASC, sort ASC, id ASC
  `
    )
    .all(getTenantId(), y);
  return rows.map(mapRow);
}

export function getChecklistNote(id) {
  const row = db
    .prepare(`SELECT * FROM checklist_notes WHERE id = ? AND tenant_id = ?`)
    .get(Number(id), getTenantId());
  if (!row) {
    const err = new Error('Eintrag nicht gefunden');
    err.status = 404;
    throw err;
  }
  return mapRow(row);
}

function nextSort(year) {
  const max = db
    .prepare(`SELECT COALESCE(MAX(sort), -1) AS m FROM checklist_notes WHERE tenant_id = ? AND year = ?`)
    .get(getTenantId(), year);
  return (max?.m ?? -1) + 1;
}

export function createChecklistNote(payload) {
  const { year, title, notiz, checked = false, status = 'offen', angelegt_am } = payload;
  const y = Number(year);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) throw new Error('year erforderlich');
  const t = String(title || '').trim();
  if (!t) throw new Error('title erforderlich');
  const angelegt = normalizeAngelegtAm(angelegt_am);

  const info = db
    .prepare(
      `
    INSERT INTO checklist_notes (tenant_id, year, title, notiz, angelegt_am, checked, status, sort)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `
    )
    .run(
      getTenantId(),
      y,
      t,
      notiz?.trim() || null,
      angelegt,
      checked ? 1 : 0,
      normalizeStatus(status),
      nextSort(y)
    );

  return getChecklistNote(info.lastInsertRowid);
}

export function updateChecklistNote(id, payload) {
  const existing = getChecklistNote(id);
  const title = payload.title !== undefined ? String(payload.title).trim() : existing.title;
  if (!title) throw new Error('title erforderlich');

  const notiz =
    payload.notiz !== undefined ? (payload.notiz?.trim() || null) : existing.notiz;
  const checked = payload.checked !== undefined ? (payload.checked ? 1 : 0) : (existing.checked ? 1 : 0);
  const status =
    payload.status !== undefined ? normalizeStatus(payload.status) : existing.status;
  const year =
    payload.year !== undefined ? Number(payload.year) : existing.year;
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error('year ungültig');
  const angelegt =
    payload.angelegt_am !== undefined
      ? normalizeAngelegtAm(payload.angelegt_am)
      : normalizeAngelegtAm(existing.angelegt_am);

  db.prepare(
    `
    UPDATE checklist_notes
    SET year = ?, title = ?, notiz = ?, angelegt_am = ?, checked = ?, status = ?, updated_at = datetime('now')
    WHERE id = ? AND tenant_id = ?
  `
  ).run(year, title, notiz, angelegt, checked, status, Number(id), getTenantId());

  return getChecklistNote(id);
}

export function patchChecklistNote(id, payload) {
  const patch = {};
  if (payload.checked !== undefined) patch.checked = !!payload.checked;
  if (payload.status !== undefined) patch.status = payload.status;
  if (payload.title !== undefined) patch.title = payload.title;
  if (payload.notiz !== undefined) patch.notiz = payload.notiz;
  if (payload.angelegt_am !== undefined) patch.angelegt_am = payload.angelegt_am;
  if (Object.keys(patch).length === 0) throw new Error('Keine Felder zum Aktualisieren');
  return updateChecklistNote(id, patch);
}

export function deleteChecklistNote(id) {
  const existing = getChecklistNote(id);
  db.prepare(`DELETE FROM checklist_notes WHERE id = ? AND tenant_id = ?`).run(Number(id), getTenantId());
  return existing;
}
