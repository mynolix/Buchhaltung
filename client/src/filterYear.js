const COOKIE_NAME = 'buchhaltung_filter_year';
const COOKIE_MAX_AGE = 365 * 24 * 60 * 60;

export function currentCalendarYear() {
  return new Date().getFullYear();
}

/** Gespeichertes Filterjahr aus Cookie, sonst aktuelles Jahr. */
export function getStoredFilterYear() {
  try {
    const match = document.cookie.match(
      new RegExp(`(?:^|; )${COOKIE_NAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}=([^;]*)`)
    );
    if (match) {
      const y = Number(decodeURIComponent(match[1]));
      if (Number.isInteger(y) && y >= 2000 && y <= 2100) return y;
    }
  } catch {
    /* Cookie nicht lesbar */
  }
  return currentCalendarYear();
}

export function saveFilterYear(year) {
  try {
    document.cookie = `${COOKIE_NAME}=${encodeURIComponent(String(year))}; path=/; max-age=${COOKIE_MAX_AGE}; SameSite=Lax`;
  } catch {
    /* noop */
  }
}

export function yearRange(year) {
  return { from: `${year}-01-01`, to: `${year}-12-31` };
}

/**
 * Wählt ein gültiges Filterjahr: gespeichertes Cookie, falls in der Liste,
 * sonst das jüngste Jahr mit Daten, sonst Kalenderjahr.
 */
export function resolveFilterYear(availableYears, preferredYear = getStoredFilterYear()) {
  if (availableYears?.length) {
    if (availableYears.includes(preferredYear)) return preferredYear;
    return availableYears[0];
  }
  return preferredYear;
}
