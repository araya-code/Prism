// Turns docs/PROJECT-REPORT.md into a Word document (no pandoc needed; uses the `docx` package already in the project).
// usage: node scripts/make-report-docx.mjs [input.md] [output.docx]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import {
  AlignmentType, BorderStyle, Document, HeadingLevel, LevelFormat, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType,
} from 'docx'

const input = resolve(process.argv[2] ?? 'docs/PROJECT-REPORT.md')
const output = resolve(process.argv[3] ?? `${process.env.USERPROFILE}\\Prism-Report\\Prism-Project-Report.docx`)
const lines = readFileSync(input, 'utf8').replace(/\r\n/g, '\n').split('\n')

// Inline formatting: **bold**, *italic*, `code`.
function runs(text, base = {}) {
  const out = []
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g
  let last = 0
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), ...base }))
    const tok = m[0]
    if (tok.startsWith('**')) out.push(new TextRun({ text: tok.slice(2, -2).replace(/`/g, ''), bold: true, ...base }))
    else if (tok.startsWith('`')) out.push(new TextRun({ text: tok.slice(1, -1), font: 'Consolas', size: 19, shading: { type: ShadingType.CLEAR, fill: 'EEEEEE' }, ...base }))
    else out.push(new TextRun({ text: tok.slice(1, -1), italics: true, ...base }))
    last = m.index + tok.length
  }
  if (last < text.length) out.push(new TextRun({ text: text.slice(last), ...base }))
  return out.length ? out : [new TextRun({ text: '', ...base })]
}

const children = []
const headings = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_4]
const border = { style: BorderStyle.SINGLE, size: 4, color: 'BBBBBB' }
const borders = { top: border, bottom: border, left: border, right: border }

function table(rows) {
  const cells = rows.map(r => r.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|')))
  const head = cells[0]
  const body = cells.slice(2)
  const cols = head.length
  const width = Math.floor(9360 / cols)
  const mk = (row, header) => new TableRow({
    tableHeader: header,
    children: Array.from({ length: cols }, (_, i) => new TableCell({
      width: { size: width, type: WidthType.DXA },
      borders,
      margins: { top: 40, bottom: 40, left: 80, right: 80 },
      shading: header ? { type: ShadingType.CLEAR, fill: 'DDE6F3' } : undefined,
      children: [new Paragraph({ children: runs(row[i] ?? '', { size: 18, bold: header || undefined }) })],
    })),
  })
  return new Table({ width: { size: 9360, type: WidthType.DXA }, columnWidths: Array(cols).fill(width), rows: [mk(head, true), ...body.map(r => mk(r, false))] })
}

for (let i = 0; i < lines.length; i++) {
  const line = lines[i]
  if (/^```/.test(line)) {
    const code = []
    for (i++; i < lines.length && !/^```/.test(lines[i]); i++) code.push(lines[i])
    for (const c of code.length ? code : ['']) children.push(new Paragraph({ spacing: { after: 0 }, shading: { type: ShadingType.CLEAR, fill: 'F3F3F3' }, children: [new TextRun({ text: c, font: 'Consolas', size: 17 })] }))
    children.push(new Paragraph({ children: [] }))
    continue
  }
  if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
    const rows = []
    for (; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]); i++) rows.push(lines[i])
    i--
    children.push(table(rows), new Paragraph({ children: [] }))
    continue
  }
  const h = line.match(/^(#{1,6})\s+(.*)$/)
  if (h) { children.push(new Paragraph({ heading: headings[h[1].length - 1], pageBreakBefore: h[1].length === 2 && /^Chapter/.test(h[2]), children: runs(h[2].replace(/`/g, '')) })); continue }
  if (/^---+\s*$/.test(line)) continue
  if (!line.trim()) continue
  const bq = line.match(/^>\s?(.*)$/)
  if (bq) { children.push(new Paragraph({ indent: { left: 360 }, border: { left: { style: BorderStyle.SINGLE, size: 12, color: '8899BB', space: 8 } }, children: runs(bq[1], { italics: true }) })); continue }
  const ul = line.match(/^(\s*)[-*]\s+(.*)$/)
  if (ul) { children.push(new Paragraph({ numbering: { reference: 'bullets', level: Math.min(2, Math.floor(ul[1].length / 2)) }, children: runs(ul[2]) })); continue }
  const ol = line.match(/^(\s*)(\d+)\.\s+(.*)$/)
  if (ol) { children.push(new Paragraph({ indent: { left: 360 + Math.floor(ol[1].length / 3) * 360, hanging: 300 }, children: runs(`${ol[2]}. ${ol[3]}`) })); continue }
  children.push(new Paragraph({ spacing: { after: 100 }, children: runs(line.trim().replace(/\s{2,}$/, '')) }))
}

const bullet = (level, left) => ({ level, format: LevelFormat.BULLET, text: ['•', '–', '·'][level], alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left, hanging: 260 } } } })
const doc = new Document({
  creator: 'Prism',
  title: 'Prism - Comprehensive Project Report',
  styles: {
    default: { document: { run: { font: 'Calibri', size: 21 } } },
    paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 34, bold: true, color: '1F3864' }, paragraph: { spacing: { before: 320, after: 140 }, outlineLevel: 0 } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 28, bold: true, color: '2F5496' }, paragraph: { spacing: { before: 240, after: 100 }, outlineLevel: 1 } },
      { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 24, bold: true, color: '2F5496' }, paragraph: { spacing: { before: 200, after: 80 }, outlineLevel: 2 } },
      { id: 'Heading4', name: 'Heading 4', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 22, bold: true, color: '404040' }, paragraph: { spacing: { before: 160, after: 60 }, outlineLevel: 3 } },
    ],
  },
  numbering: { config: [{ reference: 'bullets', levels: [bullet(0, 540), bullet(1, 900), bullet(2, 1260)] }] },
  sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1080, right: 1440, bottom: 1080, left: 1440 } } }, children }],
})
mkdirSync(dirname(output), { recursive: true })
writeFileSync(output, await Packer.toBuffer(doc))
console.log(`Wrote ${output}`)
