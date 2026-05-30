import { useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(email.trim(), password);
    } catch (err) {
      setError(err.message || 'Anmeldung fehlgeschlagen');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-brand">
          <div className="login-logo">€</div>
          <div>
            <div className="login-title">Buchhaltung</div>
            <div className="login-subtitle">EÜR · SKR03 · Mehrmandantenfähig</div>
          </div>
        </div>

        <form onSubmit={onSubmit} className="login-form">
          <label className="login-label">
            E-Mail
            <input
              type="email"
              autoComplete="username"
              className="login-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
            />
          </label>
          <label className="login-label">
            Passwort
            <input
              type="password"
              autoComplete="current-password"
              className="login-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>

          {error && <div className="login-error">{error}</div>}

          <button type="submit" className="login-button" disabled={busy}>
            {busy ? 'Anmelden …' : 'Anmelden'}
          </button>
        </form>

        <div className="login-footer">Zugang vom Administrator? Bitte dort erfragen.</div>
      </div>
    </div>
  );
}
