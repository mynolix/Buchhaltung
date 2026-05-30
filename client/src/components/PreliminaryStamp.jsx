/** Stempel „Vorläufiges Ergebnis“ für EÜR-Bericht (Bildschirm). */
export default function PreliminaryStamp() {
  return (
    <div
      className="pointer-events-none select-none absolute top-0 right-0 z-10 print:opacity-90"
      aria-label="Vorläufiges Ergebnis"
    >
      <div className="rotate-[-14deg] border-2 border-dashed border-amber-600 text-amber-800 rounded-md px-5 py-2.5 text-center font-bold uppercase tracking-[0.2em] bg-amber-50/95 shadow-sm leading-tight">
        <div className="text-[11px]">Vorläufiges</div>
        <div className="text-[13px] mt-0.5">Ergebnis</div>
      </div>
    </div>
  );
}
