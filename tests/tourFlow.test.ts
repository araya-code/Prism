import assert from 'node:assert/strict'
import test from 'node:test'
import { bundledManifest, packTotalBytes } from '../src/contentManifest'
import type { ContentState, DownloadProgressEvent } from '../src/contentClient'
import {
  buildTourPlan,
  fieldItems,
  firstRunAction,
  fitsOnDisk,
  hintSeen,
  initialTourChoices,
  interestGroups,
  itemStatus,
  loadTourRecord,
  markHintSeen,
  packBlurb,
  preselectForField,
  recommendedModelForPc,
  saveTourRecord,
  switchField,
  tierTooHeavy,
  TOUR_KEY,
} from '../src/tourFlow'

const GB = 1_000_000_000
const m = bundledManifest

function memoryStore() {
  const data = new Map<string, string>()
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data }
}

function state(over: Partial<ContentState> = {}): ContentState {
  return {
    engineDir: '',
    selectedModelId: null,
    selectedFieldIds: [],
    wizardCompleted: false,
    needsSetup: true,
    installedModels: [],
    installedPacks: [],
    partials: [],
    totalDiskBytes: 0,
    freeDiskBytes: 500 * GB,
    totalRamBytes: 16 * 1024 ** 3,
    manifestVersion: m.version,
    downloading: false,
    ...over,
  }
}

test('recommendation by RAM: small under 4 GB, balanced 4-8 GB, high from 8 GB; unknown RAM -> balanced', () => {
  assert.equal(recommendedModelForPc(m, 3 * GB), 'prism-lite')
  assert.equal(recommendedModelForPc(m, 6 * GB), 'prism-balanced')
  assert.equal(recommendedModelForPc(m, 8 * 1024 ** 3), 'prism-quality')
  assert.equal(recommendedModelForPc(m, 0), 'prism-balanced')
})

test('a tier that needs more RAM than the PC has is flagged (warn, not block); unknown RAM never is', () => {
  assert.equal(tierTooHeavy('high', 6 * GB), true)
  assert.equal(tierTooHeavy('balanced', 6 * GB), false)
  assert.equal(tierTooHeavy('balanced', 3 * GB), true)
  assert.equal(tierTooHeavy('small', 3 * GB), false)
  assert.equal(tierTooHeavy('high', 0), false)
  // The recommended tier is never flagged as too heavy.
  for (const ram of [1.5 * GB, 3 * GB, 5 * GB, 8 * GB, 32 * GB]) {
    const rec = m.models.find(x => x.id === recommendedModelForPc(m, ram))!
    if (ram >= 2 * GB) assert.equal(tierTooHeavy(rec.tier, ram), false, `ram ${ram}`)
  }
})

test('field -> preselection: libraries + suggested topics, no duplicates, topics listed once', () => {
  const cs = fieldItems(m, 'cs')
  const csField = m.fields.find(f => f.id === 'cs')!
  const ids = preselectForField(m, 'cs')
  assert.equal(new Set(ids).size, ids.length)
  for (const id of [...csField.packIds, ...(csField.topicIds ?? [])]) assert.ok(ids.includes(id), id)
  assert.ok(cs.topics.some(t => t.id === 'wikipedia-en-computer'))
  assert.ok(!cs.libraries.some(t => t.id === 'wikipedia-en-computer'), 'a topic that is also a field pack is shown as a topic')
  assert.ok(cs.libraries.every(p => !p.group))
  assert.deepEqual(preselectForField(m, null), [])
  assert.deepEqual(preselectForField(m, 'not-a-field'), [])
})

test('switching field keeps extra picks and swaps only the old field items', () => {
  const start = [...preselectForField(m, 'cs'), 'wikipedia-en-knots']
  const next = switchField(m, start, 'cs', 'biotech')
  assert.ok(next.includes('wikipedia-en-knots'), 'hobby picked by hand stays')
  assert.ok(!next.includes('devdocs-cpp'), 'old field library removed')
  for (const id of preselectForField(m, 'biotech')) assert.ok(next.includes(id))
  assert.equal(new Set(next).size, next.length)
})

test('interest groups: hobbies, general knowledge and other school subjects not offered by the field', () => {
  const g = interestGroups(m, 'cs')
  assert.ok(g.interests.length > 5 && g.interests.every(t => t.category === 'interests'))
  assert.ok(g.general.some(t => t.id === 'wikispecies-en'))
  assert.ok(!g.moreStudy.some(t => t.id === 'wikipedia-en-computer'), 'field topics are not repeated')
  assert.ok(g.moreStudy.some(t => t.id === 'wikipedia-en-history'))
})

test('every pack has a short plain description', () => {
  for (const p of m.packs) assert.ok(packBlurb(p).length > 5, p.id)
})

test('tour plan: totals, installed items skipped, partial bytes subtracted, disk check', () => {
  const knots = m.packs.find(p => p.id === 'wikipedia-en-knots')!
  const lite = m.models.find(x => x.id === 'prism-lite')!
  const plan = buildTourPlan(m, state(), 'prism-lite', ['wikipedia-en-knots', 'devdocs-c', 'devdocs-c'])
  assert.deepEqual(plan.targets, [{ kind: 'model', id: 'prism-lite' }, { kind: 'pack', id: 'wikipedia-en-knots' }, { kind: 'pack', id: 'devdocs-c' }])
  assert.equal(plan.downloadBytes, lite.bytes + packTotalBytes(knots) + packTotalBytes(m.packs.find(p => p.id === 'devdocs-c')!))
  assert.equal(plan.fits, true)

  const s = state({
    installedModels: [{ id: 'prism-lite', bytes: lite.bytes, installedAt: '1' }],
    partials: [{ kind: 'pack', id: 'wikipedia-en-knots', downloadedBytes: 1000, totalBytes: packTotalBytes(knots) }],
  })
  const p2 = buildTourPlan(m, s, 'prism-lite', ['wikipedia-en-knots'])
  assert.equal(p2.modelInstalled, true)
  assert.deepEqual(p2.targets, [{ kind: 'pack', id: 'wikipedia-en-knots' }])
  assert.equal(p2.downloadBytes, packTotalBytes(knots) - 1000)

  const none = buildTourPlan(m, state(), '', [])
  assert.equal(none.model, null)
  assert.deepEqual(none.targets, [])
  assert.equal(none.downloadBytes, 0)

  const tight = buildTourPlan(m, state({ freeDiskBytes: lite.bytes }), 'prism-lite', [])
  assert.equal(tight.fits, false, 'needs a safety margin on top of the download')
  assert.equal(fitsOnDisk(0, 0), true)
})

test('skip and finish are remembered; a damaged record counts as none', () => {
  const store = memoryStore()
  assert.equal(loadTourRecord(store), null)
  saveTourRecord('skipped', store, 42)
  assert.deepEqual(loadTourRecord(store), { status: 'skipped', at: 42 })
  saveTourRecord('done', store, 43)
  assert.deepEqual(loadTourRecord(store), { status: 'done', at: 43 })
  store.setItem(TOUR_KEY, '{broken')
  assert.equal(loadTourRecord(store), null)
  store.setItem(TOUR_KEY, JSON.stringify({ status: 'later' }))
  assert.equal(loadTourRecord(store), null)
  assert.equal(loadTourRecord(null), null)
})

test('first run: fresh profile gets the tour; after skip/finish never again', () => {
  assert.equal(firstRunAction({ needsSetup: true }, null, false), 'tour')
  assert.equal(firstRunAction({ needsSetup: true }, { status: 'skipped', at: 1 }, false), 'none')
  assert.equal(firstRunAction({ needsSetup: false }, { status: 'done', at: 1 }, false), 'none')
})

test('old-profile migration: finished the old setup -> not forced, one-time hint only', () => {
  const store = memoryStore()
  // Old profile: wizardCompleted (needsSetup false) but no tour record yet.
  assert.equal(firstRunAction({ needsSetup: false }, loadTourRecord(store), hintSeen(store)), 'hint')
  markHintSeen(store)
  assert.equal(firstRunAction({ needsSetup: false }, loadTourRecord(store), hintSeen(store)), 'none')
})

test('initial choices: fresh PC gets the recommended model and nothing ticked; replay keeps saved picks', () => {
  const fresh = initialTourChoices(m, state({ totalRamBytes: 6 * GB }))
  assert.equal(fresh.modelId, 'prism-balanced')
  assert.equal(fresh.fieldId, null)
  assert.deepEqual(fresh.packIds, [])

  const replay = initialTourChoices(m, state({
    wizardCompleted: true,
    needsSetup: false,
    selectedModelId: 'prism-lite',
    selectedFieldIds: ['cs'],
    installedPacks: [{ id: 'devdocs-c', bytes: 1, installedAt: '1' }, { id: 'gone-pack', bytes: 1, installedAt: '1' }],
  }))
  assert.equal(replay.modelId, 'prism-lite')
  assert.equal(replay.fieldId, 'cs')
  assert.deepEqual(replay.packIds, ['devdocs-c'])
})

test('hub item status: installed, downloading %, queued, paused %, available', () => {
  const s = state({
    installedPacks: [{ id: 'devdocs-c', bytes: 1, installedAt: '1' }],
    partials: [{ kind: 'pack', id: 'wikipedia-en-knots', downloadedBytes: 25, totalBytes: 100 }],
  })
  const progress: DownloadProgressEvent = {
    state: 'downloading', itemKind: 'model', itemId: 'prism-lite', itemLabel: 'Small', fileName: 'x', downloadedBytes: 50, totalBytes: 200,
    overallDownloadedBytes: 50, overallTotalBytes: 400, completedItems: 0, totalItems: 2, speedBps: 1, error: null,
  }
  const queued = new Set(['model:prism-lite', 'pack:devdocs-cpp'])
  assert.deepEqual(itemStatus('pack', 'devdocs-c', s, progress, true, queued), { kind: 'installed' })
  assert.deepEqual(itemStatus('model', 'prism-lite', s, progress, true, queued), { kind: 'downloading', pct: 25 })
  assert.deepEqual(itemStatus('pack', 'devdocs-cpp', s, progress, true, queued), { kind: 'queued' })
  assert.deepEqual(itemStatus('pack', 'devdocs-cpp', s, progress, false, queued), { kind: 'available' })
  assert.deepEqual(itemStatus('pack', 'wikipedia-en-knots', s, progress, false), { kind: 'partial', pct: 25 })
  assert.deepEqual(itemStatus('model', 'prism-lite', s, progress, false), { kind: 'available' })
})
