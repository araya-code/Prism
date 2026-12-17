import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import {
  assertValidContentManifest,
  bundledManifest,
  type ContentManifest,
} from './contentManifest'
import { desktop } from './platform'

export type InstalledRecord = {
  id: string
  bytes: number
  installedAt: string
}

export type PartialDownloadInfo = {
  kind: 'model' | 'pack'
  id: string
  downloadedBytes: number
  totalBytes: number
}

export type ContentState = {
  engineDir: string
  selectedModelId: string | null
  selectedFieldIds: string[]
  wizardCompleted: boolean
  needsSetup: boolean
  installedModels: InstalledRecord[]
  installedPacks: InstalledRecord[]
  partials: PartialDownloadInfo[]
  totalDiskBytes: number
  freeDiskBytes: number
  totalRamBytes: number
  manifestVersion: string
  downloading: boolean
}

export type DownloadTarget = {
  kind: 'model' | 'pack'
  id: string
}

export type DownloadProgressState =
  | 'downloading'
  | 'paused'
  | 'cancelled'
  | 'verifying'
  | 'joining'
  | 'completed'
  | 'error'

export type DownloadProgressEvent = {
  state: DownloadProgressState
  itemKind: string
  itemId: string
  itemLabel: string
  fileName: string
  downloadedBytes: number
  totalBytes: number
  overallDownloadedBytes: number
  overallTotalBytes: number
  completedItems: number
  totalItems: number
  speedBps: number
  error: string | null
}

const PROGRESS_EVENT = 'content-download-progress'
const MOCK_STATE_KEY = 'prism.mockContentState.v1'
const MOCK_FREE_DISK = 64 * 1024 ** 3
const MOCK_TOTAL_RAM = 8 * 1024 ** 3
export const DEFAULT_LANGUAGE_KEY = 'prism.defaultLanguage'
export const PROFILE_GOALS_KEY = 'prism.profileGoals'

export function getSavedDefaultLanguage(): string {
  try {
    return localStorage.getItem(DEFAULT_LANGUAGE_KEY) || 'html'
  } catch {
    return 'html'
  }
}

export function saveDefaultLanguage(lang: string) {
  try {
    localStorage.setItem(DEFAULT_LANGUAGE_KEY, lang)
  } catch {
    // ignore storage errors
  }
}

export function getSavedProfileGoals(): string[] {
  try {
    const raw = localStorage.getItem(PROFILE_GOALS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === 'string')
    }
  } catch {
    // ignore storage errors
  }
  return ['learn', 'study', 'tools', 'write']
}

export function saveProfileGoals(goals: string[]) {
  try {
    localStorage.setItem(PROFILE_GOALS_KEY, JSON.stringify(goals))
  } catch {
    // ignore storage errors
  }
}

type MockPersistedState = {
  selectedModelId: string | null
  selectedFieldIds: string[]
  wizardCompleted: boolean
  installedModels: Record<string, InstalledRecord>
  installedPacks: Record<string, InstalledRecord>
  partials: Record<string, PartialDownloadInfo>
}

let mockControl: { cancelled: boolean; deletePartials: boolean; downloading: boolean } = {
  cancelled: false,
  deletePartials: false,
  downloading: false,
}
const mockListeners = new Set<(event: DownloadProgressEvent) => void>()

function emitMock(event: DownloadProgressEvent) {
  for (const listener of mockListeners) listener(event)
}

function loadMockPersisted(): MockPersistedState {
  try {
    const raw = localStorage.getItem(MOCK_STATE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MockPersistedState>
      return {
        selectedModelId: parsed.selectedModelId ?? null,
        selectedFieldIds: Array.isArray(parsed.selectedFieldIds) ? parsed.selectedFieldIds : [],
        wizardCompleted: Boolean(parsed.wizardCompleted),
        installedModels: parsed.installedModels ?? {},
        installedPacks: parsed.installedPacks ?? {},
        partials: parsed.partials ?? {},
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    selectedModelId: null,
    selectedFieldIds: [],
    wizardCompleted: false,
    installedModels: {},
    installedPacks: {},
    partials: {},
  }
}

function saveMockPersisted(state: MockPersistedState) {
  try {
    localStorage.setItem(MOCK_STATE_KEY, JSON.stringify(state))
  } catch {
    // ignore storage errors
  }
}

function toMockStateView(manifest: ContentManifest): ContentState {
  const s = loadMockPersisted()
  const installedModels = Object.values(s.installedModels)
  const installedPacks = Object.values(s.installedPacks)
  const totalDiskBytes =
    installedModels.reduce((sum, item) => sum + item.bytes, 0) +
    installedPacks.reduce((sum, item) => sum + item.bytes, 0)
  const hasZim = installedPacks.some(
    p => manifest.packs.find(mp => mp.id === p.id)?.kind === 'zim',
  )
  return {
    engineDir: 'Browser preview (mock)',
    selectedModelId: s.selectedModelId,
    selectedFieldIds: s.selectedFieldIds,
    wizardCompleted: s.wizardCompleted,
    needsSetup: !s.wizardCompleted && installedModels.length === 0 && !hasZim,
    installedModels,
    installedPacks,
    partials: Object.values(s.partials),
    totalDiskBytes,
    freeDiskBytes: Math.max(0, MOCK_FREE_DISK - totalDiskBytes),
    totalRamBytes: MOCK_TOTAL_RAM,
    manifestVersion: manifest.version,
    downloading: mockControl.downloading,
  }
}

export function getMockInstalledModels() {
  const s = loadMockPersisted()
  return bundledManifest.models.map(m => ({
    id: m.id as 'prism-quality' | 'prism-balanced' | 'prism-lite',
    label: m.label,
    installed: Boolean(s.installedModels[m.id]),
  }))
}

export function getMockInstalledLibraries() {
  const s = loadMockPersisted()
  return bundledManifest.packs
    .filter(p => p.kind === 'zim' && Boolean(s.installedPacks[p.id]))
    .map(p => ({
      path: `mock://${p.files[0]?.name ?? p.id}`,
      title: p.label,
      subject: bundledManifest.fields.find(f => f.packIds.includes(p.id))?.label ?? 'Library',
      size_mb: Math.max(1, Math.round(p.files.reduce((sum, f) => sum + f.bytes, 0) / (1024 * 1024))),
    }))
}

export async function getContentManifest(): Promise<ContentManifest> {
  if (!desktop) return bundledManifest
  const raw = await invoke<unknown>('get_content_manifest')
  return assertValidContentManifest(raw)
}

export async function refreshContentManifest(): Promise<ContentManifest> {
  if (!desktop) return bundledManifest
  const raw = await invoke<unknown>('refresh_content_manifest')
  return assertValidContentManifest(raw)
}

export async function getContentState(): Promise<ContentState> {
  if (!desktop) return toMockStateView(bundledManifest)
  return invoke<ContentState>('get_content_state')
}

export async function setContentPreferences(prefs: {
  selectedModelId?: string | null
  selectedFieldIds?: string[]
  wizardCompleted?: boolean
}): Promise<ContentState> {
  if (!desktop) {
    const s = loadMockPersisted()
    if (prefs.selectedModelId !== undefined) s.selectedModelId = prefs.selectedModelId
    if (prefs.selectedFieldIds !== undefined) s.selectedFieldIds = prefs.selectedFieldIds
    if (prefs.wizardCompleted !== undefined) s.wizardCompleted = prefs.wizardCompleted
    saveMockPersisted(s)
    return toMockStateView(bundledManifest)
  }
  return invoke<ContentState>('set_content_preferences', {
    selectedModelId: prefs.selectedModelId === null ? '' : prefs.selectedModelId,
    selectedFieldIds: prefs.selectedFieldIds,
    wizardCompleted: prefs.wizardCompleted,
  })
}

export async function startContentDownload(targets: DownloadTarget[]): Promise<void> {
  if (!desktop) {
    if (!targets.length) throw new Error('Choose at least one model or library pack to download.')
    if (mockControl.downloading) throw new Error('A download is already in progress. Pause or cancel it first.')
    mockControl = { cancelled: false, deletePartials: false, downloading: true }
    const queue = targets.map(t => {
      if (t.kind === 'model') {
        const m = bundledManifest.models.find(item => item.id === t.id)
        return m ? { kind: 'model' as const, id: m.id, label: m.label, file: m.file, bytes: m.bytes } : null
      }
      const p = bundledManifest.packs.find(item => item.id === t.id)
      return p
        ? {
            kind: 'pack' as const,
            id: p.id,
            label: p.label,
            file: p.files[0]?.name ?? p.id,
            bytes: p.files.reduce((sum, f) => sum + f.bytes, 0),
          }
        : null
    }).filter((item): item is NonNullable<typeof item> => item !== null)
    const overallTotal = queue.reduce((sum, item) => sum + item.bytes, 0)
    void (async () => {
      let overallDone = 0
      for (let i = 0; i < queue.length; i++) {
        const item = queue[i]
        const steps = 4
        for (let step = 1; step <= steps; step++) {
          await new Promise(resolve => setTimeout(resolve, 60))
          if (mockControl.cancelled) {
            const s = loadMockPersisted()
            const key = `${item.kind}:${item.id}`
            if (mockControl.deletePartials) {
              delete s.partials[key]
            } else {
              s.partials[key] = {
                kind: item.kind,
                id: item.id,
                downloadedBytes: Math.round((item.bytes * step) / (steps + 1)),
                totalBytes: item.bytes,
              }
            }
            saveMockPersisted(s)
            mockControl.downloading = false
            emitMock({
              state: mockControl.deletePartials ? 'cancelled' : 'paused',
              itemKind: item.kind,
              itemId: item.id,
              itemLabel: item.label,
              fileName: item.file,
              downloadedBytes: mockControl.deletePartials ? 0 : Math.round((item.bytes * step) / (steps + 1)),
              totalBytes: item.bytes,
              overallDownloadedBytes: overallDone,
              overallTotalBytes: overallTotal,
              completedItems: i,
              totalItems: queue.length,
              speedBps: 0,
              error: null,
            })
            return
          }
          const done = Math.round((item.bytes * step) / steps)
          emitMock({
            state: step === steps ? 'verifying' : 'downloading',
            itemKind: item.kind,
            itemId: item.id,
            itemLabel: item.label,
            fileName: item.file,
            downloadedBytes: done,
            totalBytes: item.bytes,
            overallDownloadedBytes: overallDone + done,
            overallTotalBytes: overallTotal,
            completedItems: i,
            totalItems: queue.length,
            speedBps: 45 * 1024 * 1024,
            error: null,
          })
        }
        const s = loadMockPersisted()
        delete s.partials[`${item.kind}:${item.id}`]
        const rec: InstalledRecord = { id: item.id, bytes: item.bytes, installedAt: String(Math.floor(Date.now() / 1000)) }
        if (item.kind === 'model') {
          s.installedModels[item.id] = rec
          if (!s.selectedModelId) s.selectedModelId = item.id
        } else {
          s.installedPacks[item.id] = rec
        }
        saveMockPersisted(s)
        overallDone += item.bytes
      }
      mockControl.downloading = false
      emitMock({
        state: 'completed',
        itemKind: '',
        itemId: '',
        itemLabel: 'Finished',
        fileName: '',
        downloadedBytes: overallTotal,
        totalBytes: overallTotal,
        overallDownloadedBytes: overallTotal,
        overallTotalBytes: overallTotal,
        completedItems: queue.length,
        totalItems: queue.length,
        speedBps: 0,
        error: null,
      })
    })()
    return
  }
  return invoke<void>('start_content_download', { targets })
}

export async function cancelContentDownload(deletePartials: boolean): Promise<void> {
  if (!desktop) {
    mockControl.deletePartials = deletePartials
    mockControl.cancelled = true
    if (deletePartials && !mockControl.downloading) {
      const s = loadMockPersisted()
      s.partials = {}
      saveMockPersisted(s)
    }
    return
  }
  return invoke<void>('cancel_content_download', { deletePartials })
}

export async function removeContentItem(kind: 'model' | 'pack', id: string): Promise<ContentState> {
  if (!desktop) {
    const s = loadMockPersisted()
    if (kind === 'model') {
      delete s.installedModels[id]
      if (s.selectedModelId === id) s.selectedModelId = null
    } else {
      delete s.installedPacks[id]
    }
    saveMockPersisted(s)
    return toMockStateView(bundledManifest)
  }
  return invoke<ContentState>('remove_content_item', { kind, id })
}

export async function listenDownloadProgress(
  handler: (event: DownloadProgressEvent) => void,
): Promise<() => void> {
  if (!desktop) {
    mockListeners.add(handler)
    return () => {
      mockListeners.delete(handler)
    }
  }
  return listen<DownloadProgressEvent>(PROGRESS_EVENT, event => handler(event.payload))
}
