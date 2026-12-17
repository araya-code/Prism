import Papa from 'papaparse'

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const MAX_SOURCE = 8 * 1024 * 1024
const MAX_UNPACKED = 32 * 1024 * 1024

function checkRows(rows: readonly (readonly unknown[])[]) {
  if (!rows.length) throw new Error('This spreadsheet has no data.')
  if (rows.length > 10_000 || rows.some(row => row.length > 256) || rows.reduce((sum, row) => sum + row.length, 0) > 100_000) {
    throw new Error('Convert up to 10,000 rows, 256 columns and 100,000 cells.')
  }
}

async function checkWorkbook(file: File) {
  const { BlobReader, ZipReader } = await import('@zip.js/zip.js')
  const reader = new ZipReader(new BlobReader(file))
  let entries
  try {
    entries = await reader.getEntries()
  } catch {
    throw new Error('This file is not a readable XLSX workbook.')
  } finally {
    await reader.close()
  }
  if (entries.length > 512 || entries.reduce((sum, entry) => sum + entry.uncompressedSize, 0) > MAX_UNPACKED) {
    throw new Error('This workbook is too large to unpack.')
  }
  if (!entries.some(entry => entry.filename === 'xl/workbook.xml')) throw new Error('This file is not a readable XLSX workbook.')
}

export async function convertSpreadsheet(file: File): Promise<{ extension: 'csv' | 'xlsx'; blob: Blob }> {
  if (file.size > MAX_SOURCE) throw new Error('Spreadsheet inputs are limited to 8 MB.')
  if (file.name.toLowerCase().endsWith('.csv')) {
    const result = Papa.parse<string[]>(await file.text(), { skipEmptyLines: true })
    if (result.errors.some(error => error.code !== 'UndetectableDelimiter')) throw new Error('This is not a readable CSV. Check its quotes and delimiters.')
    checkRows(result.data)
    const { default: write } = await import('write-excel-file/universal')
    // Keep CSV text as written, including leading zeros and cells that start with "=".
    const blob = await write(result.data.map(row => row.map(value => ({ value, type: String })))).toBlob()
    return { extension: 'xlsx', blob: new Blob([blob], { type: XLSX_MIME }) }
  }
  if (!file.name.toLowerCase().endsWith('.xlsx')) throw new Error('Choose a CSV or XLSX file.')
  await checkWorkbook(file)
  let rows
  try {
    const { readSheet } = await import('read-excel-file/universal-single-thread')
    rows = await readSheet(file, 1, { trim: false })
  } catch {
    throw new Error('This file is not a readable XLSX workbook.')
  }
  checkRows(rows)
  const csv = Papa.unparse(rows.map(row => row.map(cell => cell instanceof Date ? cell.toISOString() : cell)), { escapeFormulae: true })
  return { extension: 'csv', blob: new Blob([csv], { type: 'text/csv' }) }
}
