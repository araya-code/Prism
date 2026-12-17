import { useEffect, useRef, useState } from 'react'
import { openPdf } from './engines'
import { errorMessage } from './platform'
import { signatureBox } from './signature'

const WIDTH = 900
const HEIGHT = 300

/** Cuts the empty margin off the drawing so the size the user picks is the size of the ink. */
function trimmed(source: HTMLCanvasElement) {
  const { data } = source.getContext('2d')!.getImageData(0, 0, source.width, source.height)
  let left = source.width, top = source.height, right = -1, bottom = -1
  for (let y = 0; y < source.height; y++) for (let x = 0; x < source.width; x++) {
    if (!data[(y * source.width + x) * 4 + 3]) continue
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
  }
  if (right < 0) return ''
  const result = document.createElement('canvas')
  result.width = right - left + 1
  result.height = bottom - top + 1
  result.getContext('2d')!.drawImage(source, -left, -top)
  return result.toDataURL('image/png')
}

export function SignaturePad({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled?: boolean }) {
  const pad = useRef<HTMLCanvasElement>(null)
  const last = useRef<{ x: number; y: number }>()
  const [typed, setTyped] = useState('')
  const context = () => {
    const context = pad.current!.getContext('2d', { willReadFrequently: true })!
    context.strokeStyle = context.fillStyle = '#16245c'
    context.lineWidth = 7
    context.lineCap = context.lineJoin = 'round'
    return context
  }
  const point = (event: React.PointerEvent) => {
    const box = pad.current!.getBoundingClientRect()
    return { x: (event.clientX - box.left) * WIDTH / box.width, y: (event.clientY - box.top) * HEIGHT / box.height }
  }
  const clear = () => { context().clearRect(0, 0, WIDTH, HEIGHT) }
  function draw(event: React.PointerEvent) {
    if (!last.current) return
    const next = point(event)
    const ink = context()
    ink.beginPath()
    ink.moveTo(last.current.x, last.current.y)
    ink.lineTo(next.x, next.y)
    ink.stroke()
    last.current = next
  }
  function finish() {
    if (!last.current) return
    last.current = undefined
    onChange(trimmed(pad.current!))
  }
  function type(text: string) {
    setTyped(text)
    clear()
    if (text.trim()) {
      const ink = context()
      const font = (size: number) => `${size}px "Segoe Script", "Ink Free", cursive`
      ink.font = font(130)
      ink.font = font(Math.min(130, 130 * (WIDTH - 60) / ink.measureText(text).width))
      ink.textAlign = 'center'
      ink.textBaseline = 'middle'
      ink.fillText(text, WIDTH / 2, HEIGHT / 2)
    }
    onChange(trimmed(pad.current!))
  }
  return <div className="field full signature-field"><span>Signature</span>
    <canvas ref={pad} width={WIDTH} height={HEIGHT} className="signature-pad" role="img" aria-label={value ? 'Your signature' : 'Draw your signature here, or type your name below'}
      onPointerDown={event => {
        if (disabled || event.button !== 0) return
        if (typed) { setTyped(''); clear() }
        event.currentTarget.setPointerCapture(event.pointerId)
        last.current = point(event)
        draw(event)
      }} onPointerMove={draw} onPointerUp={finish} onPointerCancel={finish} />
    <div className="button-row">
      <input value={typed} maxLength={60} disabled={disabled} onChange={event => type(event.target.value)} aria-label="Type your name as a signature" placeholder="Draw above, or type your name" autoComplete="off" />
      <button type="button" className="secondary" disabled={disabled || !value} onClick={() => { setTyped(''); clear(); onChange('') }}>Clear</button>
    </div>
  </div>
}

/** Shows the chosen page with the signature on it. Click or drag to move it; the number fields do the same. */
export function PlacementPreview({ file, params, onChange }: { file: File; params: Record<string, string>; onChange: (params: Record<string, string>) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const mark = useRef<HTMLImageElement>(null)
  const [error, setError] = useState('')
  const [sheetSize, setSheetSize] = useState<{ width: number; height: number }>()
  const [ratio, setRatio] = useState(0)
  const page = Number(params.page)
  useEffect(() => {
    let stale = false
    let close: (() => Promise<void>) | undefined
    setError('')
    setSheetSize(undefined)
    void (async () => {
      try {
        const { doc, destroy } = await openPdf(file)
        close = destroy
        if (stale) return
        if (!Number.isInteger(page) || page < 1 || page > doc.numPages) throw new Error(`Page must be between 1 and ${doc.numPages}.`)
        const entry = await doc.getPage(page)
        const size = entry.getViewport({ scale: 1 })
        const viewport = entry.getViewport({ scale: 900 / Math.max(size.width, size.height) })
        // Draw off screen first, so a newer page never shares a canvas with a render still in progress.
        const buffer = document.createElement('canvas')
        buffer.width = Math.ceil(viewport.width)
        buffer.height = Math.ceil(viewport.height)
        await entry.render({ canvasContext: buffer.getContext('2d')!, viewport }).promise
        if (stale || !canvas.current) return
        canvas.current.width = buffer.width
        canvas.current.height = buffer.height
        canvas.current.getContext('2d')!.drawImage(buffer, 0, 0)
        setSheetSize({ width: buffer.width, height: buffer.height })
      } catch (error) { if (!stale) setError(errorMessage(error)) }
      finally { if (close) await close().catch(() => {}) }
    })()
    return () => { stale = true }
  }, [file, page])
  const percent = (key: string, min = 0) => Math.min(100, Math.max(min, Number(params[key]) || 0))
  function place(event: React.PointerEvent) {
    if (!params.signature || !(event.buttons & 1) || !sheet.current || !mark.current) return
    const area = sheet.current.getBoundingClientRect()
    const ink = mark.current.getBoundingClientRect()
    const along = (position: number, start: number, length: number, own: number) =>
      String(Math.round(Math.min(Math.max(0, length - own), Math.max(0, position - start - own / 2)) / length * 100))
    onChange({ ...params, x: along(event.clientX, area.left, area.width, ink.width), y: along(event.clientY, area.top, area.height, ink.height) })
  }
  // The same calculation as the saved PDF, so the preview matches the result.
  const box = sheetSize && ratio ? signatureBox(sheetSize, { x: percent('x'), y: percent('y'), width: percent('width', 5) }, ratio) : undefined
  const share = (length: number, whole: number) => `${length / whole * 100}%`
  return <div className="stack signature-place">
    {error ? <p role="alert" className="error">{error}</p> : <><strong>Placement</strong>
      <p className="muted">{params.signature ? 'Click or drag on the page to move the signature.' : 'Add a signature above, then place it on the page.'}</p></>}
    <div ref={sheet} className="signature-sheet" hidden={!sheetSize || !!error} onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); place(event) }} onPointerMove={place}>
      <canvas ref={canvas} aria-label={`Preview of page ${page}`} role="img" />
      {params.signature && <img ref={mark} src={params.signature} alt="Signature position" draggable={false} onLoad={event => setRatio(event.currentTarget.naturalHeight / event.currentTarget.naturalWidth)}
        style={box && sheetSize ? { left: share(box.left, sheetSize.width), top: share(box.top, sheetSize.height), width: share(box.width, sheetSize.width) } : { visibility: 'hidden' }} />}
    </div>
  </div>
}
