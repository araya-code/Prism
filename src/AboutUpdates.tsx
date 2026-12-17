import { useEffect } from 'react'
import { ArrowDownToLine, ExternalLink, Info, Loader2, RefreshCw, RotateCw, X } from 'lucide-react'
import { formatBytes } from './contentManifest'
import { openReleasesPage } from './updateClient'
import type { UpdatesApi } from './useUpdates'

/** Settings > About & updates: version, manual check, daily quiet check switch, install. */
export function AboutUpdates({ updates }: { updates: UpdatesApi }) {
  const { status, check, phase, progress, notice, error, auto, setAuto, runCheck, refreshStatus, download, apply, dismissResult } = updates
  useEffect(refreshStatus, [refreshStatus])
  const version = status?.currentVersion ?? '…'
  const pct = progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0
  const working = phase === 'checking' || phase === 'downloading' || phase === 'applying'
  const available = Boolean(check?.available)
  const needsInstaller = Boolean(check?.needsInstaller)
  const readyVersion = check?.version ?? status?.stagedVersion ?? ''

  return (
    <div className="panel stack" aria-label="About and updates">
      <div className="panel-head">
        <div>
          <h2>About &amp; updates</h2>
          <p className="muted">Prism <strong data-testid="app-version">{version}</strong>. It works fully offline. Updates are optional and checked only when you are online.</p>
        </div>
        <div className="button-row">
          <button type="button" className="secondary" onClick={() => void runCheck(false)} disabled={working}>
            <RefreshCw size={14} className={phase === 'checking' ? 'spin' : undefined} /> {phase === 'checking' ? 'Checking…' : 'Check for app updates'}
          </button>
        </div>
      </div>

      {status?.lastResult && (
        <div className={`update-result ${status.lastResult.ok ? 'ok' : 'warn'}`} role="status">
          <Info size={16} />
          <span>{status.lastResult.message}</span>
          <button type="button" className="secondary" aria-label="Dismiss update message" onClick={dismissResult}>
            <X size={14} />
          </button>
        </div>
      )}

      {notice && <p className="available" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {available && check && (
        <div className="download-card stack" role="status">
          <div className="panel-head">
            <strong>Prism {check.version} is available</strong>
            <span className="muted">{formatBytes(check.bytes)}</span>
          </div>
          {check.notes && <p className="update-notes">{check.notes}</p>}
          {needsInstaller && (
            <div className="stack">
              <p className="muted">{check.message}</p>
              <div className="button-row">
                <button type="button" className="action" onClick={() => void openReleasesPage()}>
                  <ExternalLink size={14} /> Open download page
                </button>
              </div>
            </div>
          )}
          {!needsInstaller && phase === 'downloading' && (
            <>
              <div className="download-progress-track" role="progressbar" aria-label="Update download" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <div className="download-progress-fill" style={{ width: `${pct}%` }} />
              </div>
              <div className="download-meta">
                <span>{formatBytes(progress.done)} of {formatBytes(progress.total)} ({pct}%)</span>
              </div>
            </>
          )}
          {!needsInstaller && (phase === 'idle' || phase === 'checking') && (
            <div className="button-row">
              <button type="button" className="action" onClick={() => void download()} disabled={phase === 'checking'}>
                <ArrowDownToLine size={14} /> Update to {check.version}
              </button>
            </div>
          )}
        </div>
      )}

      {!needsInstaller && (phase === 'ready' || phase === 'applying') && (
        <div className="download-card stack" role="status">
          <strong>{phase === 'applying' ? 'Restarting Prism…' : `Prism ${readyVersion} is ready to install`}</strong>
          <p className="muted">
            {phase === 'applying'
              ? 'Prism will close and open again in a few seconds. Your files, notes and settings are kept.'
              : 'It has been downloaded and checked. Prism closes, installs it and opens again. Your files, notes and settings are kept.'}
          </p>
          <div className="button-row">
            <button type="button" className="action" onClick={() => void apply()} disabled={phase === 'applying'}>
              {phase === 'applying' ? <Loader2 size={14} className="spin" /> : <RotateCw size={14} />} Restart to finish update
            </button>
          </div>
        </div>
      )}

      {status && !status.canSelfUpdate && status.selfUpdateNote && <p className="muted">{status.selfUpdateNote}</p>}

      <label className="check-line">
        <input type="checkbox" checked={auto} onChange={event => setAuto(event.target.checked)} /> Check for updates automatically
      </label>
      <p className="muted">Once a day at most, quietly in the background, only when you are online. It sends nothing about you or your files. Prism never installs anything without you pressing Update.</p>
    </div>
  )
}
