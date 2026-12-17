// Wi-Fi QR payload as documented by ZXing's Barcode Contents guide.
export function wifiQrPayload(ssid: string, security: string, password: string, hidden: boolean): string {
  if (!ssid || new TextEncoder().encode(ssid).length > 32 || /[\u0000-\u001f\u007f]/.test(ssid)) {
    throw new Error('Enter a network name of 1–32 UTF-8 bytes without control characters.')
  }
  const open = security === 'Open network'
  if (!open && security !== 'WPA/WPA2 Personal') throw new Error('Choose a network security type.')
  const rawKey = /^[\da-f]{64}$/i.test(password)
  if (!open && !rawKey && (!/^[\x20-\x7e]{8,63}$/.test(password))) {
    throw new Error('Enter an 8–63 character WPA passphrase or a 64-digit hexadecimal key.')
  }
  const escape = (value: string, quoteHex = true) => {
    const escaped = value.replace(/[\\;,":]/g, '\\$&')
    return quoteHex && /^(?:[\da-f]{2})+$/i.test(value) ? `"${escaped}"` : escaped
  }
  return `WIFI:T:${open ? 'nopass' : 'WPA'};S:${escape(ssid)};${open ? '' : `P:${escape(password, !rawKey)};`}${hidden ? 'H:true;' : ''};`
}

export type TextDiffRow = { before: string | null; after: string | null; changed: boolean }

export function compareLines(beforeText: string, afterText: string): { rows: TextDiffRow[]; summary: string } {
  const split = (text: string) => text ? text.replace(/\r\n?/g, '\n').split('\n') : []
  const before = split(beforeText)
  const after = split(afterText)
  if (before.length > 500 || after.length > 500 || beforeText.length + afterText.length > 100_000) {
    throw new Error('Compare up to 500 lines per side and 100,000 characters total.')
  }
  const lengths = Array.from({ length: before.length + 1 }, () => new Uint16Array(after.length + 1))
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) {
      lengths[i][j] = before[i] === after[j] ? 1 + lengths[i + 1][j + 1] : Math.max(lengths[i + 1][j], lengths[i][j + 1])
    }
  }
  const rows: TextDiffRow[] = []
  let removed = 0
  let added = 0
  let i = 0
  let j = 0
  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i] === after[j]) {
      rows.push({ before: before[i++], after: after[j++], changed: false })
      continue
    }
    const left: string[] = []
    const right: string[] = []
    while ((i < before.length || j < after.length) && before[i] !== after[j]) {
      if (j === after.length || (i < before.length && lengths[i + 1][j] >= lengths[i][j + 1])) {
        left.push(before[i++])
      } else {
        right.push(after[j++])
      }
    }
    removed += left.length
    added += right.length
    for (let k = 0; k < Math.max(left.length, right.length); k++) {
      rows.push({ before: left[k] ?? null, after: right[k] ?? null, changed: true })
    }
  }
  return { rows, summary: removed || added ? `${added} added, ${removed} removed` : 'No differences.' }
}
