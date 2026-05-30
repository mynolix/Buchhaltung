import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDate, fmtEur } from '../api.js';
import DataTable from '../components/DataTable.jsx';
import DirectIncomeForm from '../components/DirectIncomeForm.jsx';

const DIRECT_INCOME_COLUMNS = [
  { id: 'datum', label: 'Zufluss', sortType: 'date', filterable: true, getValue: (r) => r.datum, getFilterText: (r) => fmtDate(r.datum) },
  { id: 'bezeichnung', label: 'Bezeichnung', filterable: true, getValue: (r) => r.bezeichnung },
  { id: 'referenz', label: 'Referenz', filterable: true, getValue: (r) => r.referenz || '' },
  { id: 'account_code', label: 'Konto', filterable: true, getValue: (r) => r.account_code },
  { id: 'betrag_brutto_eur', label: 'Brutto', sortType: 'number', align: 'right', filterable: true, getValue: (r) => r.betrag_brutto_eur },
  { id: '_actions', label: '', sortable: false, filterable: false }
];
import { useFilterYear } from '../FilterYearContext.jsx';
import { yearRange } from '../filterYear.js';

export default function DirectIncomes() {
  const { filterYear, yearOptions, yearOptionsLoading, refreshYearOptions } = useFilterYear();
  const [items, setItems] = useState([]);
  const [banks, setBanks] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [taxCodes, setTaxCodes] = useState([]);
  const [q, setQ] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const hasLoadedOnce = useRef(false);
  const yearsReady = !yearOptionsLoading && yearOptions !== null;

  const incomeAccounts = useMemo(
    () => accounts.filter((a) => a.type === 'einnahme'),
    [accounts]
  );

  const loadData = useCallback(async () => {
    if (!yearsReady) return;

    const showSpinner = !hasLoadedOnce.current;
    if (showSpinner) setLoading(true);
    setError(null);

    try {
      if (!yearOptions?.length) {
        setItems([]);
        const [b, a, t] = await Promise.all([api.banks(), api.accounts(), api.taxCodes()]);
        setBanks(b);
        setAccounts(a);
        setTaxCodes(t);
        return;
      }

      const year = yearOptions.includes(filterYear) ? filterYear : yearOptions[0];
      const { from, to } = yearRange(year);
      const params = { from, to };
      if (q) params.q = q;

      const [direct, b, a, t] = await Promise.all([
        api.listDirectIncomes(params),
        api.banks(),
        api.accounts(),
        api.taxCodes()
      ]);
      setItems(direct);
      setBanks(b);
      setAccounts(a);
      setTaxCodes(t);
      hasLoadedOnce.current = true;
    } catch (e) {
      setError(e.message);
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [yearsReady, yearOptions, filterYear, q]);

  async function reloadAfterMutation() {
    await refreshYearOptions();
    await loadData();
  }

  useEffect(() => {
    if (!yearsReady) return;
    const delay = q ? 300 : 0;
    const t = setTimeout(loadData, delay);
    return () => clearTimeout(t);
  }, [yearsReady, q, filterYear, loadData]);

  const totalDirect = items.reduce((s, i) => s + Number(i.betrag_brutto_eur || 0), 0);

  async function delDirect(id) {
    if (!confirm('Diesen Zahlungseingang löschen?')) return;
    await api.deleteDirectIncome(id);
    await reloadAfterMutation();
  }

  return (
    <div>
      <header className="mb-6">
        <h1 className="page-title">Umsätze ohne Rechnung</h1>
        <p className="page-lead">
          Gutschriften, Erstattungen und andere Zuflüsse <strong>ohne Rechnung</strong> im System — für die EÜR zählt das <strong>Zahlungsdatum</strong>.
        </p>
        <Link to="/rechnungen" className="text-sm font-semibold text-brand-700 hover:text-brand-900 hover:underline mt-1 inline-block">
          ← Zu den Rechnungen
        </Link>
        {' · '}
        <Link to="/zahlungen" className="text-sm font-semibold text-brand-700 hover:text-brand-900 hover:underline mt-1 inline-block">
          Zahlungseingänge zu Rechnungen
        </Link>
      </header>

      {error && <div className="alert-error">{error}</div>}

      <section className="card p-5 mb-6">
        <h2 className="section-title">Neuer Zufluss erfassen</h2>
        <p className="text-xs text-slate-600 mb-4">
          Für Beträge, zu denen Sie keine Rechnung im System führen. Der Betrag fließt direkt in die EÜR (Zuflussprinzip).
        </p>
        <DirectIncomeForm
          banks={banks}
          incomeAccounts={incomeAccounts}
          taxCodes={taxCodes}
          onDone={reloadAfterMutation}
        />
      </section>

      <section className="card p-5">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-4">
          <div>
            <div className="stat-label">Erfasste Zuflüsse (Summe brutto)</div>
            <div className="stat-value text-emerald-700">{fmtEur(totalDirect)}</div>
          </div>
          <div className="min-w-[12rem]">
            <label className="label">Suche</label>
            <input
              className="input"
              placeholder="Bezeichnung / Referenz"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>

        {loading && <p className="text-sm text-muted">Laden…</p>}
        {!loading && items.length === 0 && (
          <p className="text-sm text-subtle">Noch keine Umsätze ohne Rechnung erfasst.</p>
        )}

        {!loading && (
          <DataTable
            data={items}
            columns={DIRECT_INCOME_COLUMNS}
            className="w-full text-sm"
            rowKey="id"
            emptyMessage="Noch keine Umsätze ohne Rechnung erfasst"
            defaultSort={{ id: 'datum', dir: 'desc' }}
            summaryRow={(rows) => {
              const total = rows.reduce((s, r) => s + Number(r.betrag_brutto_eur || 0), 0);
              return (
                <tr className="table-summary-row">
                  <td className="table-td" colSpan={4}>Summe ({rows.length})</td>
                  <td className="table-td text-right tabular-nums text-emerald-700">{fmtEur(total)}</td>
                  <td className="table-td" />
                </tr>
              );
            }}
            renderRow={(row) => (
              <tr key={row.id} className="table-row-hover">
                <td className="table-td whitespace-nowrap">{fmtDate(row.datum)}</td>
                <td className="table-td">{row.bezeichnung}</td>
                <td className="table-td text-xs text-slate-500">{row.referenz || '—'}</td>
                <td className="table-td text-xs font-mono">{row.account_code}</td>
                <td className="table-td text-right tabular-nums font-medium">{fmtEur(row.betrag_brutto_eur)}</td>
                <td className="table-td text-right">
                  <button type="button" onClick={() => delDirect(row.id)} className="link-danger">
                    Löschen
                  </button>
                </td>
              </tr>
            )}
          />
        )}
      </section>
    </div>
  );
}
