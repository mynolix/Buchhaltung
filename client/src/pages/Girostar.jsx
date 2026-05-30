import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDate, fmtEur } from '../api.js';

export default function Girostar() {
  const [accounts, setAccounts] = useState([]);
  const [defaultOutAccount, setDefaultOutAccount] = useState('4926');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.accounts().then(setAccounts).catch(() => {});
  }, []);

  const expenseAccounts = accounts.filter((a) => a.type === 'ausgabe' && a.active !== 0);

  async function runPreview() {
    if (!file) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setPreview(await api.girostarPreview(file, defaultOutAccount));
    } catch (e) {
      setError(e.message);
      setPreview(null);
    } finally {
      setBusy(false);
    }
  }

  async function runImport() {
    if (!file) return;
    if (!window.confirm('Kontobewegungen jetzt buchen? Bereits importierte Zeilen können doppelte Buchungen erzeugen.')) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await api.girostarImport(file, defaultOutAccount);
      setResult(r);
      setPreview(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function onFileChange(ev) {
    const f = ev.target.files?.[0];
    ev.target.value = '';
    setFile(f || null);
    setPreview(null);
    setResult(null);
    setError(null);
  }

  const s = preview?.summary || result?.summary;

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">Girostar</h1>
          <p className="page-lead">
            Kontobewegungen-Importassistent: Excel mit N26, Wise, PayPal — IN wird Zahlung oder Zufluss
            ohne Rechnung, OUT wird Beleg.
          </p>
        </div>
        <a
          href="/api/girostar/vorlage.csv"
          className="btn-secondary no-underline shrink-0"
          download
        >
          CSV-Vorlage
        </a>
      </header>

      {error && <div className="alert-error mb-4">{error}</div>}

      <section className="card p-5 mb-6 space-y-4">
        <h2 className="section-title">Excel importieren</h2>
        <ul className="text-sm text-slate-600 list-disc list-inside space-y-1">
          <li>
            Spalte <strong>Richtung</strong>: IN (Zahlungseingang / Zufluss) oder OUT (Belegerfassung)
          </li>
          <li>
            <strong>beleg_nr</strong> mit Rechnungsnr. (z. B. R2024-00018) → Zahlung zur Rechnung; ist
            beleg_nr leer, wird die Nr. im <strong>buchungstext</strong> gesucht
          </li>
          <li>
            IN ohne Rechnungsnr. →{' '}
            <Link to="/rechnungen/umsaetze-ohne-rechnung" className="text-brand-700 font-semibold hover:underline">
              Umsätze ohne Rechnung
            </Link>
          </li>
          <li>
            <strong>bank</strong>: Name wie in Einstellungen (N26, Wise, PayPal)
          </li>
          <li>
            OUT-Zeilen: <strong>account_code</strong> Pflicht — oder Standard-Ausgabenkonto unten
          </li>
          <li>Währung + Datum → automatischer EZB-Kurs (USD/TRY)</li>
        </ul>

        <div className="flex flex-wrap gap-4 items-end">
          <div className="min-w-[14rem]">
            <label className="label">Standard-Sachkonto für OUT (ohne account_code)</label>
            <select
              className="input"
              value={defaultOutAccount}
              onChange={(e) => setDefaultOutAccount(e.target.value)}
            >
              {expenseAccounts.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.code} — {a.name}
                </option>
              ))}
            </select>
          </div>
          <label className="btn-secondary cursor-pointer inline-flex items-center justify-center mb-0">
            <input
              type="file"
              accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              disabled={busy}
              onChange={onFileChange}
            />
            {file ? file.name : 'Excel wählen…'}
          </label>
          <button
            type="button"
            className="btn-secondary"
            disabled={!file || busy}
            onClick={runPreview}
          >
            {busy ? 'Lädt…' : 'Vorschau'}
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={!file || !preview || busy}
            onClick={runImport}
          >
            Import starten
          </button>
        </div>

        <p className="text-xs text-subtle">
          Tipp: In Ihrer Datei steht die Rechnungsnr. oft im Buchungstext — das erkennt Girostar automatisch.
          Für OUT fehlen aktuell oft die Sachkonten: Standard-Konto wählen oder Spalte account_code ergänzen
          (z. B. 4926 Webhosting, 4807 Software).
        </p>
      </section>

      {s && (
        <section className="card p-5 mb-6">
          <h2 className="section-title mb-3">
            {result ? 'Import-Ergebnis' : 'Vorschau'} — Blatt „{preview?.sheetName || result?.sheetName}“
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <Stat label="Zeilen" value={s.zeilen} />
            <Stat label="Zahlungen (Rechnung)" value={s.zahlungen} />
            <Stat label="Zuflüsse ohne Rechnung" value={s.zufluesse} />
            <Stat label="Belege (OUT)" value={s.belege} />
          </div>
          {(preview?.warnings?.length > 0 || result?.warnings?.length > 0) && (
            <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <p className="font-semibold mb-1">Hinweise</p>
              <ul className="list-disc list-inside space-y-0.5">
                {(preview?.warnings || result?.warnings || []).slice(0, 10).map((w, i) => (
                  <li key={i}>
                    Zeile {w.zeile}: {w.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(preview?.errors?.length > 0 || result?.errors?.length > 0) && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <p className="font-semibold mb-1">
                Fehler ({(preview?.errors || result?.errors).length})
              </p>
              <ul className="list-disc list-inside max-h-40 overflow-y-auto">
                {(preview?.errors || result?.errors).slice(0, 20).map((row, i) => (
                  <li key={i}>
                    Zeile {row.zeile}: {row.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result && (
            <p className="text-sm text-slate-700">
              Gebucht: {result.payments.imported} Zahlung(en), {result.directIncomes.imported}{' '}
              Zufluss/Zuflüsse, {result.expenses.imported} Beleg/Belege.{' '}
              <Link to="/zahlungen" className="font-semibold text-brand-700 hover:underline">
                Zahlungseingänge
              </Link>
              {' · '}
              <Link to="/belegerfassung" className="font-semibold text-brand-700 hover:underline">
                Belegerfassung
              </Link>
            </p>
          )}
        </section>
      )}

      {preview && (
        <PreviewTable title="Geplante Zahlungen" rows={preview.payments.preview} type="zahlung" />
      )}
      {preview && (
        <PreviewTable title="Geplante Zuflüsse ohne Rechnung" rows={preview.directIncomes.preview} type="zufluss" />
      )}
      {preview && (
        <PreviewTable title="Geplante Belege (OUT)" rows={preview.expenses.preview} type="beleg" />
      )}
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <div className="text-[10px] font-bold text-slate-500 uppercase">{label}</div>
      <div className="text-xl font-bold text-slate-900">{value}</div>
    </div>
  );
}

function PreviewTable({ title, rows, type }) {
  if (!rows?.length) return null;
  return (
    <section className="card p-5 mb-6 overflow-x-auto">
      <h3 className="text-sm font-bold text-slate-800 mb-3">
        {title} ({rows.length})
      </h3>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-600 border-b border-slate-200">
            <th className="py-2 pr-2">Zeile</th>
            <th className="py-2 pr-2">Datum</th>
            {type === 'zahlung' && <th className="py-2 pr-2">Rechnung</th>}
            {type === 'zahlung' && <th className="py-2 pr-2">Kunde</th>}
            {type === 'zufluss' && <th className="py-2 pr-2">Bezeichnung</th>}
            {type === 'beleg' && <th className="py-2 pr-2">Text</th>}
            {type === 'beleg' && <th className="py-2 pr-2">Konto</th>}
            <th className="py-2 pr-2 text-right">Betrag</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 50).map((r) => (
            <tr key={r.zeile} className="border-b border-slate-100">
              <td className="py-2 pr-2">{r.zeile}</td>
              <td className="py-2 pr-2 whitespace-nowrap">{fmtDate(r.datum)}</td>
              {type === 'zahlung' && <td className="py-2 pr-2 font-mono text-xs">{r.rechnungsnummer}</td>}
              {type === 'zahlung' && <td className="py-2 pr-2">{r.kunde}</td>}
              {type === 'zufluss' && <td className="py-2 pr-2">{r.bezeichnung}</td>}
              {type === 'beleg' && <td className="py-2 pr-2 max-w-xs truncate">{r.buchungstext}</td>}
              {type === 'beleg' && <td className="py-2 pr-2 font-mono text-xs">{r.account_code}</td>}
              <td className="py-2 pr-2 text-right tabular-nums whitespace-nowrap">
                {fmtEur(r.betrag)} {r.currency !== 'EUR' ? r.currency : ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > 50 && (
        <p className="text-xs text-subtle mt-2">… und {rows.length - 50} weitere in der Vorschau.</p>
      )}
    </section>
  );
}
