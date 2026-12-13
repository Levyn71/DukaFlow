function escapeCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  // Quote when the value contains a delimiter, quote or newline; double inner quotes.
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export type CsvColumn<T> = { header: string; value: (row: T) => unknown };

/** Minimal, dependency-free CSV writer with RFC 4180 escaping and CRLF rows. */
export function toCsv<T>(rows: T[], columns: CsvColumn<T>[]): string {
  const header = columns.map((column) => escapeCell(column.header)).join(',');
  const lines = rows.map((row) =>
    columns.map((column) => escapeCell(column.value(row))).join(','),
  );
  return [header, ...lines].join('\r\n');
}
