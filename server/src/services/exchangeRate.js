import { db } from '../db.js';

const cacheGet = db.prepare(`
  SELECT rate FROM exchange_rates
  WHERE date_iso = ? AND from_currency = ? AND to_currency = ?
`);

const cachePut = db.prepare(`
  INSERT INTO exchange_rates (date_iso, from_currency, to_currency, rate)
  VALUES (?, ?, ?, ?)
  ON CONFLICT(date_iso, from_currency, to_currency) DO UPDATE SET rate = excluded.rate
`);

import { normalizeCurrency } from '../constants/currencies.js';

/**
 * Holt den historischen EZB-Referenzkurs für ein Datum von frankfurter.app.
 * Unterstützt Fremdwährungen (USD, TRY u. a.) → EUR.
 * Frankfurter liefert nur Bankarbeitstage; wir gehen ggf. ein paar Tage zurück.
 * Cache in SQLite, damit wir die API nicht mehrfach anfragen.
 */
export async function getRate(dateIso, from = 'USD', to = 'EUR') {
  from = normalizeCurrency(from);
  to = normalizeCurrency(to);
  if (from === to) return 1;

  const cached = cacheGet.get(dateIso, from, to);
  if (cached) return cached.rate;

  // Frankfurter API: historische EZB-Kurse, kostenlos, ohne API-Key.
  // Wenn das angefragte Datum kein Bankarbeitstag ist, liefert die API den letzten
  // verfügbaren Kurs davor — und zeigt das echte Datum im `date`-Feld an.
  const url = `https://api.frankfurter.app/${dateIso}?from=${from}&to=${to}`;

  let rate;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Frankfurter HTTP ${res.status}`);
    const data = await res.json();
    rate = data?.rates?.[to];
    if (typeof rate !== 'number') throw new Error('Kein Kurs in Antwort');
  } catch (err) {
    throw new Error(`Wechselkurs konnte nicht ermittelt werden (${from}→${to} am ${dateIso}): ${err.message}`);
  }

  cachePut.run(dateIso, from, to, rate);
  return rate;
}

/**
 * Rechnet Originalbetrag → EUR um. Liefert { rate, betrag_eur }.
 */
export async function toEur(dateIso, currencyRaw, betragOriginal) {
  const currency = normalizeCurrency(currencyRaw);
  if (currency === 'EUR') return { rate: 1, betrag_eur: round2(betragOriginal) };
  const rate = await getRate(dateIso, currency, 'EUR');
  return { rate, betrag_eur: round2(betragOriginal * rate) };
}

export function round2(x) {
  return Math.round((x + Number.EPSILON) * 100) / 100;
}
