import type { Tool } from './catalog'
import { calculateCgpa, convertBase, convertUnit } from './calculators'
import { encodeBmp, encodeIco, iconSizes } from './imageFormats'
import { signatureBox, signaturePosition } from './signature'
import { compareLines, wifiQrPayload, type TextDiffRow } from './textUtilities'
import {
  REENCODE_MERGE_NOTE,
  STREAM_COPY_MERGE_NOTE,
  validateInputSize,
} from './toolHelpers'

export type OutputFile = { name: string; blob: Blob; size?: number; url?: string; token?: string }
export type Output = { files?: OutputFile[]; text?: string; diff?: TextDiffRow[]; note?: string }
const stem = (name: string) => name.replace(/\.[^.]+$/, '')
const textFile = (text: string, type = 'text/plain') => new Blob([text], { type })
const output = (name: string, blob: Blob): Output => ({ files: [{ name, blob }] })

export function pageNumbers(raw: string, count: number, required = false) {
  const value = raw.trim()
  if (!value && required) throw new Error('Enter the new page order.')
  if (!value) return Array.from({ length: count }, (_, index) => index + 1)
  const pages: number[] = []
  for (const part of value.split(',')) {
    const match = part.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/)
    if (!match) throw new Error('Enter pages like 1–3, 5.')
    const start = Number(match[1])
    const end = Number(match[2] ?? match[1])
    if (start < 1 || end < 1 || start > count || end > count) throw new Error(`Pages must be between 1 and ${count}.`)
    if (pages.length + Math.abs(end - start) + 1 > 1000) throw new Error('Select up to 1,000 pages per job.')
    const step = end >= start ? 1 : -1
    for (let page = start; page !== end + step; page += step) pages.push(page)
  }
  return pages
}

const integer = (value: string, min: number, max: number, label: string) => {
  const n = Number(value)
  if (!value.trim() || !Number.isInteger(n) || n < min || n > max) throw new Error(`${label} must be between ${min} and ${max}.`)
  return n
}

function canvas(width: number, height: number) {
  if (width < 1 || height < 1 || width > 12000 || height > 12000 || width * height > 24000000) {
    throw new Error('The output exceeds the 24-megapixel image limit.')
  }
  const element = document.createElement('canvas')
  element.width = width
  element.height = height
  const context = element.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Image processing is unavailable in this webview.')
  return { element, context }
}

export function encodeCanvas(element: HTMLCanvasElement, format = 'png', quality = 0.8) {
  return new Promise<Blob>((resolve, reject) => {
    const type = `image/${format}`
    element.toBlob(blob => {
      if (blob?.type === type) resolve(blob)
      else reject(new Error(`${format.toUpperCase()} encoding is unavailable on this device. Choose PNG or JPEG.`))
    }, type, quality)
  })
}

async function encodeIcon(image: HTMLImageElement) {
  const scale = (size: number) => size / Math.max(image.naturalWidth, image.naturalHeight)
  const images = []
  for (const size of iconSizes) {
    const { element, context } = canvas(size, size)
    const width = Math.max(1, image.naturalWidth * scale(size))
    const height = Math.max(1, image.naturalHeight * scale(size))
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height)
    images.push({ size, png: new Uint8Array(await (await encodeCanvas(element)).arrayBuffer()) })
  }
  return encodeIco(images)
}

/** Blurs with the edge pixels repeated outward, so the borders do not fade to transparent. */
function drawBlurred(context: CanvasRenderingContext2D, image: HTMLImageElement, radius: number) {
  const { naturalWidth: width, naturalHeight: height } = image
  const pad = radius * 3
  const padded = document.createElement('canvas')
  padded.width = width + pad * 2
  padded.height = height + pad * 2
  const draw = padded.getContext('2d')
  if (!draw) throw new Error('Image processing is unavailable in this webview.')
  draw.imageSmoothingEnabled = false
  const columns = [[0, 1, 0, pad], [0, width, pad, width], [width - 1, 1, pad + width, pad]]
  const rows = [[0, 1, 0, pad], [0, height, pad, height], [height - 1, 1, pad + height, pad]]
  for (const [sx, sw, dx, dw] of columns) for (const [sy, sh, dy, dh] of rows) draw.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh)
  context.filter = `blur(${radius}px)`
  context.drawImage(padded, -pad, -pad)
  context.filter = 'none'
  padded.width = padded.height = 0
}

async function withImage<T>(file: File, handle: (image: HTMLImageElement) => Promise<T>): Promise<T> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    if (img.naturalWidth * img.naturalHeight > 24000000) throw new Error('The image exceeds the 24-megapixel limit.')
    return await handle(img)
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function imageTool(id: string, file: File, params: Record<string, string>) {
  const format = params.format || 'png'
  const quality = params.quality ? integer(params.quality, 1, 100, 'Quality') / 100 : 0.8
  return withImage(file, async img => {
    const width = img.naturalWidth
    const height = img.naturalHeight
    let targetWidth = width
    let targetHeight = height
    let x = 0
    let y = 0
    let border = 0
    const angle = parseInt(params.transform ?? '', 10) || 0
    if (id === 'resize-image') {
      targetWidth = params.unit === 'Percentage' ? Math.max(1, Math.round(width * integer(params.percent, 1, 400, 'Percentage') / 100)) : integer(params.width, 1, 12000, 'Width')
      targetHeight = Math.max(1, Math.round(height * targetWidth / width))
    } else if (id === 'crop-image') {
      x = integer(params.x, 0, width - 1, 'Left')
      y = integer(params.y, 0, height - 1, 'Top')
      targetWidth = integer(params.width, 1, width - x, 'Width')
      targetHeight = integer(params.height, 1, height - y, 'Height')
    } else if (id === 'rotate-image' && angle % 180 !== 0) {
      targetWidth = height
      targetHeight = width
    } else if (id === 'round-image') {
      targetWidth = Math.min(width, height)
      targetHeight = targetWidth
    } else if (id === 'border-image') {
      border = integer(params.width, 1, 2000, 'Border')
      if (!/^#[0-9a-f]{6}$/i.test(params.color)) throw new Error('Enter a color such as #ffffff.')
      targetWidth += border * 2
      targetHeight += border * 2
    }
    if (format === 'ico') return { name: `${stem(file.name)}.ico`, blob: await encodeIcon(img) }
    const { element, context } = canvas(targetWidth, targetHeight)
    if (format === 'jpeg' || border) {
      context.fillStyle = border ? params.color : '#ffffff'
      context.fillRect(0, 0, targetWidth, targetHeight)
    }
    if (id === 'rotate-image') {
      context.translate(targetWidth / 2, targetHeight / 2)
      context.rotate(angle * Math.PI / 180)
      if (params.transform === 'Flip horizontally') context.scale(-1, 1)
      if (params.transform === 'Flip vertically') context.scale(1, -1)
      context.drawImage(img, -width / 2, -height / 2)
    } else if (id === 'crop-image') {
      context.drawImage(img, x, y, targetWidth, targetHeight, 0, 0, targetWidth, targetHeight)
    } else if (id === 'round-image') {
      const half = targetWidth / 2
      context.beginPath()
      context.arc(half, half, half, 0, 2 * Math.PI)
      context.clip()
      context.drawImage(img, (targetWidth - width) / 2, (targetHeight - height) / 2)
    } else if (id === 'blur-image') {
      drawBlurred(context, img, integer(params.radius, 1, 100, 'Blur strength'))
    } else if (id === 'pixelate-image') {
      const block = integer(params.block, 2, 128, 'Pixel size')
      const small = canvas(Math.ceil(width / block), Math.ceil(height / block))
      try {
        small.context.drawImage(img, 0, 0, small.element.width, small.element.height)
        context.imageSmoothingEnabled = false
        context.drawImage(small.element, 0, 0, width, height)
      } finally {
        small.element.width = small.element.height = 0
      }
    } else {
      context.drawImage(img, border, border, targetWidth - border * 2, targetHeight - border * 2)
    }
    if (id === 'gray-image') {
      const pixels = context.getImageData(0, 0, targetWidth, targetHeight)
      for (let i = 0; i < pixels.data.length; i += 4) {
        const gray = 0.2126 * pixels.data[i] + 0.7152 * pixels.data[i + 1] + 0.0722 * pixels.data[i + 2]
        pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = gray
      }
      context.putImageData(pixels, 0, 0)
    }
    if (id === 'watermark-image') {
      const text = params.text.trim()
      if (!text || text.length > 100) throw new Error('Enter a watermark of 1–100 characters.')
      const fontSize = Math.min(128, Math.max(1, Math.round(Math.min(width, height) * 0.08)))
      context.font = `bold ${fontSize}px sans-serif`
      context.textAlign = 'center'
      context.textBaseline = 'bottom'
      context.strokeStyle = 'rgba(0, 0, 0, 0.75)'
      context.fillStyle = 'rgba(255, 255, 255, 0.9)'
      context.lineWidth = Math.max(1, fontSize / 16)
      const baseline = height - Math.min(height * 0.12, fontSize)
      context.strokeText(text, width / 2, baseline, width * 0.88)
      context.fillText(text, width / 2, baseline, width * 0.88)
    }
    try {
      if (format === 'bmp') return { name: `${stem(file.name)}-${id}.bmp`, blob: encodeBmp(context.getImageData(0, 0, targetWidth, targetHeight)) }
      return { name: `${stem(file.name)}-${id}.${format === 'jpeg' ? 'jpg' : format}`, blob: await encodeCanvas(element, format, quality) }
    } finally {
      element.width = element.height = 0
    }
  })
}

async function imagePalette(file: File, count: number): Promise<Output> {
  return withImage(file, async image => {
    const scale = Math.min(1, 128 / Math.max(image.naturalWidth, image.naturalHeight))
    const { element, context } = canvas(Math.max(1, Math.round(image.naturalWidth * scale)), Math.max(1, Math.round(image.naturalHeight * scale)))
    try {
      context.drawImage(image, 0, 0, element.width, element.height)
      const { data } = context.getImageData(0, 0, element.width, element.height)
      const groups = new Map<number, { count: number; totals: number[] }>()
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 128) continue
        const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4)
        const group = groups.get(key) ?? { count: 0, totals: [0, 0, 0] }
        group.count++
        for (let channel = 0; channel < 3; channel++) group.totals[channel] += data[i + channel]
        groups.set(key, group)
      }
      if (!groups.size) throw new Error('This image has no visible colors.')
      const colors = [...groups.values()].sort((a, b) => b.count - a.count).slice(0, count)
      return { text: colors.map(group => '#' + group.totals.map(sum => Math.round(sum / group.count).toString(16).padStart(2, '0')).join('')).join('\n') }
    } finally {
      element.width = element.height = 0
    }
  })
}

const PDF_LOCKED = 'This PDF is password-protected. Use Unlock PDF first.'
const PDF_INVALID = 'This file is not a readable PDF. It may be damaged or a different file type.'

/** Maps pdf.js and pdf-lib parser errors to messages a user can act on. */
function pdfError(error: unknown, name: string): Error {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error)
  if (/encrypt|password/i.test(text)) return new Error(`${name}: ${PDF_LOCKED}`)
  if (/InvalidPDF|Invalid PDF|Failed to parse|No PDF header|parse|xref|trailer/i.test(text)) return new Error(`${name}: ${PDF_INVALID}`)
  return error instanceof Error ? error : new Error(String(error))
}

async function loadPdfLib(file: File) {
  const { PDFDocument } = await import('pdf-lib')
  try { return await PDFDocument.load(await file.arrayBuffer()) }
  catch (error) { throw pdfError(error, file.name) }
}

export async function readPdf(file: File) {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  return pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false, useSystemFonts: true })
}

/** Opens a PDF for display, with readable errors. Call destroy when finished. */
export async function openPdf(file: File) {
  const task = await readPdf(file)
  try {
    return { doc: await task.promise, destroy: () => task.destroy() }
  } catch (error) {
    await task.destroy()
    throw pdfError(error, file.name)
  }
}

export async function pdfText(file: File) {
  const task = await readPdf(file)
  try {
    const doc = await task.promise.catch(error => { throw pdfError(error, file.name) })
    if (doc.numPages > 1000) throw new Error('Text extraction supports documents with up to 1,000 pages.')
    const pages: { page: number; text: string }[] = []
    let length = 0
    for (let page = 1; page <= doc.numPages; page++) {
      const entry = await doc.getPage(page)
      const items = await entry.getTextContent()
      const text = items.items.map(item => 'str' in item ? `${item.str}${item.hasEOL ? '\n' : ' '}` : '').join('').trim()
      length += text.length
      if (length > 5_000_000) throw new Error('The PDF contains more than five million characters.')
      pages.push({ page, text })
      entry.cleanup()
    }
    return pages
  } finally {
    await task.destroy()
  }
}

async function pdfTool(id: string, files: File[], params: Record<string, string>): Promise<Output> {
  const base = stem(files[0].name)
  if (id === 'pdf-text') {
    const pages = await pdfText(files[0])
    if (!pages.some(page => page.text)) throw new Error('This PDF has no selectable text. Try the Photo to Text tool on images of its pages.')
    return output(`${base}.txt`, textFile(pages.map(page => `Page ${page.page}\n${page.text}`).join('\n\n')))
  }
  if (id === 'pdf-images') {
    const format = params.format === 'jpeg' ? 'jpeg' : 'png'
    const task = await readPdf(files[0])
    try {
      const doc = await task.promise.catch(error => { throw pdfError(error, files[0].name) })
      const pages = pageNumbers(params.pages, doc.numPages)
      if (pages.length > 30) throw new Error('Select up to 30 pages per image export.')
      const results = []
      for (const page of new Set(pages)) {
        const entry = await doc.getPage(page)
        const size = entry.getViewport({ scale: 1 })
        const viewport = entry.getViewport({ scale: Math.min(1.5, 1800 / Math.max(size.width, size.height)) })
        const { element, context } = canvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
        try {
          await entry.render({ canvasContext: context, viewport }).promise
          results.push({ name: `${base}-page-${page}.${format === 'jpeg' ? 'jpg' : 'png'}`, blob: await encodeCanvas(element, format) })
        } finally {
          element.width = element.height = 0
          entry.cleanup()
        }
      }
      return { files: results }
    } finally {
      await task.destroy()
    }
  }
  const { PDFDocument, StandardFonts, degrees, rgb } = await import('pdf-lib')
  const newPdf = await PDFDocument.create()
  const save = async (doc: import('pdf-lib').PDFDocument) => new Blob([new Uint8Array(await doc.save())], { type: 'application/pdf' })
  if (id === 'merge-pdf') {
    if (files.length < 2) throw new Error('Choose at least two PDFs to merge.')
    for (const file of files) {
      const source = await loadPdfLib(file)
      for (const page of await newPdf.copyPages(source, source.getPageIndices())) newPdf.addPage(page)
    }
    return output('merged.pdf', await save(newPdf))
  }
  if (id === 'images-pdf') {
    for (const file of files) {
      const data = await withImage(file, async image => {
        const scale = Math.min(1, 2400 / Math.max(image.naturalWidth, image.naturalHeight))
        const { element, context } = canvas(Math.max(1, Math.round(image.naturalWidth * scale)), Math.max(1, Math.round(image.naturalHeight * scale)))
        context.fillStyle = 'white'
        context.fillRect(0, 0, element.width, element.height)
        context.drawImage(image, 0, 0, element.width, element.height)
        return (await encodeCanvas(element, 'jpeg', 0.9)).arrayBuffer()
      })
      const img = await newPdf.embedJpg(data)
      const scale = Math.min(1, 792 / Math.max(img.width, img.height))
      const width = img.width * scale
      const height = img.height * scale
      const page = newPdf.addPage([width, height])
      page.drawImage(img, { x: 0, y: 0, width, height })
    }
    return output('images.pdf', await save(newPdf))
  }
  const doc = await loadPdfLib(files[0])
  if (id === 'number-pdf') {
    const start = integer(params.start, 1, 999999, 'Starting number')
    const font = await doc.embedFont(StandardFonts.Helvetica)
    for (const [index, page] of doc.getPages().entries()) {
      const { x, y, width, height } = page.getCropBox()
      const angle = ((page.getRotation().angle % 360) + 360) % 360
      const text = String(start + index)
      const horizontal = angle === 0 || angle === 180
      const size = Math.min(11, Math.min(width, height) / 4, (horizontal ? width : height) / (2 * font.widthOfTextAtSize(text, 1)))
      const offset = ((horizontal ? width : height) - font.widthOfTextAtSize(text, size)) / 2
      const inset = Math.min(16, (horizontal ? height : width) / 4)
      const position = angle === 90 ? { x: x + width - inset, y: y + offset }
        : angle === 180 ? { x: x + width - offset, y: y + height - inset }
        : angle === 270 ? { x: x + inset, y: y + height - offset }
        : { x: x + offset, y: y + inset }
      page.drawText(text, { ...position, size, font, rotate: degrees(angle), color: rgb(0.25, 0.25, 0.3) })
    }
    return output(`${base}-numbered.pdf`, await save(doc))
  }
  if (id === 'sign-pdf') {
    if (!params.signature.startsWith('data:image/png;base64,')) throw new Error('Draw or type your signature first.')
    const page = doc.getPage(integer(params.page, 1, doc.getPageCount(), 'Page') - 1)
    const percent = { x: integer(params.x, 0, 100, 'From left'), y: integer(params.y, 0, 100, 'From top'), width: integer(params.width, 5, 100, 'Signature width') }
    const ink = await doc.embedPng(params.signature)
    const crop = page.getCropBox()
    const angle = ((page.getRotation().angle % 360) + 360) % 360
    const seen = angle % 180 === 0 ? crop : { width: crop.height, height: crop.width }
    const box = signatureBox(seen, percent, ink.height / ink.width)
    page.drawImage(ink, { ...signaturePosition(crop, angle, box), width: box.width, height: box.height, rotate: degrees(angle) })
    return output(`${base}-signed.pdf`, await save(doc))
  }
  if (id === 'watermark-pdf') {
    const text = params.text.trim()
    if (!text || text.length > 100) throw new Error('Enter a watermark of 1–100 characters.')
    // The built-in Helvetica font only covers Windows-1252 (Latin) characters.
    if (/[^\u0000-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac]/.test(text)) throw new Error('Watermarks support English (Latin) characters only.')
    const font = await doc.embedFont(StandardFonts.Helvetica)
    for (const page of doc.getPages()) {
      const size = Math.min(42, page.getWidth() * 0.65 / font.widthOfTextAtSize(text, 1))
      page.drawText(text, { font, size, x: page.getWidth() * 0.15, y: page.getHeight() * 0.42, rotate: degrees(30), opacity: 0.23, color: rgb(0.3, 0.3, 0.35) })
    }
    return output(`${base}-watermarked.pdf`, await save(doc))
  }
  const pages = pageNumbers(params.pages, doc.getPageCount(), id === 'reorder-pdf')
  if (id === 'rotate-pdf') {
    for (const number of new Set(pages)) {
      const page = doc.getPage(number - 1)
      page.setRotation(degrees((page.getRotation().angle + Number(params.angle)) % 360))
    }
    return output(`${base}-rotated.pdf`, await save(doc))
  }
  if (id === 'reorder-pdf') {
    for (const page of await newPdf.copyPages(doc, pages.map(page => page - 1))) newPdf.addPage(page)
    return output(`${base}-reordered.pdf`, await save(newPdf))
  }
  if (pages.length > 100) throw new Error('Select up to 100 pages per split.')
  const results = []
  for (const page of new Set(pages)) {
    const single = await PDFDocument.create()
    const [copy] = await single.copyPages(doc, [page - 1])
    single.addPage(copy)
    results.push({ name: `${base}-page-${page}.pdf`, blob: await save(single) })
  }
  return { files: results }
}

export function generatePassword(length: number) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!#$%&*+-=?@'
  let password = ''
  const bytes = new Uint8Array(128)
  const limit = 256 - 256 % alphabet.length
  while (password.length < length) {
    crypto.getRandomValues(bytes)
    for (const byte of bytes) {
      if (byte < limit) password += alphabet[byte % alphabet.length]
      if (password.length === length) break
    }
  }
  return password
}

function convertTextCase(text: string, format: string): string {
  if (!text.trim()) throw new Error('Enter some text to convert.')
  if (format === 'UPPERCASE') return text.toUpperCase()
  if (format === 'lowercase') return text.toLowerCase()
  const title = (word: string) => word.replace(/^\p{L}/u, letter => letter.toUpperCase())
  if (format === 'Title Case') {
    const segments = new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text)
    return Array.from(segments, part => part.isWordLike ? title(part.segment.toLowerCase()) : part.segment).join('')
  }
  const words = text.replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2')
    .toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) ?? []
  if (!words.length) throw new Error('Enter text with at least one letter or number.')
  if (format === 'snake_case') return words.join('_')
  if (format === 'camelCase') return words[0] + words.slice(1).map(title).join('')
  throw new Error('Choose a text case.')
}

async function dataTool(id: string, files: File[], params: Record<string, string>): Promise<Output> {
  switch (id) {
    case 'text-diff': {
      const result = compareLines(params.before, params.after)
      return { text: result.summary, diff: result.rows }
    }
    case 'markdown-html': {
      if (!params.text.trim()) throw new Error('Enter some Markdown first.')
      const { markdownPage } = await import('./markdown')
      return output('document.html', textFile(markdownPage(params.text), 'text/html'))
    }
    case 'unit-converter':
      return { text: convertUnit(params.amount, params.conversion) }
    case 'number-base':
      return { text: convertBase(params.amount, params.source, params.target) }
    case 'cgpa':
      return { text: calculateCgpa(params.grades, params.scale) }
    case 'csv-xlsx': {
      const { convertSpreadsheet } = await import('./spreadsheetConversion')
      const file = files[0]
      const { blob, extension } = await convertSpreadsheet(file)
      return output(`${stem(file.name)}.${extension}`, blob)
    }
    case 'xml-json': {
      const { xmlToJson, jsonToXml } = await import('./xmlJson')
      const file = files[0]
      if (file.size > 5 * 1024 * 1024) throw new Error('XML and JSON inputs are limited to 5 MB.')
      const json = file.name.toLowerCase().endsWith('.json')
      const text = await file.text()
      return json
        ? output(`${stem(file.name)}.xml`, textFile(jsonToXml(text), 'application/xml'))
        : output(`${stem(file.name)}.json`, textFile(xmlToJson(text), 'application/json'))
    }
    case 'uuid':
      return { text: Array.from({ length: integer(params.count, 1, 100, 'Number of UUIDs') }, () => crypto.randomUUID()).join('\n') }
    case 'text-case':
      return { text: convertTextCase(params.text, params.format) }
    case 'word-count': {
      const text = params.text
      const words = [...new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text)].filter(part => part.isWordLike).length
      return { text: `${words} words\n${[...text].length} characters\n${words ? Math.max(1, Math.ceil(words / 220)) : 0} min estimated reading time` }
    }
    case 'password':
      return { text: generatePassword(integer(params.length, 12, 128, 'Length')) }
    case 'wifi-qr':
    case 'qr-code': {
      const { default: QRCode } = await import('qrcode')
      const wifi = id === 'wifi-qr'
      const text = wifi ? wifiQrPayload(params.ssid, params.security, params.password, params.hidden === 'Yes') : params.text
      if (!text.trim()) throw new Error('Enter text or a URL.')
      const element = document.createElement('canvas')
      try {
        await QRCode.toCanvas(element, text, { width: 600 })
        return output(wifi ? 'wifi-qr.png' : 'qr-code.png', await encodeCanvas(element))
      } finally {
        element.width = element.height = 0
      }
    }
    case 'csv-json': {
      const { default: Papa } = await import('papaparse')
      const name = stem(files[0].name)
      const text = await files[0].text()
      if (files[0].name.toLowerCase().endsWith('.json')) {
        let rows: unknown
        try { rows = JSON.parse(text) } catch { throw new Error('This file is not valid JSON. Check for missing quotes, commas or brackets.') }
        if (!Array.isArray(rows) || rows.some(row => !row || typeof row !== 'object' || Array.isArray(row))) {
          throw new Error('JSON must contain an array of objects.')
        }
        const fields = [...new Set(rows.flatMap(row => Object.keys(row)))]
        const data = rows.map(row => fields.map(field => row[field] != null && typeof row[field] === 'object' ? JSON.stringify(row[field]) : row[field]))
        return output(`${name}.csv`, textFile(Papa.unparse({ fields, data }, { escapeFormulae: true }), 'text/csv'))
      }
      const result = Papa.parse(text, { header: true, skipEmptyLines: 'greedy' })
      // A single-column CSV has no delimiter to detect; that is not an error.
      const errors = result.errors.filter(error => error.code !== 'UndetectableDelimiter')
      if (errors.length) throw new Error(`Row ${(errors[0].row ?? 0) + 2}: ${errors[0].message}`)
      return output(`${name}.json`, textFile(JSON.stringify(result.data, null, 2), 'application/json'))
    }
    case 'create-zip':
    case 'extract-zip': {
      const { BlobReader, BlobWriter, ZipReader, ZipWriter } = await import('@zip.js/zip.js')
      if (id === 'create-zip') {
        const writer = new ZipWriter(new BlobWriter('application/zip'))
        const names = new Set<string>()
        for (const file of files) {
          const name = file.name.replace(/[/\\]/g, '_')
          if (names.has(name)) throw new Error('Rename files with duplicate names before creating the archive.')
          names.add(name)
          await writer.add(name, new BlobReader(file), { useWebWorkers: false })
        }
        return output('files.zip', await writer.close())
      }
      const reader = new ZipReader(new BlobReader(files[0]))
      try {
        const entries = (await reader.getEntries()).filter(entry => !entry.directory)
        if (entries.length > 100 || entries.reduce((sum, entry) => sum + entry.uncompressedSize, 0) > 128 * 1024 * 1024) {
          throw new Error('ZIP extraction is limited to 100 files and 128 MB uncompressed.')
        }
        const results: NonNullable<Output['files']> = []
        const usedNames = new Set<string>()
        let extracted = 0
        for (const entry of entries) {
          const writer = new BlobWriter()
          const blob = await entry.getData(writer, { checkSignature: true, useWebWorkers: false })
          extracted += blob.size
          if (extracted > 128 * 1024 * 1024) throw new Error('The extracted files exceed 128 MB.')
          let filename = entry.filename.split(/[/\\]/).pop()?.replace(/[<>:"|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '')
          if (!filename) continue
          if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(filename)) filename = `_${filename}`
          const dot = filename.lastIndexOf('.')
          const base = dot > 0 ? filename.slice(0, dot) : filename
          const extension = dot > 0 ? filename.slice(dot) : ''
          let unique = filename
          for (let suffix = 2; usedNames.has(unique.toLowerCase()); suffix++) unique = `${base} (${suffix})${extension}`
          usedNames.add(unique.toLowerCase())
          results.push({ name: unique, blob })
        }
        if (!results.length) throw new Error('The archive contains no extractable files.')
        return { files: results }
      } finally {
        await reader.close()
      }
    }
    default: throw new Error(`Unknown data tool: ${id}`)
  }
}

export async function runTool(tool: Tool, files: File[], params: Record<string, string>): Promise<Output> {
  if (tool.accept && !files.length) throw new Error('Choose a file to get started.')
  if (!tool.multiple && files.length > 1) throw new Error('This tool accepts one file.')
  if (tool.engine) {
    const { isNativeMediaFile, nativeMergeVideos, nativeProcessFile } = await import('./platform')
    const allNative = files.length > 0 && files.every(isNativeMediaFile)
    const nonNativeTotal = files.reduce((sum, file) => sum + (isNativeMediaFile(file) ? 0 : file.size), 0)
    validateInputSize(tool, nonNativeTotal, allNative)
    if (tool.id === 'merge-video') {
      if (files.length < 2) throw new Error('Choose at least two videos to merge.')
      const merged = await nativeMergeVideos(files, params)
      return {
        files: [{
          name: merged.name ?? 'merged.mp4',
          blob: merged.blob,
          size: merged.size,
          url: merged.url,
          token: merged.token,
        }],
        note: merged.reencoded ? REENCODE_MERGE_NOTE : STREAM_COPY_MERGE_NOTE,
      }
    }
    const results: NonNullable<Output['files']> = []
    for (const file of files) {
      const processed = await nativeProcessFile(tool.id, file, params)
      const extension = tool.engine === 'qpdf' ? 'pdf' : tool.engine === 'tesseract' ? 'txt' :
        tool.id === 'extract-audio' ? 'mp3' : tool.id === 'video-gif' ? 'gif' : params.format || 'mp4'
      results.push({
        name: processed.name ?? `${stem(file.name)}-${tool.id}.${extension}`,
        blob: processed.blob,
        size: processed.size,
        url: processed.url,
        token: processed.token,
      })
    }
    return { files: results }
  }
  const total = files.reduce((sum, file) => sum + file.size, 0)
  validateInputSize(tool, total, false)
  if (tool.category === 'PDF') return pdfTool(tool.id, files, params)
  if (tool.category === 'Image') {
    if (tool.id === 'image-palette') return imagePalette(files[0], integer(params.count, 1, 12, 'Number of colors'))
    const results = []
    for (const file of files) results.push(await imageTool(tool.id, file, params))
    return { files: results }
  }
  return dataTool(tool.id, files, params)
}
