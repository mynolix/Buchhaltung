# Buchhaltung (EÜR · SKR03)

Lokale SQLite-App mit React-Client und Express-API.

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
