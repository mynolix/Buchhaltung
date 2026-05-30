import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';

const emptyForm = { name: '', email: '', password: '', role: 'member' };

export default function Users() {
  const { user } = useAuth();
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  async function load() {
    try {
      setUsers(await api.listUsers());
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
      await api.createUser(form);
      setForm(emptyForm);
      setMsg('Benutzer angelegt.');
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggleActive(u) {
    try {
      await api.setUserActive(u.id, !u.active);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function remove(u) {
    if (!window.confirm(`Benutzer „${u.email}" wirklich löschen?`)) return;
    try {
      await api.deleteUser(u.id);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="page">
      <div className="page-header">
        <h1 className="page-title">Benutzer</h1>
        <p className="page-subtitle">Benutzer Ihres Mandanten „{user?.tenantName}"</p>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {msg && <div className="alert alert-success">{msg}</div>}

      <div className="card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>E-Mail</th>
              <th>Rolle</th>
              <th>Status</th>
              <th>Letzter Login</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.name || '—'}</td>
                <td>{u.email}</td>
                <td>
                  <span className="badge">{u.role}</span>
                </td>
                <td>{u.active ? 'aktiv' : 'gesperrt'}</td>
                <td>{u.last_login_at || '—'}</td>
                <td className="text-right">
                  {u.id !== user?.id && (
                    <>
                      <button className="btn-link" onClick={() => toggleActive(u)}>
                        {u.active ? 'Sperren' : 'Aktivieren'}
                      </button>
                      <button className="btn-link btn-link-danger" onClick={() => remove(u)}>
                        Löschen
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2 className="card-title">Neuen Benutzer anlegen</h2>
        <form onSubmit={onCreate} className="form-grid">
          <label className="field">
            Name
            <input
              className="input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label className="field">
            E-Mail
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
          <label className="field">
            Rolle
            <select
              className="input"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            >
              <option value="member">Mitarbeiter</option>
              <option value="owner">Inhaber</option>
            </select>
          </label>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary">
              Benutzer anlegen
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
