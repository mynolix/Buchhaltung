import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import DataTable from '../components/DataTable.jsx';
import { useAuth } from '../auth/AuthContext.jsx';

const ACCOUNT_TABLE_COLUMNS = [
  { id: 'code', label: 'Code', filterable: true, getValue: (a) => a.code },
  { id: 'name', label: 'Name', filterable: true, getValue: (a) => a.name },
  { id: 'type', label: 'Typ', filterable: true, getValue: (a) => a.type },
  { id: '_actions', label: 'Aktionen', align: 'right', sortable: false, filterable: false }
];

export default function Settings() {
  const { isOwner } = useAuth();
  const importInputRef = useRef(null);
  const [dataMsg, setDataMsg] = useState(null);
  const [dataErr, setDataErr] = useState(null);
  const [dataBusy, setDataBusy] = useState(false);
  const [settings, setSettings] = useState({});
  const [banks, setBanks] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [newBank, setNewBank] = useState({ name: '', account_code: '' });
  const [newAccount, setNewAccount] = useState({ code: '', name: '', type: 'ausgabe', sort: 999 });
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);
  const [accountsFormMsg, setAccountsFormMsg] = useState(null);
  const [banksFormMsg, setBanksFormMsg] = useState(null);
  /** null | Sachkonto-Code beim Inline-Edit */
  const [editAccountCode, setEditAccountCode] = useState(null);
  const [editAccountName, setEditAccountName] = useState('');
  const [editAccountType, setEditAccountType] = useState('ausgabe');

  useEffect(() => {
    reload().catch((e) => setError(e.message));
  }, []);

  async function reload() {
    const [s, b, a] = await Promise.all([api.settings(), api.banks(), api.accounts()]);
    setSettings(s);
    setBanks(b);
    setAccounts(a);
  }

  async function saveSettings(e) {
    e.preventDefault();
    setError(null);
    try {
      await api.updateSettings(settings);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError(e.message);
    }
  }

  async function addBank(e) {
    e.preventDefault();
    setBanksFormMsg(null);
    setError(null);
    if (!newBank.name) return;
    try {
      await api.createBank(newBank);
      setNewBank({ name: '', account_code: '' });
      setBanksFormMsg('Bank gespeichert.');
      setTimeout(() => setBanksFormMsg(null), 2500);
      await reload();
    } catch (err) {
      setBanksFormMsg(err.message);
    }
  }

  async function delBank(id) {
    if (!confirm('Bank deaktivieren?')) return;
    setBanksFormMsg(null);
    setError(null);
    try {
      await api.deleteBank(id);
      await reload();
    } catch (e) {
      setBanksFormMsg(e.message);
    }
  }

  async function addAccount(e) {
    e.preventDefault();
    setAccountsFormMsg(null);
    setError(null);
    if (!newAccount.code || !newAccount.name) return;
    try {
      await api.createAccount(newAccount);
      setNewAccount({ code: '', name: '', type: 'ausgabe', sort: 999 });
      setAccountsFormMsg('Konto gespeichert.');
      setTimeout(() => setAccountsFormMsg(null), 2500);
      await reload();
    } catch (err) {
      setAccountsFormMsg(err.message);
    }
  }

  async function handleExport() {
    setDataErr(null);
    setDataMsg(null);
    setDataBusy(true);
    try {
      const { filename } = await api.exportData();
      setDataMsg(`Export erstellt: ${filename}`);
      setTimeout(() => setDataMsg(null), 4000);
    } catch (e) {
      setDataErr(e.message);
    } finally {
      setDataBusy(false);
    }
  }

  async function handleImportFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDataErr(null);
    setDataMsg(null);
    if (
      !confirm(
        'Achtung: Der Import ERSETZT alle vorhandenen Daten dieses Mandanten ' +
          '(Konten, Banken, Buchungen, Einstellungen) durch den Inhalt der Datei.\n\n' +
          'Wirklich fortfahren?'
      )
    )
      return;
    setDataBusy(true);
    try {
      const res = await api.importData(file);
      const total = Object.values(res.imported || {}).reduce((a, b) => a + Number(b || 0), 0);
      setDataMsg(`Import erfolgreich: ${total} Datensätze übernommen.`);
      await reload();
      setTimeout(() => setDataMsg(null), 5000);
    } catch (err) {
      setDataErr(err.message);
    } finally {
      setDataBusy(false);
    }
  }

  /** Kontocodes konsistent als String vergleichen (JSON/API kann Zahlen liefern). */
  function accountCodeStr(c) {
    return String(c ?? '').trim();
  }

  async function delAccount(code) {
    if (!confirm(`Konto ${code} deaktivieren?`)) return;
    setAccountsFormMsg(null);
    setError(null);
    try {
      await api.deleteAccount(code);
      const key = accountCodeStr(code);
      if (editAccountCode === key) {
        setEditAccountCode(null);
        setEditAccountName('');
      }
      await reload();
    } catch (e) {
      setAccountsFormMsg(e.message);
    }
  }

  function startEditAccount(a) {
    setAccountsFormMsg(null);
    setEditAccountCode(accountCodeStr(a.code));
    setEditAccountName(typeof a.name === 'string' ? a.name : String(a.name ?? ''));
    setEditAccountType(a.type);
  }

  function cancelEditAccount() {
    setEditAccountCode(null);
    setEditAccountName('');
  }

  async function saveEditAccount(e) {
    e.preventDefault();
    if (!editAccountCode || !editAccountName.trim()) return;
    setAccountsFormMsg(null);
    setError(null);
    try {
      await api.updateAccount(editAccountCode, {
        name: editAccountName.trim(),
        type: editAccountType
      });
      setEditAccountCode(null);
      setEditAccountName('');
      setAccountsFormMsg('Konto aktualisiert.');
      setTimeout(() => setAccountsFormMsg(null), 2500);
      await reload();
    } catch (err) {
      setAccountsFormMsg(err.message);
    }
  }

  return (
    <div>
      <header className="mb-6">
        <h1 className="page-title">Einstellungen</h1>
        <p className="page-lead">Firmendaten für den EÜR-Report, Banken / Kassen, SKR03-Kontenrahmen</p>
      </header>

      {error && (
        <div className="alert-error" role="alert">
          {error}
        </div>
      )}

      {/* Firmendaten */}
      <section className="card p-5 mb-6">
        <h2 className="section-title">Firmendaten (PDF)</h2>
        <form onSubmit={saveSettings} className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[
            ['firma_name', 'Firma / Name'],
            ['firma_strasse', 'Straße + Hausnr.'],
            ['firma_plz_ort', 'PLZ + Ort'],
            ['firma_steuernr', 'Steuernummer'],
            ['firma_ustid', 'USt-IdNr.']
          ].map(([k, label]) => (
            <div key={k}>
              <label className="label">{label}</label>
              <input className="input" value={settings[k] || ''}
                onChange={(e) => setSettings({ ...settings, [k]: e.target.value })} />
            </div>
          ))}
          <div className="md:col-span-2 flex items-center gap-3">
            <button className="btn-primary">Speichern</button>
            {saved && <span className="text-sm text-emerald-600">Gespeichert</span>}
          </div>
        </form>
      </section>

      {/* Datensicherung (Export / Import) */}
      <section className="card p-5 mb-6">
        <h2 className="section-title">Datensicherung (Export / Import)</h2>
        <p className="text-xs text-slate-600 mb-3 leading-relaxed">
          Exportiert <strong>alle Daten dieses Mandanten</strong> (Kontenrahmen, Banken, Einstellungen,
          Ausgaben, Rechnungen, Zahlungen, sonstige Einnahmen, Kunden, Checklisten) als JSON-Datei.
          Diese Datei lässt sich auf einer anderen Instanz wieder importieren.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn-secondary" onClick={handleExport} disabled={dataBusy}>
            {dataBusy ? 'Bitte warten…' : 'Daten exportieren (JSON)'}
          </button>

          {isOwner ? (
            <>
              <input
                ref={importInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={handleImportFile}
              />
              <button
                type="button"
                className="btn-primary"
                onClick={() => importInputRef.current?.click()}
                disabled={dataBusy}
              >
                Daten importieren…
              </button>
              <span className="text-xs text-rose-700">
                Import ersetzt die vorhandenen Daten dieses Mandanten.
              </span>
            </>
          ) : (
            <span className="text-xs text-slate-500">
              Import ist nur für Mandanten-Inhaber/Administratoren verfügbar.
            </span>
          )}
        </div>
        {dataMsg && <p className="mt-3 text-sm text-emerald-700">{dataMsg}</p>}
        {dataErr && <p className="mt-3 text-sm text-rose-700 whitespace-pre-line">{dataErr}</p>}
      </section>

      <section className="card p-5 mb-6">
        <h2 className="section-title">DATEV-Export</h2>
        <p className="text-xs text-subtle mb-3 leading-relaxed">
          Stammdaten für den Buchungsstapel (EXTF). Buchungen werden aus Zahlungseingängen, sonstigen Zuflüssen und
          Ausgaben im gewählten Zeitraum erzeugt (Zufluss-/Abflussprinzip wie in der EÜR).
        </p>
        <form onSubmit={saveSettings} className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[
            ['datev_berater_nr', 'Beraternummer'],
            ['datev_mandant_nr', 'Mandantennummer'],
            ['datev_skr', 'SKR (03 oder 04)'],
            ['datev_konto_ust19', 'Konto USt 19 % (z. B. 1776)'],
            ['datev_konto_ust7', 'Konto USt 7 %'],
            ['datev_konto_vst19', 'Konto Vorsteuer 19 % (z. B. 1576)'],
            ['datev_konto_vst7', 'Konto Vorsteuer 7 %'],
            ['datev_bu_ust19', 'BU-Schlüssel USt 19 % (optional)'],
            ['datev_bu_vst19', 'BU-Schlüssel Vorsteuer 19 % (optional)']
          ].map(([k, label]) => (
            <div key={k}>
              <label className="label">{label}</label>
              <input className="input" value={settings[k] || ''}
                onChange={(e) => setSettings({ ...settings, [k]: e.target.value })} />
            </div>
          ))}
          <div className="md:col-span-2 flex items-center gap-3">
            <button className="btn-primary">Speichern</button>
            {saved && <span className="text-sm text-emerald-600">Gespeichert</span>}
          </div>
        </form>
      </section>

      {/* Banken */}
      <section className="card p-5 mb-6">
        <h2 className="section-title">Banken / Kassen</h2>
        <p className="text-xs text-slate-600 mb-3 leading-relaxed">
          Jede Bank oder Kasse wird mit einem <strong>Bestandskonto</strong> aus dem SKR03‑Kontenrahmen verknüpft (z. B. 1200, 1201, 1000).
          Neue Girokonten legen Sie bitte zuerst unten im Kontenrahmen mit Typ <strong>„Bestand (Bank/Kasse)“</strong> an – nur dann erscheinen sie hier in der Liste.
        </p>
        <ul className="divide-y divide-slate-100 mb-4">
          {banks.map((b) => (
            <li key={b.id} className="flex items-center justify-between py-2">
              <div>
                <div className="font-medium">{b.name}</div>
                <div className="text-xs text-slate-500">Konto {b.account_code || '—'}</div>
              </div>
              <button type="button" onClick={() => delBank(b.id)} className="link-danger">Entfernen</button>
            </li>
          ))}
          {banks.length === 0 && <li className="py-3 text-sm text-slate-400">Keine Banken</li>}
        </ul>
        <form onSubmit={addBank} className="grid grid-cols-1 md:grid-cols-4 gap-2 items-end">
          <div>
            <label className="label">Name</label>
            <input value={newBank.name} onChange={(e) => setNewBank({ ...newBank, name: e.target.value })} className="input" />
          </div>
          <div>
            <label className="label">Bestandskonto</label>
            <select value={newBank.account_code} onChange={(e) => setNewBank({ ...newBank, account_code: e.target.value })} className="input">
              <option value="">—</option>
              {accounts.filter((a) => a.type === 'bestand').map((a) => (
                <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-primary">Hinzufügen</button>
        </form>
        {banksFormMsg && (
          <p className={`mt-2 text-sm ${banksFormMsg.includes('gespeichert') ? 'text-emerald-700' : 'text-rose-700'}`}>{banksFormMsg}</p>
        )}
      </section>

      {/* Konten */}
      <section className="card p-5">
        <h2 className="section-title">SKR03-Kontenrahmen ({accounts.length})</h2>
        <p className="text-xs text-slate-600 mb-3 leading-relaxed">
          Übliche SKR03‑Bereiche: <strong>1000</strong> Kasse, <strong>1200ff.</strong> Bank / Geldkonten. Für mehrere Bankverbindungen eigene Codes (z. B. <strong>1201</strong>, <strong>1202</strong>)
          mit Typ <strong>„Bestand“</strong> verwenden – Ausgaben‑Sachkonten erscheinen nicht in der Bankliste.
        </p>
        <div className="max-h-80 overflow-y-auto border-2 border-slate-200 rounded-lg">
          <DataTable
            data={accounts}
            columns={ACCOUNT_TABLE_COLUMNS}
            className="w-full text-sm"
            rowKey={(a) => accountCodeStr(a.code)}
            emptyMessage="Keine Konten"
            defaultSort={{ id: 'code', dir: 'asc' }}
            stickyHeader
            renderRow={(a) =>
              editAccountCode === accountCodeStr(a.code) ? (
                <tr key={accountCodeStr(a.code)}>
                  <td className="table-td font-mono align-middle">{a.code}</td>
                  <td className="table-td align-middle py-3" colSpan={2}>
                    <form
                      id="edit-account-row-form"
                      onSubmit={saveEditAccount}
                      className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center m-0"
                    >
                      <label className="sr-only">Bezeichnung</label>
                      <input
                        autoFocus
                        className="input py-1.5 text-sm min-w-0 flex-1 max-w-xl"
                        value={editAccountName}
                        onChange={(e) => setEditAccountName(e.target.value)}
                        placeholder="Bezeichnung des Kontos"
                      />
                      <label className="sr-only">Typ</label>
                      <select
                        className="input py-1.5 text-sm shrink-0 w-full sm:w-48"
                        value={editAccountType}
                        onChange={(e) => setEditAccountType(e.target.value)}
                      >
                        <option value="ausgabe">Ausgabe</option>
                        <option value="einnahme">Einnahme</option>
                        <option value="bestand">Bestand</option>
                      </select>
                    </form>
                  </td>
                  <td className="table-td text-right whitespace-nowrap align-middle">
                    <button type="submit" form="edit-account-row-form" className="link-action mr-3">
                      Speichern
                    </button>
                    <button type="button" onClick={cancelEditAccount} className="text-slate-600 hover:underline text-xs">
                      Abbrechen
                    </button>
                  </td>
                </tr>
              ) : (
                <tr key={accountCodeStr(a.code)}>
                  <td className="table-td font-mono">{a.code}</td>
                  <td className="table-td">{a.name}</td>
                  <td className="table-td text-xs uppercase text-slate-500">{a.type}</td>
                  <td className="table-td text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => startEditAccount(a)}
                      className="link-action mr-3"
                    >
                      Bearbeiten
                    </button>
                    <button type="button" onClick={() => delAccount(a.code)} className="link-danger">
                      Entfernen
                    </button>
                  </td>
                </tr>
              )
            }
          />
        </div>

        <form onSubmit={addAccount} className="grid grid-cols-1 md:grid-cols-5 gap-2 items-end mt-4">
          <div>
            <label className="label">Code</label>
            <input value={newAccount.code} onChange={(e) => setNewAccount({ ...newAccount, code: e.target.value })} className="input" />
          </div>
          <div className="md:col-span-2">
            <label className="label">Bezeichnung</label>
            <input value={newAccount.name} onChange={(e) => setNewAccount({ ...newAccount, name: e.target.value })} className="input" />
          </div>
          <div>
            <label className="label">Typ</label>
            <select value={newAccount.type} onChange={(e) => setNewAccount({ ...newAccount, type: e.target.value })} className="input">
              <option value="ausgabe">Ausgabe</option>
              <option value="einnahme">Einnahme</option>
              <option value="bestand">Bestand (Bank/Kasse)</option>
            </select>
          </div>
          <button type="submit" className="btn-primary">Konto hinzufügen</button>
        </form>
        {accountsFormMsg && (
          <p className={`mt-2 text-sm ${accountsFormMsg.includes('gespeichert') ? 'text-emerald-700' : 'text-rose-700'}`}>{accountsFormMsg}</p>
        )}
      </section>
    </div>
  );
}
