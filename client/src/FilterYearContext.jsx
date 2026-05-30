import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from './api.js';
import { getStoredFilterYear, resolveFilterYear, saveFilterYear } from './filterYear.js';

const FilterYearContext = createContext(null);

const YEAR_ROUTES = [
  { prefix: '/notizen', fetch: () => api.checklistYears() },
  { prefix: '/rechnungen/umsaetze-ohne-rechnung', fetch: () => api.paymentYears() },
  { prefix: '/belegerfassung', fetch: () => api.expenseYears() },
  { prefix: '/rechnungen', fetch: () => api.invoiceYears() },
  { prefix: '/zahlungen', fetch: () => api.paymentYears() },
  { prefix: '/euer', fetch: () => api.eurYears() },
  { prefix: '/', fetch: () => api.eurYears(), exact: true }
];

const HIDE_PREFIXES = ['/kunden', '/einstellungen', '/girostar'];

function fetchYearsForPath(pathname) {
  if (pathname === '/') return YEAR_ROUTES.find((r) => r.exact)?.fetch;
  const match = YEAR_ROUTES.filter((r) => !r.exact && pathname.startsWith(r.prefix)).sort(
    (a, b) => b.prefix.length - a.prefix.length
  )[0];
  return match?.fetch;
}

export function FilterYearProvider({ children }) {
  const { pathname } = useLocation();
  const [filterYear, setFilterYear] = useState(() => getStoredFilterYear());
  const [yearOptions, setYearOptions] = useState(null);
  const [loading, setLoading] = useState(false);

  const showFilter = useMemo(
    () => !HIDE_PREFIXES.some((p) => pathname.startsWith(p)),
    [pathname]
  );

  const applyFilterYear = useCallback((y) => {
    saveFilterYear(y);
    setFilterYear(y);
  }, []);

  const refreshYearOptions = useCallback(async () => {
    const fetcher = fetchYearsForPath(pathname);
    if (!fetcher) {
      setYearOptions([]);
      return;
    }
    setLoading(true);
    try {
      const years = await fetcher();
      setYearOptions(years);
      const y = resolveFilterYear(years);
      saveFilterYear(y);
      setFilterYear(y);
    } catch {
      setYearOptions([]);
    } finally {
      setLoading(false);
    }
  }, [pathname]);

  useEffect(() => {
    if (!showFilter) {
      setYearOptions(null);
      return;
    }
    refreshYearOptions();
  }, [showFilter, refreshYearOptions]);

  const value = useMemo(
    () => ({
      filterYear,
      applyFilterYear,
      yearOptions,
      yearOptionsLoading: loading,
      showFilter,
      refreshYearOptions
    }),
    [filterYear, applyFilterYear, yearOptions, loading, showFilter, refreshYearOptions]
  );

  return <FilterYearContext.Provider value={value}>{children}</FilterYearContext.Provider>;
}

export function useFilterYear() {
  const ctx = useContext(FilterYearContext);
  if (!ctx) throw new Error('useFilterYear muss innerhalb von FilterYearProvider verwendet werden');
  return ctx;
}
