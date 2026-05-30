import { useMemo } from 'react';
import { isColumnSortable, useDataTable } from '../hooks/useDataTable.js';

/**
 * Tabelle mit klickbarer Spalten-Sortierung und optionalen Spaltenfiltern.
 *
 * @param {object[]} data
 * @param {object[]} columns — id, label, sortable?, filterable?, sortType?, align?, className?, headerClassName?, getValue?, getFilterText?, render(row)
 * @param {function} renderRow — (row, index, key, selection?) => ReactNode; selection: { selected, toggle }
 * @param {string|function} rowKey
 * @param {string} emptyMessage
 * @param {React.ReactNode} [footer] — z. B. <tfoot>…</tfoot>
 * @param {function} [summaryRow] — (rows) => ReactNode; erhält die aktuell sichtbaren (gefilterten/sortierten) Zeilen und wird in einem <tfoot> als Summenzeile gerendert
 * @param {string} [className]
 * @param {boolean} [selectable] — Checkbox-Spalte + Auswahl
 * @param {Array<string|number>} [selectedIds]
 * @param {function} [onSelectionChange] — (ids: Array) => void
 */
export default function DataTable({
  data,
  columns,
  renderRow,
  rowKey = 'id',
  emptyMessage = 'Keine Einträge',
  footer = null,
  summaryRow = null,
  className = 'w-full',
  defaultSort = null,
  showFilterRow = true,
  stickyHeader = false,
  selectable = false,
  selectedIds = [],
  onSelectionChange
}) {
  const dt = useDataTable(data, columns, { defaultSort });
  const { rows, sortKey, sortDir, filters, setFilter, toggleSort, hasActiveFilters, totalCount } = dt;

  const filterable = showFilterRow && columns.some((c) => c.filterable);
  const colSpan = columns.length + (selectable ? 1 : 0);

  const keyOf = (row, index) =>
    typeof rowKey === 'function' ? rowKey(row, index) : row[rowKey] ?? index;

  const selectedSet = useMemo(() => new Set(selectedIds.map(String)), [selectedIds]);

  const visibleKeys = useMemo(
    () => rows.map((row, index) => String(keyOf(row, index))),
    [rows, rowKey]
  );

  const allVisibleSelected =
    visibleKeys.length > 0 && visibleKeys.every((k) => selectedSet.has(k));
  const someVisibleSelected =
    visibleKeys.some((k) => selectedSet.has(k)) && !allVisibleSelected;

  function setSelected(nextIds) {
    onSelectionChange?.(nextIds);
  }

  function toggleKey(key) {
    const k = String(key);
    if (selectedSet.has(k)) {
      setSelected(selectedIds.filter((id) => String(id) !== k));
    } else {
      setSelected([...selectedIds, key]);
    }
  }

  function toggleAllVisible() {
    if (allVisibleSelected) {
      const visible = new Set(visibleKeys);
      setSelected(selectedIds.filter((id) => !visible.has(String(id))));
    } else {
      const byKey = new Map();
      for (const id of selectedIds) byKey.set(String(id), id);
      rows.forEach((row, index) => {
        const key = keyOf(row, index);
        byKey.set(String(key), key);
      });
      setSelected([...byKey.values()]);
    }
  }

  return (
    <div className="overflow-x-auto">
      {hasActiveFilters && totalCount > rows.length && (
        <p className="text-xs text-slate-500 mb-2 px-1">
          {rows.length} von {totalCount} Einträgen (gefiltert)
        </p>
      )}
      <table className={className}>
        <thead className={stickyHeader ? 'sticky top-0 z-10 bg-slate-100' : undefined}>
          <tr>
            {selectable && (
              <th className="table-th w-10">
                <input
                  type="checkbox"
                  className="rounded border-slate-300"
                  checked={allVisibleSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = someVisibleSelected;
                  }}
                  onChange={toggleAllVisible}
                  aria-label="Alle sichtbaren Zeilen auswählen"
                  title="Alle sichtbaren Zeilen auswählen"
                />
              </th>
            )}
            {columns.map((col) => {
              const align = col.align === 'right' ? 'text-right' : '';
              const sortable = isColumnSortable(col);
              const active = sortKey === col.id;
              const thInner = (
                <>
                  <span>{col.label}</span>
                  {sortable && (
                    <span className="table-sort-icon" aria-hidden="true">
                      {active ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ' ⇅'}
                    </span>
                  )}
                </>
              );
              return (
                <th
                  key={col.id}
                  className={`table-th ${align} ${col.headerClassName || ''} ${sortable ? 'table-th-sortable' : ''}`}
                  aria-sort={
                    sortable && active ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined
                  }
                  aria-label={col.ariaLabel || col.label || undefined}
                >
                  {sortable ? (
                    <button
                      type="button"
                      className={`table-th-btn ${align}`}
                      onClick={() => toggleSort(col.id)}
                      title={`Sortieren nach ${col.label}`}
                    >
                      {thInner}
                    </button>
                  ) : (
                    col.label ? <span className="table-th-label">{thInner}</span> : null
                  )}
                </th>
              );
            })}
          </tr>
          {filterable && (
            <tr className="table-filter-row">
              {selectable && <th className="table-th-filter" />}
              {columns.map((col) => (
                <th key={`f-${col.id}`} className={`table-th-filter ${col.headerClassName || ''}`}>
                  {col.filterable ? (
                    <input
                      type="search"
                      className="table-filter-input"
                      placeholder="Filter…"
                      value={filters[col.id] ?? ''}
                      onChange={(e) => setFilter(col.id, e.target.value)}
                      aria-label={`${col.label} filtern`}
                    />
                  ) : null}
                </th>
              ))}
            </tr>
          )}
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={colSpan} className="px-3 py-8 text-center text-sm text-slate-400">
                {hasActiveFilters ? 'Keine Treffer für die Filter' : emptyMessage}
              </td>
            </tr>
          )}
          {rows.map((row, index) => {
            const key = keyOf(row, index);
            const selection = selectable
              ? {
                  selected: selectedSet.has(String(key)),
                  toggle: () => toggleKey(key)
                }
              : undefined;
            return renderRow(row, index, key, selection);
          })}
        </tbody>
        {footer}
        {summaryRow && rows.length > 0 && <tfoot>{summaryRow(rows)}</tfoot>}
      </table>
    </div>
  );
}

/** Spalten-Definitionen für häufige Seiten (Export für konsistente Sort-Felder). */
export { useDataTable };
