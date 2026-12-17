import assert from 'node:assert/strict'
import test from 'node:test'
import { bundledManifest, packTotalBytes } from '../src/contentManifest'

// ---------------------------------------------------------------------------
// In-memory localStorage polyfill, installed BEFORE importing contentClient.
// contentClient reads/writes prism.mockContentState.v1 via localStorage on
// the non-desktop (browser/dev mock) path.
// ---------------------------------------------------------------------------

class MemoryStorage {
  private store = new Map<string, string>()

  get length(): number {
    return this.store.size
  }

  clear(): void {
    this.store.clear()
  }

  getItem(key: string): string | null {
    return this.store.has(key) ? (this.store.get(key) as string) : null
  }

  key(index: number): string | null {
    return [...this.store.keys()][index] ?? null
  }

  removeItem(key: string): void {
    this.store.delete(key)
  }

  setItem(key: string, value: string): void {
    this.store.set(key, String(value))
  }
}

const storage = new MemoryStorage()
Object.defineProperty(globalThis, 'localStorage', {
  value: storage,
  configurable: true,
  writable: true,
})

// Dynamically import contentClient only after the polyfill is in place.
type ContentClient = typeof import('../src/contentClient')
let clientPromise: Promise<ContentClient> | undefined
function loadClient(): Promise<ContentClient> {
  clientPromise ??= import('../src/contentClient')
  return clientPromise
}

function resetStorage(): void {
  storage.clear()
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitFor(predicate: () => boolean, description: string, timeoutMs = 5000): Promise<void> {
  const start = Date.now()
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Timed out waiting for: ${description}`)
    }
    await sleep(10)
  }
}

const liteModel = bundledManifest.models.find((m) => m.id === 'prism-lite')
const freecodecampPack = bundledManifest.packs.find((p) => p.id === 'freecodecamp')
assert.ok(liteModel, 'bundledManifest must contain prism-lite')
assert.ok(freecodecampPack, 'bundledManifest must contain freecodecamp pack')
assert.equal(freecodecampPack.kind, 'zim')

// These tests run sequentially (node:test default) and share mock state,
// mirroring the real first-run setup flow: initial -> prefs -> download ->
// pause/cancel -> remove.
test('1. initial manifest is bundledManifest and state needs setup with nothing installed', async () => {
  resetStorage()
  const client = await loadClient()

  const manifest = await client.getContentManifest()
  assert.equal(manifest, bundledManifest)
  assert.deepEqual(manifest, bundledManifest)

  const state = await client.getContentState()
  assert.equal(state.needsSetup, true)
  assert.equal(state.wizardCompleted, false)
  assert.equal(state.selectedModelId, null)
  assert.deepEqual(state.selectedFieldIds, [])
  assert.deepEqual(state.installedModels, [])
  assert.deepEqual(state.installedPacks, [])
  assert.deepEqual(state.partials, [])
  assert.equal(state.totalDiskBytes, 0)
  assert.equal(state.downloading, false)
})

test('2. setContentPreferences persists wizard/model/fields and flips needsSetup to false', async () => {
  const client = await loadClient()

  const returned = await client.setContentPreferences({
    wizardCompleted: true,
    selectedModelId: 'prism-lite',
    selectedFieldIds: ['cs'],
  })
  assert.equal(returned.wizardCompleted, true)
  assert.equal(returned.selectedModelId, 'prism-lite')
  assert.deepEqual(returned.selectedFieldIds, ['cs'])
  assert.equal(returned.needsSetup, false)

  // Persisted: a fresh read from (mock) storage shows the same values.
  const state = await client.getContentState()
  assert.equal(state.wizardCompleted, true)
  assert.equal(state.selectedModelId, 'prism-lite')
  assert.deepEqual(state.selectedFieldIds, ['cs'])
  assert.equal(state.needsSetup, false)
})

test('3. startContentDownload emits progress to completed and installs model + pack', async () => {
  const client = await loadClient()
  const events: Array<{ state: string; itemId: string; completedItems: number; totalItems: number }> = []
  const unlisten = await client.listenDownloadProgress((event) => {
    events.push(event)
  })

  try {
    await client.startContentDownload([
      { kind: 'model', id: 'prism-lite' },
      { kind: 'pack', id: 'freecodecamp' },
    ])
    await waitFor(() => events.some((e) => e.state === 'completed'), 'completed progress event')
  } finally {
    unlisten()
  }

  assert.ok(events.length > 0, 'expected progress events')
  assert.ok(events.some((e) => e.state === 'downloading' || e.state === 'verifying'), 'expected intermediate progress')
  assert.equal(events[events.length - 1].state, 'completed')
  assert.equal(events[events.length - 1].completedItems, 2)
  assert.equal(events[events.length - 1].totalItems, 2)

  const state = await client.getContentState()
  assert.deepEqual(state.installedModels.map((m) => m.id), ['prism-lite'])
  assert.deepEqual(state.installedPacks.map((p) => p.id), ['freecodecamp'])
  const expectedBytes = liteModel.bytes + packTotalBytes(freecodecampPack)
  assert.equal(state.totalDiskBytes, expectedBytes)
  assert.ok(state.totalDiskBytes > 0)
  assert.equal(state.downloading, false)
  assert.deepEqual(state.partials, [])

  const mockModels = client.getMockInstalledModels()
  assert.equal(mockModels.find((m) => m.id === 'prism-lite')?.installed, true)
  assert.equal(mockModels.find((m) => m.id === 'prism-balanced')?.installed, false)

  const mockLibraries = client.getMockInstalledLibraries()
  assert.equal(mockLibraries.length, 1)
  assert.equal(mockLibraries[0].title, freecodecampPack.label)
  assert.ok(mockLibraries[0].path.startsWith('mock://'))
})

test('4. cancelContentDownload(false) pauses and records partials; cancelContentDownload(true) clears them', async () => {
  const client = await loadClient()
  const events: Array<{ state: string; itemId: string }> = []
  const unlisten = await client.listenDownloadProgress((event) => {
    events.push(event)
  })

  try {
    // Pause (keep partials)
    await client.startContentDownload([{ kind: 'model', id: 'prism-balanced' }])
    await client.cancelContentDownload(false)
    await waitFor(() => events.some((e) => e.state === 'paused'), 'paused progress event')

    let state = await client.getContentState()
    assert.equal(state.downloading, false)
    assert.ok(state.partials.length > 0, 'expected a recorded partial after pause')
    assert.ok(state.partials.some((p) => p.kind === 'model' && p.id === 'prism-balanced'))
    const partial = state.partials.find((p) => p.id === 'prism-balanced')!
    assert.ok(partial.downloadedBytes > 0)
    assert.ok(partial.downloadedBytes < partial.totalBytes)
    // Paused item must not be installed.
    assert.ok(!state.installedModels.some((m) => m.id === 'prism-balanced'))

    // Cancel (delete partials)
    const eventsBefore = events.length
    await client.startContentDownload([{ kind: 'model', id: 'prism-balanced' }])
    await client.cancelContentDownload(true)
    await waitFor(
      () => events.slice(eventsBefore).some((e) => e.state === 'cancelled'),
      'cancelled progress event',
    )

    state = await client.getContentState()
    assert.equal(state.downloading, false)
    assert.deepEqual(state.partials, [])
    assert.ok(!state.installedModels.some((m) => m.id === 'prism-balanced'))
  } finally {
    unlisten()
  }
})

test('5. removeContentItem removes model and pack and reduces totalDiskBytes back to 0', async () => {
  const client = await loadClient()

  const before = await client.getContentState()
  assert.deepEqual(before.installedModels.map((m) => m.id), ['prism-lite'])
  assert.deepEqual(before.installedPacks.map((p) => p.id), ['freecodecamp'])
  assert.equal(before.totalDiskBytes, liteModel.bytes + packTotalBytes(freecodecampPack))

  const afterModel = await client.removeContentItem('model', 'prism-lite')
  assert.deepEqual(afterModel.installedModels, [])
  assert.equal(afterModel.totalDiskBytes, packTotalBytes(freecodecampPack))
  assert.equal(client.getMockInstalledModels().find((m) => m.id === 'prism-lite')?.installed, false)

  const afterPack = await client.removeContentItem('pack', 'freecodecamp')
  assert.deepEqual(afterPack.installedPacks, [])
  assert.equal(afterPack.totalDiskBytes, 0)
  assert.deepEqual(client.getMockInstalledLibraries(), [])

  const state = await client.getContentState()
  assert.deepEqual(state.installedModels, [])
  assert.deepEqual(state.installedPacks, [])
  assert.equal(state.totalDiskBytes, 0)
})
