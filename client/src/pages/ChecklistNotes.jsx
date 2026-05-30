import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, fmtDate, todayIso } from '../api.js';
import DataTable from '../components/DataTable.jsx';
import { useFilterYear } from '../FilterYearContext.jsx';

const STATUS_OPTIONS = [
  { value: 'offen', label: 'Offen' },
  { value: 'in_arbeit', label: 'In Arbeit' },
  { value: 'erledigt', label: 'Erledigt' }
];

const STATUS_SORT = { offen: 0, in_arbeit: 1, erledigt: 2 };

function newEmptyForm() {
  return { title: '', notiz: '', status: 'offen', angelegt_am: todayIso() };
}

const CHECKLIST_COLUMNS = [
  { id: '_check', label: '', sortable: false, filterable: false, headerClassName: 'w-10' },
  {
    id: 'angelegt_am',
    label: 'Angelegt am',
    sortable: true,
    sortType: 'date',
    getValue: (r) => r.angelegt_am || '',
    getFilterText: (r) => fmtDate(r.angelegt_am)
  },
  {
    id: 'title',
    label: 'Aufgabe',
    sortable: true,
    getValue: (r) => r.title
  },
  {
    id: 'notiz',
    label: 'Notiz',
    sortable: true,
    getValue: (r) => r.notiz || ''
  },
  {
    id: 'status',
    label: 'Status',
    sortable: true,
    sortType: 'number',
    getValue: (r) => STATUS_SORT[r.status] ?? 99,
    getFilterText: (r) => statusLabel(r.status)
  },
  { id: '_actions', label: '', sortable: false, filterable: false, headerClassName: 'w-36' }
];

function statusLabel(value) {
  return STATUS_OPTIONS.find((o) => o.value === value)?.label ?? value;
}

export default function ChecklistNotes() {
  const { filterYear, yearOptions, yearOptionsLoading, refreshYearOptions } = useFilterYear();
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(newEmptyForm);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(newEmptyForm);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [showDone, setShowDone] = useState(true);
  const [panelOpen, setPanelOpen] = useState(false);
  const [headerSearch, setHeaderSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const activeYear = useMemo(() => {
    if (yearOptionsLoading || yearOptions === null) return filterYear;
    if (!yearOptions.length) return filterYear;
    return yearOptions.includes(filterYear) ? filterYear : yearOptions[0];
  }, [filterYear, yearOptions, yearOptionsLoading]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await api.listChecklistNotes(activeYear));
    } catch (e) {
      setError(e.message);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [activeYear]);

  useEffect(() => {
    if (yearOptionsLoading) return;
    load();
  }, [load, yearOptionsLoading]);

  const tableData = useMemo(() => {
    let list = [...items];
    if (!showDone) list = list.filter((i) => !i.checked);
    if (statusFilter) list = list.filter((i) => i.status === statusFilter);
    const q = headerSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (i) =>
          i.title.toLowerCase().includes(q) ||
          (i.notiz || '').toLowerCase().includes(q) ||
          (i.angelegt_am || '').includes(q) ||
          fmtDate(i.angelegt_am).includes(q)
      );
    }
    return list;
  }, [items, showDone, statusFilter, headerSearch]);

  const stats = useMemo(() => {
    const open = items.filter((i) => !i.checked).length;
    const done = items.filter((i) => i.checked).length;
    const inWork = items.filter((i) => i.status === 'in_arbeit').length;
    return { total: items.length, open, done, inWork };
  }, [items]);

  const hasHeaderFilters = Boolean(headerSearch.trim() || statusFilter || !showDone);

  function clearHeaderFilters() {
    setHeaderSearch('');
    setStatusFilter('');
    setShowDone(true);
  }

  async function submitNew(e) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api.createChecklistNote({
        year: activeYear,
        title: form.title.trim(),
        notiz: form.notiz.trim() || null,
        status: form.status,
        angelegt_am: form.angelegt_am
      });
      setForm(newEmptyForm());
      await refreshYearOptions();
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function startEdit(item) {
    setEditingId(item.id);
    setEditForm({
      title: item.title,
      notiz: item.notiz || '',
      status: item.status,
      angelegt_am: item.angelegt_am || todayIso()
    });
  }

  function cancelEdit() {
    setEditingId(null);
    setEditForm(newEmptyForm());
  }

  async function saveEdit(id) {
    if (!editForm.title.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api.updateChecklistNote(id, {
        title: editForm.title.trim(),
        notiz: editForm.notiz.trim() || null,
        status: editForm.status,
        angelegt_am: editForm.angelegt_am
      });
      cancelEdit();
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleChecked(item) {
    setError(null);
    const next = !item.checked;
    const patch = { checked: next };
    if (next && item.status === 'offen') patch.status = 'erledigt';
    if (!next && item.status === 'erledigt') patch.status = 'offen';
    try {
      const updated = await api.patchChecklistNote(item.id, patch);
      setItems((prev) => prev.map((row) => (row.id === item.id ? updated : row)));
    } catch (err) {
      setError(err.message);
      await load();
    }
  }

  async function changeStatus(item, status) {
    setError(null);
    try {
      const patch = { status };
      if (status === 'erledigt') patch.checked = true;
      if (status === 'offen' && item.checked) patch.checked = false;
      const updated = await api.patchChecklistNote(item.id, patch);
      setItems((prev) => prev.map((row) => (row.id === item.id ? updated : row)));
    } catch (err) {
      setError(err.message);
      await load();
    }
  }

  async function remove(id) {
    if (!window.confirm('Eintrag wirklich löschen?')) return;
    setError(null);
    try {
      await api.deleteChecklistNote(id);
      if (editingId === id) cancelEdit();
      await refreshYearOptions();
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">Notizen/Todo&apos;s</h1>
          <p className="page-lead">
            Todos für {activeYear} — Spaltenköpfe sortieren (▲ aufsteigend, ▼ absteigend). Filter oben.
            {panelOpen
              ? ' Eingabe rechts ausblenden für volle Tabellenbreite.'
              : ' „Neuer Eintrag“ rechts aufklappen.'}
          </p>
        </div>
        {!loading && (
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full px-2.5 py-1 font-semibold ring-1 bg-slate-100 text-slate-700 ring-slate-200">
              {stats.total} gesamt
            </span>
            <span className="rounded-full px-2.5 py-1 font-semibold ring-1 bg-amber-100 text-amber-900 ring-amber-200">
              {stats.inWork} in Arbeit
            </span>
            <span className="rounded-full px-2.5 py-1 font-semibold ring-1 bg-emerald-100 text-emerald-800 ring-emerald-200">
              {stats.done} erledigt
            </span>
          </div>
        )}
      </header>

      {error && (
        <div className="mb-4 rounded-lg border-2 border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="flex flex-col lg:flex-row items-stretch gap-0 min-h-[24rem]">
        <section
          className={`card overflow-hidden min-w-0 flex flex-col transition-[width] duration-300 ease-in-out ${
            panelOpen ? 'w-full lg:w-[60%]' : 'w-full flex-1'
          }`}
        >
          <div className="px-5 py-3 border-b-2 border-slate-200 bg-slate-50 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-800">Todos {activeYear}</h2>
              {!panelOpen && (
                <button
                  type="button"
                  className="btn-secondary text-xs"
                  onClick={() => setPanelOpen(true)}
                  aria-controls="new-entry-panel"
                  aria-expanded={false}
                >
                  ‹ Neuer Eintrag
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-3 items-end">
              <div className="flex-1 min-w-[10rem] max-w-md">
                <label className="label" htmlFor="header-search">
                  Suche
                </label>
                <input
                  id="header-search"
                  type="search"
                  className="input"
                  placeholder="Titel, Notiz oder Datum…"
                  value={headerSearch}
                  onChange={(e) => setHeaderSearch(e.target.value)}
                />
              </div>
              <div className="w-36">
                <label className="label" htmlFor="header-status">
                  Status
                </label>
                <select
                  id="header-status"
                  className="input"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="">Alle</option>
                  {STATUS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer pb-2">
                <input
                  type="checkbox"
                  checked={showDone}
                  onChange={(e) => setShowDone(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Erledigte
              </label>
              {hasHeaderFilters && (
                <button type="button" className="btn-ghost text-xs pb-2" onClick={clearHeaderFilters}>
                  Filter zurücksetzen
                </button>
              )}
            </div>
          </div>

          {loading ? (
            <p className="p-5 text-sm text-muted">Lädt…</p>
          ) : (
            <div className="p-4 overflow-x-auto flex-1">
              <DataTable
                data={tableData}
                columns={CHECKLIST_COLUMNS}
                rowKey="id"
                emptyMessage={
                  items.length === 0
                    ? `Noch keine Einträge für ${activeYear}. Rechts „Neuer Eintrag“ öffnen.`
                    : 'Keine Treffer für die Filter'
                }
                defaultSort={{ id: 'angelegt_am', dir: 'desc' }}
                showFilterRow={false}
                stickyHeader
                renderRow={(item) =>
                  editingId === item.id ? (
                    <tr key={item.id} className="bg-brand-50/40">
                      <td className="table-td" />
                      <td className="table-td" colSpan={5}>
                        <div className="grid gap-3 sm:grid-cols-2 py-1">
                          <div>
                            <label className="label">Angelegt am</label>
                            <input
                              type="date"
                              className="input"
                              value={editForm.angelegt_am}
                              onChange={(e) =>
                                setEditForm((f) => ({ ...f, angelegt_am: e.target.value }))
                              }
                            />
                          </div>
                          <div>
                            <label className="label">Status</label>
                            <select
                              className="input"
                              value={editForm.status}
                              onChange={(e) =>
                                setEditForm((f) => ({ ...f, status: e.target.value }))
                              }
                            >
                              {STATUS_OPTIONS.map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="sm:col-span-2">
                            <label className="label">Titel</label>
                            <input
                              className="input"
                              value={editForm.title}
                              onChange={(e) =>
                                setEditForm((f) => ({ ...f, title: e.target.value }))
                              }
                            />
                          </div>
                          <div className="flex gap-2 items-end sm:col-span-2">
                            <button
                              type="button"
                              className="btn-primary flex-1"
                              disabled={busy}
                              onClick={() => saveEdit(item.id)}
                            >
                              Speichern
                            </button>
                            <button type="button" className="btn-secondary" onClick={cancelEdit}>
                              Abbrechen
                            </button>
                          </div>
                          <div className="sm:col-span-2">
                            <label className="label">Notiz</label>
                            <textarea
                              className="input min-h-[3rem] resize-y"
                              rows={2}
                              value={editForm.notiz}
                              onChange={(e) =>
                                setEditForm((f) => ({ ...f, notiz: e.target.value }))
                              }
                            />
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    <tr
                      key={item.id}
                      className={`table-row-hover ${item.checked ? 'bg-slate-50/80' : ''}`}
                    >
                      <td className="table-td w-10">
                        <input
                          type="checkbox"
                          checked={item.checked}
                          onChange={() => toggleChecked(item)}
                          className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                          aria-label={`„${item.title}" abhaken`}
                        />
                      </td>
                      <td className="table-td whitespace-nowrap text-sm text-slate-600">
                        {fmtDate(item.angelegt_am)}
                      </td>
                      <td className="table-td">
                        <span
                          className={`font-semibold ${
                            item.checked ? 'line-through text-slate-500' : 'text-slate-900'
                          }`}
                        >
                          {item.title}
                        </span>
                      </td>
                      <td className="table-td text-sm text-slate-600 max-w-xs">
                        <span className="line-clamp-3 whitespace-pre-wrap">
                          {item.notiz || '—'}
                        </span>
                      </td>
                      <td className="table-td whitespace-nowrap">
                        <select
                          className="input py-1 text-sm min-w-[8.5rem]"
                          value={item.status}
                          onChange={(e) => changeStatus(item, e.target.value)}
                          aria-label="Status"
                        >
                          {STATUS_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="table-td whitespace-nowrap">
                        <div className="flex flex-col gap-0.5">
                          <button
                            type="button"
                            className="link-action text-left"
                            onClick={() => startEdit(item)}
                          >
                            Bearbeiten
                          </button>
                          <button
                            type="button"
                            className="link-danger text-left"
                            onClick={() => remove(item.id)}
                          >
                            Löschen
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                }
              />
            </div>
          )}
        </section>

        <section
          id="new-entry-panel"
          className={`card shrink-0 overflow-hidden flex flex-col transition-all duration-300 ease-in-out ${
            panelOpen
              ? 'w-full lg:w-[40%] opacity-100'
              : 'w-0 max-w-0 opacity-0 border-0 p-0 pointer-events-none overflow-hidden'
          }`}
          aria-hidden={!panelOpen}
        >
          <div className="px-5 py-3.5 border-b-2 border-slate-200 bg-slate-50 shrink-0 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-800">
              Neuer Eintrag
              <span className="font-normal text-slate-500"> ({activeYear})</span>
            </h2>
            <button
              type="button"
              className="btn-ghost !px-2 !py-1 text-xs shrink-0"
              onClick={() => setPanelOpen(false)}
              title="Eingabe ausblenden — Tabelle volle Breite"
              aria-label="Eingabe ausblenden"
            >
              Ausblenden ›
            </button>
          </div>
          <form onSubmit={submitNew} className="flex flex-col gap-4 p-5 overflow-y-auto flex-1">
            <div>
              <label className="label" htmlFor="new-angelegt">
                Angelegt am
              </label>
              <input
                id="new-angelegt"
                type="date"
                className="input"
                value={form.angelegt_am}
                onChange={(e) => setForm((f) => ({ ...f, angelegt_am: e.target.value }))}
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="new-title">
                Aufgabe / Titel
              </label>
              <input
                id="new-title"
                className="input"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="z. B. USt-Voranmeldung Q1"
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="new-status">
                Status
              </label>
              <select
                id="new-status"
                className="input"
                value={form.status}
                onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
              >
                {STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="new-notiz">
                Notiz (optional)
              </label>
              <textarea
                id="new-notiz"
                className="input min-h-[6rem] resize-y"
                rows={4}
                value={form.notiz}
                onChange={(e) => setForm((f) => ({ ...f, notiz: e.target.value }))}
                placeholder="Details, Fristen, Links…"
              />
            </div>
            <button type="submit" className="btn-primary w-full" disabled={busy}>
              {busy ? 'Speichern…' : 'Hinzufügen'}
            </button>
          </form>
        </section>
      </div>

    </div>
  );
}
