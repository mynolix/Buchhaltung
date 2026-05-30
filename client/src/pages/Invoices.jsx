import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, fmtDate, fmtEur, fmtNum, todayIso } from '../api.js';
import DataTable from '../components/DataTable.jsx';
import QuickPayForm from '../components/QuickPayForm.jsx';
import { getLastBankId, setLastBankId } from '../lastBankSelection.js';

const INVOICE_COLUMNS = [
  { id: '_expand', label: '', sortable: false, filterable: false, headerClassName: 'w-14', ariaLabel: 'Aufklappen' },
  { id: 'rechnungsdatum', label: 'Datum', sortType: 'date', filterable: true, getValue: (r) => r.rechnungsdatum, getFilterText: (r) => fmtDate(r.rechnungsdatum) },
  { id: 'rechnungsnummer', label: 'Nr.', filterable: true, getValue: (r) => r.rechnungsnummer },
  { id: 'kunde', label: 'Kunde', filterable: true, getValue: (r) => r.kunde },
  {
    id: 'account',
    label: 'Konto / Steuer',
    filterable: true,
    getValue: (r) => r.account_code,
    getFilterText: (r) => `${r.account_code} ${r.account_name} ${r.tax_label}`
  },
  { id: 'betrag_brutto_eur', label: 'Brutto EUR', sortType: 'number', align: 'right', filterable: true, getValue: (r) => r.betrag_brutto_eur },
  { id: 'gezahlt_eur', label: 'Gezahlt', sortType: 'number', align: 'right', filterable: true, getValue: (r) => r.gezahlt_eur },
  { id: 'offen_eur', label: 'Offen', sortType: 'number', align: 'right', filterable: true, getValue: (r) => r.offen_eur },
  { id: '_actions', label: '', sortable: false, filterable: false }
];
import { useFilterYear } from '../FilterYearContext.jsx';
import { yearRange } from '../filterYear.js';

const EMPTY = {
  rechnungsnummer: '',
  kunde: '',
  rechnungsdatum: todayIso(),
  leistungsdatum: '',
  account_code: '',
  tax_code: 'USt19',
  currency: 'EUR',
  betrag_original: '',
  notiz: ''
};

export default function Invoices() {
  const [searchParams] = useSearchParams();
  const [items, setItems] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [banks, setBanks] = useState([]);
  const [taxCodes, setTaxCodes] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const { filterYear, yearOptions, yearOptionsLoading, refreshYearOptions } = useFilterYear();
  const [filter, setFilter] = useState({ from: '', to: '', q: '' });
  const [busy, setBusy] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [error, setError] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [expandedId, setExpandedId] = useState(null);
  const [quickPayId, setQuickPayId] = useState(null);

  useEffect(() => {
    Promise.all([api.accounts(), api.banks(), api.taxCodes()]).then(([a, b, t]) => {
      setAccounts(a);
      setBanks(b);
      setTaxCodes(t);
    });
  }, []);

  useEffect(() => {
    const kunde = searchParams.get('kunde');
    if (kunde) setFilter((f) => ({ ...f, q: kunde }));
  }, [searchParams]);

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
      setItems(await api.listInvoices(params));
    } catch (e) { setError(e.message); }
  }

  const incomeAccounts = useMemo(
    () => accounts.filter((a) => a.type === 'einnahme'),
    [accounts]
  );
  const erloesCodes = useMemo(
    () => taxCodes.filter((t) => t.kind === 'ust' || t.kind === 'frei'),
    [taxCodes]
  );

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const body = { ...form, betrag_original: Number(form.betrag_original) };
      if (!body.leistungsdatum) delete body.leistungsdatum;
      if (editingId) await api.updateInvoice(editingId, body);
      else await api.createInvoice(body);
      setForm(EMPTY);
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
      rechnungsnummer: row.rechnungsnummer,
      kunde: row.kunde,
      rechnungsdatum: row.rechnungsdatum,
      leistungsdatum: row.leistungsdatum || '',
      account_code: row.account_code,
      tax_code: row.tax_code,
      currency: row.currency,
      betrag_original: row.betrag_original,
      notiz: row.notiz || ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function del(id) {
    if (!confirm('Diese Rechnung samt aller Zahlungen löschen?')) return;
    await api.deleteInvoice(id);
    await load();
  }

  function exportXlsx() {
    const qs = new URLSearchParams();
    if (filter.from) qs.set('from', filter.from);
    if (filter.to)   qs.set('to', filter.to);
    window.location = `/api/report/invoices.xlsx?${qs}`;
  }

  async function onImportFile(ev) {
    const f = ev.target.files?.[0];
    ev.target.value = '';
    if (!f) return;
    setError(null);
    setImportResult(null);
    setImportBusy(true);
    try {
      const r = await api.importInvoicesFile(f);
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
          <h1 className="page-title">Rechnungen</h1>
          <p className="page-lead">Rechnungen mit Teilzahlungen — relevant für EÜR sind die Zahlungseingänge</p>
          <span className="text-sm mt-1 inline-block">
            <Link to="/zahlungen" className="font-semibold text-brand-700 hover:text-brand-900 hover:underline">
              Zahlungseingänge
            </Link>
            {' · '}
            <Link
              to="/rechnungen/umsaetze-ohne-rechnung"
              className="font-semibold text-brand-700 hover:text-brand-900 hover:underline"
            >
              Umsätze ohne Rechnung
            </Link>
          </span>
        </div>
        <div className="flex flex-col items-stretch lg:items-end gap-2 shrink-0">
          <div className="flex flex-wrap gap-2 justify-end">
            <button type="button" onClick={exportXlsx} className="btn-secondary">Excel-Export</button>
            <a
              href="/api/invoices/import/vorlage.csv"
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
                <strong>{importResult.imported}</strong> Rechnung(en) importiert.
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
          {editingId ? `Rechnung #${editingId} bearbeiten` : 'Neue Rechnung'}
        </h2>
        {error && <div className="alert-error mb-3">{error}</div>}

        <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-6 gap-3">
          <Field label="Rechnung-Nr.">
            <input required value={form.rechnungsnummer}
              onChange={(e) => setForm({ ...form, rechnungsnummer: e.target.value })} className="input" />
          </Field>
          <Field label="Kunde" className="md:col-span-3">
            <input required value={form.kunde}
              onChange={(e) => setForm({ ...form, kunde: e.target.value })} className="input" />
          </Field>
          <Field label="Rechnungsdatum">
            <input type="date" required value={form.rechnungsdatum}
              onChange={(e) => setForm({ ...form, rechnungsdatum: e.target.value })} className="input" />
          </Field>
          <Field label="Leistungsdatum">
            <input type="date" value={form.leistungsdatum}
              onChange={(e) => setForm({ ...form, leistungsdatum: e.target.value })} className="input" />
          </Field>

          <Field label="Sachkonto" className="md:col-span-2">
            <select required value={form.account_code}
              onChange={(e) => setForm({ ...form, account_code: e.target.value })} className="input">
              <option value="">Konto wählen…</option>
              {incomeAccounts.map((a) => (
                <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Steuer">
            <select required value={form.tax_code}
              onChange={(e) => setForm({ ...form, tax_code: e.target.value })} className="input">
              {erloesCodes.map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}
            </select>
          </Field>
          <Field label="Währung">
            <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} className="input">
              <option value="EUR">EUR</option>
              <option value="USD">USD</option>
            </select>
          </Field>
          <Field label="Betrag (brutto)">
            <input type="number" step="0.01" required value={form.betrag_original}
              onChange={(e) => setForm({ ...form, betrag_original: e.target.value })} className="input" />
          </Field>
          <Field label="Notiz">
            <input value={form.notiz} onChange={(e) => setForm({ ...form, notiz: e.target.value })} className="input" />
          </Field>

          <div className="md:col-span-6 pt-2 flex gap-3">
            <button disabled={busy} className="btn-primary">
              {busy ? 'Speichern…' : (editingId ? 'Änderungen speichern' : 'Rechnung anlegen')}
            </button>
            {editingId && (
              <button type="button" className="btn-secondary"
                onClick={() => { setEditingId(null); setForm(EMPTY); }}>
                Abbrechen
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="section-title">Rechnungen ({items.length})</h2>
          <div className="flex gap-2 items-end flex-wrap">
            <Field label="Von"><input type="date" value={filter.from} onChange={(e) => setFilter({ ...filter, from: e.target.value })} className="input" /></Field>
            <Field label="Bis"><input type="date" value={filter.to} onChange={(e) => setFilter({ ...filter, to: e.target.value })} className="input" /></Field>
            <Field label="Suche"><input placeholder="Kunde / Nr…" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} className="input" /></Field>
          </div>
        </div>

        <DataTable
          data={items}
          columns={INVOICE_COLUMNS}
          rowKey="id"
          emptyMessage="Keine Rechnungen"
          defaultSort={{ id: 'rechnungsdatum', dir: 'desc' }}
          summaryRow={(rows) => {
            const sum = (f) => rows.reduce((s, r) => s + Number(r[f] || 0), 0);
            return (
              <tr className="table-summary-row">
                <td className="table-td" colSpan={5}>Summe ({rows.length})</td>
                <td className="table-td text-right tabular-nums">{fmtEur(sum('betrag_brutto_eur'))}</td>
                <td className="table-td text-right tabular-nums text-emerald-700">{fmtEur(sum('gezahlt_eur'))}</td>
                <td className="table-td text-right tabular-nums text-amber-700">{fmtEur(sum('offen_eur'))}</td>
                <td className="table-td" />
              </tr>
            );
          }}
          renderRow={(row) => (
            <RowWithPayments
              key={row.id}
              row={row}
              expanded={expandedId === row.id}
              onToggle={() => {
                setQuickPayId(null);
                setExpandedId(expandedId === row.id ? null : row.id);
              }}
              quickPay={quickPayId === row.id}
              onQuickPay={() => {
                setExpandedId(null);
                setQuickPayId(quickPayId === row.id ? null : row.id);
              }}
              banks={banks}
              onChanged={() => {
                setQuickPayId(null);
                load();
              }}
              onEdit={() => edit(row)}
              onDelete={() => del(row.id)}
            />
          )}
        />
      </section>
    </div>
  );
}

function RowWithPayments({ row, expanded, onToggle, quickPay, onQuickPay, banks, onChanged, onEdit, onDelete }) {
  const [invoice, setInvoice] = useState(null);
  const [pf, setPf] = useState({
    datum: todayIso(), bank_id: '', currency: row.currency, betrag_original: '', notiz: ''
  });
  const [error, setError] = useState(null);

  useEffect(() => {
    if (expanded) api.getInvoice(row.id).then(setInvoice).catch(() => {});
  }, [expanded, row.id]);

  useEffect(() => {
    if (expanded) {
      const lastBank = getLastBankId(banks);
      setPf((p) => ({
        ...p,
        bank_id: p.bank_id || lastBank,
        currency: row.currency
      }));
    }
  }, [expanded, banks, row.currency]);

  async function addPayment(e) {
    e.preventDefault();
    setError(null);
    try {
      await api.addPayment(row.id, {
        ...pf,
        bank_id: Number(pf.bank_id),
        betrag_original: Number(pf.betrag_original)
      });
      setLastBankId(pf.bank_id);
      const fresh = await api.getInvoice(row.id);
      setInvoice(fresh);
      setPf({
        datum: todayIso(),
        bank_id: getLastBankId(banks),
        currency: row.currency,
        betrag_original: '',
        notiz: ''
      });
      onChanged?.();
    } catch (e) { setError(e.message); }
  }

  async function delPayment(pid) {
    if (!confirm('Zahlung löschen?')) return;
    await api.deletePayment(row.id, pid);
    const fresh = await api.getInvoice(row.id);
    setInvoice(fresh);
    onChanged?.();
  }

  const offen = row.offen_eur;
  const status = offen <= 0.005 ? 'bezahlt' : (row.gezahlt_eur > 0.005 ? 'teilweise' : 'offen');

  return (
    <>
      <tr className="table-row-hover">
        <td className="table-td w-14">
          <button
            type="button"
            onClick={onToggle}
            className="btn-icon"
            aria-expanded={expanded}
            aria-label={expanded ? 'Zahlungen ausblenden' : 'Zahlungen anzeigen'}
            title={expanded ? 'Zahlungen ausblenden' : 'Zahlungen anzeigen'}
          >
            <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
          </button>
        </td>
        <td className="table-td whitespace-nowrap">{fmtDate(row.rechnungsdatum)}</td>
        <td className="table-td font-mono text-xs">{row.rechnungsnummer}</td>
        <td className="table-td">
          {row.kunde}
          {row.currency !== 'EUR' && (
            <div className="text-xs text-slate-400">{fmtNum(row.betrag_original)} {row.currency} · Kurs {fmtNum(row.exchange_rate, 4)}</div>
          )}
        </td>
        <td className="table-td text-xs">
          <div className="font-mono">{row.account_code} · {row.account_name}</div>
          <div className="text-slate-400">{row.tax_label}</div>
        </td>
        <td className="table-td text-right tabular-nums">{fmtEur(row.betrag_brutto_eur)}</td>
        <td className="table-td text-right tabular-nums text-emerald-700">{fmtEur(row.gezahlt_eur)}</td>
        <td className="table-td text-right tabular-nums">
          <span className={offen <= 0.005 ? 'text-slate-400' : 'text-amber-700 font-medium'}>{fmtEur(offen)}</span>
          <div className="text-[10px] text-slate-400">{status}</div>
        </td>
        <td className="table-td text-right whitespace-nowrap">
          {offen > 0.005 && (
            <button onClick={onQuickPay} className="text-emerald-700 hover:underline text-xs mr-3 font-medium">
              Zahlen
            </button>
          )}
          <button onClick={onEdit} className="link-action mr-3">Bearbeiten</button>
          <button onClick={onDelete} className="link-danger">Löschen</button>
        </td>
      </tr>

      {quickPay && offen > 0.005 && (
        <tr>
          <td colSpan={9} className="px-3 py-3 bg-emerald-50/50 border-b border-emerald-100">
            <QuickPayForm
              invoice={row}
              banks={banks}
              compact
              onDone={onChanged}
              onCancel={onQuickPay}
            />
          </td>
        </tr>
      )}

      {expanded && invoice && (
        <tr>
          <td colSpan={9} className="px-3 py-4 bg-slate-50">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div>
                <h4 className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">Zahlungen</h4>
                {invoice.payments.length === 0 && (
                  <div className="text-sm text-slate-400 mb-3">Noch keine Zahlung erfasst.</div>
                )}
                <div className="space-y-1">
                  {invoice.payments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between bg-white border border-slate-200 rounded px-3 py-2 text-sm">
                      <div>
                        <div className="font-medium">{fmtEur(p.betrag_eur)}
                          {p.currency !== 'EUR' && <span className="text-xs text-slate-400 ml-2">({fmtNum(p.betrag_original)} {p.currency} · Kurs {fmtNum(p.exchange_rate, 4)})</span>}
                        </div>
                        <div className="text-xs text-slate-500">{fmtDate(p.datum)} · {p.bank_name} {p.notiz ? `· ${p.notiz}` : ''}</div>
                      </div>
                      <button onClick={() => delPayment(p.id)} className="link-danger">Löschen</button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">Zahlung erfassen</h4>
                {error && <div className="mb-2 text-xs text-rose-700">{error}</div>}
                <form onSubmit={addPayment} className="grid grid-cols-2 gap-2 bg-white border border-slate-200 rounded p-3">
                  <Field label="Datum">
                    <input type="date" required value={pf.datum}
                      onChange={(e) => setPf({ ...pf, datum: e.target.value })} className="input" />
                  </Field>
                  <Field label="Bank / Kasse">
                    <select
                      required
                      value={pf.bank_id}
                      onChange={(e) => {
                        const id = e.target.value;
                        setPf({ ...pf, bank_id: id });
                        setLastBankId(id);
                      }}
                      className="input"
                    >
                      {banks.length === 0 && <option value="">Keine Bank hinterlegt</option>}
                      {banks.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Währung">
                    <select value={pf.currency} onChange={(e) => setPf({ ...pf, currency: e.target.value })} className="input">
                      <option value="EUR">EUR</option>
                      <option value="USD">USD</option>
                    </select>
                  </Field>
                  <Field label="Betrag">
                    <input type="number" step="0.01" required value={pf.betrag_original}
                      onChange={(e) => setPf({ ...pf, betrag_original: e.target.value })} className="input" />
                  </Field>
                  <Field label="Notiz" className="col-span-2">
                    <input value={pf.notiz} onChange={(e) => setPf({ ...pf, notiz: e.target.value })} className="input" />
                  </Field>
                  <div className="col-span-2">
                    <button className="btn-primary w-full">Zahlung buchen</button>
                  </div>
                </form>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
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
