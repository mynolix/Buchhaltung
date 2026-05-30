export const PAGE = { left: 56, right: 539, width: 483 };
export const BLACK = '#000000';
export const RULE = '#000000';

export const EUR = (n) =>
  Number(n || 0).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });

export const EUR_NUM = (n) =>
  Number(n || 0).toLocaleString('de-DE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

export const DATE = (iso) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
};

export const fmtDateTime = () =>
  new Date().toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

export function pageBottom(doc) {
  return doc.page.height - doc.page.margins.bottom - 8;
}

export function ensureSpace(doc, needed) {
  if (doc.y + needed > pageBottom(doc)) {
    doc.addPage();
    doc.x = PAGE.left;
    doc.y = doc.page.margins.top;
  }
}

export function gap(doc, px) {
  doc.y += px;
}

export function writeBlock(doc, text, opts = {}) {
  const x = opts.x ?? PAGE.left;
  const y = doc.y;
  const w = opts.width ?? PAGE.width;
  doc.text(text, x, y, { width: w, align: opts.align || 'left' });
  const h = doc.heightOfString(text, { width: w });
  doc.y = y + h;
  if (opts.afterGap) gap(doc, opts.afterGap);
}

export function writeSingleLine(doc, text, x, y, opts = {}) {
  doc.text(String(text), x, y, {
    width: opts.width ?? 200,
    lineBreak: false,
    align: opts.align || 'left'
  });
}

export function hrule(doc, width = 0.5) {
  const y = doc.y;
  doc
    .moveTo(PAGE.left, y)
    .lineTo(PAGE.right, y)
    .lineWidth(width)
    .strokeColor(RULE)
    .stroke();
  gap(doc, 4);
}

export function round2(x) {
  return Math.round((x + Number.EPSILON) * 100) / 100;
}

export function calendarYearFromReport(report) {
  const y = String(report.from || '').slice(0, 4);
  if (/^\d{4}$/.test(y)) return y;
  return String(new Date().getFullYear());
}

export function splitPlzOrt(plzOrt) {
  const raw = String(plzOrt || '').trim();
  const m = raw.match(/^(\d{4,5})\s+(.+)$/);
  if (m) return { plz: m[1], ort: m[2] };
  return { plz: '', ort: raw };
}

