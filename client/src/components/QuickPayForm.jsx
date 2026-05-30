import { useEffect, useState } from 'react';
import { api, fmtEur, fmtNum, todayIso } from '../api.js';
import { getLastBankId, setLastBankId } from '../lastBankSelection.js';

/**
 * Kompakte Zahlungserfassung für eine offene Rechnung.
 * @param {object} invoice - Zeile mit id, rechnungsnummer, kunde, offen_eur, currency, betrag_original, ...
 */
export default function QuickPayForm({ invoice, banks, onDone, onCancel, compact = false }) {
  const offen = Number(invoice.offen_eur || 0);
  const [datum, setDatum] = useState(todayIso());
  const [bankId, setBankId] = useState(() => getLastBankId(banks));
  const [betrag, setBetrag] = useState('');
  const [notiz, setNotiz] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const currency = invoice.currency || 'EUR';

  useEffect(() => {
    const id = getLastBankId(banks);
    if (id) setBankId(id);
  }, [banks]);

  function onBankChange(e) {
    const id = e.target.value;
    setBankId(id);
    setLastBankId(id);
  }

  async function payFull(e) {
    e?.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.quickPayment(invoice.id, {
        datum,
        bank_id: Number(bankId),
        currency,
        notiz: notiz || undefined
      });
      setLastBankId(bankId);
      onDone?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function payCustom(e) {
    e.preventDefault();
    setError(null);
    if (!betrag) return setError('Bitte Betrag eingeben oder „Restbetrag buchen“ nutzen.');
    setBusy(true);
    try {
      await api.quickPayment(invoice.id, {
        datum,
        bank_id: Number(bankId),
        currency,
        betrag_original: Number(betrag),
        notiz: notiz || undefined
      });
      setLastBankId(bankId);
      onDone?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={payCustom}
      className={
        compact
          ? 'space-y-2'
          : 'grid grid-cols-2 md:grid-cols-6 gap-2 items-end bg-white border border-slate-200 rounded-lg p-3'
      }
    >
      {error && <div className={`text-xs text-rose-700 ${compact ? '' : 'col-span-full'}`}>{error}</div>}

      <div>
        <label className="label">Zahlungsdatum</label>
        <input
          type="date"
          className="input"
          value={datum}
          onChange={(e) => setDatum(e.target.value)}
          required
        />
      </div>
      <div>
        <label className="label">Bank / Kasse</label>
        <select className="input" value={bankId} onChange={onBankChange} required>
          {banks.length === 0 && <option value="">Keine Bank hinterlegt</option>}
          {banks.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label">Teilbetrag ({currency})</label>
        <input
          type="number"
          step="0.01"
          className="input"
          value={betrag}
          onChange={(e) => setBetrag(e.target.value)}
        />
      </div>
      <div className={compact ? '' : 'md:col-span-2'}>
        <label className="label">Notiz</label>
        <input className="input" value={notiz} onChange={(e) => setNotiz(e.target.value)} />
      </div>
      <div
        className={`flex flex-wrap gap-2 items-center w-full ${compact ? 'pt-1 justify-between' : 'md:col-span-6 justify-between'}`}
      >
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy || !bankId} className="btn-primary">
            Teilzahlung buchen
          </button>
          {onCancel && (
            <button type="button" className="btn-secondary" onClick={onCancel}>
              Abbrechen
            </button>
          )}
        </div>
        <button
          type="button"
          disabled={busy || !bankId}
          className="btn-secondary shrink-0"
          onClick={payFull}
        >
          {busy ? '…' : `Rest ${fmtEur(offen)} buchen`}
        </button>
      </div>
      {!compact && (
        <p className="text-[11px] text-slate-500 md:col-span-6">
          Rechnung {invoice.rechnungsnummer} · {invoice.kunde} · offen {fmtEur(offen)}
          {currency !== 'EUR' && ` (${fmtNum(invoice.betrag_original)} ${currency})`}
        </p>
      )}
    </form>
  );
}
