import { useCallback, useEffect, useState } from 'react'
import { Check, FolderOpen } from 'lucide-react'
import {
  chooseSaveFolder,
  desktop,
  errorMessage,
  getSaveSettings,
  setSaveSettings,
  showInFolder,
  type SavedInfo,
  type SaveSettings,
} from './platform'

/** After a file is saved: says exactly where it went and offers to show it. */
export function SavedNotice({ info }: { info: SavedInfo | null }) {
  const [problem, setProblem] = useState('')
  useEffect(() => setProblem(''), [info])
  if (!info) return null
  if (info.browser) return <p role="status" className="muted">Saved {info.path} to your browser's download folder.</p>
  return (
    <div className="stack saved-notice" role="status" data-testid="saved-notice">
      <p className="muted"><Check size={14} aria-hidden /> Saved to <strong className="saved-path">{info.path}</strong></p>
      <div className="button-row">
        <button type="button" className="secondary" onClick={() => showInFolder(info.path).catch(error => setProblem(errorMessage(error)))}>
          <FolderOpen size={14} /> Show in folder
        </button>
      </div>
      {info.notice && <p className="muted" data-testid="saved-fallback-notice">{info.notice}</p>}
      {problem && <p role="alert" className="error">{problem}</p>}
    </div>
  )
}

/** Settings > Save files to. */
export function SaveSettingsPanel() {
  const [settings, setSettings] = useState<SaveSettings | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(() => {
    if (!desktop) return
    getSaveSettings().then(setSettings).catch(e => setError(errorMessage(e)))
  }, [])
  useEffect(refresh, [refresh])

  if (!desktop) return null

  async function apply(folder: string | null, mode: 'auto' | 'ask') {
    setBusy(true)
    setError('')
    try {
      setSettings(await setSaveSettings(folder, mode))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function changeFolder() {
    if (!settings) return
    setError('')
    try {
      const picked = await chooseSaveFolder(settings.effectiveFolder)
      if (picked) await apply(picked, settings.mode)
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  const usingDefault = !settings?.folder
  return (
    <div className="panel stack" aria-label="Save files to">
      <div>
        <h2>Save files to</h2>
        <p className="muted">Where Prism puts the files its tools make (PDFs, videos, exports). It never replaces a file that is already there: a new name such as "report (2).pdf" is used instead.</p>
      </div>
      <div className="setting-row">
        <span id="save-folder-label">Folder</span>
        <div className="button-row">
          <button type="button" className="secondary" onClick={() => void changeFolder()} disabled={!settings || busy}><FolderOpen size={14} /> Change folder</button>
          <button type="button" className="secondary" onClick={() => settings && void showInFolder(settings.effectiveFolder).catch(e => setError(errorMessage(e)))} disabled={!settings}>Open folder</button>
          {!usingDefault && <button type="button" className="secondary" onClick={() => settings && void apply(null, settings.mode)} disabled={busy}>Use default</button>}
        </div>
      </div>
      <p className="saved-path" aria-labelledby="save-folder-label" data-testid="save-folder">{settings?.effectiveFolder ?? '…'}{usingDefault && settings ? ' (default: your Downloads folder, in a "Prism" folder)' : ''}</p>
      <div className="setting-row"><span id="save-mode-label">When a tool finishes</span>
        <div className="segmented" role="group" aria-labelledby="save-mode-label">
          <button type="button" className={settings?.mode === 'auto' ? 'selected' : ''} aria-pressed={settings?.mode === 'auto'} disabled={!settings || busy} onClick={() => settings && void apply(settings.folder, 'auto')}>Save automatically</button>
          <button type="button" className={settings?.mode === 'ask' ? 'selected' : ''} aria-pressed={settings?.mode === 'ask'} disabled={!settings || busy} onClick={() => settings && void apply(settings.folder, 'ask')}>Ask every time</button>
        </div>
      </div>
      {settings?.notice && <p className="muted" data-testid="save-settings-notice">{settings.notice}</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  )
}
