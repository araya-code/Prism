import { useMemo } from 'react'
import { BookOpen, Check, Download, Loader2, Sparkles, Trash2 } from 'lucide-react'
import {
  formatBytes,
  getSuggestedTopics,
  getTopicPacks,
  packTotalBytes,
  TOPIC_CATEGORY_LABELS,
  type ContentManifest,
  type TopicCategory,
} from './contentManifest'
import type { ContentState, DownloadProgressEvent, DownloadTarget } from './contentClient'
import { itemStatus } from './tourFlow'

type WikipediaTopicsProps = {
  manifest: ContentManifest
  state: ContentState
  /** Study fields chosen above; they decide which topics are marked "Suggested". */
  fieldIds: string[]
  selected: string[]
  onChangeSelected: (ids: string[]) => void
  isRunning: boolean
  /** Live download progress, so the topic being downloaded shows its percentage. */
  progress?: DownloadProgressEvent | null
  /** Items in the running queue ("pack:<id>"). */
  queued?: ReadonlySet<string>
  busyRemoveId: string | null
  onDownload: (targets: DownloadTarget[]) => Promise<void>
  onRemove: (id: string) => Promise<void>
}

const CATEGORY_ORDER: TopicCategory[] = ['study', 'general', 'interests']

/** Same 5% / 64 MB safety margin the download engine uses before it starts. */
export function topicsFitOnDisk(bytes: number, freeBytes: number): boolean {
  if (bytes <= 0) return true
  return freeBytes >= bytes + Math.min(bytes / 20, 64 * 1024 * 1024)
}

export function WikipediaTopics({
  manifest,
  state,
  fieldIds,
  selected,
  onChangeSelected,
  isRunning,
  progress = null,
  queued,
  busyRemoveId,
  onDownload,
  onRemove,
}: WikipediaTopicsProps) {
  const topics = useMemo(() => getTopicPacks(manifest), [manifest])
  const installed = useMemo(() => new Set(state.installedPacks.map(p => p.id)), [state.installedPacks])
  const partials = useMemo(
    () => new Map(state.partials.filter(p => p.kind === 'pack').map(p => [p.id, p] as const)),
    [state.partials],
  )
  const suggested = useMemo(() => getSuggestedTopics(manifest, fieldIds), [manifest, fieldIds])
  const selectedSet = new Set(selected)

  const toDownload = topics.filter(t => selectedSet.has(t.id) && !installed.has(t.id))
  const selectedBytes = toDownload.reduce((sum, t) => sum + packTotalBytes(t) - (partials.get(t.id)?.downloadedBytes ?? 0), 0)
  const fits = topicsFitOnDisk(selectedBytes, state.freeDiskBytes)
  const installedCount = topics.filter(t => installed.has(t.id)).length

  const missingSuggestions = topics.filter(t => suggested.has(t.id) && !installed.has(t.id) && !selectedSet.has(t.id))
  const suggestionBytes = missingSuggestions.reduce((sum, t) => sum + packTotalBytes(t), 0)

  const toggle = (id: string) => {
    onChangeSelected(selectedSet.has(id) ? selected.filter(x => x !== id) : [...selected, id])
  }

  return (
    <section className="panel stack topics-panel" aria-label="Wikipedia by topic">
      <div className="setup-step-head">
        <div className="wizard-card-top">
          <h2><BookOpen size={18} className="topics-heading-icon" /> Wikipedia topics</h2>
          <span className="size-pill">{installedCount} of {topics.length} installed</span>
        </div>
        <span className="muted">
          Download a topic → the AI knows it better and answers more accurately. Pick only the subjects you care about.
          Each one comes from Kiwix (the official offline Wikipedia), is checked, and then works with Wi-Fi off.
        </span>
      </div>

      {missingSuggestions.length > 0 && (
        <button
          type="button"
          className="upgrade-option-btn topics-suggest"
          disabled={isRunning}
          onClick={() => onChangeSelected([...selected, ...missingSuggestions.map(t => t.id)])}
        >
          <div className="wizard-card-top">
            <span><Sparkles size={14} /> Tick the {missingSuggestions.length} topic{missingSuggestions.length === 1 ? '' : 's'} suggested for your field{fieldIds.length === 1 ? '' : 's'}</span>
            <span className="size-pill">+{formatBytes(suggestionBytes)}</span>
          </div>
        </button>
      )}

      {CATEGORY_ORDER.map(category => {
        const group = topics.filter(t => (t.category ?? 'interests') === category)
        if (!group.length) return null
        return (
          <div key={category} className="topics-group" role="group" aria-label={TOPIC_CATEGORY_LABELS[category]}>
            <span className="library-subject">{TOPIC_CATEGORY_LABELS[category]}</span>
            <div className="topics-list">
              {group.map(topic => {
                const isInstalled = installed.has(topic.id)
                const checked = isInstalled || selectedSet.has(topic.id)
                const partial = partials.get(topic.id)
                const bytes = packTotalBytes(topic)
                const removing = busyRemoveId === `pack:${topic.id}`
                const suggestedBy = suggested.get(topic.id)
                const live = itemStatus('pack', topic.id, state, progress, isRunning, queued)
                return (
                  <div
                    key={topic.id}
                    className={`topic-row ${checked ? 'checked' : ''} ${isInstalled ? 'installed' : ''}`}
                    data-topic-id={topic.id}
                  >
                    <label className="topic-row-main">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isRunning || isInstalled}
                        onChange={() => toggle(topic.id)}
                        aria-label={`${topic.label}, ${formatBytes(bytes)}`}
                      />
                      <div className="wizard-card-copy">
                        <div className="topic-row-title">
                          <strong>{topic.label}</strong>
                          <span className="size-pill">{formatBytes(bytes)}</span>
                          {isInstalled && <span className="status-badge ok"><Check size={12} /> Installed</span>}
                          {live.kind === 'downloading' && (
                            <span className="status-badge info"><Loader2 size={12} className="spin" /> Downloading {live.pct}%</span>
                          )}
                          {live.kind === 'queued' && <span className="status-badge info">Waiting in queue</span>}
                          {!isInstalled && partial && live.kind === 'partial' && (
                            <span className="status-badge warn">
                              {Math.min(99, Math.floor((partial.downloadedBytes / Math.max(1, partial.totalBytes)) * 100))}% downloaded
                            </span>
                          )}
                          {!isInstalled && suggestedBy && (
                            <span className="status-badge" title={`Suggested for ${suggestedBy.join(', ')}`}>Suggested</span>
                          )}
                        </div>
                        <small className="muted">{topic.description}</small>
                      </div>
                    </label>
                    {isInstalled ? (
                      <button
                        type="button"
                        className="secondary"
                        disabled={isRunning || removing}
                        onClick={() => void onRemove(topic.id)}
                      >
                        {removing ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />} Remove
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="secondary"
                        disabled={isRunning || !topicsFitOnDisk(bytes - (partial?.downloadedBytes ?? 0), state.freeDiskBytes)}
                        onClick={() => void onDownload([{ kind: 'pack', id: topic.id }])}
                      >
                        <Download size={14} /> {partial ? 'Resume' : 'Download'}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}

      <div className="topics-footer">
        <div className="wizard-summary" role="status">
          Selected: <strong>{toDownload.length}</strong> topic{toDownload.length === 1 ? '' : 's'} ·{' '}
          <strong>{formatBytes(selectedBytes)}</strong> to download · Free on drive:{' '}
          <strong>{formatBytes(state.freeDiskBytes)}</strong>
        </div>
        <button
          type="button"
          className="action"
          disabled={isRunning || toDownload.length === 0 || !fits}
          onClick={() => void onDownload(toDownload.map(t => ({ kind: 'pack', id: t.id })))}
        >
          {isRunning ? <><Loader2 size={15} className="spin" /> Downloading…</> : <><Download size={15} /> Download selected topics</>}
        </button>
      </div>
      {!fits && (
        <p className="error" role="alert">
          Not enough free space for the selected topics ({formatBytes(selectedBytes)} needed, {formatBytes(state.freeDiskBytes)} free).
          Untick a large topic or free up space.
        </p>
      )}
      <small className="muted">
        Text and pictures © Wikipedia and Wikispecies contributors (CC BY-SA 4.0), packaged by Kiwix. Downloads need the internet once;
        after that everything is offline.
      </small>
    </section>
  )
}
