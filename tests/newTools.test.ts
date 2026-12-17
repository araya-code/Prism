import assert from 'node:assert/strict'
import { test } from 'node:test'
import { advanceTimer, changeSetting, choosePhase, clockText, pauseTimer, restoreTimer, startTimer, timeLeft } from '../src/timerState'
import { encodeBmp, encodeIco } from '../src/imageFormats'
import { dueForReminder, parseTasks, type PlannerTask } from '../src/plannerStore'
import { signatureBox, signaturePosition } from '../src/signature'
import { writingGroups, writingPresets } from '../src/writingPresets'

const noon = new Date(2026, 11, 17, 12).getTime()
const MINUTE = 60_000

test('BMP output is bottom up, padded and blended onto white', async () => {
  // Top row: red, clear. Bottom row: green, blue.
  const data = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 0, 0, 255, 0, 255, 0, 0, 255, 255])
  const bytes = Buffer.from(await encodeBmp({ width: 2, height: 2, data }).arrayBuffer())
  assert.equal(bytes.toString('latin1', 0, 2), 'BM')
  assert.equal(bytes.readUInt32LE(2), 54 + 16)
  assert.equal(bytes.length, 54 + 16)
  assert.deepEqual([...bytes.subarray(54, 60)], [0, 255, 0, 255, 0, 0])
  assert.deepEqual([...bytes.subarray(62, 68)], [0, 0, 255, 255, 255, 255])
})

test('ICO directory points at every PNG', async () => {
  const bytes = Buffer.from(await encodeIco([{ size: 16, png: new Uint8Array([1, 2]) }, { size: 256, png: new Uint8Array([3, 4, 5]) }]).arrayBuffer())
  assert.deepEqual([bytes.readUInt16LE(0), bytes.readUInt16LE(2), bytes.readUInt16LE(4)], [0, 1, 2])
  assert.equal(bytes[6], 16)
  assert.equal(bytes[22], 0)
  const offset = bytes.readUInt32LE(22 + 12)
  assert.deepEqual([...bytes.subarray(offset, offset + bytes.readUInt32LE(22 + 8))], [3, 4, 5])
})

test('signature stays on the page and follows page rotation', () => {
  const box = signatureBox({ width: 600, height: 800 }, { x: 95, y: 99, width: 25 }, 0.4)
  assert.deepEqual(box, { width: 150, height: 60, left: 450, top: 740 })
  const tall = signatureBox({ width: 600, height: 100 }, { x: 0, y: 0, width: 50 }, 1)
  assert.deepEqual([tall.width, tall.height], [100, 100])

  // Anchor is the mark's lower left corner as the reader sees it.
  const crop = { x: 10, y: 20, width: 600, height: 800 }
  const mark = { left: 30, top: 40, width: 100, height: 50 }
  assert.deepEqual(signaturePosition(crop, 0, mark), { x: 40, y: 730 })
  assert.deepEqual(signaturePosition(crop, 90, mark), { x: 100, y: 50 })
  assert.deepEqual(signaturePosition(crop, 180, mark), { x: 580, y: 110 })
  assert.deepEqual(signaturePosition(crop, 270, mark), { x: 520, y: 790 })
})

test('focus timer runs, pauses and resumes without losing time', () => {
  let timer = startTimer(restoreTimer(null, noon), noon)
  assert.equal(timeLeft(timer, noon + MINUTE), 24 * MINUTE)
  timer = pauseTimer(timer, noon + MINUTE)
  assert.equal(timeLeft(timer, noon + 99 * MINUTE), 24 * MINUTE)
  timer = startTimer(timer, noon + 100 * MINUTE)
  assert.equal(timer.endsAt, noon + 124 * MINUTE)
  assert.equal(clockText(24 * MINUTE), '24:00')
  assert.equal(clockText(999), '00:01')
  assert.equal(clockText(180 * MINUTE), '180:00')
})

test('focus timer takes a long break after four sessions and counts the day', () => {
  let timer = restoreTimer(null, noon)
  const breaks: string[] = []
  let now = noon
  for (let session = 0; session < 4; session++) {
    timer = startTimer(timer, now)
    now = timer.endsAt!
    assert.equal(advanceTimer(timer, now - 1).finished, undefined)
    const ended = advanceTimer(timer, now)
    assert.equal(ended.finished, 'focus')
    breaks.push(ended.state.phase)
    timer = choosePhase(ended.state, 'focus')
  }
  assert.deepEqual(breaks, ['short', 'short', 'short', 'long'])
  assert.equal(timer.completedToday, 4)
  assert.equal(timer.streak, 0)
  assert.equal(advanceTimer(timer, noon + 24 * 60 * MINUTE).state.completedToday, 0)
})

test('focus timer settings are checked and damaged saved data is replaced', () => {
  const timer = restoreTimer({ settings: { focus: 'x', short: 7, long: 999 }, phase: 'nap', remaining: -5, endsAt: 'soon', streak: 9 }, noon)
  assert.deepEqual(timer.settings, { focus: 25, short: 7, long: 15 })
  assert.equal(timer.phase, 'focus')
  assert.equal(timer.remaining, 25 * MINUTE)
  assert.equal(timer.endsAt, null)
  assert.equal(restoreTimer({ endsAt: noon + 1e9 }, noon).endsAt, null)
  assert.equal(changeSetting(timer, 'focus', 50).remaining, 50 * MINUTE)
  assert.equal(changeSetting({ ...timer, remaining: 10 * MINUTE }, 'focus', 50).remaining, 10 * MINUTE)
  assert.equal(changeSetting({ ...timer, remaining: 10 * MINUTE }, 'focus', 5).remaining, 5 * MINUTE)
  for (const bad of [0, 1.5, NaN, 181]) assert.throws(() => changeSetting(timer, 'focus', bad), /1 to 180/)
})

test('planner reminders fire once for due, open tasks only', () => {
  const task = (id: string, extra: Partial<PlannerTask>): PlannerTask => ({ id, title: id, dueAt: '2026-12-17T11:59', done: false, ...extra })
  const tasks = [task('due', {}), task('done', { done: true }), task('told', { remindedAt: 'x' }), task('later', { dueAt: '2026-12-17T12:01' }), task('none', { dueAt: '' }), task('bad', { dueAt: 'soon' })]
  assert.deepEqual(dueForReminder(tasks, noon).map(({ id }) => id), ['due'])
  assert.deepEqual(parseTasks('{broken'), [])
  assert.deepEqual(parseTasks('[null, 4, {"title":" "}, {"id":"a","title":"Read"}]'), [{ id: 'a', title: 'Read', dueAt: '', done: false, remindedAt: undefined }])
})

test('writing presets have unique labels and known groups', () => {
  assert.equal(new Set(writingPresets.map(({ label }) => label)).size, writingPresets.length)
  assert.ok(writingPresets.every(({ group }) => writingGroups.includes(group)))
})
