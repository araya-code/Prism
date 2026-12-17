import assert from 'node:assert/strict'
import test from 'node:test'
import { defaults, tools } from '../src/catalog'
import { executePlan } from '../src/jobs'
import { calculateCgpa, convertBase, convertUnit } from '../src/calculators'
import { compareLines, wifiQrPayload } from '../src/textUtilities'
import { convertSpreadsheet } from '../src/spreadsheetConversion'

function step(id: string, params = {}) {
  const tool = tools.find(item => item.id === id)
  assert.ok(tool)
  return { tool, params: { ...defaults(tool), ...params } }
}

test('unit conversion supports negative temperatures and rejects invalid values', () => {
  assert.equal(convertUnit('-40', 'Celsius to Fahrenheit'), '-40 fahrenheit')
  assert.equal(convertUnit('1', 'Miles to kilometres'), '1.609344 kilometres')
  assert.throws(() => convertUnit('0x10', 'Miles to kilometres'), /finite number/)
})

test('number-base conversion stays exact for large and signed integers', () => {
  assert.equal(convertBase('9007199254740993', 'Decimal', 'Hexadecimal'), '20000000000001')
  assert.equal(convertBase('-111', 'Binary', 'Octal'), '-7')
  assert.throws(() => convertBase('102', 'Binary', 'Decimal'), /not a valid binary digit/)
})

test('CGPA weights grade points by course credits and validates the scale', () => {
  assert.equal(calculateCgpa('3,9\n4,8', '10'), '8.43 / 10')
  assert.equal(calculateCgpa('1,0\n2,4', '4'), '2.67 / 4')
  assert.throws(() => calculateCgpa('3,9\n1,11', '10'), /Row 2/)
})

test('Wi-Fi QR fields escape delimiters and open networks omit credentials', () => {
  assert.equal(wifiQrPayload('Lab;1', 'WPA/WPA2 Personal', 'p@ss:word', true), 'WIFI:T:WPA;S:Lab\\;1;P:p@ss\\:word;H:true;;')
  assert.equal(wifiQrPayload('ABCD', 'Open network', 'unused', false), 'WIFI:T:nopass;S:"ABCD";;')
  assert.throws(() => wifiQrPayload('Lab', 'WPA/WPA2 Personal', 'short', false), /passphrase/)
})

test('line comparison aligns edits and handles empty or Windows-style lines', () => {
  assert.deepEqual(compareLines('one\r\ntwo\r\nthree', 'one\nfour\nthree\nextra'), {
    summary: '2 added, 1 removed',
    rows: [
      { before: 'one', after: 'one', changed: false },
      { before: 'two', after: 'four', changed: true },
      { before: 'three', after: 'three', changed: false },
      { before: null, after: 'extra', changed: true },
    ],
  })
  assert.deepEqual(compareLines('', 'extra'), { summary: '1 added, 0 removed', rows: [{ before: null, after: 'extra', changed: true }] })
})

test('CSV and XLSX round trip retains text and protects spreadsheet formulas in CSV', async () => {
  const csv = new File(['Roll,Code\n001,=1+1\n002,"A,B"'], 'students.csv')
  const workbook = await convertSpreadsheet(csv)
  assert.equal(workbook.extension, 'xlsx')
  const file = new File([workbook.blob], 'students.xlsx')
  const { readSheet } = await import('read-excel-file/universal-single-thread')
  assert.deepEqual(await readSheet(file, 1), [['Roll', 'Code'], ['001', '=1+1'], ['002', 'A,B']])
  const result = await convertSpreadsheet(file)
  assert.equal(result.extension, 'csv')
  assert.match(await result.blob.text(), /001,"'=1\+1"/)
  await assert.rejects(convertSpreadsheet(new File(['invalid'], 'broken.xlsx')), /not a readable XLSX/)
})

test('text case conversion handles acronyms and Unicode', async () => {
  const run = async (text: string, format: string) => (await executePlan({ steps: [step('text-case', { text, format })] }, [])).text
  assert.equal(await run('Prism HTTPServer café', 'snake_case'), 'prism_http_server_café')
  assert.equal(await run('Prism HTTPServer café', 'camelCase'), 'prismHttpServerCafé')
  assert.equal(await run('élan  vital\n', 'Title Case'), 'Élan  Vital\n')
  await assert.rejects(run('   ', 'UPPERCASE'), /Enter some text/)
})

test('UUID generation rejects invalid batch sizes', async () => {
  await assert.rejects(executePlan({ steps: [step('uuid', { count: '101' })] }, []), /between 1 and 100/)
})

test('PDF numbering preserves cropped pages and aligns the text with each rotation', async () => {
  const { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream, degrees } = await import('pdf-lib')
  const input = await PDFDocument.create()
  const angles = [0, 90, 180, 270]
  for (const angle of angles) {
    const page = input.addPage([240, 180])
    page.setCropBox(10, 20, 200, 140)
    page.setRotation(degrees(angle))
  }
  const file = new File([new Uint8Array(await input.save())], 'rotated.pdf')
  const result = await executePlan({ steps: [step('number-pdf', { start: '7' })] }, [file])
  assert.equal(result.files?.[0].name, 'rotated-numbered.pdf')
  const numbered = await PDFDocument.load(await result.files![0].blob.arrayBuffer())
  assert.deepEqual(numbered.getPages().map(page => page.getRotation().angle), angles)
  numbered.getPages().forEach((page, index) => {
    assert.deepEqual(page.getCropBox(), { x: 10, y: 20, width: 200, height: 140 })
    const contents = page.node.Contents()
    assert.ok(contents instanceof PDFArray)
    const stream = contents.lookup(contents.size() - 1, PDFRawStream)
    const operators = new TextDecoder().decode(decodePDFRawStream(stream).decode())
    assert.ok(operators.includes(`<${Buffer.from(String(7 + index)).toString('hex')}> Tj`))
    const matrix = operators.match(/^([^\n]+) Tm$/m)?.[1].split(' ').map(Number)
    assert.ok(matrix)
    const rounded = matrix.slice(0, 4).map(n => Math.round(n) || 0)
    assert.deepEqual(rounded, [[1, 0, 0, 1], [0, 1, -1, 0], [-1, 0, 0, -1], [0, -1, 1, 0]][index])
  })
})

test('ZIP extraction keeps both files when paths flatten to the same Windows name', async () => {
  const { BlobReader, BlobWriter, ZipWriter } = await import('@zip.js/zip.js')
  const zip = new ZipWriter(new BlobWriter())
  for (const [path, content] of [['a/report.txt', 'one'], ['b/REPORT.TXT', 'two'], ['c/NUL.txt', 'three']]) {
    await zip.add(path, new BlobReader(new Blob([content])), { useWebWorkers: false })
  }
  const file = new File([await zip.close()], 'reports.zip')
  const result = await executePlan({ steps: [step('extract-zip')] }, [file])
  assert.deepEqual(result.files?.map(item => item.name), ['report.txt', 'REPORT (2).TXT', '_NUL.txt'])
  assert.deepEqual(await Promise.all(result.files!.map(item => item.blob.text())), ['one', 'two', 'three'])
})

test('conversions pass the generated file name and content to the next step', async () => {
  const file = new File(['name,city\r\nArjun,Mumbai'], 'people.csv')
  const result = await executePlan({ steps: [step('csv-json'), step('csv-json')] }, [file])
  assert.equal(result.files?.[0].name, 'people.csv')
  assert.equal(await result.files?.[0].blob.text(), await file.text())
})

test('text results can be archived and extracted', async () => {
  const steps = [step('word-count', { text: 'Hello Prism' }), step('create-zip'), step('extract-zip')]
  const result = await executePlan({ steps }, [])
  assert.equal(result.files?.[0].name, 'result.txt')
  assert.match(await result.files![0].blob.text(), /^2 words/)
})

test('checks later engine dependencies before processing the first file', async () => {
  const steps = [step('csv-json'), step('extract-audio')]
  await assert.rejects(executePlan({ steps }, []), /Step 2, .*FFmpeg/)
})

test('reports the step when a file is missing', async () => {
  await assert.rejects(executePlan({ steps: [step('csv-json')] }, []), /Step 1, .*Choose a file/)
})

test('rejects an empty plan', async () => {
  await assert.rejects(executePlan({ steps: [] }, []), /Choose a tool/)
})

test('single-column CSV converts to JSON', async () => {
  const file = new File(['name\r\nAsha\r\nRavi'], 'names.csv')
  const result = await executePlan({ steps: [step('csv-json')] }, [file])
  assert.deepEqual(JSON.parse(await result.files![0].blob.text()), [{ name: 'Asha' }, { name: 'Ravi' }])
})

test('a file that is not a PDF gets a readable error', async () => {
  const bad = new File(['hello'], 'notes.pdf', { type: 'application/pdf' })
  await assert.rejects(executePlan({ steps: [step('merge-pdf')] }, [bad, bad]), /notes\.pdf: This file is not a readable PDF/)
})

test('router steps run with tool defaults when no options were parsed', async () => {
  const { proposeCommand } = await import('../src/router')
  const { steps } = await proposeCommand('count words', 'prism-local', false)
  const tool = steps[0].tool
  for (const field of tool.fields) assert.equal(typeof steps[0].params[field.key], 'string', field.key)
})

test('malformed JSON gets a readable message', async () => {
  const file = new File(['name: Asha, roll: 1'], 'broken.json')
  await assert.rejects(executePlan({ steps: [step('csv-json')] }, [file]), /This file is not valid JSON/)
})

test('merge-video rejects fewer than two clips and missing FFmpeg cleanly', async () => {
  const clip = new File([new Uint8Array([1, 2, 3])], 'a.mp4', { type: 'video/mp4' })
  await assert.rejects(
    executePlan({ steps: [step('merge-video')] }, [clip], { qpdf: false, ffmpeg: false, tesseract: false, kiwix: false, ollama: false }),
    /Step 1, Merge Videos\. The FFmpeg engine is missing\./,
  )
  await assert.rejects(
    executePlan({ steps: [step('merge-video')] }, [clip], { qpdf: true, ffmpeg: true, tesseract: true, kiwix: true, ollama: true }),
    /Step 1, Merge Videos\. Choose at least two videos to merge\./,
  )
})
