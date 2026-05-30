import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtEur } from '../api.js';
import ChecklistNotesWidget from '../components/ChecklistNotesWidget.jsx';
import { useFilterYear } from '../FilterYearContext.jsx';
import { yearRange } from '../filterYear.js';

export default function Dashboard() {
  const { filterYear: year, yearOptions, yearOptionsLoading } = useFilterYear();
  const [report, setReport] = useState(null);
  const [totalReport, setTotalReport] = useState(null);
  const [openSummary, setOpenSummary] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (yearOptionsLoading || yearOptions === null) return;
    if (!yearOptions?.length) {
      setTotalReport(null);
      return;
    }
    const min = Math.min(...yearOptions);
    const max = Math.max(...yearOptions);
    api
      .eurReport(`${min}-01-01`, `${max}-12-31`)
      .then(setTotalReport)
      .catch((e) => setError(e.message));
  }, [yearOptions, yearOptionsLoading]);

  useEffect(() => {
    if (yearOptionsLoading || yearOptions === null) return;

    if (!yearOptions.length) {
      setReport(null);
      setError(null);
      api.openInvoicesSummary().then(setOpenSummary).catch((e) => setError(e.message));
      return;
    }

    const y = yearOptions.includes(year) ? year : yearOptions[0];
    const { from, to } = yearRange(y);
    setError(null);
    Promise.all([api.eurReport(from, to), api.openInvoicesSummary()])
      .then(([r, o]) => {
        setReport(r);
        setOpenSummary(o);
      })
      .catch((e) => setError(e.message));
  }, [year, yearOptions, yearOptionsLoading]);

  const hasData = yearOptions?.length > 0;
  const totalYearSpan =
    yearOptions?.length > 1
      ? `${Math.min(...yearOptions)}–${Math.max(...yearOptions)}`
      : yearOptions?.length === 1
        ? String(yearOptions[0])
        : null;

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-lead">
            {hasData ? `Überblick ${year}` : 'Noch keine EÜR-relevanten Buchungen erfasst'}
          </p>
        </div>
      </header>

      {error && <div className="alert-error">{error}</div>}

      {!hasData && !yearOptionsLoading && yearOptions !== null && (
        <div className="card p-5 mb-6 text-sm text-subtle">
          Sobald Sie Belege, Zahlungseingänge oder sonstige Zuflüsse erfassen, erscheinen hier die Jahre mit Daten.
        </div>
      )}

      {openSummary && openSummary.count > 0 && (
        <Link
          to="/zahlungen"
          className="block mb-6 card p-4 border-2 border-amber-300 bg-amber-50 hover:bg-amber-100 shadow-card-hover transition-all no-underline"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-amber-900">Offene Zahlungseingänge</div>
              <div className="text-xs text-amber-800 mt-0.5">
                {openSummary.count} Rechnung(en) warten auf Zahlung — für die EÜR relevant, sobald gebucht.
              </div>
            </div>
            <div className="text-2xl font-semibold text-amber-900 tabular-nums">
              {fmtEur(openSummary.total_offen_eur)}
            </div>
          </div>
        </Link>
      )}

      {report && (
        <>
          <p className="text-xs font-bold text-slate-600 uppercase tracking-wide mb-2">
            Kalenderjahr {year}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <Card label="Einnahmen (netto)" value={fmtEur(report.summen.einnahmen_netto)} />
            <Card label="Ausgaben (netto)" value={fmtEur(report.summen.ausgaben_netto)} />
            <Card
              label={report.summen.gewinn >= 0 ? 'Gewinn' : 'Verlust'}
              value={fmtEur(report.summen.gewinn)}
              accent={report.summen.gewinn >= 0 ? 'positive' : 'negative'}
            />
            <Card label="USt-Zahllast" value={fmtEur(report.summen.ust_zahllast)} />
          </div>
        </>
      )}

      {totalReport && totalYearSpan && (
        <section className="mb-8">
          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mb-2">
            Gesamtumsatz alle Jahre ({totalYearSpan})
          </p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <CompactCard label="Einnahmen (netto)" value={fmtEur(totalReport.summen.einnahmen_netto)} />
            <CompactCard label="Ausgaben (netto)" value={fmtEur(totalReport.summen.ausgaben_netto)} />
            <CompactCard
              label={totalReport.summen.gewinn >= 0 ? 'Gewinn' : 'Verlust'}
              value={fmtEur(totalReport.summen.gewinn)}
              accent={totalReport.summen.gewinn >= 0 ? 'positive' : 'negative'}
            />
            <CompactCard label="USt-Zahllast" value={fmtEur(totalReport.summen.ust_zahllast)} />
          </div>
        </section>
      )}

      <div className="flex flex-wrap gap-3 mb-6">
        <Link to="/zahlungen" className="btn-primary no-underline">Zahlungseingänge erfassen</Link>
        <Link to="/rechnungen" className="btn-secondary no-underline">Rechnungen</Link>
        <Link to="/belegerfassung" className="btn-secondary no-underline">Belegerfassung</Link>
        <Link to="/notizen" className="btn-secondary no-underline">Notizen/Todo&apos;s</Link>
        <Link to="/euer" className="btn-secondary no-underline">EÜR-Bericht</Link>
      </div>

      <ChecklistNotesWidget />

      {report && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <section className="card p-5">
            <h2 className="section-title">Einnahmen pro Konto</h2>
            <Mini list={report.einnahmen} field="netto" />
          </section>
          <section className="card p-5">
            <h2 className="section-title">Ausgaben pro Konto</h2>
            <Mini list={report.ausgaben} field="netto" />
          </section>
        </div>
      )}
    </div>
  );
}

function Card({ label, value, accent }) {
  const accentClass = accent === 'positive' ? 'text-emerald-700' : accent === 'negative' ? 'text-rose-700' : 'text-slate-900';
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className={`stat-value ${accentClass}`}>{value}</div>
    </div>
  );
}

function CompactCard({ label, value, accent }) {
  const accentClass = accent === 'positive' ? 'text-emerald-700' : accent === 'negative' ? 'text-rose-700' : 'text-slate-800';
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 shadow-sm">
      <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide leading-tight">{label}</div>
      <div className={`mt-0.5 text-base font-bold tabular-nums ${accentClass}`}>{value}</div>
    </div>
  );
}

function Mini({ list, field }) {
  if (!list?.length) return <div className="text-sm text-subtle">Keine Daten</div>;
  const max = Math.max(...list.map((g) => g[field] || 0));
  return (
    <div className="space-y-2">
      {list.map((g) => (
        <div key={`${g.account_code}-${g.tax_code}`} className="flex items-center gap-3">
          <div className="w-14 text-xs text-subtle font-mono font-semibold">{g.account_code}</div>
          <div className="flex-1">
            <div className="flex justify-between text-sm">
              <span className="text-slate-800 truncate font-medium">{g.account_name}</span>
              <span className="font-bold text-slate-900">{fmtEur(g[field])}</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${max > 0 ? (g[field] / max) * 100 : 0}%` }} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
