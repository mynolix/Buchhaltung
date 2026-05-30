const STORAGE_KEY = 'buchhaltung:lastBankId';

/** Letzte Bank/Kasse aus localStorage, falls noch aktiv. */
export function getLastBankId(banks) {
  if (!banks?.length) return '';
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && banks.some((b) => String(b.id) === saved)) return saved;
  } catch {
    /* localStorage nicht verfügbar */
  }
  return String(banks[0].id);
}

export function setLastBankId(bankId) {
  if (bankId == null || bankId === '') return;
  try {
    localStorage.setItem(STORAGE_KEY, String(bankId));
  } catch {
    /* noop */
  }
}
