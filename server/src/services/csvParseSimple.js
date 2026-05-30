/** Einfacher CSV-Parser (RFC4180-ähnlich), UTF‑8 BOM-frei
 *  Delimiter-Erkennung anhand der Feldanzahl in mehreren Zeilen (robuster als nur 1. Zeile).
 */

export function guessDelimiter(textOrFirstLine) {
  const text = String(textOrFirstLine || '');
  const snippet = text.replace(/^\uFEFF/, '').trim().slice(0, 20000);
  if (!snippet) return ';';

  const candidates = [';', ',', '\t'];
  const lines = snippet.split(/\r?\n/).filter((l) => l.trim()).slice(0, 6);
  if (!lines.length) return ';';

  const scoreFor = (delim) => {
    // Score basierend auf gleichmäßiger Feldanzahl über mehrere Zeilen.
    let score = 0;
    let prev = null;
    for (const ln of lines) {
      // Parsen nur für die jeweilige Zeile (inkl. Quotes) — dafür reicht parseCsv auf kleinem Input.
      const parsed = parseCsv(ln, delim);
      const row = parsed[0] || [];
      const fields = row.length;
      if (!fields) continue;
      if (prev === null) {
        prev = fields;
        score += fields;
      } else {
        score += fields === prev ? fields + 10 : Math.max(0, fields - prev);
      }
    }
    return score;
  };

  let best = ';';
  let bestScore = -Infinity;
  for (const c of candidates) {
    const s = scoreFor(c);
    if (s > bestScore) {
      bestScore = s;
      best = c;
    }
  }
  return best;
}

export function parseCsv(content, delim) {
  const text = String(content).replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cur = '';
  let inQ = false;
  let i = 0;
  const pushField = () => {
    row.push(cur);
    cur = '';
  };
  const flushRow = () => {
    if (cur !== '' || row.length > 0) pushField();
    if (row.length && row.some((c) => c.trim() !== '')) rows.push(row);
    row = [];
    cur = '';
  };

  while (i < text.length) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQ = false;
        }
      } else cur += c;
    } else if (c === '"') {
      inQ = true;
    } else if (c === delim) {
      pushField();
    } else if (c === '\r') {
      /* CRLF oder CR */
      if (text[i + 1] === '\n') i++;
      flushRow();
    } else if (c === '\n') {
      flushRow();
    } else {
      cur += c;
    }
    i++;
  }
  flushRow();
  return rows.filter((r) => r.some((cell) => String(cell ?? '').trim() !== ''));
}
