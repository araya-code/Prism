import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  Check,
  Cpu,
  Download,
  HardDrive,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react'
import {
  buildCapabilityPlan,
  formatBytes,
  getFieldTotalBytes,
  MODEL_TIER_DETAILS,
  packTotalBytes,
  PROFILE_GOALS,
  recommendModelId,
  recommendModelTier,
  START_LANGUAGES,
  type ContentManifest,
  type ProfileGoalId,
  type StartLanguageId,
} from './contentManifest'
import type { ContentState, DownloadProgressEvent, DownloadTarget } from './contentClient'

type CapabilitiesProps = {
  manifest: ContentManifest
  state: ContentState
  defaultLanguage: StartLanguageId
  onChangeDefaultLanguage: (lang: StartLanguageId) => void
  goals: ProfileGoalId[]
  onChangeGoals: (goals: ProfileGoalId[]) => void
  progress: DownloadProgressEvent | null
  error: string
  onClearError: () => void
  onSkip: () => Promise<void>
  onStartDownload: (
    targets: DownloadTarget[],
    prefs?: { selectedModelId: string | null; selectedFieldIds: string[]; wizardCompleted?: boolean },
  ) => Promise<void>
  onPause: () => Promise<void>
  onCancel: () => Promise<void>
  onRemove: (kind: 'model' | 'pack', id: string) => Promise<void>
  onGoToTools: () => void
}

export function SetupWizard({
  manifest,
  state,
  defaultLanguage,
  onChangeDefaultLanguage,
  goals,
  onChangeGoals,
  progress,
  error,
  onClearError,
  onSkip,
  onStartDownload,
  onPause,
  onCancel,
  onRemove,
  onGoToTools,
}: CapabilitiesProps) {
  const recommendedTier = useMemo(
    () => recommendModelTier(state.totalRamBytes),
    [state.totalRamBytes],
  )
  const defaultModelForPc = useMemo(
    () => recommendModelId(manifest, state.totalRamBytes, goals),
    [manifest, state.totalRamBytes, goals],
  )

  const [selectedFields, setSelectedFields] = useState<string[]>(() =>
    state.selectedFieldIds.length ? state.selectedFieldIds : state.needsSetup ? ['cs'] : [],
  )
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    if (state.selectedModelId) return state.selectedModelId
    if (state.installedModels.length > 0) return state.installedModels[0].id
    return defaultModelForPc
  })
  const [hasCustomizedModel, setHasCustomizedModel] = useState(
    Boolean(state.selectedModelId || state.installedModels.length > 0),
  )
  const [profileMode, setProfileMode] = useState<boolean>(
    state.needsSetup || (state.installedModels.length === 0 && state.installedPacks.length === 0),
  )
  const [lastTargets, setLastTargets] = useState<DownloadTarget[]>([])
  const [busyRemoveId, setBusyRemoveId] = useState<string | null>(null)
  const [setupJustFinished, setSetupJustFinished] = useState(false)

  useEffect(() => {
    if (!hasCustomizedModel) {
      setSelectedModel(recommendModelId(manifest, state.totalRamBytes, goals))
    }
  }, [hasCustomizedModel, manifest, state.totalRamBytes, goals])

  const installedModelIds = useMemo(
    () => new Set(state.installedModels.map(m => m.id)),
    [state.installedModels],
  )
  const installedPackIds = useMemo(
    () => new Set(state.installedPacks.map(p => p.id)),
    [state.installedPacks],
  )

  const plan = useMemo(
    () =>
      buildCapabilityPlan(manifest, {
        fieldIds: selectedFields,
        modelId: selectedModel || null,
        installedModelIds,
        installedPackIds,
      }),
    [manifest, selectedFields, selectedModel, installedModelIds, installedPackIds],
  )

  const isRunning =
    state.downloading ||
    progress?.state === 'downloading' ||
    progress?.state === 'verifying' ||
    progress?.state === 'joining'
  const isPaused = !isRunning && progress?.state === 'paused'
  const isDone = !isRunning && progress?.state === 'completed'

  useEffect(() => {
    if (isDone) {
      setSetupJustFinished(true)
      setProfileMode(false)
    }
  }, [isDone])

  const toggleField = (id: string) => {
    setSelectedFields(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id],
    )
  }

  const toggleGoal = (id: ProfileGoalId) => {
    onChangeGoals(
      goals.includes(id) ? goals.filter(item => item !== id) : [...goals, id],
    )
  }

  const handleSelectModel = (modelId: string) => {
    setHasCustomizedModel(true)
    setSelectedModel(modelId)
  }

  const handleStartOver = () => {
    onClearError()
    setSetupJustFinished(false)
    setProfileMode(true)
    setSelectedFields(['cs'])
    onChangeGoals(['learn', 'study', 'tools', 'write'])
    onChangeDefaultLanguage('html')
    setHasCustomizedModel(false)
    setSelectedModel(recommendModelId(manifest, state.totalRamBytes, ['learn', 'study', 'tools', 'write']))
  }

  const handleApplySetup = async (targets = plan.targets) => {
    onClearError()
    setSetupJustFinished(false)
    if (!targets.length) {
      await onSkip()
      setProfileMode(false)
      return
    }
    setLastTargets(targets)
    await onStartDownload(targets, {
      selectedModelId: selectedModel || null,
      selectedFieldIds: selectedFields,
      wizardCompleted: true,
    })
  }

  const handleRemove = async (kind: 'model' | 'pack', id: string) => {
    onClearError()
    setBusyRemoveId(`${kind}:${id}`)
    try {
      await onRemove(kind, id)
    } finally {
      setBusyRemoveId(null)
    }
  }

  const pct =
    progress && progress.overallTotalBytes > 0
      ? Math.min(100, Math.round((progress.overallDownloadedBytes / progress.overallTotalBytes) * 100))
      : 0

  const ramGbLabel =
    state.totalRamBytes > 0 ? `${Math.round(state.totalRamBytes / 1024 ** 3)} GB RAM detected` : 'PC RAM check'
  const lowDisk = plan.downloadBytes > 0 && plan.downloadBytes > state.freeDiskBytes
  const hasInstalledAnything = state.installedModels.length > 0 || state.installedPacks.length > 0

  const electricalSuggestion = plan.suggestedFields.find(s => s.field.id === 'electrical')
  const otherSuggestions = plan.suggestedFields.filter(s => s.field.id !== 'electrical').slice(0, 2)

  return (
    <section className="workspace capabilities-page" aria-label="Capabilities and setup">
      <div className="capabilities-header">
        <div className="page-heading">
          <div className="tool-icon violet"><Sparkles size={24} /></div>
          <div>
            <h1>{state.needsSetup ? 'Set up Prism for your needs' : 'Capabilities'}</h1>
            <p className="muted">
              All 51 file tools work right away with nothing downloaded. Pick your profile to add offline AI and study libraries.
            </p>
          </div>
        </div>
        <div className="button-row">
          {!isRunning && (
            <button type="button" className="secondary" onClick={handleStartOver}>
              <RotateCcw size={14} /> Start over
            </button>
          )}
        </div>
      </div>

      {setupJustFinished && (
        <div className="panel capabilities-done-banner" role="status">
          <div>
            <strong className="available"><Check size={15} /> Prism is set up and ready offline.</strong>
            <p className="muted">You can add more libraries, upgrade your AI model, or remove items anytime below.</p>
          </div>
          <div className="button-row">
            <button type="button" className="secondary" onClick={() => setProfileMode(true)}>
              Add more later
            </button>
            <button type="button" className="action" onClick={onGoToTools}>
              Open Tools hub <ArrowRight size={15} />
            </button>
          </div>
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
                    ? `Verifying ${progress.itemLabel}…`
                    : progress?.state === 'joining'
                      ? `Joining parts for ${progress.itemLabel}…`
                      : `Downloading ${progress?.itemLabel ?? 'content'}…`}
            </strong>
            <div className="button-row">
              {isRunning && (
                <button type="button" className="secondary" onClick={() => void onPause()}>
                  <Pause size={14} /> Pause
                </button>
              )}
              {(isPaused || Boolean(error)) && (
                <button
                  type="button"
                  className="action"
                  onClick={() => void handleApplySetup(lastTargets.length ? lastTargets : plan.targets)}
                >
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
                {progress && progress.speedBps > 0 && isRunning && (
                  <span className="muted">{formatBytes(progress.speedBps)}/s</span>
                )}
              </div>
            </>
          )}
          {error && <p className="error" role="alert">{error}</p>}
        </div>
      )}

      {!profileMode && hasInstalledAnything && (
        <div className="panel stack" aria-label="Installed capabilities">
          <div className="panel-head">
            <div>
              <h2>Installed on this device</h2>
              <p className="muted">
                Using <strong>{formatBytes(state.totalDiskBytes)}</strong> offline · Free on drive:{' '}
                <strong>{formatBytes(state.freeDiskBytes)}</strong>
              </p>
            </div>
            <button type="button" className="secondary" onClick={() => setProfileMode(true)}>
              Add more later
            </button>
          </div>

          <div className="capabilities-installed-grid">
            <div className="stack">
              <strong>AI models ({state.installedModels.length})</strong>
              {state.installedModels.length === 0 ? (
                <p className="muted">No AI model installed yet.</p>
              ) : (
                state.installedModels.map(rec => {
                  const modelInfo = manifest.models.find(m => m.id === rec.id)
                  const removing = busyRemoveId === `model:${rec.id}`
                  return (
                    <div key={rec.id} className="content-row">
                      <div className="content-row-title">
                        <span>{modelInfo?.label ?? rec.id}</span>
                        <span className="size-pill">{formatBytes(rec.bytes)}</span>
                      </div>
                      <button
                        type="button"
                        className="secondary"
                        disabled={isRunning || removing}
                        onClick={() => void handleRemove('model', rec.id)}
                      >
                        {removing ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />} Remove
                      </button>
                    </div>
                  )
                })
              )}
            </div>

            <div className="stack">
              <strong>Study libraries ({state.installedPacks.length})</strong>
              {state.installedPacks.length === 0 ? (
                <p className="muted">No offline libraries installed yet.</p>
              ) : (
                <div className="capabilities-pack-scroll">
                  {state.installedPacks.map(rec => {
                    const packInfo = manifest.packs.find(p => p.id === rec.id)
                    const removing = busyRemoveId === `pack:${rec.id}`
                    return (
                      <div key={rec.id} className="content-row">
                        <div className="content-row-title">
                          <span>{packInfo?.label ?? rec.id}</span>
                          <span className="size-pill">{formatBytes(rec.bytes)}</span>
                        </div>
                        <button
                          type="button"
                          className="secondary"
                          disabled={isRunning || removing}
                          onClick={() => void handleRemove('pack', rec.id)}
                        >
                          {removing ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />} Remove
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="capabilities-layout">
        <div className="capabilities-left stack">
          <section className="panel stack" aria-label="Study fields">
            <div className="setup-step-head">
              <h2>1. What kind of student are you?</h2>
              <span className="muted">Choose one or more fields to include their offline libraries.</span>
            </div>
            <div className="wizard-field-grid" role="group" aria-label="Study fields">
              {manifest.fields.map(field => {
                const checked = selectedFields.includes(field.id)
                const bytes = getFieldTotalBytes(manifest, field.id)
                return (
                  <label key={field.id} className={`wizard-card ${checked ? 'checked' : ''}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isRunning}
                      onChange={() => toggleField(field.id)}
                    />
                    <div className="wizard-card-copy">
                      <div className="wizard-card-top">
                        <strong>{field.label}</strong>
                        <span className="size-pill">{formatBytes(bytes)}</span>
                      </div>
                      <small className="muted">{field.description}</small>
                    </div>
                  </label>
                )
              })}
            </div>
          </section>

          <section className="panel stack" aria-label="Goals">
            <div className="setup-step-head">
              <h2>2. What do you want to do?</h2>
              <span className="muted">Select everything you plan to use Prism for.</span>
            </div>
            <div className="wizard-field-grid" role="group" aria-label="Prism goals">
              {PROFILE_GOALS.map(goal => {
                const checked = goals.includes(goal.id)
                return (
                  <label key={goal.id} className={`wizard-card ${checked ? 'checked' : ''}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isRunning}
                      onChange={() => toggleGoal(goal.id)}
                    />
                    <div className="wizard-card-copy">
                      <strong>{goal.label}</strong>
                      <small className="muted">{goal.description}</small>
                    </div>
                  </label>
                )
              })}
            </div>
          </section>

          <section className="panel stack" aria-label="Starting language">
            <div className="setup-step-head">
              <h2>3. Which language do you want to start with?</h2>
              <span className="muted">
                All Learn courses are already built in. Your choice highlights that course in Learn and is saved in Settings.
              </span>
            </div>
            <div className="lang-chip-grid" role="radiogroup" aria-label="Starting language">
              {START_LANGUAGES.map(lang => {
                const checked = defaultLanguage === lang.id
                return (
                  <label key={lang.id} className={`lang-chip ${checked ? 'checked' : ''}`}>
                    <input
                      type="radio"
                      name="start-language"
                      value={lang.id}
                      checked={checked}
                      disabled={isRunning}
                      onChange={() => onChangeDefaultLanguage(lang.id)}
                    />
                    <div className="lang-chip-copy">
                      <div className="wizard-card-top">
                        <strong>{lang.label}</strong>
                        {lang.included && <span className="status-badge ok">Included</span>}
                      </div>
                      {lang.comingSoonTag && (
                        <small className="lang-soon-tag">{lang.comingSoonTag}</small>
                      )}
                    </div>
                  </label>
                )
              })}
            </div>
          </section>

          <section className="panel stack" aria-label="AI capability">
            <div className="setup-step-head">
              <div className="wizard-card-top">
                <h2>4. Offline AI model</h2>
                <span className="size-pill"><Cpu size={12} /> {ramGbLabel}</span>
              </div>
              <span className="muted">
                Used by Study tutor, Ask AI in Learn, and AI writing. Recommended for your PC:{' '}
                <strong>{MODEL_TIER_DETAILS[recommendedTier].name}</strong>.
              </span>
            </div>
            <fieldset className="model-list">
              <legend className="sr-only">AI model tier</legend>
              {manifest.models.map(item => {
                const info = MODEL_TIER_DETAILS[item.tier]
                const isRec = item.tier === recommendedTier
                const isInstalled = installedModelIds.has(item.id)
                return (
                  <label
                    key={item.id}
                    className={`model-option wizard-model-option ${selectedModel === item.id ? 'selected' : ''}`}
                  >
                    <input
                      type="radio"
                      name="capabilities-model"
                      value={item.id}
                      checked={selectedModel === item.id}
                      disabled={isRunning}
                      onChange={() => handleSelectModel(item.id)}
                    />
                    <div className="wizard-model-copy">
                      <div className="wizard-card-top">
                        <strong>{item.label}</strong>
                        <div className="button-row">
                          {isRec && <span className="status-badge ok">Recommended</span>}
                          {isInstalled && <span className="status-badge ok"><Check size={12} /> Installed</span>}
                          <span className="size-pill">{formatBytes(item.bytes)}</span>
                          <span className="size-pill">{info.ramNeeded}</span>
                        </div>
                      </div>
                      <small className="muted">{info.speedQuality}</small>
                    </div>
                  </label>
                )
              })}
              <label className={`model-option wizard-model-option ${selectedModel === '' ? 'selected' : ''}`}>
                <input
                  type="radio"
                  name="capabilities-model"
                  value=""
                  checked={selectedModel === ''}
                  disabled={isRunning}
                  onChange={() => handleSelectModel('')}
                />
                <div className="wizard-model-copy">
                  <div className="wizard-card-top">
                    <strong>No AI model for now</strong>
                    <span className="size-pill">0 MB</span>
                  </div>
                  <small className="muted">All 51 file tools and Learn lessons still work. Add an AI model anytime.</small>
                </div>
              </label>
            </fieldset>
          </section>
        </div>

        <aside className="capabilities-right stack" aria-label="Your Prism plan">
          <div className="panel stack your-prism-panel">
            <div className="wizard-card-top">
              <h2>Your Prism</h2>
              <span className="size-pill"><HardDrive size={12} /> {formatBytes(state.freeDiskBytes)} free</span>
            </div>

            <div className="plan-section">
              <span className="plan-label">AI model</span>
              {plan.selectedModel ? (
                <div className="plan-box">
                  <div className="wizard-card-top">
                    <strong>{plan.selectedModel.label}</strong>
                    <span className="size-pill">
                      {plan.modelAlreadyInstalled ? 'Installed' : formatBytes(plan.selectedModel.bytes)}
                    </span>
                  </div>
                  <small className="muted">
                    {MODEL_TIER_DETAILS[plan.selectedModel.tier].ramNeeded} ·{' '}
                    {MODEL_TIER_DETAILS[plan.selectedModel.tier].speedQuality}
                  </small>
                </div>
              ) : (
                <p className="muted">No AI model selected (tools &amp; Learn courses still work).</p>
              )}
            </div>

            <div className="plan-section">
              <span className="plan-label">
                Libraries ({plan.packs.length} {plan.packs.length === 1 ? 'pack' : 'packs'})
              </span>
              {plan.fieldSummaries.length === 0 ? (
                <p className="muted">No study fields selected.</p>
              ) : (
                <div className="stack">
                  <ul className="plan-list">
                    {plan.fieldSummaries.map(({ field, bytes }) => (
                      <li key={field.id}>
                        <span>{field.label}</span>
                        <strong>{formatBytes(bytes)}</strong>
                      </li>
                    ))}
                  </ul>
                  <details className="plan-packs-details">
                    <summary>View {plan.packs.length} deduplicated packs</summary>
                    <ul className="plan-list">
                      {plan.packs.map(pack => (
                        <li key={pack.id}>
                          <span>
                            {pack.label}
                            {installedPackIds.has(pack.id) ? ' (installed)' : ''}
                          </span>
                          <span>{formatBytes(packTotalBytes(pack))}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                </div>
              )}
            </div>

            <div className="wizard-totals panel">
              <div>
                <span className="muted">Download size</span>
                <strong>{formatBytes(plan.downloadBytes)}</strong>
              </div>
              <div>
                <span className="muted">Free disk</span>
                <strong>{formatBytes(state.freeDiskBytes)}</strong>
              </div>
            </div>
            {lowDisk && (
              <p className="error" role="alert">
                Not enough free space for this selection. Deselect a field or choose a smaller AI model.
              </p>
            )}

            <div className="plan-section">
              <span className="plan-label">Upgrade options</span>
              {plan.upgradeModels.length > 0 && (
                <div className="stack">
                  <small className="muted">Increase AI capability</small>
                  {plan.upgradeModels.map(({ model: upg, deltaBytes }) => {
                    const info = MODEL_TIER_DETAILS[upg.tier]
                    return (
                      <button
                        key={upg.id}
                        type="button"
                        className="upgrade-option-btn"
                        disabled={isRunning}
                        onClick={() => handleSelectModel(upg.id)}
                      >
                        <div className="wizard-card-top">
                          <strong>{info.name} ({upg.label})</strong>
                          <span className="size-pill">+{formatBytes(deltaBytes)} · {info.ramNeeded}</span>
                        </div>
                        <small className="muted">{info.upgradeGain}</small>
                      </button>
                    )
                  })}
                </div>
              )}

              {(electricalSuggestion || otherSuggestions.length > 0) && (
                <div className="stack">
                  <small className="muted">Library suggestions</small>
                  {electricalSuggestion && (
                    <button
                      type="button"
                      className="upgrade-option-btn"
                      disabled={isRunning}
                      onClick={() => toggleField(electricalSuggestion.field.id)}
                    >
                      <div className="wizard-card-top">
                        <span>Learning electrical? Add the {electricalSuggestion.field.label} library</span>
                        <span className="size-pill">{formatBytes(electricalSuggestion.bytes)}</span>
                      </div>
                    </button>
                  )}
                  {otherSuggestions.map(({ field, bytes }) => (
                    <button
                      key={field.id}
                      type="button"
                      className="upgrade-option-btn"
                      disabled={isRunning}
                      onClick={() => toggleField(field.id)}
                    >
                      <div className="wizard-card-top">
                        <span>+ Add {field.label} library</span>
                        <span className="size-pill">{formatBytes(bytes)}</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      <div className="capabilities-sticky-bar">
        <div className="wizard-summary">
          <strong>{formatBytes(plan.downloadBytes)}</strong> to download ·{' '}
          {plan.targets.length === 0 ? 'Everything selected is ready' : `${plan.targets.length} item(s) queued`}
        </div>
        <div className="button-row">
          {state.needsSetup && (
            <button type="button" className="text-button" disabled={isRunning} onClick={() => void onSkip()}>
              Skip for now
            </button>
          )}
          <button
            type="button"
            className="action"
            disabled={isRunning || lowDisk}
            onClick={() => void handleApplySetup()}
          >
            {isRunning ? (
              <><Loader2 size={15} className="spin" /> Downloading…</>
            ) : plan.targets.length > 0 ? (
              <><Download size={16} /> Set up Prism for my needs</>
            ) : (
              <><Check size={16} /> Set up Prism for my needs</>
            )}
          </button>
        </div>
      </div>
    </section>
  )
}
