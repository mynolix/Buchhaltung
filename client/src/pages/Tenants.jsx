import { useEffect, useState } from 'react';
import { api } from '../api.js';

const emptyForm = { tenantName: '', name: '', email: '', password: '' };

export default function Tenants() {
  const [tenants, setTenants] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  async function load() {
    try {
      setTenants(await api.listTenants());
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function onCreate(e) {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      const res = await api.createTenant(form);
      setForm(emptyForm);
      setMsg(`Mandant „${res.tenant.name}" mit Inhaber „${res.user.email}" angelegt.`);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="page">
      <div className="page-header">
        <h1 className="page-title">Mandanten</h1>
        <p className="page-subtitle">
          Mandantenverwaltung (Administrator) — jeder Mandant hat strikt getrennte Daten.
        </p>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {msg && <div className="alert alert-success">{msg}</div>}

      <div className="card">
        <table className="data-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Mandant</th>
              <th>Benutzer</th>
              <th>Status</th>
              <th>Angelegt</th>
            </tr>
          </thead>
          <tbody>
            {tenants.map((t) => (
              <tr key={t.id}>
                <td>{t.id}</td>
                <td>{t.name}</td>
                <td>{t.user_count}</td>
                <td>{t.active ? 'aktiv' : 'inaktiv'}</td>
                <td>{t.created_at}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2 className="card-title">Neuen Mandanten + Inhaber anlegen</h2>
        <form onSubmit={onCreate} className="form-grid">
          <label className="field">
            Mandantenname
            <input
              className="input"
              value={form.tenantName}
              onChange={(e) => setForm({ ...form, tenantName: e.target.value })}
              required
            />
          </label>
          <label className="field">
            Inhaber-Name
            <input
              className="input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label className="field">
            Inhaber-E-Mail
            <input
              type="email"
              className="input"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
          </label>
          <label className="field">
            Passwort (min. 8 Zeichen)
            <input
              type="text"
              className="input"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              required
            />
          </label>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary">
              Mandant anlegen
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
