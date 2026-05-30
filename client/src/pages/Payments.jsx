import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDate, fmtEur } from '../api.js';
import QuickPayForm from '../components/QuickPayForm.jsx';
import { useFilterYear } from '../FilterYearContext.jsx';
import { yearRange } from '../filterYear.js';

export default function Payments() {
  const { filterYear, yearOptions, yearOptionsLoading, refreshYearOptions } = useFilterYear();
  const [items, setItems] = useState([]);
  const [banks, setBanks] = useState([]);
  const [q, setQ] = useState('');
  const [activeId, setActiveId] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [importBusy, setImportBusy] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const hasLoadedOnce = useRef(false);
  const yearsReady = !yearOptionsLoading && yearOptions !== null;

  const loadData = useCallback(async () => {
    if (!yearsReady) return;

    const showSpinner = !hasLoadedOnce.current;
    if (showSpinner) setLoading(true);
    setError(null);

    try {
      if (!yearOptions?.length) {
        setItems([]);
        setBanks(await api.banks());
        return;
      }

      const year = yearOptions.includes(filterYear) ? filterYear : yearOptions[0];
      const { from, to } = yearRange(year);
      const invParams = { from, to };
      if (q) invParams.q = q;

      const [open, b] = await Promise.all([api.openInvoices(invParams), api.banks()]);
      setItems(open);
      setBanks(b);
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

  const totalOffen = items.reduce((s, i) => s + Number(i.offen_eur || 0), 0);
  const totalBrutto = items.reduce((s, i) => s + Number(i.betrag_brutto_eur || 0), 0);
  const totalGezahlt = items.reduce((s, i) => s + Number(i.gezahlt_eur || 0), 0);

  async function onImportFile(ev) {
    const f = ev.target.files?.[0];
    ev.target.value = '';
    if (!f) return;
    setImportResult(null);
    setImportBusy(true);
    try {
      const r = await api.importPaymentsFile(f);
      setImportResult(r);
      await reloadAfterMutation();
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
          <h1 className="page-title">Zahlungseingänge</h1>
          <p className="page-lead">
            Zahlungen zu offenen Rechnungen — für die EÜR zählt das <strong>Zahlungsdatum</strong>.
          </p>
          <p className="text-xs text-subtle mt-1">
            Massenimport: Zuordnung über <strong>Belegnummer</strong> (= Rechnungsnummer im System).{' '}
            <Link to="/rechnungen/umsaetze-ohne-rechnung" className="font-semibold text-brand-700 hover:underline">
              Umsätze ohne Rechnung
            </Link>
          </p>
        </div>
        <div className="flex flex-col items-stretch lg:items-end gap-3 shrink-0">
          <div className="flex flex-wrap gap-2 justify-end">
            <a
              href="/api/payments/import/vorlage.csv"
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
              {importBusy ? 'Import…' : 'Zahlungen importieren'}
            </label>
          </div>
          {importResult && (
            <div className="text-xs text-slate-600 max-w-md lg:text-right space-y-1">
              <p>
                <strong>{importResult.imported}</strong> Zahlung(en) importiert.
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

      {error && <div className="alert-error">{error}</div>}

      <section className="card p-5 mb-6">
        <div className="flex flex-wrap items-end gap-4 justify-between">
          <div className="flex gap-6 flex-wrap">
            <div>
              <div className="stat-label">Offene Rechnungen</div>
              <div className="stat-value">{items.length}</div>
            </div>
            <div>
              <div className="stat-label">Summe brutto</div>
              <div className="stat-value">{fmtEur(totalBrutto)}</div>
            </div>
            <div>
              <div className="stat-label">Bereits gezahlt</div>
              <div className="stat-value text-emerald-700">{fmtEur(totalGezahlt)}</div>
            </div>
            <div>
              <div className="stat-label">Summe offen</div>
              <div className="stat-value text-amber-700">{fmtEur(totalOffen)}</div>
            </div>
          </div>
          <div className="min-w-[12rem]">
            <label className="label">Suche</label>
            <input
              className="input"
              placeholder="Kunde / Rechnungsnr."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>
      </section>

      <section className="card p-5">
        {loading && <p className="text-sm text-muted">Laden…</p>}
        {!loading && items.length === 0 && (
          <p className="text-sm text-muted">
            Keine offenen Rechnungen.{' '}
            <Link to="/rechnungen" className="font-semibold text-brand-700 hover:text-brand-900 hover:underline">
              Zu den Rechnungen
            </Link>
            {' '}oder{' '}
            <Link
              to="/rechnungen/umsaetze-ohne-rechnung"
              className="font-semibold text-brand-700 hover:text-brand-900 hover:underline"
            >
              Umsätze ohne Rechnung
            </Link>
            .
          </p>
        )}

        <div className="space-y-3">
          {items.map((row) => {
            const status = row.gezahlt_eur > 0.005 ? 'teilweise' : 'offen';
            const isActive = activeId === row.id;
            return (
              <div key={row.id} className="border-2 border-slate-200 rounded-lg overflow-hidden shadow-sm">
                <div className="flex flex-wrap items-center gap-3 px-4 py-3 bg-white hover:bg-brand-50/50 transition-colors">
                  <div className="flex-1 min-w-[200px]">
                    <div className="font-bold text-slate-900">{row.kunde}</div>
                    <div className="text-xs text-subtle font-mono">
                      {row.rechnungsnummer} · Rechnung {fmtDate(row.rechnungsdatum)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm text-muted font-medium">Brutto</div>
                    <div className="font-bold tabular-nums text-slate-900">{fmtEur(row.betrag_brutto_eur)}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm text-muted font-medium">Offen</div>
                    <div className="font-bold text-amber-700 tabular-nums">{fmtEur(row.offen_eur)}</div>
                    <div className="text-[10px] text-subtle uppercase font-semibold">{status}</div>
                  </div>
                  <button
                    type="button"
                    className="btn-primary shrink-0"
                    onClick={() => setActiveId(isActive ? null : row.id)}
                  >
                    {isActive ? 'Schließen' : 'Zahlung erfassen'}
                  </button>
                </div>
                {isActive && (
                  <div className="px-4 py-3 bg-brand-50/60 border-t-2 border-brand-100">
                    <QuickPayForm
                      invoice={row}
                      banks={banks}
                      onDone={() => {
                        setActiveId(null);
                        reloadAfterMutation();
                      }}
                      onCancel={() => setActiveId(null)}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
