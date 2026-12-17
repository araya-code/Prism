import assert from 'node:assert/strict'
import test from 'node:test'
import { defaults, tools } from '../src/catalog'
import { executePlan } from '../src/jobs'
import {
  MEDIA_IPC_LIMIT,
  STANDARD_FILE_LIMIT,
  areProbesStreamCopyCompatible,
  formatDataSize,
  resetToolStateForFiles,
  summarizeMergeMode,
  validateInputSize,
  type MediaProbeInfo,
} from '../src/toolHelpers'

function fakeSizedFile(name: string, size: number, type = 'video/mp4') {
  const file = new File(['x'], name, { type })
  Object.defineProperty(file, 'size', { value: size })
  return file
}

function makeProbe(overrides: Partial<MediaProbeInfo> = {}): MediaProbeInfo {
  return {
    width: 1920,
    height: 1080,
    duration: 12.5,
    has_audio: true,
    video_codec: 'h264',
    pix_fmt: 'yuv420p',
    fps: 30,
    audio_codec: 'aac',
    sample_rate: 48000,
    channels: 'stereo',
    ...overrides,
  }
}

test('resetToolStateForFiles clears error, output and ranWith on add, remove, reorder and clear', () => {
  const a = new File(['a'], 'a.mp4')
  const b = new File(['b'], 'b.mp4')
  for (const next of [[a], [a, b], [b, a], []]) {
    const state = resetToolStateForFiles(next)
    assert.deepEqual(state.files, next)
    assert.equal(state.error, '')
    assert.equal(state.output, undefined)
    assert.equal(state.ranWith, undefined)
  }
})

test('validateInputSize skips cap for native disk-path media files and uses 1 GB for dragged media', () => {
  const mergeTool = tools.find(t => t.id === 'merge-video')!
  const trimTool = tools.find(t => t.id === 'trim-media')!
  const convertTool = tools.find(t => t.id === 'convert-media')!
  const pdfTool = tools.find(t => t.id === 'merge-pdf')!

  assert.doesNotThrow(() => validateInputSize(mergeTool, 10 * 1024 * 1024 * 1024, true))
  assert.doesNotThrow(() => validateInputSize(trimTool, 10 * 1024 * 1024 * 1024, true))
  assert.doesNotThrow(() => validateInputSize(convertTool, MEDIA_IPC_LIMIT, false))

  assert.throws(
    () => validateInputSize(mergeTool, Math.round(1.25 * 1024 * 1024 * 1024), false),
    /1\.3 GB.*1 GB.*Remove or trim a clip/,
  )
  assert.throws(
    () => validateInputSize(trimTool, MEDIA_IPC_LIMIT + 1024, false),
    /1 GB.*1 GB.*Remove or trim a clip/,
  )

  assert.doesNotThrow(() => validateInputSize(pdfTool, STANDARD_FILE_LIMIT, false))
  assert.throws(
    () => validateInputSize(pdfTool, STANDARD_FILE_LIMIT + 1, false),
    /Input files are limited to 150 MB per job\.$/,
  )
})

test('executePlan surfaces specific 1 GB message for oversized dragged media and keeps 150 MB for PDF', async () => {
  const status = { qpdf: true, ffmpeg: true, tesseract: true, kiwix: true, ollama: true }
  const bigA = fakeSizedFile('a.mp4', 700 * 1024 * 1024)
  const bigB = fakeSizedFile('b.mp4', 600 * 1024 * 1024)
  const mergeTool = tools.find(t => t.id === 'merge-video')!
  await assert.rejects(
    executePlan({ steps: [{ tool: mergeTool, params: defaults(mergeTool) }] }, [bigA, bigB], status),
    /Step 1, Merge Videos\. Selected files total 1\.3 GB, which exceeds the 1 GB limit.*Remove or trim a clip/,
  )

  const hugePdf = fakeSizedFile('huge.pdf', 160 * 1024 * 1024, 'application/pdf')
  const pdfTool = tools.find(t => t.id === 'merge-pdf')!
  await assert.rejects(
    executePlan({ steps: [{ tool: pdfTool, params: defaults(pdfTool) }] }, [hugePdf, hugePdf], status),
    /Step 1, Merge PDF\. Input files are limited to 150 MB per job\./,
  )
})

test('formatDataSize formats bytes, KB, MB and GB readably', () => {
  assert.equal(formatDataSize(500), '500 B')
  assert.equal(formatDataSize(2048), '2 KB')
  assert.equal(formatDataSize(150 * 1024 * 1024), '150 MB')
  assert.equal(formatDataSize(1.5 * 1024 * 1024 * 1024), '1.5 GB')
})

test('areProbesStreamCopyCompatible checks all video and audio stream properties', () => {
  const a = makeProbe()
  assert.equal(areProbesStreamCopyCompatible([a, makeProbe({ fps: 30.004 })]), true)
  assert.equal(areProbesStreamCopyCompatible([a, makeProbe({ width: 1280, height: 720 })]), false)
  assert.equal(areProbesStreamCopyCompatible([a, makeProbe({ video_codec: 'hevc' })]), false)
  assert.equal(areProbesStreamCopyCompatible([a, makeProbe({ pix_fmt: 'yuv422p' })]), false)
  assert.equal(areProbesStreamCopyCompatible([a, makeProbe({ fps: 60 })]), false)
  assert.equal(areProbesStreamCopyCompatible([a, makeProbe({ audio_codec: 'mp3' })]), false)
  assert.equal(areProbesStreamCopyCompatible([a, makeProbe({ sample_rate: 44100 })]), false)
  assert.equal(areProbesStreamCopyCompatible([a, makeProbe({ channels: 'mono' })]), false)
  assert.equal(areProbesStreamCopyCompatible([a, makeProbe({ has_audio: false })]), false)
})

test('summarizeMergeMode describes stream-copy vs re-encode mode clearly', () => {
  const copy = summarizeMergeMode([{ probe: makeProbe() }, { probe: makeProbe() }])
  assert.equal(copy.mode, 'copy')
  assert.match(copy.label, /no re-encoding/i)

  const reencode = summarizeMergeMode([
    { probe: makeProbe() },
    { probe: makeProbe({ width: 1280, height: 720 }) },
  ])
  assert.equal(reencode.mode, 'reencode')
  assert.match(reencode.detail, /different sizes or formats.*re-encode/i)

  const dimMismatch = summarizeMergeMode([{ width: 320, height: 240 }, { width: 480, height: 360 }])
  assert.equal(dimMismatch.mode, 'reencode')
})
