/** Unterstützte Belegwährungen; Buchführung erfolgt immer in EUR. */
export const SUPPORTED_CURRENCIES = ['EUR', 'USD', 'TRY'];

const SET = new Set(SUPPORTED_CURRENCIES);

/**
 * @param {string} [raw]
 * @returns {'EUR'|'USD'|'TRY'}
 */
export function normalizeCurrency(raw) {
  const c = String(raw || 'EUR')
    .trim()
    .toUpperCase();
  if (SET.has(c)) return c;
  throw new Error(`Währung „${raw}“ nicht unterstützt (${SUPPORTED_CURRENCIES.join(', ')})`);
}
