import { useEffect, useState } from 'react';
import { api, fmtDate, fmtEur } from '../api.js';
import DataTable from '../components/DataTable.jsx';
import EurResultBreakdown from '../components/EurResultBreakdown.jsx';
import PreliminaryStamp from '../components/PreliminaryStamp.jsx';

const VORLAEUFIG_KEY = 'buchhaltung_eur_vorlaeufig';

function getStoredVorlaeufig() {
  try {
    return localStorage.getItem(VORLAEUFIG_KEY) === '1';
  } catch {
    return false;
  }
}

function reportColumns(thirdLabel, thirdField) {
  return [
    { id: 'account_code', label: 'Konto', filterable: true, getValue: (g) => g.account_code },
    {
      id: 'account_name',
      label: 'Bezeichnung',
      filterable: true,
      getValue: (g) => g.account_name,
      getFilterText: (g) => `${g.account_name} ${g.tax_label}`
    },
    { id: 'netto', label: 'Netto', sortType: 'number', align: 'right', filterable: true, getValue: (g) => g.netto },
    { id: thirdField, label: thirdLabel, sortType: 'number', align: 'right', filterable: true, getValue: (g) => g[thirdField] },
    { id: 'brutto', label: 'Brutto', sortType: 'number', align: 'right', filterable: true, getValue: (g) => g.brutto }
  ];
}
import { useFilterYear } from '../FilterYearContext.jsx';
import { yearRange } from '../filterYear.js';

export default function Report() {
  const { filterYear, yearOptions, yearOptionsLoading } = useFilterYear();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [vorlaeufig, setVorlaeufig] = useState(getStoredVorlaeufig);

  useEffect(() => {
    if (yearOptionsLoading || yearOptions === null) return;
    if (!yearOptions.length) {
      setFrom('');
      setTo('');
      return;
    }
    const y = yearOptions.includes(filterYear) ? filterYear : yearOptions[0];
    const { from: f, to: t } = yearRange(y);
    setFrom(f);
    setTo(t);
  }, [filterYear, yearOptions, yearOptionsLoading]);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      setReport(await api.eurReport(from, to));
    } catch (e) {
      setError(e.message);
      setReport(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!from || !to) return;
    load();
  }, [from, to]);

  function presetQuarter(q) {
    const months = [
      ['01', '03', '31'],
      ['04', '06', '30'],
      ['07', '09', '30'],
      ['10', '12', '31']
    ][q - 1];
    setFrom(`${filterYear}-${months[0]}-01`);
    setTo(`${filterYear}-${months[1]}-${months[2]}`);
  }

  const exportQs = vorlaeufig ? '&vorlaeufig=1' : '';
  const pdfUrl = `/api/report/eur.pdf?from=${from}&to=${to}${exportQs}`;
  const xlsxUrl = `/api/report/eur.xlsx?from=${from}&to=${to}${exportQs}`;

  function toggleVorlaeufig(checked) {
    setVorlaeufig(checked);
    try {
      localStorage.setItem(VORLAEUFIG_KEY, checked ? '1' : '0');
    } catch {
      /* noop */
    }
  }
  const datevUrl = `/api/report/datev.csv?from=${from}&to=${to}`;

  const isFullYear = from === `${filterYear}-01-01` && to === `${filterYear}-12-31`;

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">EÜR-Bericht</h1>
          <p className="page-lead">Einnahmenüberschussrechnung nach §4 Abs. 3 EStG (Zufluss-/Abflussprinzip)</p>
        </div>
        <div className="flex flex-wrap gap-2 justify-end">
          <a href={datevUrl} className="btn-secondary no-underline" title="DATEV Buchungsstapel EXTF 700">
            DATEV-Export
          </a>
          <a href={xlsxUrl} className="btn-secondary no-underline">
            Excel-Export
          </a>
          <a href={pdfUrl} className="btn-primary no-underline">
            PDF-Export
          </a>
        </div>
      </header>

      <section className="card p-5 mb-6">
        <div className="flex flex-wrap gap-3 items-end">
          <div>
            <label className="label">Von</label>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="input"
            />
          </div>
          <div>
            <label className="label">Bis</label>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="input"
            />
          </div>
          <button type="button" onClick={load} className="btn-primary" disabled={loading}>
            {loading ? 'Lädt…' : 'Aktualisieren'}
          </button>

          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer border-l border-slate-200 pl-3 ml-1 pb-2">
            <input
              type="checkbox"
              checked={vorlaeufig}
              onChange={(e) => toggleVorlaeufig(e.target.checked)}
              className="rounded border-slate-300"
            />
            Vorläufiges Ergebnis
          </label>

          <div className="flex flex-wrap gap-1 items-center border-l border-slate-200 pl-3 ml-1">
            <span className="text-xs text-muted font-medium mr-1">Quartal {filterYear}:</span>
            {[1, 2, 3, 4].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => presetQuarter(q)}
                className="btn-secondary !px-2 !py-1 text-xs"
              >
                Q{q}
              </button>
            ))}
          </div>
        </div>
        {!isFullYear && (
          <p className="text-xs text-muted mt-3">
            Individueller Zeitraum — Geschäftsjahr in der Seitenleiste wählen ({filterYear}).
          </p>
        )}
      </section>

      {error && <div className="alert-error">{error}</div>}
      {loading && !report && <div className="text-muted text-sm font-medium">Lade…</div>}

      {report && (
        <div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
            <KPI label="Einnahmen (netto)" value={fmtEur(report.summen.einnahmen_netto)} />
            <KPI label="Ausgaben (netto)" value={fmtEur(report.summen.ausgaben_netto)} />
            <KPI
              label={report.summen.gewinn >= 0 ? 'Gewinn' : 'Verlust'}
              value={fmtEur(report.summen.gewinn)}
              strong={report.summen.gewinn >= 0 ? 'positive' : 'negative'}
            />
            <KPI label="USt-Zahllast" value={fmtEur(report.summen.ust_zahllast)} />
          </div>

          <Section
            title="1. Betriebseinnahmen"
            rows={report.einnahmen}
            third="USt"
            thirdField="ust"
            totals={{
              netto: report.summen.einnahmen_netto,
              third: report.summen.einnahmen_ust,
              brutto: report.summen.einnahmen_brutto
            }}
          />

          <Section
            title="2. Betriebsausgaben"
            rows={report.ausgaben}
            third="Vorsteuer"
            thirdField="vorsteuer"
            totals={{
              netto: report.summen.ausgaben_netto,
              third: report.summen.ausgaben_vorsteuer,
              brutto: report.summen.ausgaben_brutto
            }}
          />

          <EurResultBreakdown
            summen={report.summen}
            periodLabel={`Zeitraum ${fmtDate(from)} bis ${fmtDate(to)}`}
          />

          <section className="card p-5 mt-6 border border-slate-200 bg-slate-50/80 relative overflow-visible">
            {vorlaeufig && (
              <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
                <PreliminaryStamp />
              </div>
            )}
            <p className="text-xs text-slate-600 max-w-xl pr-36 leading-relaxed">
              Dieses Dokument wurde maschinell erstellt und dient als Nachweis der erfassten
              Betriebseinnahmen und -ausgaben.
            </p>
            <div className="mt-8 space-y-6 text-sm text-slate-800 max-w-md">
              <div>
                <span className="text-slate-500 text-xs uppercase tracking-wide block mb-1">
                  Ort, Datum
                </span>
                <div className="border-b border-slate-400 min-h-[1.75rem]" />
              </div>
              <div>
                <span className="text-slate-500 text-xs uppercase tracking-wide block mb-1">
                  Unterschrift Steuerpflichtiger
                </span>
                <div className="border-b border-slate-400 min-h-[1.75rem]" />
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function KPI({ label, value, strong }) {
  const accent =
    strong === 'positive'
      ? 'text-emerald-700'
      : strong === 'negative'
        ? 'text-rose-700'
        : 'text-slate-900';
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className={`stat-value text-xl ${accent}`}>{value}</div>
    </div>
  );
}

function Section({ title, rows, third, thirdField, totals }) {
  const columns = reportColumns(third, thirdField);
  return (
    <section className="card p-5 mb-6">
      <h2 className="section-title">{title}</h2>
      <DataTable
        data={rows}
        columns={columns}
        rowKey={(g) => `${g.account_code}-${g.tax_code}`}
        emptyMessage="Keine Daten im Zeitraum"
        defaultSort={{ id: 'account_code', dir: 'asc' }}
        footer={
          <tfoot>
            <tr className="border-t-2 border-slate-800 bg-slate-50 font-bold">
              <td className="px-3 py-2" />
              <td className="px-3 py-2 text-sm">Summe</td>
              <td className="px-3 py-2 text-sm text-right tabular-nums">{fmtEur(totals.netto)}</td>
              <td className="px-3 py-2 text-sm text-right tabular-nums">{fmtEur(totals.third)}</td>
              <td className="px-3 py-2 text-sm text-right tabular-nums">{fmtEur(totals.brutto)}</td>
            </tr>
          </tfoot>
        }
        renderRow={(g) => (
          <tr key={`${g.account_code}-${g.tax_code}`}>
            <td className="table-td font-mono text-xs">{g.account_code}</td>
            <td className="table-td">
              {g.account_name}
              <span className="ml-2 text-xs text-slate-400">{g.tax_label}</span>
            </td>
            <td className="table-td text-right tabular-nums">{fmtEur(g.netto)}</td>
            <td className="table-td text-right tabular-nums text-slate-500">
              {fmtEur(g[thirdField])}
            </td>
            <td className="table-td text-right tabular-nums">{fmtEur(g.brutto)}</td>
          </tr>
        )}
      />
    </section>
  );
}
