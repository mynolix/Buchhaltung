import { useState, useRef, useEffect } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { api } from '../api.js';

function initials(user) {
  const base = (user?.name || user?.email || '?').trim();
  const parts = base.split(/[\s@.]+/).filter(Boolean);
  return (parts[0]?.[0] || '?').toUpperCase() + (parts[1]?.[0] || '').toUpperCase();
}

function ChangePasswordModal({ onClose }) {
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    try {
      await api.changePassword(oldPw, newPw);
      setDone(true);
      setTimeout(onClose, 1200);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2 className="card-title">Passwort ändern</h2>
        {done ? (
          <div className="alert alert-success">Passwort geändert.</div>
        ) : (
          <form onSubmit={submit} className="form-grid-1">
            <label className="field">
              Aktuelles Passwort
              <input
                type="password"
                className="input"
                value={oldPw}
                onChange={(e) => setOldPw(e.target.value)}
                required
              />
            </label>
            <label className="field">
              Neues Passwort (min. 8 Zeichen)
              <input
                type="password"
                className="input"
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                required
              />
            </label>
            {error && <div className="alert alert-error">{error}</div>}
            <div className="form-actions">
              <button type="button" className="btn" onClick={onClose}>
                Abbrechen
              </button>
              <button type="submit" className="btn btn-primary">
                Speichern
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function Topbar() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [pwModal, setPwModal] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const onClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  return (
    <header className="topbar">
      <div className="topbar-tenant">
        <span className="topbar-tenant-label">Mandant</span>
        <span className="topbar-tenant-name">{user?.tenantName}</span>
      </div>

      <div className="topbar-account" ref={ref}>
        <button className="account-trigger" onClick={() => setOpen((v) => !v)}>
          <span className="account-avatar">{initials(user)}</span>
          <span className="account-meta">
            <span className="account-name">{user?.name || user?.email}</span>
            <span className="account-role">{user?.role}</span>
          </span>
          <span className="account-caret">▾</span>
        </button>

        {open && (
          <div className="account-menu">
            <div className="account-menu-head">
              <div className="account-name">{user?.name || '—'}</div>
              <div className="account-email">{user?.email}</div>
            </div>
            <button
              className="account-menu-item"
              onClick={() => {
                setPwModal(true);
                setOpen(false);
              }}
            >
              Passwort ändern
            </button>
            <button className="account-menu-item account-menu-item-danger" onClick={logout}>
              Abmelden
            </button>
          </div>
        )}
      </div>

      {pwModal && <ChangePasswordModal onClose={() => setPwModal(false)} />}
    </header>
  );
}
