import type { Tool } from './catalog'
import { nativeProcess } from './platform'

export type Output = { files?: { name: string; blob: Blob }[]; text?: string }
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
      targetWidth = integer(params.width, 1, 12000, 'Width')
      targetHeight = Math.max(1, Math.round(height * targetWidth / width))
    } else if (id === 'crop-image') {
      x = integer(params.x, 0, width - 1, 'Left')
      y = integer(params.y, 0, height - 1, 'Top')
      targetWidth = integer(params.width, 1, width - x, 'Width')
      targetHeight = integer(params.height, 1, height - y, 'Height')
    } else if (id === 'rotate-image' && angle % 180 !== 0) {
      targetWidth = height
      targetHeight = width
    } else if (id === 'border-image') {
      border = integer(params.width, 1, 2000, 'Border')
      if (!/^#[0-9a-f]{6}$/i.test(params.color)) throw new Error('Enter a color such as #ffffff.')
      targetWidth += border * 2
      targetHeight += border * 2
    }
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
    try {
      return { name: `${stem(file.name)}-${id}.${format === 'jpeg' ? 'jpg' : format}`, blob: await encodeCanvas(element, format, quality) }
    } finally {
      element.width = element.height = 0
    }
  })
}

export async function readPdf(file: File) {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  return pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false, useSystemFonts: true })
}

export async function pdfText(file: File) {
  const task = await readPdf(file)
  try {
    const doc = await task.promise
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
    const task = await readPdf(files[0])
    try {
      const doc = await task.promise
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
          results.push({ name: `${base}-page-${page}.png`, blob: await encodeCanvas(element) })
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
      const source = await PDFDocument.load(await file.arrayBuffer())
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
  const doc = await PDFDocument.load(await files[0].arrayBuffer())
  if (id === 'watermark-pdf') {
    const text = params.text.trim()
    if (!text || text.length > 100) throw new Error('Enter a watermark of 1–100 characters.')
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

async function dataTool(id: string, files: File[], params: Record<string, string>): Promise<Output> {
  switch (id) {
    case 'word-count': {
      const text = params.text
      const words = [...new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text)].filter(part => part.isWordLike).length
      return { text: `${words} words\n${[...text].length} characters\n${words ? Math.max(1, Math.ceil(words / 220)) : 0} min estimated reading time` }
    }
    case 'password':
      return { text: generatePassword(integer(params.length, 12, 128, 'Length')) }
    case 'qr-code': {
      const { default: QRCode } = await import('qrcode')
      if (!params.text.trim()) throw new Error('Enter text or a URL.')
      const element = document.createElement('canvas')
      await QRCode.toCanvas(element, params.text, { width: 600 })
      return output('qr-code.png', await encodeCanvas(element))
    }
    case 'csv-json': {
      const { default: Papa } = await import('papaparse')
      const name = stem(files[0].name)
      const text = await files[0].text()
      if (files[0].name.toLowerCase().endsWith('.json')) {
        const rows: unknown = JSON.parse(text)
        if (!Array.isArray(rows) || rows.some(row => !row || typeof row !== 'object' || Array.isArray(row))) {
          throw new Error('JSON must contain an array of objects.')
        }
        const fields = [...new Set(rows.flatMap(row => Object.keys(row)))]
        const data = rows.map(row => fields.map(field => row[field] != null && typeof row[field] === 'object' ? JSON.stringify(row[field]) : row[field]))
        return output(`${name}.csv`, textFile(Papa.unparse({ fields, data }, { escapeFormulae: true }), 'text/csv'))
      }
      const result = Papa.parse(text, { header: true, skipEmptyLines: 'greedy' })
      if (result.errors.length) throw new Error(result.errors[0].message)
      return output(`${name}.json`, textFile(JSON.stringify(result.data, null, 2), 'application/json'))
    }
    default: {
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
        let extracted = 0
        for (const entry of entries) {
          const writer = new BlobWriter()
          const blob = await entry.getData(writer, { checkSignature: true, useWebWorkers: false })
          extracted += blob.size
          if (extracted > 128 * 1024 * 1024) throw new Error('The extracted files exceed 128 MB.')
          const filename = entry.filename.split(/[/\\]/).pop()?.replace(/[<>:"|?*\x00-\x1f]/g, '_')
          if (!filename || filename === '.' || filename === '..') continue
          results.push({ name: filename, blob })
        }
        if (!results.length) throw new Error('The archive contains no extractable files.')
        return { files: results }
      } finally {
        await reader.close()
      }
    }
  }
}

export async function runTool(tool: Tool, files: File[], params: Record<string, string>): Promise<Output> {
  if (tool.accept && !files.length) throw new Error('Choose a file to get started.')
  if (!tool.multiple && files.length > 1) throw new Error('This tool accepts one file.')
  const total = files.reduce((sum, file) => sum + file.size, 0)
  if (total > 150 * 1024 * 1024) throw new Error('Input files are limited to 150 MB per job.')
  if (tool.engine) {
    const results: NonNullable<Output['files']> = []
    for (const file of files) {
      const blob = await nativeProcess(tool.id, file, params)
      const extension = tool.engine === 'qpdf' ? 'pdf' : tool.engine === 'tesseract' ? 'txt' :
        tool.id === 'extract-audio' ? 'mp3' : params.format || 'mp4'
      results.push({ name: `${stem(file.name)}-${tool.id}.${extension}`, blob })
    }
    return { files: results }
  }
  if (tool.category === 'PDF') return pdfTool(tool.id, files, params)
  if (tool.category === 'Image') {
    const results = []
    for (const file of files) results.push(await imageTool(tool.id, file, params))
    return { files: results }
  }
  return dataTool(tool.id, files, params)
}
