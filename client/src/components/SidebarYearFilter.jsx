import YearFilterSelect from './YearFilterSelect.jsx';
import { useFilterYear } from '../FilterYearContext.jsx';

export default function SidebarYearFilter() {
  const { filterYear, applyFilterYear, yearOptions, yearOptionsLoading, showFilter } = useFilterYear();

  if (!showFilter) {
    return (
      <div className="nav-brand-meta">
        <span className="nav-brand-sub">EÜR · SKR03</span>
      </div>
    );
  }

  return (
    <div className="nav-brand-meta">
      <span className="nav-brand-sub">EÜR · SKR03 ·</span>
      <YearFilterSelect
        variant="sidebar-inline"
        value={filterYear}
        onChange={applyFilterYear}
        years={yearOptions}
        loading={yearOptionsLoading}
      />
    </div>
  );
}
