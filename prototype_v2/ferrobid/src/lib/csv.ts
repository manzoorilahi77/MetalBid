/* One CSV writer for every export in the app (FB-059).

   The exports used to join cells with a bare comma, so any label, firm name or
   audit detail containing a comma silently shifted the columns of its row — and
   a null cell crashed the builder. Cells are now quoted when they need it, and
   null/undefined become empty. */

export type CsvValue = string | number | null | undefined

/** A text cell that opens with one of these is run as a formula by Excel and
 *  Sheets (`=HYPERLINK(...)`), and firm names and audit text are typed by users. */
const FORMULA_LEAD = /^[=+\-@\t\r]/

/** One cell, quoted if it contains a comma, quote or line break. Text that could
 *  run as a formula gets a leading apostrophe so a spreadsheet shows it as text. */
export function csvCell(value: CsvValue): string {
  const raw = value === null || value === undefined ? '' : String(value)
  const text = typeof value === 'string' && FORMULA_LEAD.test(raw) ? `'${raw}` : raw
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function toCsv(rows: readonly (readonly CsvValue[])[]): string {
  return rows.map((row) => row.map(csvCell).join(',')).join('\n')
}

/** Saves rows as a UTF-8 CSV. The byte-order mark makes Excel read ₹ and — correctly. */
export function downloadCsv(filename: string, rows: readonly (readonly CsvValue[])[]): void {
  const blob = new Blob([`\uFEFF${toCsv(rows)}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Revoking in the same tick can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
