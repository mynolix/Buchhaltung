/** Wenn Vite den Proxy nicht zu localhost:4000 aufbauen kann (Server aus). */
const SERVER_OFFLINE_HINT =
  'Der API-Server antwortet nicht (Port 4000). Bitte in einem zweiten Terminal im Ordner „server“ starten: npm run dev oder npm start. Vite (Port 5173) und Server müssen gleichzeitig laufen.';

/** Wird bei 401 (Session abgelaufen/abgemeldet) ausgelöst, damit der AuthContext reagieren kann. */
function notifyUnauthorized() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('auth:unauthorized'));
  }
}

async function request(path, options = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      ...options
    });
  } catch (e) {
    if (e instanceof TypeError) {
      throw new Error(SERVER_OFFLINE_HINT);
    }
    throw e;
  }

  if (!res.ok) {
    const text = await res.text();
    let msg;
    try {
      msg = text ? JSON.parse(text).error : null;
    } catch {
      msg = text?.trim() || null;
    }
    if (res.status === 401) {
      notifyUnauthorized();
      throw new Error(msg || 'Nicht angemeldet');
    }
    if ([500, 502, 503, 504].includes(res.status)) {
      throw new Error(
        msg && msg !== 'Internal Server Error' ? `${msg}\n\n${SERVER_OFFLINE_HINT}` : SERVER_OFFLINE_HINT
      );
    }
    throw new Error(msg || res.statusText || `HTTP ${res.status}`);
  }

  return res.json();
}

export const api = {
  // --- Authentifizierung & Verwaltung ---
  login: (email, password) =>
    request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  me: () => request('/auth/me'),
  changePassword: (old_password, new_password) =>
    request('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ old_password, new_password })
    }),

  listTenants: () => request('/tenants'),
  createTenant: (body) => request('/tenants', { method: 'POST', body: JSON.stringify(body) }),

  listUsers: () => request('/users'),
  createUser: (body) => request('/users', { method: 'POST', body: JSON.stringify(body) }),
  setUserActive: (id, active) =>
    request(`/users/${id}/active`, { method: 'PATCH', body: JSON.stringify({ active }) }),
  deleteUser: (id) => request(`/users/${id}`, { method: 'DELETE' }),

  accounts:  () => request('/accounts'),
  createAccount: (body) => request('/accounts', { method: 'POST', body: JSON.stringify(body) }),
  updateAccount: (code, body) =>
    request(`/accounts/${encodeURIComponent(code)}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteAccount: (code) => request(`/accounts/${encodeURIComponent(code)}`, { method: 'DELETE' }),

  banks:     () => request('/banks'),
  createBank: (body) => request('/banks', { method: 'POST', body: JSON.stringify(body) }),
  deleteBank: (id) => request(`/banks/${id}`, { method: 'DELETE' }),

  taxCodes:  () => request('/tax-codes'),

  listExpenses: (params = {}) => request(`/expenses?${new URLSearchParams(params)}`),
  expenseYears: () => request('/expenses/years'),
  createExpense: (body) => request('/expenses', { method: 'POST', body: JSON.stringify(body) }),
  updateExpense: (id, body) => request(`/expenses/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteExpense: (id) => request(`/expenses/${id}`, { method: 'DELETE' }),
  deleteExpensesByYear: (year) =>
    request(`/expenses/by-year/${encodeURIComponent(year)}`, { method: 'DELETE' }),
  importExpensesFile: async (file) => {
    let res;
    try {
      const fd = new FormData();
      fd.append('file', file);
      res = await fetch('/api/expenses/import', { method: 'POST', body: fd, credentials: 'include' });
    } catch (e) {
      if (e instanceof TypeError) throw new Error(SERVER_OFFLINE_HINT);
      throw e;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok)
      throw new Error(
        [500, 502, 503, 504].includes(res.status)
          ? SERVER_OFFLINE_HINT
          : data.error || `HTTP ${res.status}`
      );
    return data;
  },

  customerSummary: (params = {}) => request(`/customers/summary?${new URLSearchParams(params)}`),
  customerInvoices: (kunde) =>
    request(`/customers/invoices?${new URLSearchParams({ kunde })}`),
  customerMaster: () => request('/customers/master'),
  saveCustomerMaster: (body) =>
    request('/customers/master', { method: 'PUT', body: JSON.stringify(body) }),

  listInvoices: (params = {}) => request(`/invoices?${new URLSearchParams(params)}`),
  invoiceYears: () => request('/invoices/years'),
  paymentYears: () => request('/payments/years'),
  importPaymentsFile: async (file) => {
    let res;
    try {
      const fd = new FormData();
      fd.append('file', file);
      res = await fetch('/api/payments/import', { method: 'POST', body: fd, credentials: 'include' });
    } catch (e) {
      if (e instanceof TypeError) throw new Error(SERVER_OFFLINE_HINT);
      throw e;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok)
      throw new Error(
        [500, 502, 503, 504].includes(res.status)
          ? SERVER_OFFLINE_HINT
          : data.error || `HTTP ${res.status}`
      );
    return data;
  },
  eurYears: () => request('/report/years'),
  openInvoices: (params = {}) => request(`/invoices/open?${new URLSearchParams(params)}`),
  openInvoicesSummary: () => request('/invoices/open/summary'),
  getInvoice:    (id) => request(`/invoices/${id}`),
  quickPayment: (invoiceId, body) =>
    request(`/invoices/${invoiceId}/payments/quick`, { method: 'POST', body: JSON.stringify(body) }),

  listDirectIncomes: (params = {}) => request(`/direct-incomes?${new URLSearchParams(params)}`),
  createDirectIncome: (body) => request('/direct-incomes', { method: 'POST', body: JSON.stringify(body) }),
  deleteDirectIncome: (id) => request(`/direct-incomes/${id}`, { method: 'DELETE' }),

  createInvoice: (body) => request('/invoices', { method: 'POST', body: JSON.stringify(body) }),
  updateInvoice: (id, body) => request(`/invoices/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteInvoice: (id) => request(`/invoices/${id}`, { method: 'DELETE' }),
  importInvoicesFile: async (file) => {
    let res;
    try {
      const fd = new FormData();
      fd.append('file', file);
      res = await fetch('/api/invoices/import', { method: 'POST', body: fd, credentials: 'include' });
    } catch (e) {
      if (e instanceof TypeError) throw new Error(SERVER_OFFLINE_HINT);
      throw e;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok)
      throw new Error(
        [500, 502, 503, 504].includes(res.status)
          ? SERVER_OFFLINE_HINT
          : data.error || `HTTP ${res.status}`
      );
    return data;
  },

  addPayment:    (invoiceId, body) => request(`/invoices/${invoiceId}/payments`, { method: 'POST', body: JSON.stringify(body) }),
  deletePayment: (invoiceId, paymentId) => request(`/invoices/${invoiceId}/payments/${paymentId}`, { method: 'DELETE' }),

  eurReport: (from, to) => request(`/report/eur?from=${from}&to=${to}`),
  rateFor:   (date, from = 'USD', to = 'EUR') => request(`/rate?date=${date}&from=${from}&to=${to}`),

  settings:        () => request('/settings'),
  updateSettings:  (body) => request('/settings', { method: 'PUT', body: JSON.stringify(body) }),

  checklistYears: () => request('/checklist-notes/years'),
  listChecklistNotes: (year) =>
    request(`/checklist-notes?${new URLSearchParams({ year: String(year) })}`),
  createChecklistNote: (body) =>
    request('/checklist-notes', { method: 'POST', body: JSON.stringify(body) }),
  updateChecklistNote: (id, body) =>
    request(`/checklist-notes/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  patchChecklistNote: (id, body) =>
    request(`/checklist-notes/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteChecklistNote: (id) => request(`/checklist-notes/${id}`, { method: 'DELETE' }),

  girostarPreview: async (file, defaultOutAccountCode = '') => {
    const fd = new FormData();
    fd.append('file', file);
    if (defaultOutAccountCode) fd.append('defaultOutAccountCode', defaultOutAccountCode);
    let res;
    try {
      res = await fetch('/api/girostar/preview', { method: 'POST', body: fd, credentials: 'include' });
    } catch (e) {
      if (e instanceof TypeError) throw new Error(SERVER_OFFLINE_HINT);
      throw e;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok)
      throw new Error(
        [500, 502, 503, 504].includes(res.status)
          ? SERVER_OFFLINE_HINT
          : data.error || `HTTP ${res.status}`
      );
    return data;
  },

  girostarImport: async (file, defaultOutAccountCode = '') => {
    const fd = new FormData();
    fd.append('file', file);
    if (defaultOutAccountCode) fd.append('defaultOutAccountCode', defaultOutAccountCode);
    let res;
    try {
      res = await fetch('/api/girostar/import', { method: 'POST', body: fd, credentials: 'include' });
    } catch (e) {
      if (e instanceof TypeError) throw new Error(SERVER_OFFLINE_HINT);
      throw e;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok)
      throw new Error(
        [500, 502, 503, 504].includes(res.status)
          ? SERVER_OFFLINE_HINT
          : data.error || `HTTP ${res.status}`
      );
    return data;
  },

  // --- Kompletter Datenexport / -import (pro Mandant) ---
  /** Lädt die komplette Mandanten-Datensicherung als JSON herunter. */
  exportData: async () => {
    let res;
    try {
      res = await fetch('/api/data/export', { credentials: 'include' });
    } catch (e) {
      if (e instanceof TypeError) throw new Error(SERVER_OFFLINE_HINT);
      throw e;
    }
    if (!res.ok) {
      if (res.status === 401) {
        notifyUnauthorized();
        throw new Error('Nicht angemeldet');
      }
      const d = await res.json().catch(() => ({}));
      throw new Error(d.error || `HTTP ${res.status}`);
    }
    const blob = await res.blob();
    const cd = res.headers.get('Content-Disposition') || '';
    const m = cd.match(/filename="([^"]+)"/);
    const filename = m ? m[1] : 'buchhaltung-export.json';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return { filename };
  },

  /** Spielt eine Datensicherung in den aktuellen Mandanten ein (ersetzt vorhandene Daten). */
  importData: async (file) => {
    const fd = new FormData();
    fd.append('file', file);
    let res;
    try {
      res = await fetch('/api/data/import', { method: 'POST', body: fd, credentials: 'include' });
    } catch (e) {
      if (e instanceof TypeError) throw new Error(SERVER_OFFLINE_HINT);
      throw e;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok)
      throw new Error(
        [500, 502, 503, 504].includes(res.status)
          ? SERVER_OFFLINE_HINT
          : data.error || `HTTP ${res.status}`
      );
    return data;
  }
};

export const fmtEur = (n) =>
  Number(n || 0).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });

export const fmtNum = (n, d = 2) =>
  Number(n || 0).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });

export const fmtDate = (iso) => {
  if (!iso) return '';
  const [y, m, d] = String(iso).split('-');
  return `${d}.${m}.${y}`;
};

export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
