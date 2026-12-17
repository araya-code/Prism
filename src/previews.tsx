import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, Film, GripVertical, Pause, Play, Scissors, X } from 'lucide-react'
import { openPdf, type OutputFile } from './engines'
import { fileDisplaySize, isNativeMediaFile, mediaPreviewUrl, probeNativeMediaClip } from './platform'
import { summarizeMergeMode, type MediaProbeInfo } from './toolHelpers'

export type Kind = 'image' | 'video' | 'audio' | 'pdf' | 'other'

const IMAGE = /\.(png|jpe?g|webp|gif|bmp|ico|svg)$/i
const VIDEO = /\.(mp4|webm|mov|m4v|mkv|avi|ogv)$/i
const AUDIO = /\.(mp3|wav|ogg|aac|m4a|flac|oga)$/i

export function kindOf(name: string, type = ''): Kind {
  if (type.startsWith('image/') || IMAGE.test(name)) return 'image'
  if (type.startsWith('video/') || VIDEO.test(name)) return 'video'
  if (type.startsWith('audio/') || AUDIO.test(name)) return 'audio'
  if (type === 'application/pdf' || /\.pdf$/i.test(name)) return 'pdf'
  return 'other'
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

export function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds)
  const minutes = Math.floor(safe / 60)
  return `${minutes}:${(safe - minutes * 60).toFixed(1).padStart(4, '0')}`
}

/** An object URL for a file or blob that is released when it is no longer needed. */
export function useUrl(source?: Blob | null, directUrl?: string): string {
  const [url, setUrl] = useState(directUrl ?? '')
  useEffect(() => {
    if (directUrl) { setUrl(directUrl); return }
    if (!source) { setUrl(''); return }
    const next = URL.createObjectURL(source)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [source, directUrl])
  return url
}

/** Renders the first pages of a PDF as small pictures. Resolves to an empty list when the PDF cannot be read (for example, it needs a password). */
function usePdfPages(file: File | undefined, count: number, width: number): { pages: string[]; failed: boolean } {
  const [state, setState] = useState<{ pages: string[]; failed: boolean }>({ pages: [], failed: false })
  useEffect(() => {
    if (!file) { setState({ pages: [], failed: false }); return }
    let stale = false
    let close: (() => Promise<void>) | undefined
    setState({ pages: [], failed: false })
    void (async () => {
      try {
        const { doc, destroy } = await openPdf(file)
        close = destroy
        const pages: string[] = []
        for (let number = 1; number <= Math.min(count, doc.numPages) && !stale; number++) {
          const page = await doc.getPage(number)
          const base = page.getViewport({ scale: 1 })
          const viewport = page.getViewport({ scale: width / base.width })
          const canvas = document.createElement('canvas')
          canvas.width = Math.ceil(viewport.width)
          canvas.height = Math.ceil(viewport.height)
          await page.render({ canvasContext: canvas.getContext('2d')!, viewport }).promise
          pages.push(canvas.toDataURL('image/jpeg', 0.82))
        }
        if (!stale) setState({ pages, failed: false })
      } catch { if (!stale) setState({ pages: [], failed: true }) }
      finally { if (close) await close().catch(() => {}) }
    })()
    return () => { stale = true }
  }, [file, count, width])
  return state
}

function PdfPages({ file, count = 3, label }: { file: File; count?: number; label: string }) {
  const { pages, failed } = usePdfPages(file, count, 320)
  if (failed) return <p className="muted preview-note">No preview for this PDF (it may need a password). It will still work.</p>
  if (!pages.length) return <p className="muted preview-note">Preparing preview…</p>
  return <div className="preview-pages" aria-label={label}>{pages.map((src, index) => <img key={index} src={src} alt={`${label}, page ${index + 1}`} />)}</div>
}

function Dimensions({ file }: { file: Blob }) {
  const url = useUrl(file)
  const [size, setSize] = useState('')
  useEffect(() => { setSize('') }, [url])
  return <><img className="sr-only" src={url} alt="" onLoad={event => setSize(`${event.currentTarget.naturalWidth} × ${event.currentTarget.naturalHeight} px`)} />{size && <span>{size}</span>}</>
}

/** One picture, video or audio file, shown the way the person will see it when it is saved. */
export function MediaView({ file, name = file instanceof File ? file.name : 'file', compact = false, url: directUrl, size: knownSize }: { file: Blob; name?: string; compact?: boolean; url?: string; size?: number }) {
  const fallbackUrl = !directUrl && file instanceof File ? mediaPreviewUrl(file) : undefined
  const resolvedUrl = directUrl ?? fallbackUrl
  const url = useUrl(resolvedUrl ? null : file, resolvedUrl)
  const size = knownSize ?? (file instanceof File ? fileDisplaySize(file) : file.size)
  const kind = kindOf(name, file.type)
  const [failed, setFailed] = useState(false)
  const [duration, setDuration] = useState(0)
  useEffect(() => { setFailed(false); setDuration(0) }, [url])
  if (kind === 'image') return <figure className={`preview-figure ${compact ? 'compact' : ''}`}>
    <div className="preview-checker">{url && <img src={url} alt={`Preview of ${name}`} />}</div>
    <figcaption><strong>{name}</strong><span>{formatBytes(size)}</span><Dimensions file={file} /></figcaption>
  </figure>
  if (kind === 'video' || kind === 'audio') return <figure className={`preview-figure ${compact ? 'compact' : ''}`}>
    {failed ? <p className="muted preview-note">This player can't show {name}, but Prism can still process it.</p> :
      kind === 'video' ? <video className="preview-video" src={url} controls preload="metadata" onLoadedMetadata={event => setDuration(event.currentTarget.duration || 0)} onError={() => setFailed(true)} aria-label={`Video preview of ${name}`} />
        : <audio className="preview-audio" src={url} controls preload="metadata" onLoadedMetadata={event => setDuration(event.currentTarget.duration || 0)} onError={() => setFailed(true)} aria-label={`Audio preview of ${name}`} />}
    <figcaption><strong>{name}</strong>{duration > 0 && <span>{formatTime(duration)}</span>}<span>{formatBytes(size)}</span></figcaption>
  </figure>
  if (kind === 'pdf') return <figure className="preview-figure">
    <PdfPages file={file instanceof File ? file : new File([file], name, { type: 'application/pdf' })} label={`Preview of ${name}`} />
    <figcaption><strong>{name}</strong><span>{formatBytes(size)}</span></figcaption>
  </figure>
  return null
}

const MAX_SHOWN = 8

/** What came out of a tool, before it is saved. */
export function OutputPreview({ files, inputs }: { files: OutputFile[]; inputs?: File[] }) {
  const previewable = files.filter(({ name, blob }) => kindOf(name, blob.type) !== 'other')
  if (!previewable.length) return null
  const shown = previewable.slice(0, MAX_SHOWN)
  const outSize = (entry: OutputFile) => entry.size ?? entry.blob.size
  const single = files.length === 1 && inputs?.length === 1 ? { before: fileDisplaySize(inputs[0]), after: outSize(files[0]) } : undefined
  const merged = files.length === 1 && inputs && inputs.length > 1
    ? { count: inputs.length, before: inputs.reduce((sum, file) => sum + fileDisplaySize(file), 0), after: outSize(files[0]) }
    : undefined
  const change = single && single.before > 0 ? Math.round((single.after - single.before) / single.before * 100) : 0
  return <section className="preview-panel" aria-label="Result preview">
    <div className="preview-head"><strong>Preview</strong>
      {single && <span className="muted">Was {formatBytes(single.before)}, now {formatBytes(single.after)}{change !== 0 ? ` (${change > 0 ? '+' : ''}${change}%)` : ''}</span>}
      {merged && <span className="muted">{merged.count} clips ({formatBytes(merged.before)}) → {formatBytes(merged.after)}</span>}</div>
    <div className={`preview-grid ${shown.length > 1 ? 'many' : ''}`}>{shown.map(({ name, blob, url, size }, index) => <MediaView key={`${name}-${index}`} file={blob} name={name} url={url} size={size} compact={shown.length > 1} />)}</div>
    {previewable.length > MAX_SHOWN && <p className="muted preview-note">Showing {MAX_SHOWN} of {previewable.length} files. All of them will be saved.</p>}
    <p className="muted preview-note">Happy with it? Save it below. If not, change the settings above and run the tool again.</p>
  </section>
}

/** The chosen input file(s), shown before running, so it is clear what the tool will work on. */
export function InputPreview({ files }: { files: File[] }) {
  const first = files[0]
  const kind = first ? kindOf(first.name, first.type) : 'other'
  if (!first || kind === 'other') return null
  if (kind === 'pdf' && files.length > 1) return <div className="preview-panel" aria-label="Input preview"><strong>Your PDFs, in this order ({files.length})</strong>
    <div className="preview-strip">{files.slice(0, 12).map((file, index) => <figure className="preview-figure compact" key={`${file.name}-${index}`}>
      <PdfPages file={file} count={1} label={`Preview of ${file.name}`} /><figcaption><strong>{index + 1}. {file.name}</strong><span>{formatBytes(file.size)}</span></figcaption></figure>)}</div></div>
  if (kind === 'pdf') return <div className="preview-panel" aria-label="Input preview"><strong>Your file</strong><PdfPages file={first} count={3} label={`Preview of ${first.name}`} /></div>
  if (kind === 'image' && files.length > 1) return <div className="preview-panel" aria-label="Input preview"><strong>Your images ({files.length})</strong>
    <div className="preview-strip">{files.slice(0, 12).map((file, index) => <MediaView key={`${file.name}-${index}`} file={file} compact />)}</div></div>
  return <div className="preview-panel" aria-label="Input preview"><strong>Your file</strong><MediaView file={first} /></div>
}

/** The size the resized picture will have, worked out from the chosen settings. */
export function resizedSize(original: { width: number; height: number }, params: Record<string, string>) {
  const scale = params.unit === 'Percentage' ? (Number(params.percent) || 0) / 100 : (Number(params.width) || 0) / original.width
  if (!(scale > 0)) return undefined
  return { width: Math.max(1, Math.round(original.width * scale)), height: Math.max(1, Math.round(original.height * scale)) }
}

export function useNaturalSize(file?: File): { width: number; height: number } | undefined {
  const url = useUrl(file)
  const [size, setSize] = useState<{ width: number; height: number }>()
  useEffect(() => {
    setSize(undefined)
    if (!url) return
    const image = new Image()
    image.onload = () => setSize({ width: image.naturalWidth, height: image.naturalHeight })
    image.src = url
  }, [url])
  return size
}

export function ResizeHint({ file, params }: { file: File; params: Record<string, string> }) {
  const original = useNaturalSize(file)
  if (!original) return null
  const next = resizedSize(original, params)
  return <p className="preview-hint">Original {original.width} × {original.height} px{next ? <> → new size <strong>{next.width} × {next.height} px</strong></> : null}</p>
}

// ---- Crop ------------------------------------------------------------------------------------------------

type Rect = { x: number; y: number; width: number; height: number }
type Handle = 'move' | 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se'
const MIN = 8
const RATIOS: Record<string, number | undefined> = { Free: undefined, '1:1': 1, '4:3': 4 / 3, '3:4': 3 / 4, '16:9': 16 / 9, '9:16': 9 / 16 }

/** Moves or resizes a crop rectangle. Everything is in image pixels, and the rectangle always stays inside the picture. */
export function dragRect(start: Rect, handle: Handle, dx: number, dy: number, bounds: { width: number; height: number }, ratio?: number): Rect {
  const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
  if (handle === 'move') {
    return { ...start, x: Math.round(clamp(start.x + dx, 0, bounds.width - start.width)), y: Math.round(clamp(start.y + dy, 0, bounds.height - start.height)) }
  }
  let left = start.x, top = start.y, right = start.x + start.width, bottom = start.y + start.height
  if (handle.includes('w')) left = clamp(left + dx, 0, right - MIN)
  if (handle.includes('e')) right = clamp(right + dx, left + MIN, bounds.width)
  if (handle.includes('n')) top = clamp(top + dy, 0, bottom - MIN)
  if (handle.includes('s')) bottom = clamp(bottom + dy, top + MIN, bounds.height)
  if (ratio) {
    // Keep the shape: the edge being dragged decides the width, then the height follows and is kept inside the picture.
    let width = right - left
    let height = width / ratio
    const anchoredTop = handle.includes('s') || handle === 'e' || handle === 'w'
    const room = anchoredTop ? bounds.height - top : bottom
    if (height > room) { height = room; width = height * ratio }
    if (handle.includes('w')) left = right - width; else right = left + width
    if (anchoredTop) bottom = top + height; else top = bottom - height
  }
  return { x: Math.round(left), y: Math.round(top), width: Math.max(1, Math.round(right - left)), height: Math.max(1, Math.round(bottom - top)) }
}

export function CropEditor({ file, params, onChange }: { file: File; params: Record<string, string>; onChange: (params: Record<string, string>) => void }) {
  const url = useUrl(file)
  const stage = useRef<HTMLDivElement>(null)
  const drag = useRef<{ handle: Handle; start: Rect; px: number; py: number }>()
  const [natural, setNatural] = useState<{ width: number; height: number }>()
  const [ratioName, setRatioName] = useState('Free')
  const [failed, setFailed] = useState(false)
  const latest = useRef(params)
  latest.current = params
  useEffect(() => { setNatural(undefined); setFailed(false) }, [url])

  const rect: Rect = natural ? {
    x: Math.min(Math.max(0, Math.round(Number(params.x) || 0)), natural.width - 1),
    y: Math.min(Math.max(0, Math.round(Number(params.y) || 0)), natural.height - 1),
    width: Math.max(1, Math.min(Math.round(Number(params.width) || natural.width), natural.width)),
    height: Math.max(1, Math.min(Math.round(Number(params.height) || natural.height), natural.height)),
  } : { x: 0, y: 0, width: 0, height: 0 }
  if (natural) { rect.width = Math.min(rect.width, natural.width - rect.x); rect.height = Math.min(rect.height, natural.height - rect.y) }

  const write = (next: Rect) => onChange({ ...latest.current, x: String(next.x), y: String(next.y), width: String(next.width), height: String(next.height) })

  function begin(event: React.PointerEvent, handle: Handle) {
    if (!natural) return
    event.preventDefault()
    event.stopPropagation()
    stage.current?.setPointerCapture(event.pointerId)
    drag.current = { handle, start: rect, px: event.clientX, py: event.clientY }
  }
  function move(event: React.PointerEvent) {
    const active = drag.current
    if (!active || !natural || !stage.current) return
    const box = stage.current.getBoundingClientRect()
    const scale = natural.width / box.width
    write(dragRect(active.start, active.handle, (event.clientX - active.px) * scale, (event.clientY - active.py) * scale, natural, RATIOS[ratioName]))
  }
  function end() { drag.current = undefined }
  function chooseRatio(name: string) {
    setRatioName(name)
    const ratio = RATIOS[name]
    if (!ratio || !natural) return
    const width = Math.min(rect.width, natural.height * ratio, natural.width - rect.x)
    write({ ...rect, width: Math.round(width), height: Math.round(width / ratio) })
  }
  function nudge(event: React.KeyboardEvent) {
    const step = event.shiftKey ? 10 : 1
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    const move = delta[event.key]
    if (!move || !natural) return
    event.preventDefault()
    write(dragRect(rect, 'move', move[0], move[1], natural))
  }
  const share = (value: number, whole: number) => `${value / whole * 100}%`
  const handles: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
  return <div className="preview-panel crop-editor" aria-label="Crop editor">
    <div className="preview-head"><strong>Drag the box over the part you want to keep</strong>
      <label className="crop-ratio"><span className="muted">Shape</span><select value={ratioName} onChange={event => chooseRatio(event.target.value)} aria-label="Crop shape">{Object.keys(RATIOS).map(name => <option key={name}>{name}</option>)}</select></label></div>
    {failed ? <p className="error" role="alert">This image can't be shown here, so type the numbers below instead.</p> :
      <div className="crop-stage" ref={stage} onPointerMove={move} onPointerUp={end} onPointerCancel={end} style={natural ? { aspectRatio: `${natural.width} / ${natural.height}` } : undefined}>
        {url && <img src={url} alt="Image to crop" draggable={false} onLoad={event => {
          const size = { width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight }
          setNatural(size)
          // The first time the picture is shown, start with the middle 80% so the box is easy to see and grab.
          const p = latest.current
          if (p.x === '0' && p.y === '0' && p.width === '400' && p.height === '300') {
            const width = Math.round(size.width * 0.8), height = Math.round(size.height * 0.8)
            onChange({ ...p, x: String(Math.round((size.width - width) / 2)), y: String(Math.round((size.height - height) / 2)), width: String(width), height: String(height) })
          }
        }} onError={() => setFailed(true)} />}
        {natural && <div className="crop-box" role="group" aria-label="Crop area" tabIndex={0} onKeyDown={nudge} onPointerDown={event => begin(event, 'move')}
          style={{ left: share(rect.x, natural.width), top: share(rect.y, natural.height), width: share(rect.width, natural.width), height: share(rect.height, natural.height) }}>
          {handles.map(handle => <span key={handle} className={`crop-handle ${handle}`} data-handle={handle} onPointerDown={event => begin(event, handle)} />)}
        </div>}
      </div>}
    {natural && <p className="preview-hint">Keeping <strong>{rect.width} × {rect.height} px</strong> of {natural.width} × {natural.height} px · left {rect.x}, top {rect.y}. Arrow keys nudge the box.</p>}
  </div>
}

// ---- Trim ------------------------------------------------------------------------------------------------

export function TrimEditor({ file, params, onChange }: { file: File; params: Record<string, string>; onChange: (params: Record<string, string>) => void }) {
  const directUrl = mediaPreviewUrl(file)
  const url = useUrl(directUrl ? null : file, directUrl)
  const kind = kindOf(file.name, file.type)
  const media = useRef<HTMLVideoElement & HTMLAudioElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  const latest = useRef(params)
  latest.current = params
  const loop = useRef(false)
  useEffect(() => { setDuration(0); setTime(0); setFailed(false); setPlaying(false) }, [url])

  const start = Math.max(0, Number(params.start) || 0)
  const length = Math.max(0.1, Number(params.duration) || 0.1)
  const end = duration ? Math.min(duration, start + length) : start + length
  const set = (nextStart: number, nextEnd: number) => onChange({ ...latest.current, start: String(Math.round(nextStart * 10) / 10), duration: String(Math.round(Math.max(0.1, nextEnd - nextStart) * 10) / 10) })

  // Stops (or loops) exactly at the end of the chosen part while the selection is playing.
  useEffect(() => {
    if (!playing) return
    const id = window.setInterval(() => {
      const element = media.current
      if (!element) return
      setTime(element.currentTime)
      if (loop.current && element.currentTime >= end - 0.03) { element.pause(); element.currentTime = start; loop.current = false }
    }, 40)
    return () => window.clearInterval(id)
  }, [playing, start, end])

  function playSelection() {
    const element = media.current
    if (!element) return
    loop.current = true
    element.currentTime = start
    void element.play()
  }
  function seekFromTrack(clientX: number) {
    const box = track.current?.getBoundingClientRect()
    if (!box || !duration || !media.current) return
    media.current.currentTime = Math.min(duration, Math.max(0, (clientX - box.left) / box.width * duration))
    setTime(media.current.currentTime)
  }
  function drag(event: React.PointerEvent, which: 'start' | 'end') {
    event.preventDefault()
    event.stopPropagation()
    const box = track.current!.getBoundingClientRect()
    const element = event.currentTarget as HTMLElement
    element.setPointerCapture(event.pointerId)
    const onMove = (e: PointerEvent) => {
      const value = Math.min(duration, Math.max(0, (e.clientX - box.left) / box.width * duration))
      const current = latest.current
      const s = Math.max(0, Number(current.start) || 0), e2 = Math.min(duration, s + Math.max(0.1, Number(current.duration) || 0.1))
      if (which === 'start') set(Math.min(value, e2 - 0.1), e2); else set(s, Math.max(value, s + 0.1))
      if (media.current) { media.current.currentTime = value; setTime(value) }
    }
    const done = () => { element.removeEventListener('pointermove', onMove); element.removeEventListener('pointerup', done); element.removeEventListener('pointercancel', done) }
    element.addEventListener('pointermove', onMove); element.addEventListener('pointerup', done); element.addEventListener('pointercancel', done)
  }
  function keys(event: React.KeyboardEvent, which: 'start' | 'end') {
    const step = event.shiftKey ? 1 : 0.1
    const sign = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!sign) return
    event.preventDefault()
    if (which === 'start') set(Math.min(Math.max(0, start + sign * step), end - 0.1), end); else set(start, Math.min(duration, Math.max(end + sign * step, start + 0.1)))
  }
  const share = (value: number) => `${duration ? value / duration * 100 : 0}%`

  return <div className="preview-panel trim-editor" aria-label="Trim editor">
    <div className="preview-head"><strong>Pick the part to keep</strong><span className="muted">{kind === 'video' ? 'Video' : 'Audio'}: {file.name}</span></div>
    {failed ? <p className="muted preview-note">This player can't show that format, so type the start and duration below instead. Trimming will still work.</p> :
      kind === 'video'
        ? <video ref={media} className="preview-video" src={url} controls preload="metadata" onLoadedMetadata={event => setDuration(event.currentTarget.duration || 0)} onError={() => setFailed(true)}
            onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onSeeked={event => setTime(event.currentTarget.currentTime)} aria-label="Video to trim" />
        : <audio ref={media} className="preview-audio" src={url} controls preload="metadata" onLoadedMetadata={event => setDuration(event.currentTarget.duration || 0)} onError={() => setFailed(true)}
            onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onSeeked={event => setTime(event.currentTarget.currentTime)} aria-label="Audio to trim" />}
    {!failed && duration > 0 && <>
      <div className="trim-track" ref={track} onPointerDown={event => seekFromTrack(event.clientX)}>
        <div className="trim-selected" style={{ left: share(start), width: share(end - start) }} />
        <div className="trim-playhead" style={{ left: share(time) }} />
        <span role="slider" tabIndex={0} aria-label="Start of the part to keep" aria-valuemin={0} aria-valuemax={duration} aria-valuenow={start} aria-valuetext={formatTime(start)} className="trim-thumb start" style={{ left: share(start) }} onPointerDown={event => drag(event, 'start')} onKeyDown={event => keys(event, 'start')} />
        <span role="slider" tabIndex={0} aria-label="End of the part to keep" aria-valuemin={0} aria-valuemax={duration} aria-valuenow={end} aria-valuetext={formatTime(end)} className="trim-thumb end" style={{ left: share(end) }} onPointerDown={event => drag(event, 'end')} onKeyDown={event => keys(event, 'end')} />
      </div>
      <div className="trim-actions">
        <button type="button" className="secondary" onClick={() => (playing ? media.current?.pause() : playSelection())}>{playing ? <Pause size={15} /> : <Play size={15} />} {playing ? 'Pause' : 'Play the selected part'}</button>
        <button type="button" className="secondary" onClick={() => set(Math.min(time, end - 0.1), end)}><Scissors size={14} /> Start here</button>
        <button type="button" className="secondary" onClick={() => set(start, Math.max(time, start + 0.1))}><Scissors size={14} /> End here</button>
      </div>
      <p className="preview-hint">Keeping <strong>{formatTime(start)} → {formatTime(end)}</strong> ({(end - start).toFixed(1)} s) of {formatTime(duration)}. Drag the two handles, or play the video and press "Start here" and "End here".</p>
    </>}
  </div>
}

// ---- Rotate ----------------------------------------------------------------------------------------------

export const ROTATE_TRANSFORMS: Record<string, string> = {
  '90° clockwise': 'rotate(90deg)', '180°': 'rotate(180deg)', '270° clockwise': 'rotate(270deg)',
  'Flip horizontally': 'scaleX(-1)', 'Flip vertically': 'scaleY(-1)',
}

export function RotatePreview({ file, params }: { file: File; params: Record<string, string> }) {
  const url = useUrl(file)
  const transform = ROTATE_TRANSFORMS[params.transform] ?? 'none'
  return useMemo(() => <div className="preview-panel" aria-label="Rotate preview">
    <strong>Before and after</strong>
    <div className="rotate-compare">
      <figure><div className="rotate-box"><img src={url} alt="Original image" /></div><figcaption>Before</figcaption></figure>
      <figure><div className="rotate-box"><img src={url} alt={`Image after ${params.transform}`} style={{ transform }} /></div><figcaption>After: {params.transform}</figcaption></figure>
    </div>
  </div>, [url, transform, params.transform])
}

// ---- Merge Videos ----------------------------------------------------------------------------------------

/** Moves one item from `from` to `to`, returning a new array without mutating the original. */
export function reorderItems<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items]
  if (from < 0 || from >= next.length || to < 0 || to >= next.length || from === to) return next
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

/** Sums known finite positive clip durations. */
export function sumDurations(durations: readonly (number | undefined)[]): { total: number; known: number } {
  let total = 0
  let known = 0
  for (const duration of durations) {
    if (typeof duration === 'number' && Number.isFinite(duration) && duration > 0) {
      total += duration
      known++
    }
  }
  return { total, known }
}

type ClipMeta = { thumb?: string; duration?: number; width?: number; height?: number; probe?: MediaProbeInfo; failed?: boolean }
const clipCache = new WeakMap<File, ClipMeta>()

function probeClipMeta(file: File): Promise<ClipMeta> {
  const cached = clipCache.get(file)
  if (cached) return Promise.resolve(cached)
  if (isNativeMediaFile(file)) {
    return probeNativeMediaClip(file)
      .then(info => {
        const meta: ClipMeta = {
          thumb: info.thumb ?? undefined,
          duration: info.duration > 0 ? info.duration : undefined,
          width: info.width || undefined,
          height: info.height || undefined,
          probe: info,
          failed: !info.thumb && !info.duration,
        }
        clipCache.set(file, meta)
        return meta
      })
      .catch(() => {
        const meta: ClipMeta = { failed: true }
        clipCache.set(file, meta)
        return meta
      })
  }
  return new Promise(resolve => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    let settled = false
    let duration: number | undefined
    let width: number | undefined
    let height: number | undefined

    const finish = (meta: ClipMeta) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(url)
      clipCache.set(file, meta)
      resolve(meta)
    }

    const captureFrame = () => {
      if (!video.videoWidth || !video.videoHeight) return finish({ duration, width, height, failed: true })
      try {
        const scale = Math.min(1, 320 / video.videoWidth)
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
        const context = canvas.getContext('2d')
        if (!context) return finish({ duration, width, height, failed: true })
        context.drawImage(video, 0, 0, canvas.width, canvas.height)
        const thumb = canvas.toDataURL('image/jpeg', 0.78)
        canvas.width = canvas.height = 0
        finish({ thumb, duration, width, height })
      } catch {
        finish({ duration, width, height, failed: true })
      }
    }

    const timer = window.setTimeout(() => finish({ duration, width, height, failed: true }), 5000)
    video.onloadedmetadata = () => {
      duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : undefined
      width = video.videoWidth || undefined
      height = video.videoHeight || undefined
      const seekTo = duration ? Math.min(0.05, duration / 4) : 0
      if (seekTo > 0) video.currentTime = seekTo
    }
    video.onseeked = captureFrame
    video.onloadeddata = () => { if (video.currentTime === 0) captureFrame() }
    video.onerror = () => finish({ failed: true })
    video.src = url
  })
}

export function VideoMergePreview({ files, onChange }: { files: File[]; onChange: (files: File[]) => void }) {
  const [meta, setMeta] = useState<Map<File, ClipMeta>>(() => new Map())
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    for (const file of files) {
      if (meta.has(file)) continue
      void probeClipMeta(file).then(info => {
        if (!active) return
        setMeta(prev => {
          const next = new Map(prev)
          next.set(file, info)
          return next
        })
      })
    }
    return () => { active = false }
  }, [files, meta])

  const summary = sumDurations(files.map(file => meta.get(file)?.duration))
  const mergeMode = summarizeMergeMode(files.map(file => {
    const info = meta.get(file)
    return { width: info?.width, height: info?.height, probe: info?.probe }
  }))

  return <section className="preview-panel" aria-label="Merge videos preview">
    <div className="preview-head">
      <strong>Your clips, in play order ({files.length})</strong>
      <span className="muted">
        {summary.known > 0 ? `Total ${formatTime(summary.total)} · ` : ''}
        {formatBytes(files.reduce((sum, file) => sum + fileDisplaySize(file), 0))}
      </span>
    </div>
    {files.length >= 2 && mergeMode.label && <p className="preview-hint" data-merge-mode={mergeMode.mode}><strong>{mergeMode.label}.</strong> {mergeMode.detail}</p>}
    <ol className="merge-list">
      {files.map((file, index) => {
        const info = meta.get(file)
        const size = fileDisplaySize(file)
        return <li
          key={`${file.name}-${size}-${index}`}
          className={`merge-item ${dragIndex === index ? 'dragging' : ''} ${overIndex === index && dragIndex !== index ? 'drag-over' : ''}`}
          draggable={files.length > 1}
          onDragStart={event => {
            setDragIndex(index)
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData('text/plain', String(index))
          }}
          onDragOver={event => {
            if (dragIndex === null) return
            event.preventDefault()
            if (overIndex !== index) setOverIndex(index)
          }}
          onDrop={event => {
            event.preventDefault()
            if (dragIndex !== null && dragIndex !== index) onChange(reorderItems(files, dragIndex, index))
            setDragIndex(null)
            setOverIndex(null)
          }}
          onDragEnd={() => { setDragIndex(null); setOverIndex(null) }}
        >
          <span className="merge-grip" aria-hidden="true"><GripVertical size={15} /></span>
          <div className="merge-thumb">
            {info?.thumb ? <img src={info.thumb} alt={`First frame of ${file.name}`} /> : <Film size={20} />}
            <span className="merge-index">{index + 1}</span>
          </div>
          <div className="merge-info">
            <strong>{file.name}</strong>
            <span className="muted">
              {info?.duration ? formatTime(info.duration) : info?.failed ? 'Preview unavailable' : 'Reading clip…'}
              {info?.width && info?.height ? ` · ${info.width}×${info.height}` : ''}
              {info?.probe?.video_codec ? ` · ${info.probe.video_codec.toUpperCase()}` : ''}
              {` · ${formatBytes(size)}`}
            </span>
          </div>
          <div className="merge-actions">
            <button type="button" className="icon-button" aria-label={`Move ${file.name} up`} disabled={index === 0} onClick={() => onChange(reorderItems(files, index, index - 1))}><ArrowUp size={14} /></button>
            <button type="button" className="icon-button" aria-label={`Move ${file.name} down`} disabled={index === files.length - 1} onClick={() => onChange(reorderItems(files, index, index + 1))}><ArrowUp size={14} className="down" /></button>
            <button type="button" className="icon-button" aria-label={`Remove ${file.name}`} onClick={() => onChange(files.filter((_, i) => i !== index))}><X size={15} /></button>
          </div>
        </li>
      })}
    </ol>
    {files.length < 2
      ? <p className="preview-hint">Add at least one more video clip to merge.</p>
      : <p className="muted preview-note">Use the arrows or drag clips to set the order.</p>}
  </section>
}
