import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDate, fmtEur } from '../api.js';
import DataTable from '../components/DataTable.jsx';

const CUSTOMER_COLUMNS = [
  { id: '_expand', label: '', sortable: false, filterable: false, headerClassName: 'w-8' },
  { id: 'kunde', label: 'Kunde', filterable: true, getValue: (r) => r.kunde },
  { id: 'invoice_count', label: 'Rechnungen', sortType: 'number', align: 'right', filterable: true, getValue: (r) => r.invoice_count },
  { id: 'rechnungen_brutto_eur', label: 'Brutto gesamt', sortType: 'number', align: 'right', filterable: true, getValue: (r) => r.rechnungen_brutto_eur },
  { id: 'gezahlt_eur', label: 'Gezahlt', sortType: 'number', align: 'right', filterable: true, getValue: (r) => r.gezahlt_eur },
  { id: 'saldo_offen_eur', label: 'Saldo offen', sortType: 'number', align: 'right', filterable: true, getValue: (r) => r.saldo_offen_eur },
  { id: 'letzte_rechnung', label: 'Letzte Rechnung', sortType: 'date', filterable: true, getValue: (r) => r.letzte_rechnung, getFilterText: (r) => fmtDate(r.letzte_rechnung) },
  { id: '_actions', label: '', sortable: false, filterable: false }
];

export default function Customers() {
  const [data, setData] = useState(null);
  const [q, setQ] = useState('');
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [expandedKunde, setExpandedKunde] = useState(null);
  const [detail, setDetail] = useState([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [master, setMaster] = useState([]);
  const [debitorEdits, setDebitorEdits] = useState({});
  const [masterMsg, setMasterMsg] = useState(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const params = {};
      if (q.trim()) params.q = q.trim();
      if (onlyOpen) params.only_open = '1';
      const result = await api.customerSummary(params);
      setData(result);
      if (expandedKunde && !result.items.some((r) => r.kunde === expandedKunde)) {
        setExpandedKunde(null);
        setDetail([]);
      }
    } catch (e) {
      setError(e.message);
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  async function loadMaster() {
    try {
      const rows = await api.customerMaster();
      setMaster(rows);
      const edits = {};
      for (const r of rows) edits[r.kunde] = r.datev_debitor_konto || '';
      setDebitorEdits(edits);
    } catch (e) {
      setMasterMsg(e.message);
    }
  }

  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [q, onlyOpen]);

  useEffect(() => {
    loadMaster();
  }, []);

  async function saveDebitor(kunde) {
    setMasterMsg(null);
    try {
      await api.saveCustomerMaster({
        kunde,
        datev_debitor_konto: debitorEdits[kunde] || ''
      });
      setMasterMsg(`Debitorenkonto für „${kunde}" gespeichert.`);
      await loadMaster();
    } catch (e) {
      setMasterMsg(e.message);
    }
  }

  async function toggleDetail(kunde) {
    if (expandedKunde === kunde) {
      setExpandedKunde(null);
      setDetail([]);
      return;
    }
    setExpandedKunde(kunde);
    setDetailLoading(true);
    setError(null);
    try {
      setDetail(await api.customerInvoices(kunde));
    } catch (e) {
      setError(e.message);
      setDetail([]);
    } finally {
      setDetailLoading(false);
    }
  }

  const summen = data?.summen;

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">Kunden</h1>
          <p className="page-lead">
            Debitorensaldo pro Kunde — Summe aller Rechnungen, Zahlungseingänge und offener Forderungen.
          </p>
        </div>
        <Link to="/rechnungen" className="btn-secondary no-underline">
          Zu den Rechnungen
        </Link>
      </header>

      {error && <div className="alert-error">{error}</div>}

      {summen && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          <Stat label="Kunden" value={String(summen.kunden)} />
          <Stat label="Rechnungen (brutto)" value={fmtEur(summen.rechnungen_brutto_eur)} />
          <Stat label="Gezahlt" value={fmtEur(summen.gezahlt_eur)} />
          <Stat
            label="Saldo offen (gesamt)"
            value={fmtEur(summen.saldo_offen_eur)}
            highlight={summen.saldo_offen_eur > 0}
          />
        </div>
      )}

      <section className="card p-5 mb-6">
        <div className="flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[12rem]">
            <label className="label">Kunde suchen</label>
            <input
              className="input"
              placeholder="Name…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700 pb-2 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyOpen}
              onChange={(e) => setOnlyOpen(e.target.checked)}
              className="rounded border-slate-300"
            />
            Nur mit offenem Saldo
          </label>
          <button type="button" onClick={load} className="btn-primary" disabled={loading}>
            {loading ? 'Lädt…' : 'Aktualisieren'}
          </button>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="section-title">Saldo je Kunde</h2>
        {loading && !data?.items?.length && (
          <p className="text-sm text-muted py-8 text-center">Laden…</p>
        )}
        {(!loading || data?.items?.length > 0) && (
          <DataTable
            data={data?.items ?? []}
            columns={CUSTOMER_COLUMNS}
            rowKey={(row) => row.kunde}
            emptyMessage="Keine Kunden gefunden"
            defaultSort={{ id: 'kunde', dir: 'asc' }}
            footer={
              summen && data?.items?.length > 0 ? (
                <tfoot>
                  <tr className="border-t-2 border-slate-800 bg-slate-50 font-bold">
                    <td className="px-3 py-2" colSpan={2}>
                      Summe ({summen.kunden} Kunden)
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{summen.invoice_count}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {fmtEur(summen.rechnungen_brutto_eur)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{fmtEur(summen.gezahlt_eur)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-amber-800">
                      {fmtEur(summen.saldo_offen_eur)}
                    </td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              ) : null
            }
            renderRow={(row) => {
              const open = row.saldo_offen_eur > 0.005;
              const expanded = expandedKunde === row.kunde;
              return (
                <CustomerRows
                  key={row.kunde}
                  row={row}
                  open={open}
                  expanded={expanded}
                  detailLoading={detailLoading && expanded}
                  detail={expanded ? detail : []}
                  onToggle={() => toggleDetail(row.kunde)}
                />
              );
            }}
          />
        )}
      </section>

      <section className="card p-5 mt-6">
        <h2 className="section-title">DATEV Debitorenkonten</h2>
        <p className="text-xs text-subtle mb-3">
          Personenkonto für Zahlungseingänge (Belegfeld 2 im DATEV-Export). Kunden werden aus Rechnungen übernommen.
        </p>
        {masterMsg && <p className="text-sm text-slate-600 mb-3">{masterMsg}</p>}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="table-th">Kunde</th>
                <th className="table-th">Debitorenkonto</th>
                <th className="table-th w-28" />
              </tr>
            </thead>
            <tbody>
              {master.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-3 py-6 text-center text-subtle">
                    Noch keine Kunden — zuerst Rechnungen anlegen.
                  </td>
                </tr>
              )}
              {master.map((r) => (
                <tr key={r.kunde} className="table-row-hover">
                  <td className="table-td">{r.kunde}</td>
                  <td className="table-td">
                    <input
                      className="input py-1 text-sm font-mono"
                      placeholder="z. B. 10001"
                      value={debitorEdits[r.kunde] ?? ''}
                      onChange={(e) =>
                        setDebitorEdits({ ...debitorEdits, [r.kunde]: e.target.value })
                      }
                    />
                  </td>
                  <td className="table-td">
                    <button type="button" className="link-action" onClick={() => saveDebitor(r.kunde)}>
                      Speichern
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function CustomerRows({ row, open, expanded, detailLoading, detail, onToggle }) {
  return (
    <>
      <tr className="table-row-hover">
        <td className="table-td">
          <button
            type="button"
            onClick={onToggle}
            className="text-brand-700 font-bold w-6 h-6"
            aria-expanded={expanded}
          >
            {expanded ? '−' : '+'}
          </button>
        </td>
        <td className="table-td font-medium text-slate-900">{row.kunde}</td>
        <td className="table-td text-right tabular-nums">{row.invoice_count}</td>
        <td className="table-td text-right tabular-nums">{fmtEur(row.rechnungen_brutto_eur)}</td>
        <td className="table-td text-right tabular-nums">{fmtEur(row.gezahlt_eur)}</td>
        <td
          className={`table-td text-right tabular-nums font-bold ${
            open ? 'text-amber-800' : row.saldo_offen_eur < -0.005 ? 'text-emerald-700' : ''
          }`}
        >
          {fmtEur(row.saldo_offen_eur)}
        </td>
        <td className="table-td whitespace-nowrap text-sm">{fmtDate(row.letzte_rechnung)}</td>
        <td className="table-td text-right whitespace-nowrap">
          <Link
            to={`/rechnungen?kunde=${encodeURIComponent(row.kunde)}`}
            className="link-action"
          >
            Rechnungen
          </Link>
          {open && (
            <>
              {' · '}
              <Link to="/zahlungen" className="link-action">
                Zahlen
              </Link>
            </>
          )}
        </td>
      </tr>
      {expanded && (
        <tr>
          <td colSpan={8} className="px-4 py-3 bg-brand-50/40 border-b border-slate-200">
            {detailLoading && <p className="text-sm text-muted">Rechnungen laden…</p>}
            {!detailLoading && detail.length === 0 && (
              <p className="text-sm text-subtle">Keine Rechnungen.</p>
            )}
            {!detailLoading && detail.length > 0 && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-muted">
                    <th className="text-left py-1 pr-2">Nr.</th>
                    <th className="text-left py-1 pr-2">Datum</th>
                    <th className="text-right py-1 pr-2">Brutto</th>
                    <th className="text-right py-1 pr-2">Gezahlt</th>
                    <th className="text-right py-1">Offen</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.map((inv) => (
                    <tr key={inv.id} className="border-t border-slate-200/80">
                      <td className="py-1.5 pr-2 font-mono text-xs">{inv.rechnungsnummer}</td>
                      <td className="py-1.5 pr-2">{fmtDate(inv.rechnungsdatum)}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">
                        {fmtEur(inv.betrag_brutto_eur)}
                      </td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">
                        {fmtEur(inv.gezahlt_eur)}
                      </td>
                      <td
                        className={`py-1.5 text-right tabular-nums font-medium ${
                          inv.offen_eur > 0.005 ? 'text-amber-800' : ''
                        }`}
                      >
                        {fmtEur(inv.offen_eur)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

function Stat({ label, value, highlight }) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className={`stat-value text-xl ${highlight ? 'text-amber-800' : ''}`}>{value}</div>
    </div>
  );
}
