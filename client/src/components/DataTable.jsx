import { isColumnSortable, useDataTable } from '../hooks/useDataTable.js';

/**
 * Tabelle mit klickbarer Spalten-Sortierung und optionalen Spaltenfiltern.
 *
 * @param {object[]} data
 * @param {object[]} columns — id, label, sortable?, filterable?, sortType?, align?, className?, headerClassName?, getValue?, getFilterText?, render(row)
 * @param {function} renderRow — (row) => ReactNode (z. B. <tr>…</tr> oder Fragment)
 * @param {string|function} rowKey
 * @param {string} emptyMessage
 * @param {React.ReactNode} [footer] — z. B. <tfoot>…</tfoot>
 * @param {string} [className]
 */
export default function DataTable({
  data,
  columns,
  renderRow,
  rowKey = 'id',
  emptyMessage = 'Keine Einträge',
  footer = null,
  className = 'w-full',
  defaultSort = null,
  showFilterRow = true,
  stickyHeader = false
}) {
  const dt = useDataTable(data, columns, { defaultSort });
  const { rows, sortKey, sortDir, filters, setFilter, toggleSort, hasActiveFilters, totalCount } = dt;

  const filterable = showFilterRow && columns.some((c) => c.filterable);
  const colSpan = columns.length;

  const keyOf = (row, index) =>
    typeof rowKey === 'function' ? rowKey(row, index) : row[rowKey] ?? index;

  return (
    <div className="overflow-x-auto">
      {hasActiveFilters && totalCount > rows.length && (
        <p className="text-xs text-slate-500 mb-2 px-1">
          {rows.length} von {totalCount} Einträgen (gefiltert)
        </p>
      )}
      <table className={className}>
        <thead className={stickyHeader ? 'sticky top-0 z-10' : undefined}>
          <tr>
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
          {rows.map((row, index) => renderRow(row, index, keyOf(row, index)))}
        </tbody>
        {footer}
      </table>
    </div>
  );
}

/** Spalten-Definitionen für häufige Seiten (Export für konsistente Sort-Felder). */
export { useDataTable };
