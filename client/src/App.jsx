import { NavLink, Route, Routes, Navigate } from 'react-router-dom';
import { FilterYearProvider } from './FilterYearContext.jsx';
import SidebarYearFilter from './components/SidebarYearFilter.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Expenses from './pages/Expenses.jsx';
import Invoices from './pages/Invoices.jsx';
import Payments from './pages/Payments.jsx';
import DirectIncomes from './pages/DirectIncomes.jsx';
import Report from './pages/Report.jsx';
import Customers from './pages/Customers.jsx';
import Settings from './pages/Settings.jsx';

const navItems = [
  { to: '/', label: 'Dashboard' },
  { to: '/belegerfassung', label: 'Belegerfassung' },
  {
    label: 'Rechnungen',
    to: '/rechnungen',
    children: [{ to: '/rechnungen/umsaetze-ohne-rechnung', label: 'Umsätze ohne Rechnung' }]
  },
  { to: '/kunden', label: 'Kunden' },
  { to: '/zahlungen', label: 'Zahlungseingänge' },
  { to: '/euer', label: 'EÜR-Bericht' },
  { to: '/einstellungen', label: 'Einstellungen' }
];

function NavItem({ item }) {
  if (item.children) {
    return (
      <div className="nav-group">
        <NavLink
          to={item.to}
          end
          className={({ isActive }) => (isActive ? 'nav-link-active' : 'nav-link')}
        >
          {item.label}
        </NavLink>
        {item.children.map((child) => (
          <NavLink
            key={child.to}
            to={child.to}
            className={({ isActive }) => (isActive ? 'nav-link-child-active' : 'nav-link-child')}
          >
            {child.label}
          </NavLink>
        ))}
      </div>
    );
  }

  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      className={({ isActive }) => (isActive ? 'nav-link-active' : 'nav-link')}
    >
      {item.label}
    </NavLink>
  );
}

export default function App() {
  return (
    <FilterYearProvider>
      <div className="min-h-screen flex">
        <aside className="nav-aside">
          <div className="nav-brand">
            <div className="nav-brand-title">Buchhaltung</div>
            <SidebarYearFilter />
          </div>
          <nav className="flex-1 py-3">
            {navItems.map((item) => (
              <NavItem key={item.to || item.label} item={item} />
            ))}
          </nav>
          <div className="nav-footer">
            Zufluss-/Abflussprinzip · §4 III EStG
          </div>
        </aside>

        <main className="main-content">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/belegerfassung" element={<Expenses />} />
            <Route path="/ausgaben" element={<Navigate to="/belegerfassung" replace />} />
            <Route path="/rechnungen" element={<Invoices />} />
            <Route path="/rechnungen/umsaetze-ohne-rechnung" element={<DirectIncomes />} />
            <Route path="/einnahmen" element={<Navigate to="/rechnungen" replace />} />
            <Route path="/kunden" element={<Customers />} />
            <Route path="/zahlungen" element={<Payments />} />
            <Route path="/euer" element={<Report />} />
            <Route path="/einstellungen" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </main>
      </div>
    </FilterYearProvider>
  );
}
