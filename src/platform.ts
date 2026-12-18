import { convertFileSrc, invoke, isTauri } from '@tauri-apps/api/core'
import { open, save } from '@tauri-apps/plugin-dialog'
import { writeFile } from '@tauri-apps/plugin-fs'
import {
  MEDIA_IPC_LIMIT,
  STANDARD_FILE_LIMIT,
  formatDataSize,
  type MediaProbeInfo,
} from './toolHelpers'

export const desktop = isTauri()

type NativeMediaEntry = {
  path: string
  size: number
  token: string
  url: string
}

type RegisteredMedia = {
  token: string
  path: string
  name: string
  size: number
}

type DiskOutputResult = {
  name: string
  token: string
  size: number
  reencoded: boolean
}

const nativeMedia = new WeakMap<File, NativeMediaEntry>()

const MEDIA_MIME: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  ogv: 'video/ogg',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  aac: 'audio/aac',
  m4a: 'audio/mp4',
  flac: 'audio/flac',
}

function guessMediaMime(name: string): string {
  const ext = name.match(/\.([A-Za-z0-9]{1,8})$/)?.[1]?.toLowerCase()
  return (ext && MEDIA_MIME[ext]) || 'application/octet-stream'
}

export function mediaUrlForToken(token: string): string {
  return convertFileSrc(token, 'prismfile')
}

export function isNativeMediaFile(file: File): boolean {
  return nativeMedia.has(file)
}

export function fileDisplaySize(file: File): number {
  return nativeMedia.get(file)?.size ?? file.size
}

export function mediaPreviewUrl(file: File): string | undefined {
  return nativeMedia.get(file)?.url
}

function registerMarkerFile(item: RegisteredMedia): File {
  const file = new File([], item.name, { type: guessMediaMime(item.name) })
  nativeMedia.set(file, {
    path: item.path,
    size: item.size,
    token: item.token,
    url: mediaUrlForToken(item.token),
  })
  return file
}

const VIDEO_EXTENSIONS = ['mp4', 'm4v', 'mov', 'mkv', 'avi', 'webm', 'ogv', 'flv', 'ts']
const AUDIO_EXTENSIONS = ['mp3', 'wav', 'ogg', 'oga', 'aac', 'm4a', 'flac']

/** Opens the native file dialog for media tools and registers the chosen disk paths with Rust. */
export async function pickNativeMediaFiles(accept?: string, multiple?: boolean): Promise<File[]> {
  if (!desktop) return []
  const videoOnly = accept?.includes('video/') && !accept?.includes('audio/')
  const filters = videoOnly
    ? [{ name: 'Video files', extensions: VIDEO_EXTENSIONS }]
    : [{ name: 'Media files', extensions: [...VIDEO_EXTENSIONS, ...AUDIO_EXTENSIONS] }]
  const selected = await open({ multiple: !!multiple, filters })
  if (!selected) return []
  const paths = Array.isArray(selected) ? selected : [selected]
  if (!paths.length) return []
  const registered = await invoke<RegisteredMedia[]>('register_media_paths', { paths })
  return registered.map(registerMarkerFile)
}

export async function probeNativeMediaClip(file: File): Promise<MediaProbeInfo & { thumb?: string | null }> {
  const entry = nativeMedia.get(file)
  if (!entry) throw new Error('Clip has no disk path.')
  return invoke<MediaProbeInfo & { thumb?: string | null }>('probe_media_clip', { path: entry.path })
}

export function releaseOutputTokens(output?: { files?: { token?: string }[] }) {
  if (!desktop || !output?.files?.length) return
  const tokens = output.files.map(file => file.token).filter((token): token is string => Boolean(token))
  if (tokens.length) void invoke('release_media_tokens', { tokens }).catch(() => {})
}

/** Turns any thrown value (Error, Tauri string rejection, object) into a readable message. */
export function errorMessage(error: unknown, fallback = 'Something went wrong. Try again.') {
  if (error instanceof Error && error.message) return error.message
  if (typeof error === 'string' && error.trim()) return error
  return fallback
}

export type SaveSettings = {
  /** Folder chosen by the user, or null for the default Downloads\\Prism. */
  folder: string | null
  /** 'auto' saves straight into the folder, 'ask' shows the Save dialog every time. */
  mode: 'auto' | 'ask'
  /** The folder that is really used right now (after any fallback). */
  effectiveFolder: string
  defaultFolder: string
  /** Plain-words explanation when the chosen folder could not be used. */
  notice: string | null
}

export type SavedInfo = { path: string; folder: string; notice?: string | null; browser?: boolean }

export const getSaveSettings = () => invoke<SaveSettings>('get_save_settings')
export const setSaveSettings = (folder: string | null, mode: 'auto' | 'ask') => invoke<SaveSettings>('set_save_settings', { folder, mode })
export const showInFolder = (path: string) => invoke<void>('show_in_folder', { path })

/** Opens the native folder picker. Resolves to null when the user cancels. */
export async function chooseSaveFolder(startIn?: string): Promise<string | null> {
  const picked = await open({ directory: true, multiple: false, defaultPath: startIn || undefined, title: 'Choose where Prism saves files' })
  return typeof picked === 'string' ? picked : null
}

function joinPath(folder: string, name: string) {
  return folder.replace(/[\\/]+$/, '') + '\\' + name.replace(/[\\/:*?"<>|]+/g, '-')
}

/**
 * Saves a file and says where it went. Resolves to null when the user cancels the Save dialog.
 * Desktop: never uses a relative location. "Save automatically" writes into the Save folder
 * (Settings); "Ask every time" opens the Save dialog starting inside that folder.
 */
export async function saveFile(name: string, blob: Blob, token?: string): Promise<SavedInfo | null> {
  if (desktop) {
    const settings = await getSaveSettings()
    if (settings.mode === 'ask') {
      const extension = name.match(/\.([A-Za-z0-9]{1,8})$/)?.[1]
      const path = await save({
        defaultPath: joinPath(settings.effectiveFolder, name),
        filters: extension ? [{ name: extension.toUpperCase(), extensions: [extension] }] : undefined,
      })
      if (!path) return null
      if (token) await invoke<void>('copy_allowed_file', { token, destination: path })
      else await writeFile(path, new Uint8Array(await blob.arrayBuffer())) // the dialog grants scope to exactly this path
      return { path, folder: path.replace(/[\\/][^\\/]*$/, ''), notice: settings.notice }
    }
    if (token) return invoke<SavedInfo>('save_output_token', { name, token })
    return invoke<SavedInfo>('save_output_bytes', new Uint8Array(await blob.arrayBuffer()), { headers: { 'x-prism-name': encodeURIComponent(name) } })
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return { path: name, folder: '', browser: true }
}

export type EngineStatus = { qpdf: boolean; ffmpeg: boolean; tesseract: boolean; kiwix: boolean; ollama: boolean }

export async function checkEngines(): Promise<EngineStatus> {
  if (!desktop) return { qpdf: false, ffmpeg: false, tesseract: false, kiwix: false, ollama: false }
  return invoke('engine_status')
}

const FFMPEG_TOOL_IDS = new Set([
  'compress-video',
  'mute-video',
  'extract-audio',
  'convert-media',
  'trim-media',
  'resize-video',
  'video-gif',
  'speed-media',
  'merge-video',
])

export type NativeOutputResult = {
  name?: string
  blob: Blob
  size?: number
  url?: string
  token?: string
  reencoded?: boolean
}

export async function nativeProcessFile(
  tool: string,
  file: File,
  params: Record<string, string>,
): Promise<NativeOutputResult> {
  if (!desktop) throw new Error('This tool needs the Prism desktop app.')
  const native = nativeMedia.get(file)
  if (native && FFMPEG_TOOL_IDS.has(tool)) {
    const result = await invoke<DiskOutputResult>('process_media_path', { tool, path: native.path, params })
    return {
      name: result.name,
      blob: new Blob([], { type: guessMediaMime(result.name) }),
      size: result.size,
      url: mediaUrlForToken(result.token),
      token: result.token,
    }
  }
  const isMedia = FFMPEG_TOOL_IDS.has(tool)
  const limit = isMedia ? MEDIA_IPC_LIMIT : STANDARD_FILE_LIMIT
  if (file.size > limit) {
    throw new Error(
      isMedia
        ? `Selected file is ${formatDataSize(file.size)}, which exceeds the ${formatDataSize(limit)} limit for dragged files. Use the file chooser to pick files directly from disk.`
        : 'Desktop engine inputs are limited to 150 MB.',
    )
  }
  const bytes = await invoke<ArrayBuffer>('process_file', new Uint8Array(await file.arrayBuffer()), {
    headers: { 'X-Prism-Tool': tool, 'X-Prism-Params': encodeURIComponent(JSON.stringify(params)) },
  })
  return { blob: new Blob([new Uint8Array(bytes)]) }
}

export async function nativeProcess(tool: string, file: File, params: Record<string, string>) {
  const result = await nativeProcessFile(tool, file, params)
  return result.blob
}

async function stageBrowserMediaFile(file: File): Promise<RegisteredMedia> {
  return invoke<RegisteredMedia>('stage_media_file', new Uint8Array(await file.arrayBuffer()), {
    headers: { 'X-Prism-Name': encodeURIComponent(file.name.slice(0, 120)) },
  })
}

export async function nativeMergeVideos(
  files: File[],
  params: Record<string, string>,
): Promise<NativeOutputResult> {
  if (!desktop) throw new Error('This tool needs the Prism desktop app.')
  if (files.length < 2) throw new Error('Choose at least two videos to merge.')

  const nativeEntries = files.map(file => nativeMedia.get(file))
  if (nativeEntries.every((entry): entry is NativeMediaEntry => entry !== undefined)) {
    const result = await invoke<DiskOutputResult>('merge_video_paths', {
      paths: nativeEntries.map(entry => entry.path),
    })
    return {
      name: result.name,
      blob: new Blob([], { type: 'video/mp4' }),
      size: result.size,
      url: mediaUrlForToken(result.token),
      token: result.token,
      reencoded: result.reencoded,
    }
  }

  // If the user mixed dialog-picked files and dragged files, stage only the dragged ones.
  if (nativeEntries.some(entry => entry !== undefined)) {
    const nonNativeTotal = files.reduce((sum, file, idx) => sum + (nativeEntries[idx] ? 0 : file.size), 0)
    if (nonNativeTotal > MEDIA_IPC_LIMIT) {
      throw new Error(
        `Dragged clips total ${formatDataSize(nonNativeTotal)}, which exceeds the ${formatDataSize(MEDIA_IPC_LIMIT)} limit. Remove or trim a clip, or pick them with the file chooser.`,
      )
    }
    const stagedTokens: string[] = []
    try {
      const paths: string[] = []
      for (let i = 0; i < files.length; i++) {
        const entry = nativeEntries[i]
        if (entry) {
          paths.push(entry.path)
        } else {
          const staged = await stageBrowserMediaFile(files[i])
          stagedTokens.push(staged.token)
          paths.push(staged.path)
        }
      }
      const result = await invoke<DiskOutputResult>('merge_video_paths', { paths })
      return {
        name: result.name,
        blob: new Blob([], { type: 'video/mp4' }),
        size: result.size,
        url: mediaUrlForToken(result.token),
        token: result.token,
        reencoded: result.reencoded,
      }
    } finally {
      if (stagedTokens.length) void invoke('release_media_tokens', { tokens: stagedTokens }).catch(() => {})
    }
  }

  const total = files.reduce((sum, file) => sum + file.size, 0)
  if (total > MEDIA_IPC_LIMIT) {
    throw new Error(
      `Selected files total ${formatDataSize(total)}, which exceeds the ${formatDataSize(MEDIA_IPC_LIMIT)} limit for dragged files. Remove or trim a clip, or use the file chooser to pick files directly from disk.`,
    )
  }
  const sizes = files.map(file => file.size)
  const names = files.map(file => file.name.slice(0, 80))
  const combined = new Uint8Array(total)
  let offset = 0
  for (const file of files) {
    const chunk = new Uint8Array(await file.arrayBuffer())
    combined.set(chunk, offset)
    offset += chunk.byteLength
  }
  const bytes = await invoke<ArrayBuffer>('merge_videos', combined, {
    headers: {
      'X-Prism-Sizes': JSON.stringify(sizes),
      'X-Prism-Names': encodeURIComponent(JSON.stringify(names)),
      'X-Prism-Params': encodeURIComponent(JSON.stringify(params)),
    },
  })
  const view = new Uint8Array(bytes)
  const reencoded = view[0] === 1
  return {
    blob: new Blob([view.subarray(1)], { type: 'video/mp4' }),
    reencoded,
  }
}

export const showNotification = (title: string, body: string) => invoke<void>('show_notification', { title, body })

export type Message = { role: 'system' | 'user' | 'assistant'; content: string }
export function localChat(model: string, messages: Message[]) {
  if (!desktop) throw new Error('Open the Prism desktop app to use local AI.')
  return invoke<string>('local_chat', { model, messages })
}

export type ModelTier = { id: 'prism-quality' | 'prism-balanced' | 'prism-lite'; label: string; installed: boolean }

/** Built-in AI tiers and whether each model file is present. */
export async function listModels() {
  if (!desktop) {
    const { getMockInstalledModels } = await import('./contentClient')
    return getMockInstalledModels()
  }
  return invoke<ModelTier[]>('list_models')
}

export type KiwixHit = { title: string; text: string; library?: string }
export type Library = { path: string; title: string; subject: string; size_mb: number }

/** ZIM course libraries found in the engine pack's zim folder. */
export async function listLibraries() {
  if (!desktop) {
    const { getMockInstalledLibraries } = await import('./contentClient')
    return getMockInstalledLibraries()
  }
  return invoke<Library[]>('list_libraries')
}

/** Searches several libraries at once; results are interleaved across libraries. */
export async function searchLibraries(archives: string[], query: string) {
  return invoke<KiwixHit[]>('search_libraries', { archives, query })
}
export async function lookupKiwix(archive: string, query: string) {
  return invoke<KiwixHit[]>('search_archive', { archive, query })
}
