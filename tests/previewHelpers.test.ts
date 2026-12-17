import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nextZoom, zoomDirection } from '../src/zoom'
import { dragRect, formatBytes, formatTime, kindOf, reorderItems, resizedSize, sumDurations } from '../src/previews'

const key = (init: Partial<Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'key' | 'code'>>) =>
  ({ ctrlKey: false, metaKey: false, altKey: false, key: '', code: '', ...init })

// ---- zoom -------------------------------------------------------------------------------------------------

test('nextZoom steps up and down through the zoom levels', () => {
  assert.equal(nextZoom(1, 1), 1.1)
  assert.equal(nextZoom(1, -1), 0.9)
  assert.equal(nextZoom(1.25, 1), 1.5)
  assert.equal(nextZoom(2.5, -1), 2)
})

test('nextZoom clamps at the smallest and largest levels', () => {
  assert.equal(nextZoom(0.7, -1), 0.7)
  assert.equal(nextZoom(3, 1), 3)
  assert.equal(nextZoom(0.1, -1), 0.7)
  assert.equal(nextZoom(5, 1), 3)
})

test('nextZoom snaps a value between steps to the nearest step first', () => {
  // 1.2 is closer to 1.25 than to 1.1, so it snaps there before stepping.
  assert.equal(nextZoom(1.2, 1), 1.5)
  assert.equal(nextZoom(1.2, -1), 1.1)
  // Ties keep the earlier step (0.75 -> 0.7).
  assert.equal(nextZoom(0.75, 1), 0.8)
  assert.equal(nextZoom(0.75, -1), 0.7)
})

test('zoomDirection maps modifier plus/equal/numpad-add to zoom in', () => {
  assert.equal(zoomDirection(key({ ctrlKey: true, key: '+' })), 1)
  assert.equal(zoomDirection(key({ ctrlKey: true, key: '=' })), 1)
  assert.equal(zoomDirection(key({ ctrlKey: true, code: 'NumpadAdd' })), 1)
  assert.equal(zoomDirection(key({ ctrlKey: true, code: 'Equal' })), 1)
  assert.equal(zoomDirection(key({ metaKey: true, key: '+' })), 1)
})

test('zoomDirection maps minus/underscore/numpad-subtract to zoom out', () => {
  assert.equal(zoomDirection(key({ ctrlKey: true, key: '-' })), -1)
  assert.equal(zoomDirection(key({ ctrlKey: true, key: '_' })), -1)
  assert.equal(zoomDirection(key({ ctrlKey: true, code: 'NumpadSubtract' })), -1)
  assert.equal(zoomDirection(key({ ctrlKey: true, code: 'Minus' })), -1)
  assert.equal(zoomDirection(key({ metaKey: true, key: '-' })), -1)
})

test('zoomDirection needs Ctrl or Meta, ignores Alt, and ignores other keys', () => {
  assert.equal(zoomDirection(key({ key: '+' })), 0)
  assert.equal(zoomDirection(key({ code: 'NumpadAdd' })), 0)
  assert.equal(zoomDirection(key({ ctrlKey: true, altKey: true, key: '+' })), 0)
  assert.equal(zoomDirection(key({ ctrlKey: true, key: '0' })), 0)
  assert.equal(zoomDirection(key({ ctrlKey: true, key: 'a' })), 0)
  assert.equal(zoomDirection(key({})), 0)
})

// ---- previews ----------------------------------------------------------------------------------------------

test('formatTime clamps negatives and prints minutes with tenths', () => {
  assert.equal(formatTime(0), '0:00.0')
  assert.equal(formatTime(0.05), '0:00.1')
  assert.equal(formatTime(60), '1:00.0')
  assert.equal(formatTime(65.25), '1:05.3')
  assert.equal(formatTime(3599.9), '59:59.9')
  assert.equal(formatTime(-5), '0:00.0')
})

test('formatBytes uses B, KB, and MB with the right precision', () => {
  assert.equal(formatBytes(0), '0 B')
  assert.equal(formatBytes(512), '512 B')
  assert.equal(formatBytes(1024), '1 KB')
  assert.equal(formatBytes(1536), '2 KB')
  assert.equal(formatBytes(1024 * 1024 - 1), '1024 KB')
  assert.equal(formatBytes(1024 * 1024), '1.0 MB')
  assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB')
  assert.equal(formatBytes(10 * 1024 * 1024), '10 MB')
})

test('kindOf recognises names and MIME types, with the type taking priority', () => {
  assert.equal(kindOf('photo.PNG'), 'image')
  assert.equal(kindOf('a.JPEG'), 'image')
  assert.equal(kindOf('clip.webm'), 'video')
  assert.equal(kindOf('song.M4A'), 'audio')
  assert.equal(kindOf('paper.PDF'), 'pdf')
  assert.equal(kindOf('notes.txt'), 'other')
  assert.equal(kindOf('file'), 'other')
  assert.equal(kindOf('unknown', 'image/svg+xml'), 'image')
  assert.equal(kindOf('notes.txt', 'application/pdf'), 'pdf')
  assert.equal(kindOf('photo.png', 'text/plain'), 'image')
})

test('resizedSize scales by percentage or target width and never drops below one pixel', () => {
  assert.deepEqual(resizedSize({ width: 200, height: 150 }, { unit: 'Percentage', percent: '50' }), { width: 100, height: 75 })
  assert.deepEqual(resizedSize({ width: 200, height: 150 }, { unit: 'Percentage', percent: '150' }), { width: 300, height: 225 })
  assert.deepEqual(resizedSize({ width: 200, height: 150 }, { unit: 'Percentage', percent: '0.1' }), { width: 1, height: 1 })
  assert.deepEqual(resizedSize({ width: 200, height: 150 }, { width: '400' }), { width: 400, height: 300 })
  assert.deepEqual(resizedSize({ width: 200, height: 150 }, { width: '90' }), { width: 90, height: 68 })
})

test('resizedSize returns undefined for missing, zero or negative scales', () => {
  assert.equal(resizedSize({ width: 200, height: 150 }, {}), undefined)
  assert.equal(resizedSize({ width: 200, height: 150 }, { unit: 'Percentage', percent: '' }), undefined)
  assert.equal(resizedSize({ width: 200, height: 150 }, { unit: 'Percentage', percent: 'abc' }), undefined)
  assert.equal(resizedSize({ width: 200, height: 150 }, { unit: 'Percentage', percent: '0' }), undefined)
  assert.equal(resizedSize({ width: 200, height: 150 }, { unit: 'Percentage', percent: '-10' }), undefined)
  assert.equal(resizedSize({ width: 200, height: 150 }, { width: '0' }), undefined)
})

test('dragRect moves the box, rounding and clamping to the image bounds', () => {
  const start = { x: 10, y: 20, width: 100, height: 80 }
  const bounds = { width: 400, height: 300 }
  assert.deepEqual(dragRect(start, 'move', 50, -10, bounds), { x: 60, y: 10, width: 100, height: 80 })
  assert.deepEqual(dragRect(start, 'move', -100, -100, bounds), { x: 0, y: 0, width: 100, height: 80 })
  assert.deepEqual(dragRect(start, 'move', 1000, 1000, bounds), { x: 300, y: 220, width: 100, height: 80 })
  assert.deepEqual(dragRect(start, 'move', 0.4, 0.5, bounds), { x: 10, y: 21, width: 100, height: 80 })
})

test('dragRect resizes single edges, respecting the 8 px minimum', () => {
  const start = { x: 10, y: 20, width: 100, height: 80 }
  const bounds = { width: 400, height: 300 }
  assert.deepEqual(dragRect(start, 'e', 50, 999, bounds), { x: 10, y: 20, width: 150, height: 80 })
  assert.deepEqual(dragRect(start, 'e', -200, 0, bounds), { x: 10, y: 20, width: 8, height: 80 })
  assert.deepEqual(dragRect(start, 'w', 50, 0, bounds), { x: 60, y: 20, width: 50, height: 80 })
  assert.deepEqual(dragRect(start, 'w', -100, 0, bounds), { x: 0, y: 20, width: 110, height: 80 })
  assert.deepEqual(dragRect(start, 'n', 0, 50, bounds), { x: 10, y: 70, width: 100, height: 30 })
  assert.deepEqual(dragRect(start, 'n', 0, -100, bounds), { x: 10, y: 0, width: 100, height: 100 })
  assert.deepEqual(dragRect(start, 's', 0, 50, bounds), { x: 10, y: 20, width: 100, height: 130 })
  assert.deepEqual(dragRect(start, 's', 0, 1000, bounds), { x: 10, y: 20, width: 100, height: 280 })
})

test('dragRect resizes corners from the opposite corner', () => {
  const start = { x: 10, y: 20, width: 100, height: 80 }
  const bounds = { width: 400, height: 300 }
  assert.deepEqual(dragRect(start, 'se', 50, 10, bounds), { x: 10, y: 20, width: 150, height: 90 })
  assert.deepEqual(dragRect(start, 'nw', -10, -10, bounds), { x: 0, y: 10, width: 110, height: 90 })
  assert.deepEqual(dragRect(start, 'ne', 40, -10, bounds), { x: 10, y: 10, width: 140, height: 90 })
})

test('dragRect keeps the chosen ratio and stays inside the picture', () => {
  const start = { x: 10, y: 20, width: 100, height: 80 }
  const bounds = { width: 400, height: 300 }
  assert.deepEqual(dragRect(start, 'e', 50, 0, bounds, 1), { x: 10, y: 20, width: 150, height: 150 })
  assert.deepEqual(dragRect(start, 'se', 50, 10, bounds, 16 / 9), { x: 10, y: 20, width: 150, height: 84 })
  assert.deepEqual(dragRect(start, 'n', 0, -50, bounds, 1), { x: 10, y: 0, width: 100, height: 100 })
  // The 390 px wide drag would need a 390 px height; only 280 px remain below y = 20.
  assert.deepEqual(dragRect(start, 'se', 1000, 1000, bounds, 1), { x: 10, y: 20, width: 280, height: 280 })
})

// ---- merge video helpers -----------------------------------------------------------------------------------

test('reorderItems moves clips without mutating the original list', () => {
  const list = ['a.mp4', 'b.mp4', 'c.mp4']
  assert.deepEqual(reorderItems(list, 2, 0), ['c.mp4', 'a.mp4', 'b.mp4'])
  assert.deepEqual(reorderItems(list, 0, 2), ['b.mp4', 'c.mp4', 'a.mp4'])
  assert.deepEqual(reorderItems(list, 1, 1), list)
  assert.deepEqual(reorderItems(list, -1, 1), list)
  assert.deepEqual(list, ['a.mp4', 'b.mp4', 'c.mp4'])
})

test('sumDurations counts and totals only finite positive durations', () => {
  assert.deepEqual(sumDurations([1.5, undefined, 2.25, 0, NaN]), { total: 3.75, known: 2 })
  assert.deepEqual(sumDurations([undefined, 0]), { total: 0, known: 0 })
})
