import { useMemo, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  BookOpen,
  Check,
  Cpu,
  Download,
  GraduationCap,
  HardDrive,
  Layers,
  Library,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  TriangleAlert,
} from 'lucide-react'
import { formatBytes, packTotalBytes, type ContentManifest, type ContentPack } from './contentManifest'
import type { ContentState, DownloadProgressEvent, DownloadTarget } from './contentClient'
import { WikipediaTopics } from './WikipediaTopics'
import {
  fieldItems,
  fitsOnDisk,
  itemStatus,
  packBlurb,
  modelShortName,
  ramLabel,
  recommendedModelForPc,
  tierTooHeavy,
  TIER_WORDS,
  type ItemStatus,
} from './tourFlow'

type CapabilitiesProps = {
  manifest: ContentManifest
  state: ContentState
  /** The model Prism currently uses for answers (from the app's model choice). */
  activeModelId: string
  onUseModel: (id: string) => void
  progress: DownloadProgressEvent | null
  error: string
  onClearError: () => void
  /** The last queue that was started, so Resume continues all of it. */
  resumeTargets: DownloadTarget[]
  onStartDownload: (targets: DownloadTarget[]) => Promise<void>
  onPause: () => Promise<void>
  onCancel: () => Promise<void>
  onRemove: (kind: 'model' | 'pack', id: string) => Promise<void>
  onTakeTour: () => void
  onChangeField: () => void
  onGoToTools: () => void
}

function StatusBadge({ status }: { status: ItemStatus }) {
  switch (status.kind) {
    case 'installed':
      return <span className="status-badge ok"><Check size={12} /> Installed</span>
    case 'downloading':
      return <span className="status-badge info"><Loader2 size={12} className="spin" /> Downloading {status.pct}%</span>
    case 'queued':
      return <span className="status-badge info">Waiting in queue</span>
    case 'partial':
      return <span className="status-badge warn">Paused at {status.pct}%</span>
    default:
      return <span className="status-badge">Available</span>
  }
}

export function Capabilities({
  manifest,
  state,
  activeModelId,
  onUseModel,
  progress,
  error,
  onClearError,
  resumeTargets,
  onStartDownload,
  onPause,
  onCancel,
  onRemove,
  onTakeTour,
  onChangeField,
  onGoToTools,
}: CapabilitiesProps) {
  const [busyRemoveId, setBusyRemoveId] = useState<string | null>(null)
  const [selectedTopics, setSelectedTopics] = useState<string[]>([])

  const isRunning =
    state.downloading ||
    progress?.state === 'downloading' ||
    progress?.state === 'verifying' ||
    progress?.state === 'joining'
  const isPaused = !isRunning && progress?.state === 'paused'
  const isDone = !isRunning && progress?.state === 'completed'
  const queued = useMemo(() => new Set(resumeTargets.map(t => `${t.kind}:${t.id}`)), [resumeTargets])
  const status = (kind: 'model' | 'pack', id: string) => itemStatus(kind, id, state, progress, Boolean(isRunning), queued)
  const recommended = recommendedModelForPc(manifest, state.totalRamBytes)

  const fieldIds = state.selectedFieldIds.filter(id => manifest.fields.some(f => f.id === id))
  const fieldNames = fieldIds.map(id => manifest.fields.find(f => f.id === id)!.label)
  const fieldKey = fieldIds.join(',')
  const libraries = useMemo(() => {
    const list: ContentPack[] = []
    const seen = new Set<string>()
    for (const id of fieldKey ? fieldKey.split(',') : []) for (const pack of fieldItems(manifest, id).libraries) if (!seen.has(pack.id)) { seen.add(pack.id); list.push(pack) }
    // Libraries installed earlier from another field (or from Settings) are listed too, so they can be removed.
    for (const rec of state.installedPacks) {
      const pack = manifest.packs.find(p => p.id === rec.id)
      if (pack && !pack.group && !seen.has(pack.id)) { seen.add(pack.id); list.push(pack) }
    }
    return list
  }, [manifest, fieldKey, state.installedPacks]) // fieldIds is rebuilt each render; fieldKey is its stable value
  const missingLibraries = libraries.filter(p => {
    const s = status('pack', p.id).kind
    return s === 'available' || s === 'partial'
  })
  const missingBytes = missingLibraries.reduce((sum, p) => sum + packTotalBytes(p), 0)

  const download = async (targets: DownloadTarget[]) => {
    onClearError()
    await onStartDownload(targets)
  }
  const remove = async (kind: 'model' | 'pack', id: string) => {
    onClearError()
    setBusyRemoveId(`${kind}:${id}`)
    try {
      await onRemove(kind, id)
    } finally {
      setBusyRemoveId(null)
    }
  }

  const actions = (kind: 'model' | 'pack', id: string, bytes: number, s: ItemStatus, extra?: ReactNode) => {
    const removing = busyRemoveId === `${kind}:${id}`
    if (s.kind === 'installed') {
      return (
        <>
          {extra}
          <button type="button" className="secondary" disabled={Boolean(isRunning) || removing} onClick={() => void remove(kind, id)}>
            {removing ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />} Remove
          </button>
        </>
      )
    }
    if (s.kind === 'downloading') {
      return <button type="button" className="secondary" onClick={() => void onPause()}><Pause size={14} /> Pause</button>
    }
    if (s.kind === 'queued') return null
    const room = fitsOnDisk(bytes, state.freeDiskBytes)
    return (
      <button
        type="button"
        className="secondary"
        disabled={Boolean(isRunning) || !room}
        title={isRunning ? 'Wait for the current download to finish.' : !room ? 'Not enough free space on this PC.' : undefined}
        onClick={() => void download([{ kind, id }])}
      >
        {s.kind === 'partial' ? <><Play size={14} /> Resume</> : <><Download size={14} /> Add</>}
      </button>
    )
  }

  const pct =
    progress && progress.overallTotalBytes > 0
      ? Math.min(100, Math.round((progress.overallDownloadedBytes / progress.overallTotalBytes) * 100))
      : 0

  return (
    <section className="workspace capabilities-page" aria-label="Capabilities">
      <div className="capabilities-header">
        <div className="page-heading">
          <div className="tool-icon violet"><Layers size={24} /></div>
          <div>
            <h1>Capabilities</h1>
            <p className="muted">Your AI model, your field libraries and Wikipedia topics, all in one place.</p>
          </div>
        </div>
        <div className="button-row">
          <button type="button" className="secondary" onClick={onChangeField}>
            <GraduationCap size={14} /> Change my field / interests
          </button>
          <button type="button" className="secondary" onClick={onTakeTour}>
            <RotateCcw size={14} /> Take the tour again
          </button>
        </div>
      </div>

      <div className="hub-intro panel">
        <p className="hub-ai-line"><Sparkles size={16} /> <span>Download a topic → the AI knows it better and answers more accurately.</span></p>
        <p className="muted">
          All 51 tools and the 10 Learn courses already work. Nothing here is required. Downloads need the internet once, then work offline.
        </p>
        <p className="hub-usage">
          <span className="size-pill"><HardDrive size={12} /> Using {formatBytes(state.totalDiskBytes)}</span>
          <span className="size-pill">{formatBytes(state.freeDiskBytes)} free on this PC</span>
          <span className="size-pill"><Cpu size={12} /> {ramLabel(state.totalRamBytes)}</span>
        </p>
      </div>

      {isDone && (
        <div className="panel capabilities-done-banner" role="status">
          <div>
            <strong className="available"><Check size={15} /> Prism is set up and ready offline.</strong>
            <p className="muted">Add more, upgrade your AI model or remove things anytime on this page.</p>
          </div>
          <button type="button" className="action" onClick={onGoToTools}>
            Open Tools hub <ArrowRight size={15} />
          </button>
        </div>
      )}

      {(isRunning || isPaused || Boolean(error)) && (
        <div className="panel stack download-card" role="status">
          <div className="panel-head">
            <strong>
              {isPaused
                ? `Paused: ${progress?.itemLabel ?? 'download'}`
                : error
                  ? 'Download needs attention'
                  : progress?.state === 'verifying'
                    ? `Checking ${progress.itemLabel}…`
                    : progress?.state === 'joining'
                      ? `Joining parts for ${progress.itemLabel}…`
                      : `Downloading ${progress?.itemLabel ?? 'content'}…`}
              {progress && progress.totalItems > 1 && (isRunning || isPaused) && (
                <span className="muted"> · item {Math.min(progress.completedItems + 1, progress.totalItems)} of {progress.totalItems}</span>
              )}
            </strong>
            <div className="button-row">
              {isRunning && (
                <button type="button" className="secondary" onClick={() => void onPause()}>
                  <Pause size={14} /> Pause
                </button>
              )}
              {(isPaused || Boolean(error)) && resumeTargets.length > 0 && (
                <button type="button" className="action" onClick={() => void download(resumeTargets)}>
                  <Play size={14} /> Resume
                </button>
              )}
              {(isRunning || isPaused) && (
                <button type="button" className="secondary" onClick={() => void onCancel()}>
                  Cancel
                </button>
              )}
            </div>
          </div>
          {(isRunning || isPaused) && (
            <>
              <div className="download-progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <div className="download-progress-fill" style={{ width: `${pct}%` }} />
              </div>
              <div className="download-meta">
                <span>
                  {progress
                    ? `${formatBytes(progress.overallDownloadedBytes)} of ${formatBytes(progress.overallTotalBytes)} (${pct}%)`
                    : 'Starting…'}
                </span>
                {progress && progress.speedBps > 0 && isRunning && <span className="muted">{formatBytes(progress.speedBps)}/s</span>}
              </div>
              <small className="muted">You can keep using Prism while this downloads.</small>
            </>
          )}
          {error && <p className="error" role="alert">{error}</p>}
        </div>
      )}

      <section className="panel stack" aria-label="Your AI model">
        <div className="setup-step-head">
          <h2 className="hub-title"><Sparkles size={18} /> Your AI model</h2>
          <span className="muted">
            Answers questions in Study, Learn and AI writing. Bigger = better answers but slower. Smaller = faster, simpler answers.
          </span>
        </div>
        <div className="hub-list">
          {manifest.models.map(model => {
            const words = TIER_WORDS[model.tier]
            const s = status('model', model.id)
            const inUse = s.kind === 'installed' && activeModelId === model.id
            return (
              <div key={model.id} className={`hub-row is-${s.kind}`} data-item={`model:${model.id}`}>
                <div className="hub-row-copy">
                  <div className="hub-row-title">
                    <strong>{words.title}</strong>
                    <span className="muted">{modelShortName(model.label)}</span>
                    <span className="size-pill">{formatBytes(model.bytes)}</span>
                    <StatusBadge status={s} />
                    {inUse && <span className="status-badge ok">In use</span>}
                    {model.id === recommended && <span className="status-badge info">Recommended for this PC</span>}
                  </div>
                  <small className="muted">{words.quality} · {words.speed} · {words.ram}</small>
                  {tierTooHeavy(model.tier, state.totalRamBytes) && (
                    <small className="tour-warn"><TriangleAlert size={13} /> This PC has less memory than this needs. It may be very slow.</small>
                  )}
                </div>
                <div className="hub-row-actions">
                  {actions('model', model.id, model.bytes, s,
                    s.kind === 'installed' && !inUse ? (
                      <button type="button" className="secondary" onClick={() => onUseModel(model.id)}><Check size={14} /> Use this</button>
                    ) : null)}
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <section className="panel stack" aria-label="Your field libraries">
        <div className="setup-step-head">
          <div className="wizard-card-top">
            <h2 className="hub-title"><Library size={18} /> Your field libraries</h2>
            {missingLibraries.length > 0 && (
              <button
                type="button"
                className="secondary"
                disabled={Boolean(isRunning) || !fitsOnDisk(missingBytes, state.freeDiskBytes)}
                onClick={() => void download(missingLibraries.map(p => ({ kind: 'pack' as const, id: p.id })))}
              >
                <Download size={14} /> Add all ({missingLibraries.length} · {formatBytes(missingBytes)})
              </button>
            )}
          </div>
          <span className="muted">
            {fieldNames.length
              ? <>Your field: <strong>{fieldNames.join(', ')}</strong>. Offline books, Q&amp;A and references you can search and ask about.</>
              : 'Offline books, Q&A and references for your subject.'}
          </span>
        </div>
        {libraries.length === 0 ? (
          <div className="missing-banner topics-settings-link">
            <span>You have not chosen a field yet.</span>
            <button type="button" className="secondary" onClick={onChangeField}><BookOpen size={14} /> Choose my field</button>
          </div>
        ) : (
          <div className="hub-list hub-list-two">
            {libraries.map(pack => {
              const s = status('pack', pack.id)
              const bytes = packTotalBytes(pack)
              return (
                <div key={pack.id} className={`hub-row is-${s.kind}`} data-item={`pack:${pack.id}`}>
                  <div className="hub-row-copy">
                    <div className="hub-row-title">
                      <strong>{pack.label}</strong>
                      <span className="size-pill">{formatBytes(bytes)}</span>
                      <StatusBadge status={s} />
                    </div>
                    <small className="muted">{packBlurb(pack)}</small>
                  </div>
                  <div className="hub-row-actions">{actions('pack', pack.id, bytes, s)}</div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      <WikipediaTopics
        manifest={manifest}
        state={state}
        fieldIds={fieldIds}
        selected={selectedTopics}
        onChangeSelected={setSelectedTopics}
        isRunning={Boolean(isRunning)}
        progress={progress}
        queued={queued}
        busyRemoveId={busyRemoveId}
        onDownload={async targets => {
          setSelectedTopics([])
          await download(targets)
        }}
        onRemove={async id => {
          setSelectedTopics(prev => prev.filter(x => x !== id))
          await remove('pack', id)
        }}
      />
    </section>
  )
}
