import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUp, BookOpen, CalendarDays, Check, ChevronRight, CircleHelp, Command, FileText, FolderArchive, Image, Layers3, Leaf, PenLine, Search, Settings2, Sparkles, Upload, Video, X } from 'lucide-react'
import { categories, defaults, tools, type Tool } from './catalog'
import type { Output } from './engines'
import { checkEngines, desktop, saveFile, type EngineStatus } from './platform'
import type { Plan } from './router'
import './style.css'

const Study = lazy(() => import('./Study').then(module => ({ default: module.Study })))
const Workspace = lazy(() => import('./Workspace').then(module => ({ default: module.Workspace })))

const categoryIcons = { PDF: FileText, Image, Media: Video, 'File & Data': FolderArchive }
const navigation = [
  { id: 'tools', label: 'Tools hub', icon: Layers3 },
  { id: 'study', label: 'Study tutor', icon: BookOpen },
  { id: 'write', label: 'AI writing', icon: Sparkles },
  { id: 'editor', label: 'Document editor', icon: PenLine },
  { id: 'planner', label: 'Daily planner', icon: CalendarDays },
] as const
type View = (typeof navigation)[number]['id'] | 'settings'

const groups: Record<string, string> = { PDF: 'purple', Image: 'blue', Media: 'pink', 'File & Data': 'green' }
const engineNames = { ffmpeg: 'FFmpeg', qpdf: 'qpdf', tesseract: 'Tesseract', kiwix: 'Kiwix', ollama: 'Local AI' } as const
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)
const initialCommand = 'Resize images to 800px and convert to WebP'

function PrismMark({ className = '' }: { className?: string }) {
  return <div className={`prism-mark ${className}`} aria-hidden="true"><i /><i /><i /></div>
}

function Artifact({ output }: { output: Output }) {
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  return <div className="result stack">
    <div className="result-title"><Check size={17} /> Ready</div>
    {output.text !== undefined && <><pre>{output.text}</pre><button type="button" className="secondary" onClick={async () => {
      try {
        await navigator.clipboard.writeText(output.text ?? '')
        setCopied(true)
      } catch (error) {
        setError(errorText(error))
      }
    }}>{copied ? 'Copied' : 'Copy text'}</button></>}
    {output.files?.map(({ name, blob }, index) => <button type="button" className="download" key={`${name}-${index}`} onClick={async () => {
      setError('')
      try { await saveFile(name, blob) } catch (error) { setError(errorText(error)) }
    }}><FileText size={16} /><span>{name}</span><ArrowDownToLine size={16} /></button>)}
    {error && <p role="alert" className="error">{error}</p>}
  </div>
}

function FilePicker({ files, setFiles, accept, multiple }: {
  files: File[]; setFiles: (files: File[]) => void; accept?: string; multiple?: boolean
}) {
  const chooser = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  function select(chosen: File[]) {
    if (chosen.length) setFiles(multiple ? chosen : chosen.slice(0, 1))
  }
  function move(index: number, direction: number) {
    const next = [...files]
    const destination = index + direction
    if (destination < 0 || destination >= next.length) return
    ;[next[index], next[destination]] = [next[destination], next[index]]
    setFiles(next)
  }
  return <div className="stack">
    <input ref={chooser} type="file" className="sr-only" tabIndex={-1} accept={accept} multiple={multiple} onChange={event => {
      select(Array.from(event.currentTarget.files ?? []))
      event.currentTarget.value = ''
    }} />
    <button type="button" className={`drop-zone ${dragging ? 'dragging' : ''}`} onClick={() => chooser.current?.click()}
      onDragOver={event => { event.preventDefault(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => { event.preventDefault(); setDragging(false); select(Array.from(event.dataTransfer.files)) }}>
      <Upload size={21} /><strong>Choose or drop {multiple ? 'files' : 'a file'}</strong><span>Processed on this device</span>
    </button>
    {files.length > 0 && <ul className="file-list">
      {files.map((file, index) => <li key={`${file.name}-${index}`}><FileText size={15} /><span>{file.name}</span>
        {multiple && files.length > 1 && <><button type="button" className="icon-button" aria-label={`Move ${file.name} up`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={14} /></button><button type="button" className="icon-button" aria-label={`Move ${file.name} down`} disabled={index === files.length - 1} onClick={() => move(index, 1)}><ArrowUp size={14} className="down" /></button></>}
        <button type="button" className="icon-button" aria-label={`Remove ${file.name}`} onClick={() => setFiles(files.filter((_, i) => index !== i))}><X size={15} /></button>
      </li>)}
    </ul>}
  </div>
}

function ToolForm({ tool, status, onBack, busy, onActivity }: {
  tool: Tool; status: EngineStatus | undefined; onBack: () => void; busy: boolean; onActivity: (busy: boolean) => void
}) {
  const [files, setFiles] = useState<File[]>([])
  const [params, setParams] = useState(defaults(tool))
  const [output, setOutput] = useState<Output>()
  const [error, setError] = useState('')
  const ready = !tool.engine || status?.[tool.engine] === true
  const Icon = categoryIcons[tool.category]
  return <div className="workspace active-tool">
    <button className="text-button" onClick={onBack}><ArrowLeft size={16} /> All tools</button>
    <div className="page-heading"><div className={`tool-icon ${groups[tool.category]}`}><Icon size={23} /></div><div><h1>{tool.name}</h1><p>{tool.description}</p></div></div>
    <form className="panel stack" onSubmit={async event => {
      event.preventDefault()
      if (busy || !ready) return
      setError('')
      setOutput(undefined)
      onActivity(true)
      try { setOutput(await (await import('./engines')).runTool(tool, files, params)) }
      catch (error) { setError(errorText(error)) }
      finally { onActivity(false) }
    }}>
      {tool.accept && <FilePicker files={files} setFiles={setFiles} accept={tool.accept} multiple={tool.multiple} />}
      {tool.fields.length > 0 && <div className="fields">{tool.fields.map(field => {
        const props = { value: params[field.key] ?? '', onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setParams({ ...params, [field.key]: event.target.value }) }
        return <label className={`field ${field.type === 'textarea' ? 'full' : ''}`} key={field.key}><span>{field.label}</span>
          {field.options ? <select {...props}>{field.options.map(option => <option key={option}>{option}</option>)}</select> :
            field.type === 'textarea' ? <textarea {...props} rows={5} /> : <input {...props} type={field.type ?? 'text'} min={field.type === 'number' ? 0 : undefined} step="any" autoComplete="off" />}
        </label>
      })}</div>}
      {!ready && <p className="muted">{status && tool.engine ? `The ${engineNames[tool.engine]} engine is missing. See Settings for local setup.` : 'Checking the local engine…'}</p>}
      <button className="action" type="submit" disabled={busy || !ready || !!tool.accept && files.length === 0}>{busy ? 'Processing…' : 'Run tool'} <ArrowRight size={16} /></button>
      {error && <p role="alert" className="error">{error}</p>}
    </form>
    {output && <Artifact output={output} />}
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
      const { runTool } = await import('./engines')
      let inputs = files
      let result: Output | undefined
      for (const [index, step] of plan.steps.entries()) {
        try {
          if (step.tool.engine && status?.[step.tool.engine] !== true) throw new Error(`The ${engineNames[step.tool.engine]} engine is missing.`)
          result = await runTool(step.tool, step.tool.accept ? inputs : [], step.params)
          inputs = result.files?.map(file => new File([file.blob], file.name, { type: file.blob.type })) ??
            (result.text === undefined ? [] : [new File([result.text], 'result.txt', { type: 'text/plain' })])
        } catch (error) {
          throw new Error(`Step ${index + 1}, ${step.tool.name}. ${errorText(error)}`)
        }
      }
      setOutput(result)
    } catch (error) { setError(errorText(error)) }
    finally { onActivity(false) }
  }

  return <dialog ref={dialog} className="palette panel" onCancel={event => { event.preventDefault(); if (!busy) close() }} onClick={event => { if (event.target === event.currentTarget && !busy) close() }}>
    <section className="stack">
      <header><div><Sparkles size={21} /><h2>Command bar</h2></div><button className="icon-button" type="button" onClick={close} disabled={busy} aria-label="Close command bar"><X size={20} /></button></header>
      <form className="stack" onSubmit={propose}>
        <label className="field"><span>What would you like to do?</span><input autoFocus value={prompt} onChange={event => { setPrompt(event.target.value); setPlan(undefined) }} placeholder={initialCommand} disabled={busy} /></label>
        <FilePicker files={files} setFiles={setFiles} multiple />
        <button className="action" type="submit" disabled={!prompt.trim() || busy}>Review plan <ArrowRight size={16} /></button>
      </form>
      {plan && <section className="plan stack"><h3>Review steps</h3><ol>
        {plan.steps.map(({tool,params},i) => <li key={`${tool.id}-${i}`}><strong>{tool.name}</strong>
          {tool.fields.filter(field => params[field.key]).map(field => <span key={field.key}>{field.label} · {field.type === 'password' ? '••••••' : params[field.key]}</span>)}
        </li>)}
      </ol><button className="action" type="button" disabled={busy || !!plan.steps[0].tool.accept && !files.length} onClick={execute}>{busy ? 'Working…' : 'Approve and run'} <Check size={16} /></button></section>}
      {error && <p className="error" role="alert">{error}</p>}
      {output && <Artifact output={output} />}
    </section>
  </dialog>
}

function App() {
  const [view, setView] = useState<View>('tools')
  const [selected, select] = useState<Tool>()
  const [category, setCategory] = useState<(typeof categories)[number]>('All tools')
  const [query, setQuery] = useState('')
  const [palette, setPalette] = useState(false)
  const [status, setStatus] = useState<EngineStatus>()
  const [busy, setBusy] = useState(false)
  const [eco, setEco] = useState(() => localStorage.getItem('prism.eco') === 'true')
  const [model, setModel] = useState(() => localStorage.getItem('prism.model') || 'prism-local')
  const [engineError, setEngineError] = useState('')
  const refresh = () => {
    setEngineError('')
    checkEngines().then(setStatus).catch(error => setEngineError(errorText(error)))
  }
  useEffect(refresh, [])
  useEffect(() => { localStorage.setItem('prism.eco', String(eco)) }, [eco])
  useEffect(() => { localStorage.setItem('prism.model', model) }, [model])
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (!busy) setPalette(open => !open)
      }
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [busy])
  function navigate(next: View) {
    if (busy) return
    setView(next)
    select(undefined)
  }
  const filtered = tools.filter(tool => (category === 'All tools' || tool.category === category) &&
    `${tool.name} ${tool.description}`.toLowerCase().includes(query.trim().toLowerCase()))

  return <div className={`app-shell ${eco || busy ? 'eco' : ''}`}>
    <aside className="sidebar">
      <button className="brand" onClick={() => navigate('tools')}><PrismMark /><span><strong>Prism</strong><small>Offline workspace</small></span></button>
      <nav aria-label="Workspace">{navigation.map(({id, label, icon: Icon}) =>
        <button type="button" key={id} className={view === id ? 'active' : ''} aria-current={view === id ? 'page' : undefined} onClick={() => navigate(id)}><Icon size={18} /><span>{label}</span></button>
      )}</nav>
      <div className="sidebar-bottom">
        <button type="button" className={view === 'settings' ? 'active' : ''} onClick={() => navigate('settings')}><Settings2 size={18} /><span>Settings</span></button>
        <div className="local-state"><i /><span>On-device processing</span></div>
      </div>
    </aside>
    <main>
      <header className="topbar">
        <div className="breadcrumb">Workspace <ChevronRight size={14} /> <strong>{navigation.find(item => item.id === view)?.label ?? 'Settings'}</strong></div>
        <div className="toolbar"><button className={`utility-button ${eco ? 'enabled' : ''}`} onClick={() => setEco(!eco)} aria-pressed={eco}><Leaf size={16} /><span>Eco mode</span></button>
          <button className="utility-button command-button" onClick={() => setPalette(true)} disabled={busy}><Command size={16} /><span>Command bar</span><kbd>Ctrl K</kbd></button></div>
      </header>
      <div className="main-content">
      {view === 'tools' && (selected ? <ToolForm key={selected.id} tool={selected} status={status} onBack={() => select(undefined)} busy={busy} onActivity={setBusy} /> : <>
        <section className="hero"><div className="hero-copy"><h1>Your offline<br />toolbox.</h1><p>Work with PDFs, images, media, and data. Every file stays on your device.</p><button className="action" onClick={() => setPalette(true)} disabled={busy}><Sparkles size={16} /> Open command bar <ArrowRight size={16} /></button></div>
          <div className="hero-art" aria-hidden="true"><div className="orb orb-one" /><div className="orb orb-two" /><div className="orb orb-three" /><PrismMark className="hero-prism" /></div>
        </section>
        <section className="catalog"><header><h2>Browse tools</h2><span>{filtered.length} {filtered.length === 1 ? 'tool' : 'tools'}</span></header>
          <div className="catalog-controls">
            <div className="tabs" aria-label="Tool categories">{categories.map(name => <button type="button" key={name} className={name === category ? 'selected' : ''} aria-pressed={name === category} onClick={() => setCategory(name)}>{name}</button>)}</div>
            <label className="search"><Search size={17} /><input aria-label="Search tools" placeholder="Search tools…" value={query} onChange={event => setQuery(event.target.value)} />{query && <button className="icon-button" aria-label="Clear search" onClick={() => setQuery('')}><X size={14} /></button>}</label>
          </div>
          {filtered.length === 0 ? <p className="empty panel">No tools match your search.</p> : <div className="tool-grid">
            {filtered.map(tool => { const Icon = categoryIcons[tool.category]; return <button type="button" className="tool-card" key={tool.id} onClick={() => select(tool)}>
              <div className="card-top"><div className={`tool-icon ${groups[tool.category]}`}><Icon size={20} /></div><ArrowRight size={16} className="card-arrow" /></div>
              <strong>{tool.name}</strong><span>{tool.description}</span>
            </button> })}
          </div>}
        </section>
      </>)}
      <Suspense fallback={<p className="muted">Opening workspace…</p>}>
        {(view === 'study' || view === 'write') && <Study key={view} mode={view} model={model} onActivity={setBusy} />}
        {(view === 'editor' || view === 'planner') && <Workspace tab={view} />}
      </Suspense>
      {view === 'settings' && <section className="workspace stack"><div className="page-heading"><Settings2 size={28} /><div><h1>Settings</h1><p>Control display and local processing engines.</p></div></div>
        <div className="panel stack"><h2>Display</h2><label className="check-line"><input type="checkbox" checked={eco} onChange={event => setEco(event.target.checked)} /> Eco mode</label>
          <p className="muted">Reduce animations and effects. Prism also does this while a job runs.</p></div>
        <div className="panel stack"><h2>AI runtime</h2><label className="field"><span>Model</span><input value={model} onChange={event => setModel(event.target.value)} placeholder="prism-local" /></label>
          <p className="muted">Use <code>prism-local</code> for the Prism model pack, or enter an installed local Ollama model tag.</p></div>
        <div className="panel stack"><h2>Local engines</h2><p className="muted"><CircleHelp size={15} /> {desktop ? 'Prism looks for engines in the adjacent prism-engines folder or on your system path.' : 'Open the Prism desktop app to connect local engines.'}</p>
          <ul className="engine-list">{Object.entries(engineNames).map(([key, label]) => <li key={key}><span>{label}</span><strong className={status?.[key as keyof EngineStatus] ? 'available' : 'muted'}>{status ? status[key as keyof EngineStatus] ? 'Available' : 'Unavailable' : 'Checking…'}</strong></li>)}</ul>
          <button className="secondary" onClick={refresh}>Check engines</button>{engineError && <p role="alert" className="error">{engineError}</p>}</div>
      </section>}
      </div>
    </main>
    {palette && <CommandPalette close={() => setPalette(false)} busy={busy} model={model} status={status} onActivity={setBusy} />}
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
