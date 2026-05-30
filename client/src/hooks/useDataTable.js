import { useMemo, useState, useCallback } from 'react';

function cellText(row, col) {
  if (col.getFilterText) return String(col.getFilterText(row) ?? '');
  const v = col.getValue ? col.getValue(row) : row[col.id];
  if (v == null || v === '') return '';
  return String(v);
}

function cellSortValue(row, col) {
  if (col.getValue) return col.getValue(row);
  return row[col.id];
}

/** Gleiche Regel wie in DataTable.jsx für klickbare Spaltenköpfe */
export function isColumnSortable(col) {
  if (!col?.id || String(col.id).startsWith('_')) return false;
  if (col.sortable === true) return true;
  if (col.sortable === false) return false;
  return true;
}

function compareValues(a, b, sortType) {
  const emptyA = a == null || a === '';
  const emptyB = b == null || b === '';
  if (emptyA && emptyB) return 0;
  if (emptyA) return 1;
  if (emptyB) return -1;

  if (sortType === 'number') {
    return Number(a) - Number(b);
  }
  if (sortType === 'date') {
    return String(a).localeCompare(String(b));
  }
  return String(a).localeCompare(String(b), 'de', { numeric: true, sensitivity: 'base' });
}

/**
 * Client-seitige Sortierung und Spaltenfilter für Tabellen.
 */
export function useDataTable(data, columns, options = {}) {
  const { defaultSort } = options;
  const [sortKey, setSortKey] = useState(defaultSort?.id ?? null);
  const [sortDir, setSortDir] = useState(defaultSort?.dir ?? 'asc');
  const [filters, setFilters] = useState({});

  const setFilter = useCallback((id, value) => {
    setFilters((prev) => ({ ...prev, [id]: value }));
  }, []);

  const clearFilters = useCallback(() => setFilters({}), []);

  const toggleSort = useCallback(
    (id) => {
      const col = columns.find((c) => c.id === id);
      if (!isColumnSortable(col)) return;
      if (sortKey === id) {
        setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortKey(id);
        setSortDir('asc');
      }
    },
    [columns, sortKey]
  );

  const hasActiveFilters = useMemo(
    () => Object.values(filters).some((v) => String(v ?? '').trim() !== ''),
    [filters]
  );

  const rows = useMemo(() => {
    let list = Array.isArray(data) ? [...data] : [];

    for (const col of columns) {
      if (!col.filterable) continue;
      const q = String(filters[col.id] ?? '').trim().toLowerCase();
      if (!q) continue;
      list = list.filter((row) => cellText(row, col).toLowerCase().includes(q));
    }

    if (sortKey) {
      const col = columns.find((c) => c.id === sortKey);
      if (isColumnSortable(col)) {
        const type = col.sortType || 'string';
        const dir = sortDir === 'desc' ? -1 : 1;
        list.sort((ra, rb) => {
          const cmp = compareValues(cellSortValue(ra, col), cellSortValue(rb, col), type);
          return cmp * dir;
        });
      }
    }

    return list;
  }, [data, columns, filters, sortKey, sortDir]);

  return {
    rows,
    sortKey,
    sortDir,
    filters,
    setFilter,
    clearFilters,
    toggleSort,
    hasActiveFilters,
    totalCount: Array.isArray(data) ? data.length : 0,
    filteredCount: rows.length
  };
}
