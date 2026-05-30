import { useState } from 'react';
import { api, todayIso } from '../api.js';

const EMPTY = {
  datum: todayIso(),
  bezeichnung: '',
  referenz: '',
  bank_id: '',
  account_code: '',
  tax_code: 'USt19',
  currency: 'EUR',
  betrag_original: '',
  notiz: ''
};

export default function DirectIncomeForm({ banks, incomeAccounts, taxCodes, onDone }) {
  const [form, setForm] = useState({
    ...EMPTY,
    bank_id: banks[0]?.id ? String(banks[0].id) : '',
    account_code: incomeAccounts[0]?.code || ''
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const erloesCodes = taxCodes.filter((t) => t.kind === 'ust' || t.kind === 'frei');

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.createDirectIncome({
        ...form,
        bank_id: Number(form.bank_id),
        betrag_original: Number(form.betrag_original)
      });
      setForm({
        ...EMPTY,
        datum: todayIso(),
        bank_id: banks[0]?.id ? String(banks[0].id) : '',
        account_code: incomeAccounts[0]?.code || '',
        tax_code: 'USt19'
      });
      onDone?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-6 gap-3">
      {error && <div className="md:col-span-6 text-sm text-rose-700">{error}</div>}

      <div>
        <label className="label">Zahlungsdatum (Zufluss)</label>
        <input type="date" required className="input" value={form.datum}
          onChange={(e) => setForm({ ...form, datum: e.target.value })} />
      </div>
      <div className="md:col-span-2">
        <label className="label">Bezeichnung / Von wem</label>
        <input required className="input" placeholder="z. B. Kunde, Erstattung, Förderung"
          value={form.bezeichnung} onChange={(e) => setForm({ ...form, bezeichnung: e.target.value })} />
      </div>
      <div>
        <label className="label">Referenz (optional)</label>
        <input className="input" placeholder="Gutschrift-Nr."
          value={form.referenz} onChange={(e) => setForm({ ...form, referenz: e.target.value })} />
      </div>
      <div>
        <label className="label">Bank / Kasse</label>
        <select required className="input" value={form.bank_id}
          onChange={(e) => setForm({ ...form, bank_id: e.target.value })}>
          <option value="">…</option>
          {banks.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>
      </div>
      <div className="md:col-span-2">
        <label className="label">Erlöskonto (SKR03)</label>
        <select required className="input" value={form.account_code}
          onChange={(e) => setForm({ ...form, account_code: e.target.value })}>
          <option value="">…</option>
          {incomeAccounts.map((a) => (
            <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="label">Steuer</label>
        <select required className="input" value={form.tax_code}
          onChange={(e) => setForm({ ...form, tax_code: e.target.value })}>
          {erloesCodes.map((t) => (
            <option key={t.code} value={t.code}>{t.label}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="label">Währung</label>
        <select className="input" value={form.currency}
          onChange={(e) => setForm({ ...form, currency: e.target.value })}>
          <option value="EUR">EUR</option>
          <option value="USD">USD</option>
        </select>
      </div>
      <div>
        <label className="label">Betrag (brutto)</label>
        <input type="number" step="0.01" required className="input" value={form.betrag_original}
          onChange={(e) => setForm({ ...form, betrag_original: e.target.value })} />
      </div>
      <div className="md:col-span-3">
        <label className="label">Notiz</label>
        <input className="input" value={form.notiz} onChange={(e) => setForm({ ...form, notiz: e.target.value })} />
      </div>
      <div className="md:col-span-6">
        <button type="submit" disabled={busy} className="btn-primary">
          {busy ? 'Speichern…' : 'Zahlungseingang buchen'}
        </button>
      </div>
    </form>
  );
}
