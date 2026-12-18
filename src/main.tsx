import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUp, Bell, BookOpen, CalendarDays, Check, ChevronRight, CircleHelp, Command, FileText, GraduationCap, Layers, LayoutGrid, Leaf, Moon, Search, Settings, Sparkles, Sun, Timer, Upload, X } from 'lucide-react'
import { categories, defaults, tools, type Tool } from './catalog'
import type { Output } from './engines'
import { checkEngines, desktop, errorMessage, listModels, pickNativeMediaFiles, releaseOutputTokens, saveFile, type EngineStatus, type ModelTier, type SavedInfo } from './platform'
import { bundledManifest, type ContentManifest, type StartLanguageId } from './contentManifest'
import {
  cancelContentDownload,
  getContentManifest,
  getContentState,
  getSavedDefaultLanguage,
  listenDownloadProgress,
  refreshContentManifest,
  removeContentItem,
  saveDefaultLanguage,
  setContentPreferences,
  startContentDownload,
  type ContentState,
  type DownloadProgressEvent,
  type DownloadTarget,
} from './contentClient'
import { Capabilities } from './Capabilities'
import { Tutorial } from './Tutorial'
import { firstRunAction, hintSeen, loadTourRecord, markHintSeen, saveTourRecord, type TourStep } from './tourFlow'
import { ContentSettings } from './ContentSettings'
import { AboutUpdates } from './AboutUpdates'
import { SaveSettingsPanel, SavedNotice } from './SaveSettings'
import { useUpdates } from './useUpdates'
import { resetToolStateForFiles } from './toolHelpers'
import type { Plan } from './router'
import { engineNames, executePlan } from './jobs'
import { ToolIcon } from './icons'
import { dismissNotice, getNotices, startReminders, subscribeReminders } from './reminders'
import { Logo } from './Logo'
import { CropEditor, InputPreview, OutputPreview, ResizeHint, RotatePreview, TrimEditor, VideoMergePreview } from './previews'
import { applyZoom, nextZoom, savedZoom, zoomDirection } from './zoom'
import '@fontsource-variable/inter'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/jetbrains-mono'
import './style.css'

const Study = lazy(() => import('./Study').then(module => ({ default: module.Study })))
const Learn = lazy(() => import('./Learn').then(module => ({ default: module.Learn })))
const Workspace = lazy(() => import('./Workspace').then(module => ({ default: module.Workspace })))
const FocusTimer = lazy(() => import('./FocusTimer').then(module => ({ default: module.FocusTimer })))
const MarkdownPreview = lazy(() => import('./MarkdownPreview').then(module => ({ default: module.MarkdownPreview })))
const SignaturePad = lazy(() => import('./PdfSigner').then(module => ({ default: module.SignaturePad })))
const PlacementPreview = lazy(() => import('./PdfSigner').then(module => ({ default: module.PlacementPreview })))

const navigation = [
  { id: 'tools', label: 'Tools hub', icon: LayoutGrid },
  { id: 'learn', label: 'Learn to code', icon: GraduationCap },
  { id: 'study', label: 'Study tutor', icon: BookOpen },
  { id: 'capabilities', label: 'Capabilities', icon: Layers },
  { id: 'write', label: 'AI writing', icon: Sparkles },
  { id: 'editor', label: 'Document editor', icon: FileText },
  { id: 'planner', label: 'Daily planner', icon: CalendarDays },
  { id: 'timer', label: 'Focus timer', icon: Timer },
] as const
type View = (typeof navigation)[number]['id'] | 'settings'

const builtinModels = ['prism-local', 'prism-quality', 'prism-balanced', 'prism-lite']
type Theme = 'dark' | 'light'
const errorText = (error: unknown) => errorMessage(error)
const initialCommand = 'Resize images to 800px and convert to WebP'

function Artifact({ output, inputs }: { output: Output; inputs?: File[] }) {
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [saved, setSaved] = useState<SavedInfo | null>(null)
  return <div className="result stack">
    <div className="result-title"><Check size={17} /> Ready</div>
    {output.note && <p role="status" className="muted">{output.note}</p>}
    {output.text !== undefined && <><pre>{output.text}</pre><button type="button" className="secondary" onClick={async () => {
      try {
        const text = output.diff?.filter(row => row.changed).flatMap(row => [
          ...(row.before === null ? [] : [`- ${row.before}`]),
          ...(row.after === null ? [] : [`+ ${row.after}`]),
        ]).join('\n')
        await navigator.clipboard.writeText(text || output.text || '')
        setCopied(true)
      } catch (error) {
        setError(errorText(error))
      }
    }}>{copied ? 'Copied' : output.diff ? 'Copy changes' : 'Copy text'}</button></>}
    {output.diff && output.diff.length > 0 && <div className="diff-scroll" tabIndex={0} role="region" aria-label="Text comparison">
      <table className="diff-table">
        <thead><tr><th scope="col">Original</th><th scope="col">Revised</th></tr></thead>
        <tbody>{output.diff.map((row, index) => <tr key={index}>
          {[row.before, row.after].map((line, side) => <td key={side} className={row.changed && line !== null ? side === 0 ? 'diff-removed' : 'diff-added' : undefined}>
            {row.changed && line !== null && <span aria-label={side === 0 ? 'Removed' : 'Added'}>{side === 0 ? '− ' : '+ '}</span>}
            {line}
          </td>)}
        </tr>)}</tbody>
      </table>
    </div>}
    {output.files && <OutputPreview files={output.files} inputs={inputs} />}
    {output.files?.map(({ name, blob, token }, index) => <button type="button" className="download" key={`${name}-${index}`} onClick={async () => {
      setError('')
      setSaved(null)
      try { setSaved(await saveFile(name, blob, token)) } catch (error) { setError(errorText(error)) }
    }}><FileText size={16} /><span>{name}</span><ArrowDownToLine size={16} /></button>)}
    <SavedNotice info={saved} />
    {error && <p role="alert" className="error">{error}</p>}
  </div>
}

function FilePicker({ files, setFiles, accept, multiple, append = false, hideList = false, nativeMedia = false, onError }: {
  files: File[]; setFiles: (files: File[]) => void; accept?: string; multiple?: boolean; append?: boolean; hideList?: boolean; nativeMedia?: boolean; onError?: (message: string) => void
}) {
  const chooser = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  function select(chosen: File[]) {
    if (!chosen.length) return
    if (!multiple) setFiles(chosen.slice(0, 1))
    else if (append && files.length) setFiles([...files, ...chosen])
    else setFiles(chosen)
  }
  function move(index: number, direction: number) {
    const next = [...files]
    const destination = index + direction
    if (destination < 0 || destination >= next.length) return
    ;[next[index], next[destination]] = [next[destination], next[index]]
    setFiles(next)
  }
  async function choose() {
    if (desktop && nativeMedia) {
      try {
        const picked = await pickNativeMediaFiles(accept, multiple)
        select(picked)
      } catch (error) {
        onError?.(errorText(error))
      }
      return
    }
    chooser.current?.click()
  }
  return <div className="stack">
    <input ref={chooser} type="file" className="sr-only" tabIndex={-1} accept={accept} multiple={multiple} onChange={event => {
      select(Array.from(event.currentTarget.files ?? []))
      event.currentTarget.value = ''
    }} />
    <button type="button" className={`drop-zone ${dragging ? 'dragging' : ''}`} onClick={() => void choose()}
      onDragOver={event => { event.preventDefault(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => { event.preventDefault(); setDragging(false); select(Array.from(event.dataTransfer.files)) }}>
      <Upload size={21} /><strong>Choose or drop {multiple ? (append && files.length ? 'more files' : 'files') : 'a file'}</strong><span>Processed on this device</span>
    </button>
    {files.length > 0 && !hideList && <ul className="file-list">
      {files.map((file, index) => <li key={`${file.name}-${index}`}><FileText size={15} /><span>{file.name}</span>
        {multiple && files.length > 1 && <><button type="button" className="icon-button" aria-label={`Move ${file.name} up`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={14} /></button><button type="button" className="icon-button" aria-label={`Move ${file.name} down`} disabled={index === files.length - 1} onClick={() => move(index, 1)}><ArrowUp size={14} className="down" /></button></>}
        <button type="button" className="icon-button" aria-label={`Remove ${file.name}`} onClick={() => setFiles(files.filter((_, i) => index !== i))}><X size={15} /></button>
      </li>)}
    </ul>}
  </div>
}

function ParamFields({ tool, params, onChange, disabled }: {
  tool: Tool; params: Record<string, string>; onChange: (params: Record<string, string>) => void; disabled?: boolean
}) {
  const fields = tool.fields.filter(({ when }) => !when || params[when[0]] === when[1])
  if (!fields.length) return null
  return <div className="fields">{fields.map(field => {
    if (field.type === 'signature') return <Suspense key={field.key} fallback={<p className="muted">Opening the signature pad…</p>}><SignaturePad value={params[field.key] ?? ''} disabled={disabled} onChange={value => onChange({ ...params, [field.key]: value })} /></Suspense>
    const props = { value: params[field.key] ?? '', disabled, onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => onChange({ ...params, [field.key]: event.target.value }) }
    return <label className={`field ${field.type === 'textarea' ? 'full' : ''}`} key={field.key}><span>{field.label}</span>
      {field.options ? <select {...props}>{field.options.map(option => <option key={option}>{option}</option>)}</select> :
        field.type === 'textarea' ? <textarea {...props} rows={tool.id === 'markdown-html' ? 12 : 5} /> : <input {...props} type={field.type ?? 'text'} min={field.type === 'number' ? 0 : undefined} step="any" autoComplete="off" />}
    </label>
  })}</div>
}

function ToolForm({ tool, status, onBack, busy, onActivity }: {
  tool: Tool; status: EngineStatus | undefined; onBack: () => void; busy: boolean; onActivity: (busy: boolean) => void
}) {
  const [files, setFiles] = useState<File[]>([])
  const [params, setParams] = useState(defaults(tool))
  const [output, setOutput] = useState<Output>()
  const [ranWith, setRanWith] = useState<File[]>()
  const [error, setError] = useState('')
  const latestOutput = useRef<Output>()
  latestOutput.current = output
  useEffect(() => () => releaseOutputTokens(latestOutput.current), [])

  function updateFiles(next: File[]) {
    releaseOutputTokens(output)
    const cleared = resetToolStateForFiles<Output>(next)
    setFiles(cleared.files)
    setError(cleared.error)
    setOutput(cleared.output)
    setRanWith(cleared.ranWith)
  }

  const ready = !tool.engine || status?.[tool.engine] === true
  return <div className="workspace active-tool">
    <button className="text-button" onClick={onBack}><ArrowLeft size={16} /> All tools</button>
    <div className="page-heading"><ToolIcon tool={tool} size={24} /><div><h1>{tool.name}</h1><p>{tool.description}</p></div></div>
    <form className="panel stack" onSubmit={async event => {
      event.preventDefault()
      if (busy || !ready) return
      releaseOutputTokens(output)
      setError('')
      setOutput(undefined)
      setRanWith(undefined)
      onActivity(true)
      try { const result = await executePlan({ steps: [{ tool, params }] }, files, status); setRanWith(files); setOutput(result) }
      catch (error) { setError(errorText(error)) }
      finally { onActivity(false) }
    }}>
      {tool.accept && <FilePicker files={files} setFiles={updateFiles} accept={tool.accept} multiple={tool.multiple} append={tool.id === 'merge-video'} hideList={tool.id === 'merge-video'} nativeMedia={tool.engine === 'ffmpeg'} onError={setError} />}
      {files[0] && tool.id === 'crop-image' ? <CropEditor file={files[0]} params={params} onChange={setParams} /> :
        files[0] && tool.id === 'trim-media' ? <TrimEditor file={files[0]} params={params} onChange={setParams} /> :
        files[0] && tool.id === 'merge-video' ? <VideoMergePreview files={files} onChange={updateFiles} /> :
        files[0] && tool.id !== 'sign-pdf' && tool.id !== 'rotate-image' ? <InputPreview files={files} /> : null}
      <ParamFields tool={tool} params={params} onChange={setParams} />
      {files[0] && tool.id === 'rotate-image' && <RotatePreview file={files[0]} params={params} />}
      {files[0] && tool.id === 'resize-image' && <ResizeHint file={files[0]} params={params} />}
      <Suspense fallback={<p className="muted">Opening the preview…</p>}>
        {tool.id === 'sign-pdf' && files[0] && <PlacementPreview file={files[0]} params={params} onChange={setParams} />}
        {tool.id === 'markdown-html' && <MarkdownPreview text={params.text} onOpen={text => setParams({ ...params, text })} />}
      </Suspense>
      {!ready && <p className="muted">{status && tool.engine ? `The ${engineNames[tool.engine]} engine is missing. See Settings for local setup.` : 'Checking the local engine…'}</p>}
      <button className="action" type="submit" disabled={busy || !ready || !!tool.accept && files.length === 0}>{busy ? 'Processing…' : 'Run tool'} <ArrowRight size={16} /></button>
      {error && <p role="alert" className="error">{error}</p>}
    </form>
    {output && <Artifact output={output} inputs={ranWith} />}
  </div>
}

function CommandPalette({ close, busy, status, model, onActivity }: {
  close: () => void; busy: boolean; status: EngineStatus | undefined; model: string; onActivity: (busy: boolean) => void
}) {
  const [prompt, setPrompt] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [plan, setPlan] = useState<Plan>()
  const [output, setOutput] = useState<Output>()
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])

  async function propose(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    setError('')
    setOutput(undefined)
    setPlan(undefined)
    onActivity(true)
    try { setPlan(await (await import('./router')).proposeCommand(prompt, model, status?.ollama === true)) }
    catch (error) { setError(errorText(error)) }
    finally { onActivity(false) }
  }

  async function execute() {
    if (!plan || busy) return
    setError('')
    setOutput(undefined)
    onActivity(true)
    try {
      setOutput(await executePlan(plan, files, status))
    } catch (error) { setError(errorText(error)) }
    finally { onActivity(false) }
  }

  function updateStep(index: number, params: Record<string, string>) {
    setPlan(current => current && { steps: current.steps.map((step, i) => i === index ? { ...step, params } : step) })
  }

  // Chromium can close a modal dialog on a repeated Esc even when cancel is prevented.
  // Keep it open while a job runs; otherwise treat any close as a normal close.
  const onClose = () => { if (busy) dialog.current?.showModal(); else close() }

  return <dialog ref={dialog} className="palette panel" onClose={onClose} onCancel={event => { event.preventDefault(); if (!busy) close() }} onClick={event => { if (event.target === event.currentTarget && !busy) close() }}>
    <section className="stack">
      <header><div><Sparkles size={21} /><h2>Command bar</h2></div><button className="icon-button" type="button" onClick={close} disabled={busy} aria-label="Close command bar"><X size={20} /></button></header>
      <form className="stack" onSubmit={propose}>
        <label className="field"><span>What would you like to do?</span><input autoFocus value={prompt} onChange={event => { setPrompt(event.target.value); setPlan(undefined) }} placeholder={initialCommand} disabled={busy} /></label>
        <FilePicker files={files} setFiles={next => { const cleared = resetToolStateForFiles<Output>(next); setFiles(cleared.files); setError(cleared.error); setOutput(cleared.output) }} multiple />
        <button className="action" type="submit" disabled={!prompt.trim() || busy}>Review plan <ArrowRight size={16} /></button>
      </form>
      {plan && <section className="plan stack"><h3>Review steps</h3><ol>
        {plan.steps.map(({tool,params},i) => <li key={`${tool.id}-${i}`}><strong>{tool.name}</strong>
          <ParamFields tool={tool} params={params} onChange={next => updateStep(i, next)} disabled={busy} />
        </li>)}
      </ol><button className="action" type="button" disabled={busy || !!plan.steps[0].tool.accept && !files.length} onClick={execute}>{busy ? 'Working…' : 'Approve and run'} <Check size={16} /></button></section>}
      {error && <p className="error" role="alert">{error}</p>}
      {output && <Artifact output={output} inputs={files} />}
    </section>
  </dialog>
}

/** Timer and planner reminders, shown on whichever screen is open. */
function Notices() {
  const notices = useSyncExternalStore(subscribeReminders, getNotices)
  return <div className="notices" role="status">{notices.map(({ id, title, body }) => <div className="notice" key={id}>
    <Bell size={17} /><div><strong>{title}</strong><p>{body}</p></div>
    <button type="button" className="icon-button" aria-label={`Dismiss reminder: ${title}`} onClick={() => dismissNotice(id)}><X size={15} /></button>
  </div>)}</div>
}

function App() {
  const [view, setView] = useState<View>('tools')
  const [selected, select] = useState<Tool>()
  const [category, setCategory] = useState<(typeof categories)[number]>('All tools')
  const [query, setQuery] = useState('')
  const [palette, setPalette] = useState(false)
  const [status, setStatus] = useState<EngineStatus>()
  const [busy, setBusy] = useState(false)
  // First run on a PC with four threads or fewer starts in eco mode; after that the saved choice wins.
  const [eco, setEco] = useState(() => {
    const saved = localStorage.getItem('prism.eco')
    return saved === null ? navigator.hardwareConcurrency <= 4 : saved === 'true'
  })
  // theme-init.js has already put the saved theme on <html>.
  const [theme, setTheme] = useState<Theme>(() => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')
  const [models, setModels] = useState<ModelTier[]>()
  const [scrolled, setScrolled] = useState(false)
  const [model, setModel] = useState(() => localStorage.getItem('prism.model') || 'prism-local')
  const [engineError, setEngineError] = useState('')
  const [manifest, setManifest] = useState<ContentManifest>(bundledManifest)
  const [contentState, setContentState] = useState<ContentState>()
  const [defaultLanguage, setDefaultLanguage] = useState<StartLanguageId>(() => getSavedDefaultLanguage() as StartLanguageId)
  // First-run tutorial: open on a fresh profile, replayable from Capabilities.
  const [tour, setTour] = useState<TourStep | null>(null)
  const [tourHint, setTourHint] = useState(false)
  const firstRunChecked = useRef(false)
  const shell = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // While the tour is open, the app behind it cannot be clicked, tabbed into or scrolled.
    const el = shell.current
    if (!el) return
    el.inert = Boolean(tour)
    document.documentElement.classList.toggle('tour-open', Boolean(tour))
  }, [tour])
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgressEvent | null>(null)
  const [contentError, setContentError] = useState('')
  const [contentVersion, setContentVersion] = useState(0)
  const [zoom, setZoom] = useState(savedZoom)
  const [zoomShown, setZoomShown] = useState(false)
  const updates = useUpdates()
  const refreshContent = () => {
    getContentManifest().then(setManifest).catch(() => {})
    getContentState()
      .then(next => {
        setContentState(next)
        if (!firstRunChecked.current) {
          firstRunChecked.current = true
          const action = firstRunAction(next, loadTourRecord(), hintSeen())
          if (action === 'tour') setTour('welcome')
          if (action === 'hint') {
            setTourHint(true)
            markHintSeen() // shown for this session only
          }
        }
      })
      .catch(() => {})
  }
  const refresh = () => {
    setEngineError('')
    checkEngines().then(setStatus).catch(error => setEngineError(errorText(error)))
    listModels().then(setModels).catch(() => {})
    refreshContent()
  }
  const [opened, setOpened] = useState({ study: false, write: false, learn: false })
  useEffect(refresh, [])
  useEffect(() => {
    let unlisten: (() => void) | undefined
    void listenDownloadProgress(event => {
      setDownloadProgress(event)
      if (event.state === 'error') {
        if (event.error) setContentError(event.error)
        getContentState().then(setContentState).catch(() => {})
      } else if (event.state === 'completed' || event.state === 'paused' || event.state === 'cancelled') {
        if (event.state === 'completed') {
          setContentVersion(v => v + 1)
          checkEngines().then(setStatus).catch(() => {})
          listModels().then(setModels).catch(() => {})
        }
        getContentState()
          .then(next => {
            setContentState(next)
            if (event.state === 'completed' && next.selectedModelId && next.installedModels.some(m => m.id === next.selectedModelId)) {
              setModel(next.selectedModelId)
            }
          })
          .catch(() => {})
      }
    }).then(fn => {
      unlisten = fn
    })
    return () => {
      unlisten?.()
    }
  }, [])
  useEffect(startReminders, [])
  useEffect(() => { applyZoom(zoom).catch(() => undefined) }, [zoom])
  useEffect(() => {
    if (!zoomShown) return
    const timer = window.setTimeout(() => setZoomShown(false), 1400)
    return () => window.clearTimeout(timer)
  }, [zoomShown, zoom])
  useEffect(() => {
    if (view === 'study' || view === 'write' || view === 'learn') setOpened(current => current[view] ? current : { ...current, [view]: true })
  }, [view])
  useEffect(() => {
    // Stop the webview from navigating to a file dropped outside a drop zone.
    const block = (event: DragEvent) => event.preventDefault()
    window.addEventListener('dragover', block)
    window.addEventListener('drop', block)
    return () => { window.removeEventListener('dragover', block); window.removeEventListener('drop', block) }
  }, [])
  useEffect(() => { localStorage.setItem('prism.eco', String(eco)) }, [eco])
  useEffect(() => { localStorage.setItem('prism.model', model) }, [model])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#060914' : '#eef0fb')
  }, [theme])
  useEffect(() => {
    // The top bar only needs a backing once content scrolls under it.
    const scroll = () => setScrolled(window.scrollY > 4)
    window.addEventListener('scroll', scroll, { passive: true })
    return () => window.removeEventListener('scroll', scroll)
  }, [])
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      const direction = zoomDirection(event)
      if (direction) {
        event.preventDefault()
        setZoom(current => nextZoom(current, direction))
        setZoomShown(true)
        return
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (!busy) setPalette(open => !open)
      }
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [busy])
  function chooseTheme(next: Theme) {
    setTheme(next)
    localStorage.setItem('prism.theme', next)
  }
  function navigate(next: View) {
    if (busy) return
    if (next !== view) window.scrollTo(0, 0) // a new screen always opens at its top
    setView(next)
    select(undefined)
  }
  const installedModelIds = new Set([
    ...(models?.filter(item => item.installed).map(item => item.id) ?? []),
    ...(contentState?.installedModels.map(item => item.id) ?? []),
  ])
  const contentLoaded = models !== undefined || contentState !== undefined
  const hasModel = !builtinModels.includes(model) || !contentLoaded || installedModelIds.size > 0
  const effectiveModel = !builtinModels.includes(model)
    ? model
    : model !== 'prism-local' && installedModelIds.has(model)
      ? model
      : 'prism-local'

  const handleSelectModel = (next: string) => {
    setModel(next)
    if (builtinModels.includes(next)) {
      void setContentPreferences({ selectedModelId: next === 'prism-local' ? null : next })
        .then(setContentState)
        .catch(() => {})
    }
  }

  const handleChangeDefaultLanguage = (lang: StartLanguageId) => {
    setDefaultLanguage(lang)
    saveDefaultLanguage(lang)
  }

  const [lastDownloadTargets, setLastDownloadTargets] = useState<DownloadTarget[]>([])
  const handleStartDownload = async (
    targets: DownloadTarget[],
    prefs?: { selectedModelId: string | null; selectedFieldIds: string[]; wizardCompleted?: boolean },
  ) => {
    setContentError('')
    setDownloadProgress(null)
    setLastDownloadTargets(targets)
    try {
      if (prefs) {
        const nextState = await setContentPreferences(prefs)
        setContentState(nextState)
      }
      await startContentDownload(targets)
      getContentState().then(setContentState).catch(() => {})
    } catch (error) {
      setContentError(errorText(error))
    }
  }

  const handlePauseDownload = async () => {
    setContentError('')
    try {
      await cancelContentDownload(false)
    } catch (error) {
      setContentError(errorText(error))
    }
  }

  const handleCancelDownload = async () => {
    setContentError('')
    try {
      await cancelContentDownload(true)
      setDownloadProgress(null)
      getContentState().then(setContentState).catch(() => {})
    } catch (error) {
      setContentError(errorText(error))
    }
  }

  const openTour = (step: TourStep) => {
    if (busy) return
    setTourHint(false)
    setTour(step)
  }

  // Skip = tools only. Everything can still be set up later from Capabilities.
  const handleTourSkip = async () => {
    const firstRun = Boolean(contentState?.needsSetup)
    saveTourRecord('skipped')
    setTour(null)
    setTourHint(false)
    setContentError('')
    try {
      setContentState(await setContentPreferences({ wizardCompleted: true }))
    } catch {
      // leaving setup must work even if the preference cannot be written
    }
    if (firstRun) navigate('tools')
  }

  const handleTourFinish = async (targets: DownloadTarget[], prefs: { selectedModelId: string | null; selectedFieldIds: string[] }) => {
    saveTourRecord('done')
    setTour(null)
    setTourHint(false)
    if (targets.length) {
      navigate('capabilities')
      await handleStartDownload(targets, { ...prefs, wizardCompleted: true })
      return
    }
    try {
      setContentState(await setContentPreferences({ ...prefs, wizardCompleted: true }))
    } catch {
      // nothing to download; the tour record already stops it from coming back
    }
    navigate('tools')
  }

  const handleCheckUpdates = async () => {
    setContentError('')
    try {
      const nextManifest = await refreshContentManifest()
      setManifest(nextManifest)
      const nextState = await getContentState()
      setContentState(nextState)
    } catch (error) {
      const msg = errorText(error)
      setContentError(msg)
      throw error
    }
  }

  const handleRemoveContent = async (kind: 'model' | 'pack', id: string) => {
    setContentError('')
    try {
      const next = await removeContentItem(kind, id)
      setContentState(next)
      setContentVersion(v => v + 1)
      checkEngines().then(setStatus).catch(() => {})
      listModels().then(setModels).catch(() => {})
      if (kind === 'model' && model === id) setModel('prism-local')
    } catch (error) {
      setContentError(errorText(error))
    }
  }

  const filtered = tools.filter(tool => (category === 'All tools' || tool.category === category) &&
    `${tool.name} ${tool.description}`.toLowerCase().includes(query.trim().toLowerCase()))

  return <><div className={`app-shell ${eco || busy ? 'eco' : ''}`} ref={shell}>
    <aside className="sidebar">
      <button className="brand" onClick={() => navigate('tools')}><span className="brand-mark"><Logo /></span><span><strong>Prism</strong><small>Offline workspace</small></span></button>
      <nav aria-label="Workspace">{navigation.map(({id, label, icon: Icon}) =>
        <button type="button" key={id} className={view === id ? 'active' : ''} aria-current={view === id ? 'page' : undefined} onClick={() => navigate(id)}><Icon size={18} /><span>{label}</span></button>
      )}</nav>
      <div className="sidebar-bottom">
        <button type="button" className={view === 'settings' ? 'active' : ''} onClick={() => navigate('settings')}><Settings size={18} /><span>Settings</span>{updates.check?.available && <i className="nav-dot" title="Update available" aria-label="Update available" />}</button>
        <div className="local-state"><i /><span>On-device processing</span></div>
      </div>
    </aside>
    <main>
      <header className={`topbar ${scrolled ? 'scrolled' : ''}`}>
        <div className="breadcrumb">Workspace <ChevronRight size={14} /> <strong>{navigation.find(item => item.id === view)?.label ?? 'Settings'}</strong></div>
        <div className="toolbar"><button className={`utility-button ${eco ? 'enabled' : ''}`} onClick={() => setEco(!eco)} aria-pressed={eco}><Leaf size={16} /><span>Eco mode</span></button>
          <button type="button" className="utility-button theme-button" onClick={() => chooseTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}</button>
          <button className="utility-button command-button" onClick={() => setPalette(true)} disabled={busy}><Command size={16} /><span>Command bar</span><kbd>Ctrl K</kbd></button></div>
      </header>
      <div className="main-content">
      {tourHint && !tour && <div className="tour-hint" role="status">
        <Sparkles size={17} /><span><strong>New:</strong> take a short tour of Prism and set up your AI model and libraries.</span>
        <button type="button" className="action" onClick={() => openTour('welcome')}>Take the tour <ArrowRight size={15} /></button>
        <button type="button" className="icon-button" aria-label="Hide this tip" onClick={() => setTourHint(false)}><X size={15} /></button>
      </div>}
      {view === 'tools' && (selected ? <ToolForm key={selected.id} tool={selected} status={status} onBack={() => select(undefined)} busy={busy} onActivity={setBusy} /> : <>
        <section className="hero"><div className="hero-copy"><h1>Your offline toolbox.</h1><p>Work with PDFs, images, media, and data. Every file stays on your device.</p><button className="action" onClick={() => setPalette(true)} disabled={busy}><Search size={16} /> Open command bar <ArrowRight size={16} /></button></div>
          <div className="hero-art" aria-hidden="true"><Logo wide /></div>
        </section>
        <section className="catalog"><header><h2>Browse tools</h2><span>{filtered.length} {filtered.length === 1 ? 'tool' : 'tools'}</span></header>
          <div className="catalog-controls">
            <div className="tabs" aria-label="Tool categories">{categories.map(name => <button type="button" key={name} className={name === category ? 'selected' : ''} aria-pressed={name === category} onClick={() => setCategory(name)}>{name}</button>)}</div>
            <label className="search"><Search size={17} /><input aria-label="Search tools" placeholder="Search tools…" value={query} onChange={event => setQuery(event.target.value)} />{query && <button className="icon-button" aria-label="Clear search" onClick={() => setQuery('')}><X size={14} /></button>}</label>
          </div>
          {filtered.length === 0 ? <p className="empty panel">No tools match your search.</p> : <div className="tool-grid">
            {filtered.map(tool => <button type="button" className="tool-card" key={tool.id} onClick={() => select(tool)}>
              <div className="card-top"><ToolIcon tool={tool} size={20} /><ArrowRight size={16} className="card-arrow" /></div>
              <strong>{tool.name}</strong><span>{tool.description}</span>
            </button>)}
          </div>}
        </section>
      </>)}
      <Suspense fallback={<p className="muted">Opening workspace…</p>}>
        {/* Keep Study and AI writing mounted once opened so sources, answers and drafts survive navigation. */}
        {opened.study && <div hidden={view !== 'study'}><Study mode="study" model={effectiveModel} hasModel={hasModel} contentVersion={contentVersion} onOpenSettings={() => navigate('settings')} onActivity={setBusy} /></div>}
        {opened.write && <div hidden={view !== 'write'}><Study mode="write" model={effectiveModel} hasModel={hasModel} contentVersion={contentVersion} onOpenSettings={() => navigate('settings')} onActivity={setBusy} /></div>}
        {opened.learn && <div hidden={view !== 'learn'}><Learn model={effectiveModel} hasModel={hasModel} defaultLanguage={defaultLanguage} onOpenSettings={() => navigate('settings')} onActivity={setBusy} /></div>}
        {view === 'capabilities' && contentState && (
          <Capabilities
            manifest={manifest}
            state={contentState}
            activeModelId={effectiveModel}
            onUseModel={handleSelectModel}
            progress={downloadProgress}
            error={contentError}
            onClearError={() => setContentError('')}
            resumeTargets={lastDownloadTargets}
            onStartDownload={targets => handleStartDownload(targets)}
            onPause={handlePauseDownload}
            onCancel={handleCancelDownload}
            onRemove={handleRemoveContent}
            onTakeTour={() => openTour('welcome')}
            onChangeField={() => openTour('field')}
            onGoToTools={() => navigate('tools')}
          />
        )}
        {(view === 'editor' || view === 'planner') && <Workspace tab={view} />}
        {view === 'timer' && <FocusTimer />}
      </Suspense>
      {view === 'settings' && <section className="workspace stack"><div className="page-heading"><div className="tool-icon violet"><Settings size={24} /></div><div><h1>Settings</h1><p>Control display, where files are saved, downloaded content, and local engines.</p></div></div>
        <div className="panel stack"><h2>Display</h2>
          <div className="setting-row"><span id="theme-label">Theme</span>
            <div className="segmented" role="group" aria-labelledby="theme-label">{(['dark', 'light'] as const).map(name => <button type="button" key={name} className={theme === name ? 'selected' : ''} aria-pressed={theme === name} onClick={() => chooseTheme(name)}>{name === 'dark' ? <><Moon size={14} /> Dark</> : <><Sun size={14} /> Light</>}</button>)}</div>
          </div>
          <div className="setting-row"><span id="zoom-label">Zoom (Ctrl + Plus / Ctrl + Minus)</span>
            <div className="segmented" role="group" aria-labelledby="zoom-label">
              <button type="button" aria-label="Zoom out" onClick={() => setZoom(nextZoom(zoom, -1))}>−</button>
              <button type="button" className="selected" aria-label="Reset zoom to 100%" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
              <button type="button" aria-label="Zoom in" onClick={() => setZoom(nextZoom(zoom, 1))}>+</button>
            </div>
          </div>
          <label className="check-line"><input type="checkbox" checked={eco} onChange={event => setEco(event.target.checked)} /> Eco mode</label>
          <p className="muted">Reduce animations and effects. Prism also does this while a job runs.</p></div>
        <SaveSettingsPanel />
        <AboutUpdates updates={updates} />
        {contentState && (
          <ContentSettings
            manifest={manifest}
            state={contentState}
            model={model}
            setModel={handleSelectModel}
            defaultLanguage={defaultLanguage}
            onChangeDefaultLanguage={handleChangeDefaultLanguage}
            progress={downloadProgress}
            error={contentError}
            onClearError={() => setContentError('')}
            onCheckUpdates={handleCheckUpdates}
            onStartDownload={targets => handleStartDownload(targets)}
            resumeTargets={lastDownloadTargets}
            onPause={handlePauseDownload}
            onCancel={handleCancelDownload}
            onRemove={handleRemoveContent}
            onOpenWizard={() => {
              setContentError('')
              navigate('capabilities')
            }}
          />
        )}
        <div className="panel stack"><h2>Local engines</h2><p className="muted engine-help"><CircleHelp size={15} /> {desktop ? 'Prism looks for engines in a prism-engines folder beside the app, then in %LOCALAPPDATA%\\Prism\\prism-engines, then on your system path.' : 'Open the Prism desktop app to connect local engines.'}</p>
          <ul className="engine-list">{Object.entries(engineNames).map(([key, label]) => <li key={key}><span>{label}</span><strong className={status?.[key as keyof EngineStatus] ? 'available' : 'muted'}>{status ? status[key as keyof EngineStatus] ? 'Available' : 'Unavailable' : 'Checking…'}</strong></li>)}</ul>
          <button className="secondary" onClick={refresh}>Check engines</button>{engineError && <p role="alert" className="error">{engineError}</p>}</div>
      </section>}
      </div>
    </main>
    <Notices />
    {zoomShown && <div className="zoom-toast" role="status">Zoom {Math.round(zoom * 100)}%</div>}
    {palette && <CommandPalette close={() => setPalette(false)} busy={busy} model={effectiveModel} status={status} onActivity={setBusy} />}
  </div>
    {tour && contentState && <Tutorial key={tour} manifest={manifest} state={contentState} startStep={tour} downloading={Boolean(contentState.downloading || downloadProgress?.state === 'downloading' || downloadProgress?.state === 'verifying' || downloadProgress?.state === 'joining')} onSkip={() => void handleTourSkip()} onFinish={(targets, prefs) => void handleTourFinish(targets, prefs)} />}
  </>
}

createRoot(document.getElementById('root')!).render(<App />)
