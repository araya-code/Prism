import type { Tool } from './catalog'

export const STANDARD_FILE_LIMIT = 150 * 1024 * 1024
export const MEDIA_IPC_LIMIT = 1024 * 1024 * 1024

export const REENCODE_MERGE_NOTE =
  'These clips have different sizes or formats, so Prism re-encoded them to join them; this takes longer.'
export const STREAM_COPY_MERGE_NOTE =
  'Joined without re-encoding (original quality kept).'

export type MediaProbeInfo = {
  width: number
  height: number
  duration: number
  has_audio: boolean
  video_codec: string
  pix_fmt: string
  fps: number
  audio_codec: string
  sample_rate: number
  channels: string
  thumb?: string | null
}

export type MergeClipSummary = {
  width?: number
  height?: number
  probe?: MediaProbeInfo
}

export type MergePlanSummary = {
  mode: 'copy' | 'reencode' | 'auto'
  label: string
  detail: string
}

export function formatDataSize(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    const gb = (bytes / (1024 * 1024 * 1024)).toFixed(1)
    return `${gb.endsWith('.0') ? gb.slice(0, -2) : gb} GB`
  }
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

export function isMediaTool(tool: Pick<Tool, 'engine'>): boolean {
  return tool.engine === 'ffmpeg'
}

export function inputLimitForTool(tool: Pick<Tool, 'engine'>): number {
  return isMediaTool(tool) ? MEDIA_IPC_LIMIT : STANDARD_FILE_LIMIT
}

/** Checks input size limits for browser/dragged files. Native disk-path files have no size cap. */
export function validateInputSize(
  tool: Pick<Tool, 'id' | 'engine'>,
  totalBytes: number,
  allNativePaths: boolean,
): void {
  if (allNativePaths && isMediaTool(tool)) return
  const limit = inputLimitForTool(tool)
  if (totalBytes <= limit) return
  if (isMediaTool(tool)) {
    throw new Error(
      `Selected files total ${formatDataSize(totalBytes)}, which exceeds the ${formatDataSize(limit)} limit for dragged files. Remove or trim a clip, or use the file chooser to pick files directly from disk.`,
    )
  }
  throw new Error('Input files are limited to 150 MB per job.')
}

export type ToolFormState<TOutput = unknown> = {
  files: File[]
  error: string
  output: TOutput | undefined
  ranWith: File[] | undefined
}

/** Replaces selected files and clears any stale error or previous output. */
export function resetToolStateForFiles<TOutput>(files: File[]): ToolFormState<TOutput> {
  return {
    files,
    error: '',
    output: undefined,
    ranWith: undefined,
  }
}

const MP4_VIDEO_CODECS = new Set(['h264', 'hevc', 'h265', 'mpeg4', 'av1', 'vp9'])
const MP4_AUDIO_CODECS = new Set(['aac', 'mp3', 'ac3', 'eac3', 'alac', 'opus', 'flac'])

export function areProbesStreamCopyCompatible(probes: readonly MediaProbeInfo[]): boolean {
  if (probes.length < 2) return false
  const first = probes[0]
  if (
    first.width === 0 ||
    first.height === 0 ||
    !first.video_codec ||
    !first.pix_fmt ||
    first.fps <= 0 ||
    !MP4_VIDEO_CODECS.has(first.video_codec)
  ) {
    return false
  }
  if (first.has_audio && (!first.audio_codec || first.sample_rate === 0 || !first.channels || !MP4_AUDIO_CODECS.has(first.audio_codec))) {
    return false
  }
  return probes.slice(1).every(clip =>
    clip.width === first.width &&
    clip.height === first.height &&
    clip.video_codec === first.video_codec &&
    clip.pix_fmt === first.pix_fmt &&
    clip.fps > 0 &&
    Math.abs(clip.fps - first.fps) <= 0.01 &&
    clip.has_audio === first.has_audio &&
    (!first.has_audio || (
      clip.audio_codec === first.audio_codec &&
      clip.sample_rate === first.sample_rate &&
      clip.channels === first.channels
    )),
  )
}

export function summarizeMergeMode(clips: readonly MergeClipSummary[]): MergePlanSummary {
  if (clips.length < 2) {
    return {
      mode: 'auto',
      label: '',
      detail: 'Add at least one more video clip to merge.',
    }
  }
  const probes = clips.map(c => c.probe).filter((p): p is MediaProbeInfo => p !== undefined)
  if (probes.length === clips.length) {
    if (areProbesStreamCopyCompatible(probes)) {
      const first = probes[0]
      return {
        mode: 'copy',
        label: 'Fast lossless join (no re-encoding)',
        detail: `All clips match (${first.width}×${first.height}, ${first.video_codec.toUpperCase()}) — Prism will join them without re-encoding or quality loss.`,
      }
    }
    return {
      mode: 'reencode',
      label: 'Re-encode join',
      detail: 'These clips have different sizes or formats, so Prism will re-encode them to join them; this takes longer.',
    }
  }
  const dims = clips.filter(c => c.width && c.height)
  if (dims.length >= 2) {
    const first = dims[0]
    if (dims.some(c => c.width !== first.width || c.height !== first.height)) {
      return {
        mode: 'reencode',
        label: 'Re-encode join',
        detail: 'These clips have different sizes or formats, so Prism will re-encode them to join them; this takes longer.',
      }
    }
  }
  return {
    mode: 'auto',
    label: 'Fast join when formats match',
    detail: 'Prism will join without re-encoding if clip formats match, or re-encode if they differ.',
  }
}
