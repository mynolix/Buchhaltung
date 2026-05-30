export default function YearFilterSelect({
  value,
  onChange,
  years,
  loading,
  label = 'Jahr',
  variant = 'default'
}) {
  const isSidebarInline = variant === 'sidebar-inline';
  const isSidebar = variant === 'sidebar' || isSidebarInline;
  const labelClass = isSidebar && !isSidebarInline ? 'nav-year-label' : 'label';
  const selectClass = isSidebarInline
    ? 'nav-year-select-inline'
    : isSidebar
      ? 'nav-year-select'
      : 'input w-28 font-semibold';
  const selectEmptyClass = isSidebarInline
    ? 'nav-year-select-inline opacity-60'
    : isSidebar
      ? 'nav-year-select text-slate-300'
      : 'input w-36 text-slate-500';

  if (loading) {
    if (isSidebarInline) {
      return (
        <select className={selectClass} disabled aria-label="Jahre werden geladen">
          <option>…</option>
        </select>
      );
    }
    return (
      <div>
        {!isSidebarInline && <label className={labelClass}>{label}</label>}
        <select className={selectClass} disabled aria-label="Jahre werden geladen">
          <option>…</option>
        </select>
      </div>
    );
  }

  if (!years?.length) {
    if (isSidebarInline) {
      return (
        <select className={selectEmptyClass} disabled title="Keine Jahre mit Daten">
          <option>—</option>
        </select>
      );
    }
    return (
      <div>
        <label className={labelClass}>{label}</label>
        <select
          className={selectEmptyClass}
          disabled
          aria-label="Keine Jahre mit Belegdatum"
          title="Es gibt noch keine Einträge mit Datum in diesem Bereich"
        >
          <option>— keine Daten —</option>
        </select>
      </div>
    );
  }

  const selectValue = years.includes(value) ? value : years[0];

  const selectEl = (
    <select
      className={selectClass}
      value={selectValue}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label="Geschäftsjahr filtern"
    >
      {years.map((y) => (
        <option key={y} value={y}>
          {y}
        </option>
      ))}
    </select>
  );

  if (isSidebarInline) return selectEl;

  return (
    <div>
      <label className={labelClass}>{label}</label>
      {selectEl}
    </div>
  );
}
