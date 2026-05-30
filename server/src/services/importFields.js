export function normalizeHeader(raw) {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[\s.\-–—/]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

export function headerRowToObjects(headerCells, dataRows) {
  const keys = headerCells.map((h) => normalizeHeader(h));
  return dataRows.map((cells) => {
    const o = {};
    keys.forEach((k, idx) => {
      const v = cells[idx];
      o[k] = v == null ? '' : typeof v === 'string' ? v.trim() : String(v).trim();
    });
    return o;
  });
}

/** Mehrere mögliche Spaltenköpfe durchprobieren (Variadic: pickField(row, 'a', 'b', …)) */
export function pickField(row, ...aliases) {
  for (const a of aliases) {
    const key = normalizeHeader(a);
    if (Object.prototype.hasOwnProperty.call(row, key)) {
      const v = row[key];
      if (v !== '' && v != null) return typeof v === 'string' ? v.trim() : String(v);
    }
  }
  return '';
}

export function parseNumberDe(raw) {
  if (raw == null || raw === '') throw new Error('Betrag fehlt');
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  let s = String(raw).trim().replace(/\s+/g, '').replace(/€/g, '').replace(/^\+/, '');
  if (!s.length) throw new Error('Betrag fehlt');
  const comma = s.lastIndexOf(',');
  const dot = s.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) {
    if (comma > dot) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (comma >= 0) s = s.replace(',', '.');
  const n = Number(s);
  if (!Number.isFinite(n)) throw new Error(`Betrag nicht lesbar: ${raw}`);
  return n;
}

export function isoFromDateJs(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function isoFromExcelSerial(serial) {
  const secs = (serial - 25569) * 86400;
  const d = new Date(secs * 1000);
  if (Number.isNaN(+d)) throw new Error(`Excel-Datum ungültig: ${serial}`);
  return isoFromDateJs(d);
}

/** ISO YYYY-MM-DD, DD.MM.YYYY (deutsch), Excel-Seriennummer oder JS-Datum */
export function parseFlexibleDate(raw) {
  if (raw == null || raw === '') throw new Error('Datum fehlt');
  if (raw instanceof Date && !Number.isNaN(+raw)) return isoFromDateJs(raw);
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw > 20000 && raw < 80000) return isoFromExcelSerial(raw);
    throw new Error(`Datum nicht erkannt: ${raw}`);
  }

  const t = String(raw).trim();
  if (!t) throw new Error('Datum fehlt');

  // Excel-Seriennummer als Text (z. B. aus CSV/Excel-Zelle)
  const serialMatch = t.match(/^(\d{4,5})([.,]\d+)?$/);
  if (serialMatch) {
    const serial = Number(t.replace(',', '.'));
    if (serial > 20000 && serial < 80000) return isoFromExcelSerial(serial);
  }

  const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${String(iso[2]).padStart(2, '0')}-${String(iso[3]).padStart(2, '0')}`;
  }

  // dd.mm.yyyy oder dd.mm.yyyy hh:mm(:ss)
  const de = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (de) {
    const dd = de[1].padStart(2, '0');
    const mm = de[2].padStart(2, '0');
    return `${de[3]}-${mm}-${dd}`;
  }

  // dd.mm.yy
  const deShort = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2})(?:\D|$)/);
  if (deShort) {
    const y = parseInt(deShort[3], 10);
    const yyyy = y >= 50 ? 1900 + y : 2000 + y;
    return `${yyyy}-${deShort[2].padStart(2, '0')}-${deShort[1].padStart(2, '0')}`;
  }

  // dd/mm/yyyy
  const slash = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (slash) {
    return `${slash[3]}-${slash[2].padStart(2, '0')}-${slash[1].padStart(2, '0')}`;
  }

  const dParsed = new Date(t);
  if (!Number.isNaN(+dParsed)) return isoFromDateJs(dParsed);
  throw new Error(`Datum nicht erkannt (erwartet z. B. 15.01.2026): ${raw}`);
}

/** Datum aus Zeile lesen; klare Meldung wenn Spalte fehlt */
export function pickAndParseDate(row, label, ...aliases) {
  const raw = pickField(row, ...aliases);
  if (!raw) {
    const cols = Object.keys(row).filter((k) => k).join(', ') || '(keine Kopfzeile erkannt)';
    const aliasKeys = aliases.map((a) => normalizeHeader(a));
    const existingKeys = aliasKeys.filter((k) =>
      Object.prototype.hasOwnProperty.call(row, k)
    );
    if (existingKeys.length) {
      throw new Error(`${label} fehlt: Spalte „${existingKeys[0]}“ ist leer. Gefundene Spalten: ${cols}`);
    }
    throw new Error(
      `${label} fehlt: keine passende Spalte (z. B. ${aliases.slice(0, 5).join(', ')}). Gefundene Spalten: ${cols}`
    );
  }
  try {
    return parseFlexibleDate(raw);
  } catch (e) {
    throw new Error(`${label}: ${e.message}`);
  }
}

export function excelCellText(val) {
  if (val == null || val === '') return '';
  if (val instanceof Date && !Number.isNaN(+val)) return isoFromDateJs(val);
  if (typeof val === 'number' && Number.isFinite(val) && val > 20000 && val < 80000) {
    return isoFromExcelSerial(val);
  }
  if (typeof val === 'object' && val !== null) {
    if ('text' in val && val.text != null) return String(val.text).trim();
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((x) => x.text).join('').trim();
    }
    if ('result' in val) return excelCellText(val.result);
  }
  return String(val).trim();
}
