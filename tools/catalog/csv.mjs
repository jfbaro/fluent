/**
 * Minimal RFC 4180 CSV parser: quoted fields, escaped quotes, CRLF or LF, optional UTF-8 BOM.
 * Returns an array of objects keyed by the header row.
 */
export function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const records = [];
  let field = '';
  let record = [];
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      record.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      record.push(field);
      field = '';
      if (record.length > 1 || record[0] !== '') records.push(record);
      record = [];
    } else {
      field += ch;
    }
  }
  if (inQuotes) throw new Error('csv: unterminated quoted field');
  if (field !== '' || record.length) {
    record.push(field);
    records.push(record);
  }
  const [header, ...rows] = records;
  if (!header) return [];
  return rows.map((cells, n) => {
    if (cells.length !== header.length)
      throw new Error(`csv: row ${n + 2} has ${cells.length} fields, expected ${header.length}`);
    return Object.fromEntries(header.map((h, k) => [h, cells[k]]));
  });
}
