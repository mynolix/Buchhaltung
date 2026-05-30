/** Kennzeichnung Fremdwährungs-Belege (Buchung in EUR, Originalbetrag in USD/TRY). */
export default function CurrencyBadge({ currency }) {
  if (!currency || currency === 'EUR') return null;
  const styles =
    currency === 'USD'
      ? 'bg-blue-100 text-blue-900 ring-blue-200'
      : currency === 'TRY'
        ? 'bg-amber-100 text-amber-900 ring-amber-200'
        : 'bg-slate-100 text-slate-800 ring-slate-200';
  return (
    <span
      className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ring-1 ${styles}`}
      title={`Fremdwährungs-Beleg (${currency})`}
    >
      {currency}
    </span>
  );
}
