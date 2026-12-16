import { tools, type Tool } from './catalog'

export type Step = { tool: Tool; params: Record<string, string> }
export type Plan = { steps: Step[] }

const MAX_STEPS = 3
const HINT =
  'Name the action and file type, e.g. "resize images to 800px wide as WebP", "images to PDF", "merge PDFs", "convert video to mp3", or chain steps with "then".'

const byId = new Map(tools.map(tool => [tool.id, tool] as const))
const capture = (text: string, pattern: RegExp) => text.match(pattern)?.[1]

const whole = (raw: string | undefined, min: number, max: number) => {
  if (raw === undefined) return undefined
  const n = Number(raw)
  return Number.isFinite(n) && n >= min && n <= max ? String(Math.round(n)) : undefined
}

const decimal = (raw: string | undefined, min: number, max: number) => {
  if (raw === undefined) return undefined
  const n = Number(raw)
  return Number.isFinite(n) && n >= min && n <= max ? String(Math.round(n * 100) / 100) : undefined
}

const isPdf = (text: string) => /\bpdfs?\b/.test(text)
const isImage = (text: string) =>
  /\b(?:images?|photos?|pictures?|scans?|screenshots?|jpe?gs?|pngs?|webps?|bitmaps?|icons?)\b/.test(text)
const isMedia = (text: string) =>
  /\b(?:videos?|audio|movies?|clips?|footage|songs?|tracks?|mp4|mp3|wav|ogg|aac|mkv|avi|mov)\b/.test(text)

const imageFormat = (text: string) => {
  const output = capture(text, /\b(?:to|into|as)\s+(?:an?\s+)?(webp|jpe?g|png)\b/i)
  const found =
    output ??
    (/\bwebp\b/i.test(text) ? 'webp' : /\bjpe?g\b/i.test(text) ? 'jpeg' : /\bpng\b/i.test(text) ? 'png' : undefined)
  return found?.toLowerCase() === 'jpg' ? 'jpeg' : found?.toLowerCase()
}

const mediaFormat = (text: string) =>
  capture(text, /\b(?:to|into|as)\s+(?:an?\s+)?(mp4|mp3|wav|ogg|aac)\b/i)?.toLowerCase() ??
  capture(text, /\b(mp4|mp3|wav|ogg|aac)\b/i)?.toLowerCase()

const pageList = (text: string) => {
  const raw = capture(text, /\bpages?\s*[:#]?\s*(\d[\d\s,–—-]*)/i)
  if (!raw) return undefined
  const pages = raw
    .replace(/\s*[–—-]\s*/g, '-')
    .replace(/\s*,\s*/g, ',')
    .replace(/[\s,]+$/, '')
  return /^\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*$/.test(pages) ? pages : undefined
}

const widthOf = (text: string) =>
  whole(
    capture(text, /(\d{2,5})\s*(?:px|pixels?|wide)\b/i) ??
      capture(text, /width\s*(?:of|:|=)?\s*(\d{2,5})/i) ??
      capture(text, /\b(?:resize|rescale|scale)\b[^0-9]{0,20}(\d{2,5})\b/i),
    1,
    12000,
  )

const qualityOf = (text: string) => whole(capture(text, /quality\s*(?:of|:|=)?\s*(\d{1,3})/i), 1, 100)

const quoted = (text: string) => capture(text, /["'“”]([^"'“”]{1,200})["'“”]/)

const transformOf = (text: string) => {
  if (/\bflip\b[^.]*\bhorizont|\bhorizontal\s+flip\b|\bmirror\b/i.test(text)) return 'Flip horizontally'
  if (/\bflip\b[^.]*\bvertic|\bvertical\s+flip\b/i.test(text)) return 'Flip vertically'
  const angle = capture(text, /\b(90|180|270)\b/)
  if (angle === '90') return '90° clockwise'
  if (angle === '180') return '180°'
  if (angle === '270') return '270° clockwise'
  return undefined
}

type Rule = {
  id: string
  when: (text: string) => boolean
  params?: (text: string) => Record<string, string | undefined>
}

const rules: Rule[] = [
  {
    id: 'unlock-pdf',
    when: text => isPdf(text) && /\b(?:unlock|decrypt)\b|\bremove\s+(?:the\s+)?(?:password|encryption)\b/.test(text),
  },
  { id: 'merge-pdf', when: text => isPdf(text) && /\b(?:merge|combine|join|stitch|concatenate|append)\b/.test(text) },
  {
    id: 'pdf-images',
    when: text => /\bpdfs?\b[^.]*\b(?:to|into|as)\b[^.]*\b(?:images?|pngs?|jpe?gs?|pictures?)\b/.test(text),
    params: text => ({ pages: pageList(text) }),
  },
  {
    id: 'images-pdf',
    when: text =>
      (isImage(text) && /\b(?:to|into|as)\b/.test(text) && isPdf(text)) ||
      (isPdf(text) && /\bfrom\b/.test(text) && isImage(text)) ||
      (isPdf(text) && isImage(text) && /\b(?:make|create|build|turn|convert)\b/.test(text)),
  },
  { id: 'split-pdf', when: text => isPdf(text) && /\bsplit\b/.test(text), params: text => ({ pages: pageList(text) }) },
  {
    id: 'rotate-pdf',
    when: text => isPdf(text) && /\brotate\b/.test(text),
    params: text => ({ angle: capture(text, /\b(90|180|270)\b/), pages: pageList(text) }),
  },
  {
    id: 'reorder-pdf',
    when: text => isPdf(text) && /\b(?:reorder|rearrange|re-?order)\b/.test(text),
    params: text => ({ pages: pageList(text) }),
  },
  {
    id: 'watermark-pdf',
    when: text => /\bwatermark\b/.test(text),
    params: text => ({
      text: quoted(text) ?? capture(text, /\bwatermark[^.]*?\b(?:with|saying|text)\s+([a-z0-9 &'#-]{1,40})/i),
    }),
  },
  { id: 'protect-pdf', when: text => isPdf(text) && /\b(?:protect|encrypt|lock|secure)\b/.test(text) },
  {
    id: 'pdf-text',
    when: text =>
      isPdf(text) && (/\b(?:extract|get|grab|pull|copy|save)\b/.test(text) || /\bpdfs?\s+to\s+text\b/.test(text)) && /\btext\b/.test(text),
  },
  { id: 'compress-pdf', when: text => isPdf(text) && /\b(?:compress|shrink|optimis|optimiz|reduce)\b/.test(text) },
  {
    id: 'resize-image',
    when: text =>
      !isPdf(text) &&
      !isMedia(text) &&
      (/\b(?:resize|rescale|scale)\b/.test(text) || (widthOf(text) !== undefined && imageFormat(text) !== undefined)),
    params: text => ({ width: widthOf(text), format: imageFormat(text), quality: qualityOf(text) }),
  },
  {
    id: 'compress-image',
    when: text => !isPdf(text) && !isMedia(text) && /\b(?:compress|shrink|optimis|optimiz|reduce)\b/.test(text),
    params: text => ({ format: imageFormat(text), quality: qualityOf(text) }),
  },
  {
    id: 'convert-image',
    when: text =>
      !isPdf(text) &&
      !isMedia(text) &&
      imageFormat(text) !== undefined &&
      (/\bconvert\b/.test(text) || /\b(?:to|into|as)\b/.test(text) || isImage(text)),
    params: text => ({ format: imageFormat(text), quality: qualityOf(text) }),
  },
  {
    id: 'gray-image',
    when: text => !isPdf(text) && !isMedia(text) && /\b(?:grayscale|greyscale|monochrome|black\s+and\s+white)\b/.test(text),
  },
  {
    id: 'rotate-image',
    when: text => !isPdf(text) && !isMedia(text) && /\b(?:rotate|flip|mirror)\b/.test(text),
    params: text => ({ transform: transformOf(text) }),
  },
  {
    id: 'crop-image',
    when: text => !isPdf(text) && !isMedia(text) && /\bcrop\b/.test(text),
    params: text => {
      const size = text.match(/(\d{2,5})\s*[x×]\s*(\d{2,5})/i)
      return {
        x: whole(capture(text, /\bx\s*(?:of|:|=)?\s*(\d{1,5})/i), 0, 12000),
        y: whole(capture(text, /\by\s*(?:of|:|=)?\s*(\d{1,5})/i), 0, 12000),
        width: whole(size?.[1], 1, 12000),
        height: whole(size?.[2], 1, 12000),
      }
    },
  },
  {
    id: 'border-image',
    when: text => !isPdf(text) && !isMedia(text) && /\b(?:border|frame)\b/.test(text),
    params: text => {
      const color = capture(text, /#([0-9a-f]{3,8})\b/i)
      return { width: widthOf(text), color: color ? `#${color.toLowerCase()}` : undefined }
    },
  },
  {
    id: 'ocr-image',
    when: text =>
      /\bocr\b/.test(text) ||
      (isImage(text) && /\btext\b/.test(text) && /\b(?:extract|read|recogni[sz]e|get)\b/.test(text)) ||
      /\b(?:photos?|images?|pictures?|screenshots?)\s+to\s+text\b/.test(text),
  },
  {
    id: 'compress-video',
    when: text =>
      /\b(?:compress|shrink|reduce)\b/.test(text) && /\b(?:video|movie|clip|footage|mp4)\b/.test(text),
    params: text => ({ crf: whole(capture(text, /\bcrf\s*(?:of|:|=)?\s*(\d{1,2})/i), 18, 40) }),
  },
  {
    id: 'trim-media',
    when: text =>
      /\b(?:trim|cut)\b/.test(text) && /\b(?:video|audio|media|movie|clip|sound|seconds?)\b/.test(text),
    params: text => {
      const start = decimal(capture(text, /\b(?:from|start(?:ing)?(?:\s+at)?)\s+(\d+(?:\.\d+)?)/i), 0, 86400)
      const end = decimal(capture(text, /\bto\s+(\d+(?:\.\d+)?)\s*(?:s|sec|seconds?)\b/i), 0, 86400)
      const span = decimal(
        capture(text, /\bfor\s+(\d+(?:\.\d+)?)\s*(?:s|sec|seconds?)\b/i) ??
          capture(text, /\bfirst\s+(\d+(?:\.\d+)?)\s*(?:s|sec|seconds?)\b/i),
        0,
        86400,
      )
      const duration =
        span ?? (start !== undefined && end !== undefined ? decimal(String(Number(end) - Number(start)), 0, 86400) : undefined)
      return { start, duration, format: mediaFormat(text) }
    },
  },
  {
    id: 'extract-audio',
    when: text => (/\b(?:extract|rip|pull)\b/.test(text) && /\baudio\b/.test(text)) || /\baudio\b[^.]*\bfrom\b/.test(text),
  },
  {
    id: 'mute-video',
    when: text => /\b(?:mute|silence)\b/.test(text) || /\bremove\s+(?:the\s+)?audio\b/.test(text),
  },
  {
    id: 'convert-media',
    when: text => (/\bconvert\b/.test(text) || isMedia(text)) && mediaFormat(text) !== undefined,
    params: text => ({ format: mediaFormat(text) }),
  },
  { id: 'csv-json', when: text => /\bcsv\b/.test(text) && /\bjson\b/.test(text) },
  {
    id: 'extract-zip',
    when: text => /\bzip\b/.test(text) && /\b(?:extract|unzip|unpack|open|list)\b/.test(text),
  },
  {
    id: 'create-zip',
    when: text => /\bzip\b/.test(text) || (/\b(?:archive|bundle)\b/.test(text) && /\bfiles?\b/.test(text)),
  },
  {
    id: 'qr-code',
    when: text => /\bqr\b/.test(text),
    params: text => ({
      text: quoted(text) ?? capture(text, /\bqr(?:\s*code)?\s+(?:for|with|containing|of)\s+(.{1,120})/i)?.trim(),
    }),
  },
  {
    id: 'password',
    when: text =>
      !isPdf(text) && /\bpass(?:word|phrase)\b/.test(text) && /\b(?:generate|create|make|random|new)\b/.test(text),
    params: text => ({
      length: whole(
        capture(text, /\b(?:length|of)\s+(\d{1,3})\b/i) ?? capture(text, /\b(\d{1,3})\s*(?:characters|chars)\b/i),
        12,
        128,
      ),
    }),
  },
  { id: 'word-count', when: text => /\bword count\b/.test(text) || (/\bcount\b/.test(text) && /\bwords?\b/.test(text)) },
]

function sanitize(tool: Tool, raw: Record<string, unknown>, strict: boolean) {
  const params: Record<string, string> = {}
  for (const field of tool.fields) {
    const value = raw[field.key]
    if (value === undefined || value === null) continue
    if (typeof value !== 'string' && typeof value !== 'number') continue
    let text = String(value).trim()
    if (!text || text.length > 500) continue
    if (strict && /:\/\/|^\s*(?:file|data|javascript):|[$`]/.test(text)) continue
    if (field.options) {
      const allowed = field.options.find(option => option.toLowerCase() === text.toLowerCase())
      if (!allowed) continue
      text = allowed
    }
    if (field.type === 'number') {
      const n = Number(text)
      if (!Number.isFinite(n) || Math.abs(n) > 1_000_000) continue
      text = String(Math.round(n))
    }
    params[field.key] = text
  }
  return params
}

function match(segment: string, context?: string): Step | undefined {
  const attempts = context ? [`${context} ${segment}`, segment] : [segment]
  for (const original of attempts) {
    const text = original.toLowerCase()
    for (const rule of rules) {
      if (!rule.when(text)) continue
      const tool = byId.get(rule.id)
      if (!tool) continue
      return { tool, params: sanitize(tool, rule.params?.(original) ?? {}, false) }
    }
  }
  return undefined
}

const contextFor = (tool: Tool) =>
  tool.category === 'PDF' ? 'pdf' : tool.category === 'Image' ? 'image' : tool.category === 'Media' ? 'video' : 'file'

const catalogText = tools
  .map(tool => {
    const fields = tool.fields.length
      ? tool.fields
          .map(field =>
            field.options
              ? `${field.key}=[${field.options.join('|')}]`
              : `${field.key}=${field.type === 'number' ? 'number' : 'text'}`,
          )
          .join(', ')
      : 'none'
    return `- ${tool.id} (${tool.name}): ${tool.description} Params: ${fields}`
  })
  .join('\n')

const SYSTEM = `You turn a file-processing request into Prism tool steps.
Reply with JSON only, no prose or code fences: {"steps":[{"tool":"<id>","params":{"<field>":"<value>"}}]}
Rules:
- 1 to ${MAX_STEPS} steps, in the order they should run.
- Use only the tool ids and param keys listed below. Omit anything you are unsure about.
- Option values must be copied exactly from the listed options; never invent modes.
- Never include URLs, code or extra keys.
Tools:
${catalogText}`

function parseAnswer(answer: string): Step[] {
  const cleaned = answer.replace(/```(?:json)?/gi, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('The local model did not return JSON.')
  let data: unknown
  try {
    data = JSON.parse(cleaned.slice(start, end + 1))
  } catch {
    throw new Error('The local model returned invalid JSON.')
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('The local model returned an unexpected plan.')
  const root = data as Record<string, unknown>
  if (Object.keys(root).some(key => key !== 'steps')) throw new Error('The local model returned extra fields.')
  const list = root.steps
  if (!Array.isArray(list) || list.length < 1 || list.length > MAX_STEPS) {
    throw new Error(`The local model must return 1–${MAX_STEPS} steps.`)
  }
  const steps: Step[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('The local model returned a malformed step.')
    const step = item as Record<string, unknown>
    if (Object.keys(step).some(key => key !== 'tool' && key !== 'params')) {
      throw new Error('The local model returned an unknown step field.')
    }
    const tool = typeof step.tool === 'string' ? byId.get(step.tool) : undefined
    if (!tool) throw new Error(`The local model chose an unknown tool: ${String(step.tool)}.`)
    const params = step.params
    if (params !== undefined && (!params || typeof params !== 'object' || Array.isArray(params))) {
      throw new Error('The local model returned malformed parameters.')
    }
    steps.push({ tool, params: sanitize(tool, (params ?? {}) as Record<string, unknown>, true) })
  }
  return steps
}

async function askModel(prompt: string, model: string) {
  const { localChat } = await import('./platform')
  const answer = await localChat(model, [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: prompt },
  ])
  return parseAnswer(answer)
}

export async function proposeCommand(prompt: string, model: string, allowAi: boolean): Promise<Plan> {
  const text = prompt.trim().replace(/\s+/g, ' ').slice(0, 2000)
  if (!text) throw new Error('Describe the job you want Prism to do.')

  const segments = text
    .split(/\s+then\s+|\s*->\s*|\s*→\s*|\s*;\s*/i)
    .map(segment => segment.trim())
    .filter(Boolean)
  if (segments.length > MAX_STEPS) throw new Error(`Keep a chain to ${MAX_STEPS} steps joined with "then".`)

  let steps: Step[] = []
  for (const segment of segments) {
    const step = match(segment, steps.length ? contextFor(steps[steps.length - 1].tool) : undefined)
    if (!step) {
      steps = []
      break
    }
    steps.push(step)
  }
  if (steps.length) return { steps }

  if (!allowAi) throw new Error(`Couldn't match that request. ${HINT}`)
  try {
    return { steps: await askModel(text, model) }
  } catch (error) {
    const reason = error instanceof Error && error.message ? ` ${error.message}` : ''
    throw new Error(`Couldn't turn that into a Prism job.${reason} ${HINT}`)
  }
}
