import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from './platform'
import {
  applyUpdate,
  checkForUpdate,
  dismissUpdateResult,
  downloadUpdate,
  getAutoCheck,
  getLastAttempt,
  getUpdateStatus,
  listenUpdateProgress,
  saveAutoCheck,
  saveLastAttempt,
  shouldAutoCheck,
  type UpdateCheck,
  type UpdateStatus,
} from './updateClient'

export type UpdatePhase = 'idle' | 'checking' | 'downloading' | 'ready' | 'applying'

export type UpdatesApi = ReturnType<typeof useUpdates>

/**
 * App-wide update state. The quiet daily check never blocks anything, stays silent when offline,
 * and never downloads by itself: the user always presses Update.
 */
export function useUpdates() {
  const [status, setStatus] = useState<UpdateStatus | null>(null)
  const [check, setCheck] = useState<UpdateCheck | null>(null)
  const [phase, setPhase] = useState<UpdatePhase>('idle')
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [auto, setAutoState] = useState(getAutoCheck)
  const busy = useRef(false)

  // Reading the status also tells the update helper that this copy of Prism started properly.
  useEffect(() => {
    getUpdateStatus()
      .then(next => {
        setStatus(next)
        if (next.stagedVersion) setPhase(current => (current === 'idle' ? 'ready' : current))
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    let unlisten: (() => void) | undefined
    void listenUpdateProgress(event => {
      if (event.state === 'downloading') setProgress({ done: event.downloadedBytes, total: event.totalBytes })
    }).then(fn => {
      unlisten = fn
    })
    return () => unlisten?.()
  }, [])

  // The update helper writes its result just after Prism reports it started, so re-read when asked.
  const refreshStatus = useCallback(() => {
    getUpdateStatus().then(setStatus).catch(() => undefined)
  }, [])

  // Right after an update the helper writes its result a moment after Prism starts: wait for it.
  const waitingForResult = Boolean(status?.afterUpdate && !status.lastResult)
  useEffect(() => {
    if (!waitingForResult) return
    let tries = 0
    const timer = window.setInterval(() => {
      tries += 1
      if (tries > 40) window.clearInterval(timer)
      else refreshStatus()
    }, 1000)
    return () => window.clearInterval(timer)
  }, [waitingForResult, refreshStatus])

  const runCheck = useCallback(async (silent: boolean) => {
    if (busy.current) return
    busy.current = true
    if (!silent) {
      setError('')
      setNotice('')
      setPhase('checking')
    }
    saveLastAttempt(Date.now())
    try {
      const result = await checkForUpdate()
      setCheck(result)
      if (!silent) setNotice(result.available ? '' : result.message)
      setPhase(current => (current === 'checking' ? (result.available && result.alreadyDownloaded && !result.needsInstaller ? 'ready' : 'idle') : current))
    } catch (cause) {
      if (!silent) setError(errorMessage(cause, 'Could not check for updates. Check your internet connection and try again.'))
      setPhase(current => (current === 'checking' ? 'idle' : current))
    } finally {
      busy.current = false
    }
  }, [])

  // One quiet check a day, a few seconds after start so it never competes with the first screen.
  useEffect(() => {
    if (!status) return
    if (!shouldAutoCheck(auto, getLastAttempt(), Date.now())) return
    const timer = window.setTimeout(() => void runCheck(true), 6000)
    return () => window.clearTimeout(timer)
  }, [status, auto, runCheck])

  const setAuto = (on: boolean) => {
    saveAutoCheck(on)
    setAutoState(on)
  }

  const download = async () => {
    if (phase === 'downloading' || phase === 'applying') return
    setError('')
    setProgress({ done: 0, total: check?.bytes ?? 0 })
    setPhase('downloading')
    try {
      await downloadUpdate()
      setPhase('ready')
    } catch (cause) {
      setError(errorMessage(cause, 'The update could not be downloaded. Try again.'))
      setPhase('idle')
    }
  }

  const apply = async () => {
    setError('')
    setPhase('applying')
    try {
      await applyUpdate()
    } catch (cause) {
      setError(errorMessage(cause, 'The update could not be installed. Prism is unchanged.'))
      setPhase('ready')
    }
  }

  const dismissResult = () => {
    setStatus(current => (current ? { ...current, lastResult: null } : current))
    void dismissUpdateResult().catch(() => undefined)
  }

  return { status, check, phase, progress, notice, error, auto, setAuto, runCheck, refreshStatus, download, apply, dismissResult }
}
