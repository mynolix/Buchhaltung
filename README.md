# Buchhaltung (EÜR · SKR03)

Mehrmandantenfähige SQLite-App mit React-Client und Express-API, mit Login und strikter Datentrennung pro Mandant.

## Installation (Ubuntu 24.04 / Node 20–25)

Das frühere Installationsproblem unter Node 24/25 lag an `better-sqlite3` (natives Modul). Es ist jetzt auf eine Version mit Prebuilt-Binaries für aktuelle Node-Versionen aktualisiert. Empfohlen wird dennoch **Node 22 LTS** (siehe `.nvmrc`).

```bash
# Node per nvm (empfohlen)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
nvm install 22 && nvm use 22

# Falls better-sqlite3 doch kompiliert werden muss (kein Prebuilt vorhanden):
sudo apt-get update && sudo apt-get install -y build-essential python3

# Projekt installieren
git clone <REPO-URL> buchhaltung && cd buchhaltung
npm run install:all     # installiert root, server und client

# Starten (Server + Client gleichzeitig)
npm run dev
```

- Server: Port **4000**, Client (Vite): Port **5173** (Proxy `/api` → 4000).
- Bei Node-25-Warnung (`EBADENGINE`): unkritisch — die App läuft, empfohlen ist 22 LTS.

## Anmeldung & Erst-Start

Beim ersten Start wird automatisch ein **Administrator-Zugang** angelegt und **einmalig im Server-Log** ausgegeben:

```
ERSTER START — Administrator-Zugang wurde angelegt:
  E-Mail:   admin@buchhaltung.local
  Passwort: <Zufallspasswort>
```

- Eigene Erst-Zugangsdaten setzbar über Umgebungsvariablen `ADMIN_EMAIL` und `ADMIN_PASSWORD`.
- Passwort nach dem ersten Login über das Benutzer-Menü (oben rechts) → **Passwort ändern**.
- Passwörter werden mit **bcrypt** gehasht; Sitzungen laufen über serverseitige Tokens in einer httpOnly-Cookie (revozierbar, 30 Tage gleitend).
- Hinter HTTPS zusätzlich `COOKIE_SECURE=1` setzen.

## Mehrmandantenfähigkeit (strikte Datentrennung)

- **1 Benutzer = 1 Mandant**, mehrere Benutzer können demselben Mandanten zugeordnet sein.
- Alle wirtschaftlichen/persönlichen Daten (Belege, Rechnungen, Zahlungen, sonstige Zuflüsse, Kunden, Banken, Firmen-/DATEV-Einstellungen, Notizen, Berichte, Exporte) sind **pro Mandant strikt getrennt** — kein Benutzer sieht jemals Daten eines anderen Mandanten. Durchgesetzt serverseitig über einen erzwungenen Mandantenkontext (`tenant_id`-Filter auf jeder Query, fail-closed ohne Anmeldung).
- **Geteilte Stammdaten (global):** SKR03-Kontenrahmen, Steuersätze und EZB-Wechselkurse. Dies sind Standard-Referenzdaten und enthalten keine Mandantendaten.
- **Rollen:**
  - `admin` — Mandantenübergreifend; legt neue **Mandanten** an (Menü „Mandanten“).
  - `owner` — Inhaber eines Mandanten; verwaltet Benutzer des eigenen Mandanten (Menü „Benutzer“).
  - `member` — Mitarbeiter eines Mandanten.

### Datenbank-Wahl: SQLite (beibehalten)

Die App bleibt bewusst auf **SQLite** (kein separater DB-Server, einfaches Deployment, für EÜR/wenige Mandanten mehr als ausreichend). Bestehende Daten werden beim ersten Start automatisch migriert und dem Default-Mandanten („Mandant 1“) zugeordnet. Vor dem Update wird eine Sicherung der DB empfohlen (`server/data/buchhaltung.db`).

## Konten & Banken

- **Ausgaben / Einnahmen** buchen Sie auf **Sachkonten** mit Typ „Ausgabe“ bzw. „Einnahme“.
- Jedes **Bankkonto** oder **Kasse**, das Sie in Belegerfassung/Rechnungen‑Zahlungen auswählen können, braucht ein **Bestandskonto** im Kontenrahmen (Typ „Bestand (Bank/Kasse)“, z. B. SKR03 1200, 1201 …). Anschließend legen Sie unter **Einstellungen → Banken / Kassen** eine Bank mit diesem Bestandskonto an.
- **`banks.name`**: Tabellen werden ohne globale Eindeutigkeit des Anzeigenamens geführt; mehrere Banken können denselben Namen tragen (Empfehlung: unterscheidbare Bezeichnungen verwenden). Nach „Entfernen“ kann dieselbe Bank wieder angelegt werden oder wird eine zuvor deaktivierte gleichnamige Zeile reaktiviert.

## Start

- Server: `npm start` im Ordner `server` (Standardport 4000).
- Client: `npm run dev` im Ordner `client` (Vite‑Proxy auf `/api`).

## Zahlungseingänge

- Tab **Zu offenen Rechnungen**: Restbetrag / Teilzahlung buchen.
- Tab **Ohne Rechnung / Gutschrift**: Zuflüsse ohne Rechnungsbeleg (Erstattung, Gutschrift, etc.) — fließen in die **EÜR** ein.
- Auf **Rechnungen**: Button **Zahlen** pro Zeile.
- **Dashboard**: Kachel offene Rechnungen.
- Auf dem Server: `npm install` (u. a. **multer** für Datei-Upload).

**Wichtig:** Beide Prozesse gleichzeitig laufen lassen. Wenn nur Vite (5173) läuft und der Server (4000) nicht, zeigt das Terminal beim Client `ECONNREFUSED` / `http proxy error` und die Seiten melden keine Verbindung zur API — dann `cd server && npm run dev` starten.

## DATEV-Export (Buchungsstapel)

- **EÜR-Bericht** → Button **DATEV-Export** oder `GET /api/report/datev.csv?from=…&to=…`
- Format: **EXTF 700** (CSV, Semikolon, UTF-8 mit BOM) für Import in DATEV-Rechnungswesen o. Ä.
- Buchungen aus **Zahlungseingängen**, **sonstigen Zuflüssen** und **Ausgaben** (Zufluss-/Abfluss wie EÜR), mit Aufteilung Netto / USt / Vorsteuer.
- **Einstellungen → DATEV-Export**: Berater-/Mandantennummer, SKR, USt-/Vorsteuer-Konten.
- **Kunden → DATEV Debitorenkonten**: Personenkonto pro Kunde (Belegfeld 2).
- **Belege**: optional Lieferant + Kreditor-Konto für Ausgaben.

Hinweis: Keine vollständige Bilanzbuchhaltung (keine Forderungsbuchung bei Rechnungsstellung) — Export für Übergabe an die Finanzbuchhaltung.

## CSV- / Excel-Import

### Belegerfassung (`Belegerfassung` → „CSV / Excel importieren“)

Unterstützt **.csv** (Trenner `;` oder `,` wird automatisch erkannt) und **.xlsx** (erstes Arbeitsblatt). Kopfzeile kann deutsch/englisch benannt sein; gültige Beispiele u. a.:

| Spalte | Alternativnamen |
| --- | --- |
| `datum` | date, buchungsdatum, valuta |
| `buchungstext` | beschreibung, text, verwendungszweck |
| `bank` | Bankname wie in „Einstellungen → Banken“ **oder** `bank_id` (Zahl) |
| `account_code` | sachkonto, konto |
| `tax_code` | steuer_code, mwst_code (optional, Standard **VSt19**) |
| `waehrung` | currency (optional, Standard EUR) |
| `betrag` | brutto, betrag_original, amount |
| `beleg_nr`, `notiz` | optional |

Vorlage: [GET /api/expenses/import/vorlage.csv](http://localhost:4000/api/expenses/import/vorlage.csv) (mit laufendem Server) oder Link „CSV-Vorlage“ in der App.

### Rechnungen (`Rechnungen` → „CSV / Excel importieren“)

| Spalte | Alternativnamen |
| --- | --- |
| `rechnungsnummer` | nr, invoice_no |
| `kunde` | kundenname, debitor |
| `rechnungsdatum` | **belegdatum**, datum, date (Format **15.01.2026** oder Excel-Datum) |
| `leistungsdatum` | optional |
| `account_code` | sachkonto (muss **Einnahmenkonto** sein) |
| `tax_code` | optional, Standard **USt19** |
| `betrag` | brutto (Rechnungsbetrag, wie in der manuellen Maske) |
| `notiz` | optional |

Vorlage: `/api/invoices/import/vorlage.csv` bzw. Link in der App.

**Hinweis:** Doppelte `rechnungsnummer` schlagen beim Import als Fehler für die jeweilige Zeile fehl. Zahlungen (Teilzahlungen) werden **nicht** mit importiert — nur die Rechnung selbst.
