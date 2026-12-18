import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { desktop } from './platform'

export type UpdateResult = {
  ok: boolean
  fromVersion: string
  version: string
  message: string
}

export type UpdateStatus = {
  currentVersion: string
  installDir: string
  canSelfUpdate: boolean
  selfUpdateNote: string
  lastResult: UpdateResult | null
  stagedVersion: string | null
  afterUpdate: boolean
}

export type UpdateCheck = {
  currentVersion: string
  available: boolean
  version: string | null
  notes: string
  bytes: number
  needsInstaller: boolean
  alreadyDownloaded: boolean
  message: string
}

export type UpdateProgressEvent = {
  state: 'downloading' | 'ready' | 'error'
  downloadedBytes: number
  totalBytes: number
  error: string
}

/** Version shown in the browser preview, where there is no desktop app to ask. */
export const PREVIEW_VERSION = '0.2.2'

const AUTO_KEY = 'prism.update.auto'
const LAST_KEY = 'prism.update.lastAttempt'
/** One quiet check per day: a little under 24 hours so a daily user never skips a day. */
export const AUTO_CHECK_INTERVAL_MS = 20 * 60 * 60 * 1000

export function getAutoCheck(): boolean {
  try {
    return localStorage.getItem(AUTO_KEY) !== 'off'
  } catch {
    return true
  }
}

export function saveAutoCheck(on: boolean) {
  try {
    localStorage.setItem(AUTO_KEY, on ? 'on' : 'off')
  } catch {
    // storage is optional
  }
}

export function getLastAttempt(): number | null {
  try {
    const raw = Number(localStorage.getItem(LAST_KEY))
    return Number.isFinite(raw) && raw > 0 ? raw : null
  } catch {
    return null
  }
}

export function saveLastAttempt(time: number) {
  try {
    localStorage.setItem(LAST_KEY, String(time))
  } catch {
    // storage is optional
  }
}

/** True when the quiet background check is switched on and the last attempt was long enough ago. */
export function shouldAutoCheck(auto: boolean, lastAttempt: number | null, now: number): boolean {
  if (!auto) return false
  if (lastAttempt === null) return true
  if (lastAttempt > now) return true // clock moved backwards: check rather than stay stuck
  return now - lastAttempt >= AUTO_CHECK_INTERVAL_MS
}

const previewStatus: UpdateStatus = {
  currentVersion: PREVIEW_VERSION,
  installDir: 'Browser preview',
  canSelfUpdate: false,
  selfUpdateNote: 'Updates work in the Prism desktop app.',
  lastResult: null,
  stagedVersion: null,
  afterUpdate: false,
}

export async function getUpdateStatus(): Promise<UpdateStatus> {
  if (!desktop) return previewStatus
  return invoke<UpdateStatus>('update_status')
}

export async function checkForUpdate(): Promise<UpdateCheck> {
  if (!desktop) {
    return {
      currentVersion: PREVIEW_VERSION,
      available: false,
      version: null,
      notes: '',
      bytes: 0,
      needsInstaller: false,
      alreadyDownloaded: false,
      message: 'Open the Prism desktop app to check for updates.',
    }
  }
  return invoke<UpdateCheck>('check_for_update')
}

export async function downloadUpdate(): Promise<void> {
  if (!desktop) throw new Error('Open the Prism desktop app to update.')
  await invoke('download_update')
}

export async function applyUpdate(): Promise<void> {
  if (!desktop) throw new Error('Open the Prism desktop app to update.')
  await invoke('apply_update')
}

export async function dismissUpdateResult(): Promise<void> {
  if (!desktop) return
  await invoke('dismiss_update_result')
}

export async function openReleasesPage(): Promise<void> {
  if (!desktop) {
    window.open('https://github.com/arjunsinghmehrsort-cell/Prism/releases', '_blank', 'noopener')
    return
  }
  await invoke('open_releases_page')
}

export async function listenUpdateProgress(
  handler: (event: UpdateProgressEvent) => void,
): Promise<() => void> {
  if (!desktop) return () => undefined
  return listen<UpdateProgressEvent>('update-progress', event => handler(event.payload))
}
