import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, fmtDate, fmtEur, fmtNum, todayIso } from '../api.js';
import CurrencyBadge from '../components/CurrencyBadge.jsx';
import DataTable from '../components/DataTable.jsx';
import { useFilterYear } from '../FilterYearContext.jsx';
import { yearRange } from '../filterYear.js';

const EXPENSE_COLUMNS = [
  { id: 'datum', label: 'Datum', sortType: 'date', filterable: true, getValue: (r) => r.datum, getFilterText: (r) => fmtDate(r.datum) },
  { id: 'beleg_nr', label: 'Beleg', filterable: true, getValue: (r) => r.beleg_nr || '' },
  { id: 'buchungstext', label: 'Buchungstext', filterable: true, getValue: (r) => r.buchungstext },
  { id: 'currency', label: 'Währ.', filterable: true, getValue: (r) => r.currency },
  { id: 'bank_name', label: 'Bank', filterable: true, getValue: (r) => r.bank_name },
  {
    id: 'account',
    label: 'Konto',
    filterable: true,
    getValue: (r) => r.account_code,
    getFilterText: (r) => `${r.account_code} ${r.account_name}`
  },
  { id: 'tax_label', label: 'Steuer', filterable: true, getValue: (r) => r.tax_label },
  { id: 'betrag_brutto_eur', label: 'Brutto', sortType: 'number', align: 'right', filterable: true, getValue: (r) => r.betrag_brutto_eur },
  { id: 'betrag_netto_eur', label: 'Netto', sortType: 'number', align: 'right', filterable: true, getValue: (r) => r.betrag_netto_eur },
  { id: 'vorsteuer_eur', label: 'Vorsteuer', sortType: 'number', align: 'right', filterable: true, getValue: (r) => r.vorsteuer_eur },
  { id: '_actions', label: '', sortable: false, filterable: false }
];

const EMPTY = {
  datum: todayIso(),
  buchungstext: '',
  bank_id: '',
  account_code: '',
  tax_code: 'VSt19',
  currency: 'EUR',
  betrag_original: '',
  beleg_nr: '',
  notiz: '',
  lieferant: '',
  kreditor_konto: ''
};

export default function Expenses() {
  const [items, setItems] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [banks, setBanks] = useState([]);
  const [taxCodes, setTaxCodes] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const { filterYear, yearOptions, yearOptionsLoading, refreshYearOptions } = useFilterYear();
  const [filter, setFilter] = useState({ from: '', to: '', q: '' });
  const [previewRate, setPreviewRate] = useState(null);
  const [busy, setBusy] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [error, setError] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [deleteYearBusy, setDeleteYearBusy] = useState(false);
  const [yearDeleteMsg, setYearDeleteMsg] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkAction, setBulkAction] = useState('');

  const activeYear = useMemo(() => {
    if (yearOptionsLoading || yearOptions === null) return filterYear;
    if (!yearOptions.length) return filterYear;
    return yearOptions.includes(filterYear) ? filterYear : yearOptions[0];
  }, [filterYear, yearOptions, yearOptionsLoading]);

  useEffect(() => {
    Promise.all([api.accounts(), api.banks(), api.taxCodes()]).then(([a, b, t]) => {
      setAccounts(a);
      setBanks(b);
      setTaxCodes(t);
      if (b[0] && !form.bank_id) setForm((f) => ({ ...f, bank_id: b[0].id }));
    });
  }, []);

  useEffect(() => {
    if (yearOptionsLoading || yearOptions === null) return;
    if (!yearOptions.length) {
      setFilter((f) => ({ ...f, from: '', to: '' }));
      return;
    }
    const y = yearOptions.includes(filterYear) ? filterYear : yearOptions[0];
    setFilter((f) => ({ ...f, ...yearRange(y) }));
  }, [filterYear, yearOptions, yearOptionsLoading]);

  useEffect(() => {
    if (!filter.from && !filter.to && (yearOptionsLoading || yearOptions === null)) return;
    load();
  }, [filter]);

  async function load() {
    try {
      const params = {};
      if (filter.from) params.from = filter.from;
      if (filter.to)   params.to   = filter.to;
      if (filter.q)    params.q    = filter.q;
      setItems(await api.listExpenses(params));
    } catch (e) { setError(e.message); }
  }

  const [rateError, setRateError] = useState(null);

  // Live-Kursvorschau bei USD / TRY (EZB-Referenzkurs am Belegdatum)
  useEffect(() => {
    setPreviewRate(null);
    setRateError(null);
    if (form.currency !== 'EUR' && form.datum && form.betrag_original) {
      api
        .rateFor(form.datum, form.currency, 'EUR')
        .then((r) => setPreviewRate(r.rate))
        .catch((e) => {
          setPreviewRate(null);
          setRateError(e.message);
        });
    }
  }, [form.currency, form.datum, form.betrag_original]);

  const expenseAccounts = useMemo(
    () => accounts.filter((a) => a.type === 'ausgabe'),
    [accounts]
  );
  const vorsteuerCodes = useMemo(
    () => taxCodes.filter((t) => t.kind === 'vorsteuer' || t.kind === 'frei'),
    [taxCodes]
  );

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const body = {
        ...form,
        bank_id: Number(form.bank_id),
        betrag_original: Number(form.betrag_original)
      };
      if (editingId) await api.updateExpense(editingId, body);
      else await api.createExpense(body);
      setForm({ ...EMPTY, bank_id: banks[0]?.id || '' });
      setEditingId(null);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function edit(row) {
    setEditingId(row.id);
    setForm({
      datum: row.datum,
      buchungstext: row.buchungstext,
      bank_id: row.bank_id,
      account_code: row.account_code,
      tax_code: row.tax_code,
      currency: row.currency,
      betrag_original: row.betrag_original,
      beleg_nr: row.beleg_nr || '',
      notiz: row.notiz || '',
      lieferant: row.lieferant || '',
      kreditor_konto: row.kreditor_konto || ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function del(id) {
    if (!confirm('Diesen Beleg löschen?')) return;
    await api.deleteExpense(id);
    setSelectedIds((ids) => ids.filter((x) => x !== id));
    await load();
  }

  async function deleteSelected() {
    if (!selectedIds.length) return;
    if (
      !window.confirm(
        `${selectedIds.length} ausgewählte Beleg/Belege unwiderruflich löschen?`
      )
    ) {
      return;
    }
    setBulkBusy(true);
    setError(null);
    const count = selectedIds.length;
    try {
      const results = await Promise.allSettled(
        selectedIds.map((id) => api.deleteExpense(id))
      );
      const failed = results.filter((r) => r.status === 'rejected').length;
      setSelectedIds([]);
      await refreshYearOptions();
      await load();
      if (failed > 0) {
        setError(`${failed} von ${count} Löschungen sind fehlgeschlagen.`);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBulkBusy(false);
      setBulkAction('');
    }
  }

  function onBulkActionChange(ev) {
    const action = ev.target.value;
    setBulkAction('');
    if (action === 'delete') deleteSelected();
    if (action === 'clear') setSelectedIds([]);
  }

  function exportXlsx() {
    const qs = new URLSearchParams();
    if (filter.from) qs.set('from', filter.from);
    if (filter.to)   qs.set('to', filter.to);
    window.location = `/api/report/expenses.xlsx?${qs}`;
  }

  const deleteYearCount = useMemo(() => {
    if (!filter.from || !filter.to) return items.length;
    return items.filter((row) => String(row.datum || '').startsWith(String(activeYear))).length;
  }, [items, filter.from, filter.to, activeYear]);

  const deleteAllForYear = useCallback(async () => {
    const y = activeYear;
    const countHint =
      deleteYearCount > 0
        ? `In der aktuellen Liste: ${deleteYearCount} Beleg/Belege. `
        : '';
    if (
      !window.confirm(
        `${countHint}Alle Belege mit Belegdatum in ${y} unwiderruflich löschen? (Zahlungen/Rechnungen bleiben unberührt.)`
      )
    ) {
      return;
    }
    if (window.prompt(`Zur Bestätigung die Jahreszahl „${y}" eintippen:`) !== String(y)) {
      return;
    }
    setDeleteYearBusy(true);
    setError(null);
    setYearDeleteMsg(null);
    try {
      const r = await api.deleteExpensesByYear(y);
      setYearDeleteMsg(`${r.deleted} Beleg/Belege für ${y} gelöscht.`);
      setEditingId(null);
      await refreshYearOptions();
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setDeleteYearBusy(false);
    }
  }, [activeYear, deleteYearCount, refreshYearOptions]);

  async function onImportFile(ev) {
    const f = ev.target.files?.[0];
    ev.target.value = '';
    if (!f) return;
    setError(null);
    setImportResult(null);
    setImportBusy(true);
    try {
      const r = await api.importExpensesFile(f);
      setImportResult(r);
      await refreshYearOptions();
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setImportBusy(false);
    }
  }

  return (
    <div>
      <header className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="page-title">Belegerfassung</h1>
          <p className="page-lead">
            Belege in EUR, USD oder TRY — Fremdwährungen werden am Belegdatum per EZB-Kurs in EUR gebucht.
          </p>
        </div>
        <div className="flex flex-col items-stretch lg:items-end gap-2 shrink-0">
          <div className="flex flex-wrap gap-2 justify-end">
            <button type="button" onClick={exportXlsx} className="btn-secondary">Excel-Export</button>
            <a
              href="/api/expenses/import/vorlage.csv"
              className="btn-secondary inline-flex items-center justify-center no-underline"
              download
            >
              CSV-Vorlage
            </a>
            <label className="btn-secondary cursor-pointer mb-0 shrink-0 inline-flex items-center justify-center">
              <input
                type="file"
                accept=".csv,.xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                className="hidden"
                disabled={importBusy}
                onChange={onImportFile}
              />
              {importBusy ? 'Import…' : 'CSV / Excel importieren'}
            </label>
          </div>
          {importResult && (
            <div className="text-xs text-slate-600 max-w-md lg:text-right space-y-1">
              <p>
                <strong>{importResult.imported}</strong> Belege importiert.
                {importResult.errors?.length > 0 && (
                  <> <span className="text-rose-700">{importResult.errors.length} Zeile(n) mit Fehler.</span></>
                )}
              </p>
              {importResult.errors?.length > 0 && (
                <ul className="text-left list-disc list-inside text-rose-700 max-h-32 overflow-y-auto lg:text-right">
                  {importResult.errors.slice(0, 15).map((row, i) => (
                    <li key={i}>Zeile {row.zeile}: {row.message}</li>
                  ))}
                  {importResult.errors.length > 15 && (
                    <li>… und {importResult.errors.length - 15} weitere.</li>
                  )}
                </ul>
              )}
            </div>
          )}
        </div>
      </header>

      <section className="card p-5 mb-6">
        <h2 className="section-title mb-4">
          {editingId ? `Beleg #${editingId} bearbeiten` : 'Neuer Beleg'}
        </h2>

        {error && <div className="alert-error mb-3">{error}</div>}

        <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-6 gap-3">
          <Field label="Datum">
            <input type="date" required value={form.datum}
              onChange={(e) => setForm({ ...form, datum: e.target.value })} className="input" />
          </Field>
          <Field label="Beleg-Nr." className="md:col-span-1">
            <input value={form.beleg_nr} onChange={(e) => setForm({ ...form, beleg_nr: e.target.value })} className="input" />
          </Field>
          <Field label="Buchungstext" className="md:col-span-4">
            <input required value={form.buchungstext}
              onChange={(e) => setForm({ ...form, buchungstext: e.target.value })} className="input" />
          </Field>

          <Field label="Bank / Kasse">
            <select required value={form.bank_id}
              onChange={(e) => setForm({ ...form, bank_id: e.target.value })} className="input">
              <option value="">…</option>
              {banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </Field>
          <Field label="Sachkonto (SKR03)" className="md:col-span-2">
            <select required value={form.account_code}
              onChange={(e) => setForm({ ...form, account_code: e.target.value })} className="input">
              <option value="">Konto wählen…</option>
              {expenseAccounts.map((a) => (
                <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Steuer">
            <select required value={form.tax_code}
              onChange={(e) => setForm({ ...form, tax_code: e.target.value })} className="input">
              {vorsteuerCodes.map((t) => (
                <option key={t.code} value={t.code}>{t.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Währung">
            <select value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value })} className="input">
              <option value="EUR">EUR (Hauptwährung)</option>
              <option value="USD">USD — Dollar-Beleg</option>
              <option value="TRY">TRY — Lira-Beleg</option>
            </select>
          </Field>
          <Field label={form.currency === 'EUR' ? 'Betrag brutto (EUR)' : `Betrag brutto (${form.currency})`}>
            <input type="number" step="0.01" required value={form.betrag_original}
              onChange={(e) => setForm({ ...form, betrag_original: e.target.value })} className="input" />
          </Field>

          <Field label="Lieferant (DATEV)">
            <input value={form.lieferant} placeholder="Name des Lieferanten"
              onChange={(e) => setForm({ ...form, lieferant: e.target.value })} className="input" />
          </Field>
          <Field label="Kreditor-Konto">
            <input value={form.kreditor_konto} placeholder="z. B. 70001"
              onChange={(e) => setForm({ ...form, kreditor_konto: e.target.value })} className="input" />
          </Field>
          <Field label="Notiz" className="md:col-span-4">
            <input value={form.notiz} onChange={(e) => setForm({ ...form, notiz: e.target.value })} className="input" />
          </Field>
          <div className="md:col-span-6 flex items-center gap-3 pt-2">
            <button disabled={busy} className="btn-primary">
              {busy ? 'Speichern…' : (editingId ? 'Änderungen speichern' : 'Beleg buchen')}
            </button>
            {editingId && (
              <button type="button" className="btn-secondary"
                onClick={() => { setEditingId(null); setForm({ ...EMPTY, bank_id: banks[0]?.id || '' }); }}>
                Abbrechen
              </button>
            )}
            {form.currency !== 'EUR' && rateError && (
              <span className="text-xs text-rose-700">{rateError}</span>
            )}
            {previewRate && form.currency !== 'EUR' && (
              <span className="text-xs text-muted">
                EZB-Kurs 1 {form.currency} = <b>{fmtNum(previewRate, 4)} EUR</b> am {fmtDate(form.datum)}
                {form.betrag_original && (
                  <> · Buchung brutto: <b>{fmtEur(Number(form.betrag_original) * previewRate)}</b></>
                )}
              </span>
            )}
          </div>
        </form>
      </section>

      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="section-title mb-0">Belege ({items.length})</h2>
          <div className="flex gap-2 items-end flex-wrap">
            <Field label="Von"><input type="date" value={filter.from} onChange={(e) => setFilter({ ...filter, from: e.target.value })} className="input" /></Field>
            <Field label="Bis"><input type="date" value={filter.to} onChange={(e) => setFilter({ ...filter, to: e.target.value })} className="input" /></Field>
            <Field label="Suche"><input placeholder="Buchungstext…" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} className="input" /></Field>
          </div>
        </div>

        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 mb-4 p-3 rounded-lg border-2 border-brand-200 bg-brand-50/50">
            <span className="text-sm font-semibold text-brand-900">
              {selectedIds.length} ausgewählt
            </span>
            <label className="flex items-center gap-2 text-sm">
              <span className="text-slate-600">Aktion:</span>
              <select
                className="input py-1.5 min-w-[11rem]"
                value={bulkAction}
                disabled={bulkBusy}
                onChange={onBulkActionChange}
                aria-label="Aktion für ausgewählte Belege"
              >
                <option value="">— wählen —</option>
                <option value="delete">Auswahl löschen</option>
                <option value="clear">Auswahl aufheben</option>
              </select>
            </label>
            {bulkBusy && <span className="text-xs text-slate-500">Wird verarbeitet…</span>}
          </div>
        )}

        <DataTable
          data={items}
          columns={EXPENSE_COLUMNS}
          rowKey="id"
          emptyMessage="Keine Belege"
          defaultSort={{ id: 'datum', dir: 'desc' }}
          selectable
          selectedIds={selectedIds}
          onSelectionChange={setSelectedIds}
          summaryRow={(rows) => {
            const sum = (f) => rows.reduce((s, r) => s + Number(r[f] || 0), 0);
            return (
              <tr className="table-summary-row">
                <td className="table-td" colSpan={8}>Summe ({rows.length})</td>
                <td className="table-td text-right tabular-nums">{fmtEur(sum('betrag_brutto_eur'))}</td>
                <td className="table-td text-right tabular-nums">{fmtEur(sum('betrag_netto_eur'))}</td>
                <td className="table-td text-right tabular-nums text-slate-500">{fmtEur(sum('vorsteuer_eur'))}</td>
                <td className="table-td" />
              </tr>
            );
          }}
          renderRow={(row, _index, key, selection) => (
            <tr
              key={key}
              className={`table-row-hover ${selection?.selected ? 'bg-brand-50/60' : ''}`}
            >
              {selection && (
                <td className="table-td w-10">
                  <input
                    type="checkbox"
                    className="rounded border-slate-300"
                    checked={selection.selected}
                    onChange={selection.toggle}
                    aria-label={`Beleg ${row.buchungstext} auswählen`}
                  />
                </td>
              )}
              <td className="table-td whitespace-nowrap">{fmtDate(row.datum)}</td>
              <td className="table-td text-xs text-slate-500">{row.beleg_nr || '—'}</td>
              <td className="table-td">
                <div>{row.buchungstext}</div>
                {row.currency !== 'EUR' && (
                  <div className="text-xs text-subtle mt-0.5">
                    Beleg: {fmtNum(row.betrag_original)} {row.currency} · Kurs 1 {row.currency} ={' '}
                    {fmtNum(row.exchange_rate, 4)} EUR
                  </div>
                )}
              </td>
              <td className="table-td">
                {row.currency === 'EUR' ? (
                  <span className="text-xs text-subtle">EUR</span>
                ) : (
                  <CurrencyBadge currency={row.currency} />
                )}
              </td>
              <td className="table-td">{row.bank_name}</td>
              <td className="table-td font-mono text-xs">{row.account_code} · {row.account_name}</td>
              <td className="table-td text-xs">{row.tax_label}</td>
              <td className="table-td text-right tabular-nums font-medium" title={row.currency !== 'EUR' ? `Gebucht in EUR (Beleg ${row.currency})` : undefined}>
                {fmtEur(row.betrag_brutto_eur)}
              </td>
              <td className="table-td text-right tabular-nums">{fmtEur(row.betrag_netto_eur)}</td>
              <td className="table-td text-right tabular-nums text-slate-500">{fmtEur(row.vorsteuer_eur)}</td>
              <td className="table-td text-right whitespace-nowrap">
                <button onClick={() => edit(row)} className="link-action mr-3">Bearbeiten</button>
                <button onClick={() => del(row.id)} className="link-danger">Löschen</button>
              </td>
            </tr>
          )}
        />
      </section>

      <section className="card p-5 mt-6 border-2 border-rose-200 bg-rose-50/40">
        <h2 className="text-sm font-bold text-rose-900 mb-1">Jahres-Belege löschen</h2>
        <p className="text-sm text-rose-800/90 mb-4">
          Entfernt alle Einträge in der Belegerfassung mit Belegdatum im Kalenderjahr{' '}
          <strong>{activeYear}</strong> (z. B. nach doppeltem Girostar-Import). Rechnungen und
          Zahlungseingänge werden nicht gelöscht.
        </p>
        {yearDeleteMsg && (
          <p className="text-sm text-emerald-800 mb-3 font-medium">{yearDeleteMsg}</p>
        )}
        <button
          type="button"
          className="btn-danger"
          disabled={deleteYearBusy || yearOptionsLoading}
          onClick={deleteAllForYear}
        >
          {deleteYearBusy ? 'Löscht…' : `Alle Belege ${activeYear} löschen`}
        </button>
      </section>
    </div>
  );
}

function Field({ label, children, className = '' }) {
  return (
    <div className={className}>
      <label className="label">{label}</label>
      {children}
    </div>
  );
}
