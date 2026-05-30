import { fmtEur } from '../api.js';

/**
 * Ergebnis EÜR: Netto-Gewinn, Bruttoberechnung und Steueranteile.
 */
export default function EurResultBreakdown({ summen, periodLabel }) {
  const profit = Number(summen.gewinn || 0);
  const saldoBrutto =
    summen.saldo_brutto != null
      ? Number(summen.saldo_brutto)
      : Number(summen.einnahmen_brutto || 0) - Number(summen.ausgaben_brutto || 0);
  const ustZahllast = Number(summen.ust_zahllast || 0);

  return (
    <section className="card p-5 border-2 border-slate-800 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="text-sm font-bold text-slate-900 uppercase tracking-wide">
            {profit >= 0 ? 'Gewinn (Überschuss)' : 'Verlust (Fehlbetrag)'} — netto
          </div>
          {periodLabel && <div className="text-xs text-muted mt-1">{periodLabel}</div>}
        </div>
        <div
          className={`text-2xl font-bold tabular-nums ${profit >= 0 ? 'text-emerald-800' : 'text-rose-800'}`}
        >
          {fmtEur(profit)}
        </div>
      </div>

      <Block title="Ermittlung (Netto) — maßgeblich für die Einkommensteuer">
        <CalcRow label="Betriebseinnahmen netto" value={summen.einnahmen_netto} />
        <CalcRow label="abzüglich Betriebsausgaben netto" value={-Number(summen.ausgaben_netto)} muted />
        <CalcRow
          label={profit >= 0 ? '= Gewinn (Überschuss) netto' : '= Verlust (Fehlbetrag) netto'}
          value={profit}
          total
          positive={profit >= 0}
        />
      </Block>

      <Block title="Bruttoberechnung (Zahlungsfluss)">
        <CalcRow label="Betriebseinnahmen brutto" value={summen.einnahmen_brutto} />
        <CalcRow label="abzüglich Betriebsausgaben brutto" value={-Number(summen.ausgaben_brutto)} muted />
        <CalcRow label="= Saldo brutto" value={saldoBrutto} total />
        <p className="text-[11px] text-muted mt-2 leading-relaxed">
          Brutto = Netto zuzüglich der ausgewiesenen Umsatzsteuer bzw. abzüglich der Vorsteuer auf
          Ausgaben. Der Saldo brutto entspricht dem tatsächlichen Geldfluss inkl. Steueranteilen.
        </p>
      </Block>

      <Block title="Steueranteile (Umsatzsteuer)">
        <CalcRow label="Umsatzsteuer (USt) auf Betriebseinnahmen" value={summen.einnahmen_ust} />
        <CalcRow
          label="abzüglich abziehbare Vorsteuer auf Ausgaben"
          value={-Number(summen.ausgaben_vorsteuer)}
          muted
        />
        <CalcRow
          label={
            ustZahllast >= 0
              ? '= USt-Zahllast (an das Finanzamt)'
              : '= USt-Erstattungsanspruch'
          }
          value={ustZahllast}
          total
        />
        <p className="text-[11px] text-muted mt-2 leading-relaxed">
          Die USt-Zahllast ist informativ für die Umsatzsteuer-Voranmeldung. Für die EÜR gilt das
          Nettoergebnis oben.
        </p>
      </Block>
    </section>
  );
}

function Block({ title, children }) {
  return (
    <div>
      <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide mb-2">{title}</h3>
      <div className="space-y-1">{children}</div>
    </div>
  );
}

function CalcRow({ label, value, muted, total, positive }) {
  const n = Number(value || 0);
  let valueClass = 'text-slate-900';
  if (total) valueClass = positive === false ? 'text-rose-800' : positive ? 'text-emerald-800' : 'text-slate-900';
  else if (muted) valueClass = 'text-slate-600';

  return (
    <div
      className={`flex justify-between gap-4 text-sm tabular-nums ${
        total ? 'pt-2 mt-1 border-t border-slate-300 font-bold' : ''
      }`}
    >
      <span className={total ? 'text-slate-900' : muted ? 'text-muted pl-2' : 'text-slate-800'}>
        {label}
      </span>
      <span className={`shrink-0 ${valueClass}`}>{fmtEur(n)}</span>
    </div>
  );
}
