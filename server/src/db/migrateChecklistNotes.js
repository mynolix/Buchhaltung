export function migrateChecklistNotes(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS checklist_notes (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      year        INTEGER NOT NULL,
      title       TEXT NOT NULL,
      notiz       TEXT,
      angelegt_am TEXT NOT NULL DEFAULT (date('now')),
      checked     INTEGER NOT NULL DEFAULT 0,
      status      TEXT NOT NULL DEFAULT 'offen'
        CHECK (status IN ('offen', 'in_arbeit', 'erledigt')),
      sort        INTEGER NOT NULL DEFAULT 0,
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_checklist_notes_year ON checklist_notes(year);
  `);

  const cols = db.prepare(`PRAGMA table_info(checklist_notes)`).all();
  const names = new Set(cols.map((c) => c.name));
  if (!names.has('angelegt_am')) {
    db.exec(`ALTER TABLE checklist_notes ADD COLUMN angelegt_am TEXT`);
    db.exec(`
      UPDATE checklist_notes
      SET angelegt_am = date(created_at)
      WHERE angelegt_am IS NULL OR TRIM(angelegt_am) = ''
    `);
    db.exec(`
      UPDATE checklist_notes
      SET angelegt_am = date('now')
      WHERE angelegt_am IS NULL OR TRIM(angelegt_am) = ''
    `);
  }
}
