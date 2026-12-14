/**
 * CSV sin dependencias (RFC 4180): comillas dobles, comillas escapadas (""), saltos de línea
 * dentro de un campo, CRLF/LF y BOM. El separador se detecta (`,` `;` o tabulador) si no se indica:
 * Excel en español guarda con `;`.
 */

export type CsvDelimiter = ',' | ';' | '\t';

const BOM = '﻿';

/** Elige el separador más frecuente fuera de comillas en la primera línea. */
export function detectDelimiter(text: string): CsvDelimiter {
  const counts: Record<CsvDelimiter, number> = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;
  for (const ch of text.replace(BOM, '')) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (ch === '\n' || ch === '\r')) break;
    else if (!inQuotes && ch in counts) counts[ch as CsvDelimiter]++;
  }
  const best = (Object.keys(counts) as CsvDelimiter[]).sort((a, b) => counts[b] - counts[a])[0]!;
  return counts[best] > 0 ? best : ',';
}

export function parseCsv(input: string, delimiter: CsvDelimiter = detectDelimiter(input)): string[][] {
  const text = input.startsWith(BOM) ? input.slice(1) : input;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const endField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    // Ignora líneas completamente vacías.
    if (!(row.length === 1 && row[0] === '')) rows.push(row);
    row = [];
  };
  while (i < text.length) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
      } else field += ch;
      i++;
      continue;
    }
    if (ch === '"' && field === '') inQuotes = true;
    else if (ch === delimiter) endField();
    else if (ch === '\n') endRow();
    else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      endRow();
    } else field += ch;
    i++;
  }
  if (field !== '' || row.length) endRow();
  return rows;
}

const needsQuotes = (v: string, d: string) => v.includes(d) || v.includes('"') || v.includes('\n') || v.includes('\r') || /^\s|\s$/.test(v);

/** Genera CSV con BOM (para que Excel reconozca UTF-8) y CRLF. */
export function toCsv(rows: (string | number | null | undefined)[][], delimiter: CsvDelimiter = ';'): string {
  const lines = rows.map((r) =>
    r
      .map((v) => {
        const s = v == null ? '' : String(v);
        return needsQuotes(s, delimiter) ? `"${s.replace(/"/g, '""')}"` : s;
      })
      .join(delimiter)
  );
  return BOM + lines.join('\r\n') + '\r\n';
}
