import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDate } from '../api.js';
import { useFilterYear } from '../FilterYearContext.jsx';

const STATUS_LABELS = {
  offen: 'Offen',
  in_arbeit: 'In Arbeit',
  erledigt: 'Erledigt'
};

function statusBadgeClass(status) {
  if (status === 'erledigt') return 'bg-emerald-100 text-emerald-800 ring-emerald-200';
  if (status === 'in_arbeit') return 'bg-amber-100 text-amber-900 ring-amber-200';
  return 'bg-slate-100 text-slate-700 ring-slate-200';
}

const PREVIEW_LIMIT = 6;

export default function ChecklistNotesWidget() {
  const { filterYear, yearOptions, yearOptionsLoading } = useFilterYear();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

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

  const openItems = useMemo(() => items.filter((i) => !i.checked), [items]);
  const preview = useMemo(() => openItems.slice(0, PREVIEW_LIMIT), [openItems]);
  const doneCount = items.filter((i) => i.checked).length;

  async function toggleChecked(item) {
    const next = !item.checked;
    const patch = { checked: next };
    if (next && item.status === 'offen') patch.status = 'erledigt';
    if (!next && item.status === 'erledigt') patch.status = 'offen';
    try {
      const updated = await api.patchChecklistNote(item.id, patch);
      setItems((prev) => prev.map((row) => (row.id === item.id ? updated : row)));
    } catch (e) {
      setError(e.message);
      await load();
    }
  }

  return (
    <section className="card p-5 mb-6">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="section-title mb-0">Notizen/Todo&apos;s</h2>
          <p className="text-xs text-slate-600 mt-1">
            Offene Aufgaben für {activeYear}
            {!loading && items.length > 0 && (
              <>
                {' '}
                · {openItems.length} offen
                {doneCount > 0 && ` · ${doneCount} erledigt`}
              </>
            )}
          </p>
        </div>
        <Link to="/notizen" className="btn-secondary text-xs no-underline shrink-0">
          Alle anzeigen
        </Link>
      </div>

      {error && (
        <p className="text-sm text-rose-700 mb-3">{error}</p>
      )}

      {loading ? (
        <p className="text-sm text-subtle">Lädt…</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-subtle">
          Noch keine Einträge für {activeYear}.{' '}
          <Link to="/notizen" className="text-brand-700 font-semibold hover:underline">
            Ersten Todo anlegen
          </Link>
        </p>
      ) : openItems.length === 0 ? (
        <p className="text-sm text-subtle">
          Alle Aufgaben erledigt.{' '}
          <Link to="/notizen" className="text-brand-700 font-semibold hover:underline">
            Notizen/Todo&apos;s öffnen
          </Link>
        </p>
      ) : (
        <>
          <ul className="space-y-2">
            {preview.map((item) => (
              <li
                key={item.id}
                className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5"
              >
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={() => toggleChecked(item)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                  aria-label={`„${item.title}" abhaken`}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 truncate">{item.title}</span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ring-1 shrink-0 ${statusBadgeClass(item.status)}`}
                    >
                      {STATUS_LABELS[item.status] ?? item.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Angelegt: {fmtDate(item.angelegt_am) || '—'}
                  </p>
                  {item.notiz && (
                    <p className="text-xs text-slate-600 mt-0.5 line-clamp-2 whitespace-pre-wrap">
                      {item.notiz}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {openItems.length > PREVIEW_LIMIT && (
            <p className="text-xs text-slate-500 mt-3">
              +{openItems.length - PREVIEW_LIMIT} weitere offene{' '}
              <Link to="/notizen" className="text-brand-700 font-semibold hover:underline">
                in Notizen/Todo&apos;s
              </Link>
            </p>
          )}
        </>
      )}
    </section>
  );
}
