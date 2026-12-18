import { useMemo, useState } from 'react'
import { Check, Download, FolderOpen, Loader2, Pause, Play, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import {
  formatBytes,
  getFieldPacks,
  getFieldTotalBytes,
  MODEL_TIER_EXPLANATION,
  packTotalBytes,
  START_LANGUAGES,
  type ContentManifest,
  type StartLanguageId,
} from './contentManifest'
import type { ContentState, DownloadProgressEvent, DownloadTarget } from './contentClient'

type ContentSettingsProps = {
  manifest: ContentManifest
  state: ContentState
  model: string
  setModel: (model: string) => void
  defaultLanguage: StartLanguageId
  onChangeDefaultLanguage: (lang: StartLanguageId) => void
  progress: DownloadProgressEvent | null
  error: string
  onClearError: () => void
  onCheckUpdates: () => Promise<void>
  onStartDownload: (targets: DownloadTarget[]) => Promise<void>
  /** Targets of the most recent download from any screen; Resume re-queues all of them. */
  resumeTargets?: DownloadTarget[]
  onPause: () => Promise<void>
  onCancel: () => Promise<void>
  onRemove: (kind: 'model' | 'pack', id: string) => Promise<void>
  onOpenWizard: () => void
}

const builtinIds = ['prism-local', 'prism-quality', 'prism-balanced', 'prism-lite']

export function ContentSettings({
  manifest,
  state,
  model,
  setModel,
  defaultLanguage,
  onChangeDefaultLanguage,
  progress,
  error,
  onClearError,
  onCheckUpdates,
  onStartDownload,
  resumeTargets = [],
  onPause,
  onCancel,
  onRemove,
  onOpenWizard,
}: ContentSettingsProps) {
  const [checkingUpdates, setCheckingUpdates] = useState(false)
  const [updateNotice, setUpdateNotice] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [lastTargets, setLastTargets] = useState<DownloadTarget[]>([])

  const installedModelSet = useMemo(
    () => new Map(state.installedModels.map(item => [item.id, item] as const)),
    [state.installedModels],
  )
  const installedPackSet = useMemo(
    () => new Map(state.installedPacks.map(item => [item.id, item] as const)),
    [state.installedPacks],
  )
  const partialMap = useMemo(
    () => new Map(state.partials.map(item => [`${item.kind}:${item.id}`, item] as const)),
    [state.partials],
  )

  const isBuiltin = builtinIds.includes(model)
  const isDownloading =
    state.downloading ||
    progress?.state === 'downloading' ||
    progress?.state === 'verifying' ||
    progress?.state === 'joining'
  const isPaused = !isDownloading && progress?.state === 'paused'

  const pct =
    progress && progress.overallTotalBytes > 0
      ? Math.min(100, Math.round((progress.overallDownloadedBytes / progress.overallTotalBytes) * 100))
      : 0

  const handleCheckUpdates = async () => {
    onClearError()
    setUpdateNotice('')
    setCheckingUpdates(true)
    try {
      await onCheckUpdates()
      setUpdateNotice(`Catalog up to date (version ${manifest.version}).`)
    } catch {
      // error is surfaced by parent state
    } finally {
      setCheckingUpdates(false)
    }
  }

  const handleRemove = async (kind: 'model' | 'pack', id: string) => {
    onClearError()
    setBusyId(`${kind}:${id}`)
    try {
      await onRemove(kind, id)
    } finally {
      setBusyId(null)
    }
  }

  const startTargets = async (targets: DownloadTarget[]) => {
    setLastTargets(targets)
    await onStartDownload(targets)
  }

  const downloadField = async (fieldId: string) => {
    onClearError()
    const packs = getFieldPacks(manifest, [fieldId]).filter(pack => !installedPackSet.has(pack.id))
    if (!packs.length) return
    await startTargets(packs.map(pack => ({ kind: 'pack', id: pack.id })))
  }

  return (
    <div className="panel stack" aria-label="Content and models">
      <div className="panel-head">
        <div>
          <h2>Content &amp; models</h2>
          <p className="muted">
            Installed content stays offline in <code>{state.engineDir}</code>.
          </p>
        </div>
        <div className="button-row">
          <button
            type="button"
            className="secondary"
            onClick={() => void handleCheckUpdates()}
            disabled={checkingUpdates || isDownloading}
          >
            <RefreshCw size={14} className={checkingUpdates ? 'spin' : undefined} />{' '}
            {checkingUpdates ? 'Checking…' : 'Check for updates'}
          </button>
          <button type="button" className="secondary" onClick={onOpenWizard} disabled={isDownloading}>
            <Sparkles size={14} /> Open Capabilities
          </button>
        </div>
      </div>

      <div className="content-disk-bar">
        <span>Total disk used: <strong>{formatBytes(state.totalDiskBytes)}</strong></span>
        <span className="muted">Free on drive: <strong>{formatBytes(state.freeDiskBytes)}</strong></span>
        <span className="muted">Catalog: {state.manifestVersion.replace(/-seed$/, '')}</span>
      </div>

      <div className="setting-row">
        <span id="default-lang-label">Starting language in Learn</span>
        <select
          aria-labelledby="default-lang-label"
          value={defaultLanguage}
          onChange={event => onChangeDefaultLanguage(event.target.value as StartLanguageId)}
        >
          {START_LANGUAGES.map(lang => (
            <option key={lang.id} value={lang.id}>
              {lang.label}
            </option>
          ))}
        </select>
      </div>

      {updateNotice && <p className="available" role="status">{updateNotice}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {(isDownloading || isPaused) && (
        <div className="download-card stack" role="status">
          <div className="panel-head">
            <strong>
              {isPaused
                ? `Paused: ${progress?.itemLabel ?? 'download'}`
                : progress?.state === 'verifying'
                  ? `Verifying ${progress.itemLabel}…`
                  : progress?.state === 'joining'
                    ? `Joining parts for ${progress.itemLabel}…`
                    : `Downloading ${progress?.itemLabel ?? 'content'}…`}
            </strong>
            <div className="button-row">
              {isDownloading && (
                <button type="button" className="secondary" onClick={() => void onPause()}>
                  <Pause size={14} /> Pause
                </button>
              )}
              {isPaused && (lastTargets.length > 0 || resumeTargets.length > 0 || progress?.itemId) && (
                <button
                  type="button"
                  className="action"
                  onClick={() =>
                    void startTargets(
                      lastTargets.length
                        ? lastTargets
                        : resumeTargets.length
                          ? resumeTargets
                          : [{ kind: progress!.itemKind === 'model' ? 'model' : 'pack', id: progress!.itemId }],
                    )
                  }
                >
                  <Play size={14} /> Resume
                </button>
              )}
              <button type="button" className="secondary" onClick={() => void onCancel()}>
                Cancel
              </button>
            </div>
          </div>
          <div
            className="download-progress-track"
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="download-progress-fill" style={{ width: `${pct}%` }} />
          </div>
          <div className="download-meta">
            <span>
              {progress
                ? `${formatBytes(progress.overallDownloadedBytes)} of ${formatBytes(progress.overallTotalBytes)} (${pct}%)`
                : 'Starting…'}
            </span>
            {progress && progress.speedBps > 0 && isDownloading && (
              <span className="muted">{formatBytes(progress.speedBps)}/s</span>
            )}
          </div>
        </div>
      )}

      <div className="stack">
        <strong>AI model tier</strong>
        <fieldset className="model-list">
          <legend className="sr-only">Active AI model</legend>
          <label className="model-option">
            <input
              type="radio"
              name="prism-model"
              value="prism-local"
              checked={model === 'prism-local'}
              onChange={() => setModel('prism-local')}
            />
            <span>Automatic (recommended)</span>
            <small className="muted">Uses Balanced, or whichever tier is installed</small>
          </label>
          {manifest.models.map(item => {
            const installed = installedModelSet.get(item.id)
            const partial = partialMap.get(`model:${item.id}`)
            const removing = busyId === `model:${item.id}`
            return (
              <div key={item.id} className={`content-row ${model === item.id ? 'active' : ''}`}>
                <label className="content-row-main">
                  <input
                    type="radio"
                    name="prism-model"
                    value={item.id}
                    checked={model === item.id}
                    disabled={!installed}
                    onChange={() => setModel(item.id)}
                  />
                  <div>
                    <div className="content-row-title">
                      <strong>{item.label}</strong>
                      <span className="size-pill">{formatBytes(installed?.bytes ?? item.bytes)}</span>
                      {installed && <span className="status-badge ok"><Check size={12} /> Installed</span>}
                      {!installed && partial && (
                        <span className="status-badge warn">
                          Paused ({Math.round((partial.downloadedBytes / partial.totalBytes) * 100)}%)
                        </span>
                      )}
                    </div>
                    <small className="muted">{MODEL_TIER_EXPLANATION[item.tier]}</small>
                  </div>
                </label>
                <div className="content-row-actions">
                  {installed ? (
                    <button
                      type="button"
                      className="secondary"
                      disabled={isDownloading || removing}
                      onClick={() => void handleRemove('model', item.id)}
                    >
                      {removing ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />} Remove
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="secondary"
                      disabled={isDownloading}
                      onClick={() => {
                        onClearError()
                        void startTargets([{ kind: 'model', id: item.id }])
                      }}
                    >
                      {partial ? <><Play size={14} /> Resume</> : <><Download size={14} /> Install</>}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </fieldset>
        {state.installedModels.length === 0 && (
          <p className="muted">No AI model is installed yet. Install Small, Balanced, or High above to enable AI answers.</p>
        )}
        <details className="ollama-model" open={!isBuiltin || undefined}>
          <summary>Use an Ollama model</summary>
          <label className="field">
            <span>Installed Ollama model tag</span>
            <input
              value={isBuiltin ? '' : model}
              onChange={event => setModel(event.target.value || 'prism-local')}
              aria-label="prism-local"
              placeholder="prism-local"
              spellCheck={false}
              autoComplete="off"
            />
          </label>
        </details>
      </div>

      <div className="missing-banner topics-settings-link">
        <span>Want Wikipedia on one subject only (space, history, cricket, films…)? Choose topics one by one.</span>
        <button type="button" className="secondary" onClick={onOpenWizard} disabled={isDownloading}>
          Wikipedia by topic
        </button>
      </div>

      <div className="stack">
        <strong>Offline libraries by field</strong>
        <div className="field-pack-grid">
          {manifest.fields.map(field => {
            const packs = getFieldPacks(manifest, [field.id])
            const missing = packs.filter(pack => !installedPackSet.has(pack.id))
            const totalFieldBytes = getFieldTotalBytes(manifest, field.id)
            const missingBytes = missing.reduce((sum, pack) => sum + packTotalBytes(pack), 0)
            return (
              <div key={field.id} className="field-pack-card">
                <div className="content-row-title">
                  <strong>{field.label}</strong>
                  <span className="size-pill">{formatBytes(totalFieldBytes)}</span>
                </div>
                <small className="muted">{packs.length - missing.length} of {packs.length} packs installed</small>
                {missing.length === 0 ? (
                  <span className="status-badge ok"><Check size={12} /> Installed</span>
                ) : (
                  <button
                    type="button"
                    className="secondary"
                    disabled={isDownloading}
                    onClick={() => void downloadField(field.id)}
                  >
                    <Download size={14} /> Download ({formatBytes(missingBytes)})
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div className="stack">
        <strong>Installed libraries ({state.installedPacks.length})</strong>
        {state.installedPacks.length === 0 ? (
          <p className="muted">No offline libraries installed yet. Pick a study field above or browse individual packs below.</p>
        ) : (
          <div className="content-list">
            {manifest.packs
              .filter(pack => installedPackSet.has(pack.id))
              .map(pack => {
                const rec = installedPackSet.get(pack.id)!
                const removing = busyId === `pack:${pack.id}`
                return (
                  <div key={pack.id} className="content-row">
                    <div className="content-row-title">
                      <span>{pack.label}</span>
                      <span className="size-pill">{formatBytes(rec.bytes)}</span>
                    </div>
                    <button
                      type="button"
                      className="secondary"
                      disabled={isDownloading || removing}
                      onClick={() => void handleRemove('pack', pack.id)}
                    >
                      {removing ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />} Remove
                    </button>
                  </div>
                )
              })}
          </div>
        )}

        <details className="library-other">
          <summary><FolderOpen size={14} /> Browse all individual packs ({manifest.packs.length})</summary>
          <div className="content-list">
            {manifest.packs.map(pack => {
              const installed = installedPackSet.get(pack.id)
              const partial = partialMap.get(`pack:${pack.id}`)
              const removing = busyId === `pack:${pack.id}`
              return (
                <div key={pack.id} className="content-row">
                  <div>
                    <div className="content-row-title">
                      <span>{pack.label}</span>
                      <span className="size-pill">{formatBytes(installed?.bytes ?? packTotalBytes(pack))}</span>
                      {installed && <span className="status-badge ok"><Check size={12} /> Installed</span>}
                      {!installed && partial && (
                        <span className="status-badge warn">
                          Paused ({Math.round((partial.downloadedBytes / partial.totalBytes) * 100)}%)
                        </span>
                      )}
                    </div>
                    <small className="muted">{pack.license} · {pack.attribution}</small>
                  </div>
                  {installed ? (
                    <button
                      type="button"
                      className="secondary"
                      disabled={isDownloading || removing}
                      onClick={() => void handleRemove('pack', pack.id)}
                    >
                      {removing ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />} Remove
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="secondary"
                      disabled={isDownloading}
                      onClick={() => {
                        onClearError()
                        void startTargets([{ kind: 'pack', id: pack.id }])
                      }}
                    >
                      {partial ? <><Play size={14} /> Resume</> : <><Download size={14} /> Install</>}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </details>
      </div>
    </div>
  )
}
