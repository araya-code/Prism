import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildCapabilityPlan,
  bundledManifest,
  getSuggestedTopics,
  getTopicPacks,
  isAllowedKiwixUrl,
  formatBytes,
  getFieldPacks,
  getFieldTotalBytes,
  getSelectedTotalBytes,
  packTotalBytes,
  recommendModelId,
  recommendModelTier,
  START_LANGUAGES,
  validateContentManifest,
  type ContentManifest,
} from '../src/contentManifest'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function cloneBundled(): any {
  return JSON.parse(JSON.stringify(bundledManifest)) as Record<string, unknown>
}

const HEX_A = 'a'.repeat(64)
const HEX_B = 'b'.repeat(64)
const HEX_C = 'c'.repeat(64)

function errorsAfter(mutate: (manifest: any) => void): string[] {
  const manifest = cloneBundled()
  mutate(manifest)
  return validateContentManifest(manifest)
}

function assertSomeError(errors: string[], pattern: RegExp, message?: string) {
  assert.ok(
    errors.some((error) => pattern.test(error)),
    message ?? `expected an error matching ${pattern}, got: ${JSON.stringify(errors)}`,
  )
}

// ---------------------------------------------------------------------------
// Bundled manifest
// ---------------------------------------------------------------------------

test('bundledManifest passes validateContentManifest with zero errors', () => {
  assert.deepEqual(validateContentManifest(bundledManifest), [])
})

test('bundledManifest has the 3 expected models', () => {
  assert.equal(bundledManifest.models.length, 3)
  assert.deepEqual(
    bundledManifest.models.map((model) => model.id),
    ['prism-lite', 'prism-balanced', 'prism-quality'],
  )
})

test('bundledManifest has 8 fields', () => {
  assert.equal(bundledManifest.fields.length, 8)
})

test('bundledManifest has 46 packs: 45 zim and 1 tessdata', () => {
  assert.equal(bundledManifest.packs.length, 46)
  assert.equal(bundledManifest.packs.filter((pack) => pack.kind === 'zim').length, 45)
  assert.equal(bundledManifest.packs.filter((pack) => pack.kind === 'tessdata').length, 1)
})

test('all SHA-256 values in bundledManifest are 64 lowercase hex chars', () => {
  const sha256Re = /^[0-9a-f]{64}$/
  const hashes: string[] = []
  for (const model of bundledManifest.models) {
    hashes.push(model.sha256)
    for (const part of model.parts ?? []) hashes.push(part.sha256)
  }
  for (const pack of bundledManifest.packs) {
    for (const file of pack.files) {
      hashes.push(file.sha256)
      for (const part of file.parts ?? []) hashes.push(part.sha256)
    }
  }
  assert.ok(hashes.length > 0, 'expected at least one SHA-256 value')
  for (const hash of hashes) {
    assert.match(hash, sha256Re, `invalid SHA-256: ${hash}`)
    assert.equal(hash.length, 64)
    assert.equal(hash, hash.toLowerCase())
  }
})

test('all bytes values in bundledManifest are positive', () => {
  for (const model of bundledManifest.models) {
    assert.ok(Number.isInteger(model.bytes) && model.bytes > 0, `model ${model.id} bytes`)
    for (const part of model.parts ?? []) {
      assert.ok(part.bytes > 0, `model ${model.id} part ${part.name} bytes`)
    }
  }
  for (const pack of bundledManifest.packs) {
    for (const file of pack.files) {
      assert.ok(Number.isInteger(file.bytes) && file.bytes > 0, `pack ${pack.id} file ${file.name} bytes`)
      for (const part of file.parts ?? []) {
        assert.ok(part.bytes > 0, `pack ${pack.id} part ${part.name} bytes`)
      }
    }
  }
})

// ---------------------------------------------------------------------------
// validateContentManifest: structural / top-level errors
// ---------------------------------------------------------------------------

test('validateContentManifest rejects non-object input', () => {
  for (const input of [null, undefined, 'manifest', 42, true, []]) {
    assert.deepEqual(validateContentManifest(input), ['Manifest must be a JSON object.'])
  }
})

test('validateContentManifest catches missing or empty version', () => {
  assertSomeError(errorsAfter((m) => { delete m.version }), /version must be a non-empty string/)
  assertSomeError(errorsAfter((m) => { m.version = '' }), /version must be a non-empty string/)
  assertSomeError(errorsAfter((m) => { m.version = '   ' }), /version must be a non-empty string/)
  assertSomeError(errorsAfter((m) => { m.version = 123 }), /version must be a non-empty string/)
})

test('validateContentManifest catches invalid releaseBaseUrl', () => {
  // Malformed (not a URL at all)
  assertSomeError(
    errorsAfter((m) => { m.releaseBaseUrl = 'not a url' }),
    /releaseBaseUrl must be a valid URL/,
  )
  assertSomeError(
    errorsAfter((m) => { m.releaseBaseUrl = '://missing-protocol.example.com' }),
    /releaseBaseUrl must be a valid URL/,
  )
  // Well-formed but non-http(s)
  assertSomeError(
    errorsAfter((m) => { m.releaseBaseUrl = 'ftp://example.com/releases' }),
    /releaseBaseUrl must use https:\/\/ or http:\/\//,
  )
  assertSomeError(
    errorsAfter((m) => { m.releaseBaseUrl = 'file:///tmp/releases' }),
    /releaseBaseUrl must use https:\/\/ or http:\/\//,
  )
  // Missing / empty
  assertSomeError(
    errorsAfter((m) => { delete m.releaseBaseUrl }),
    /releaseBaseUrl must be a non-empty URL/,
  )
  assertSomeError(
    errorsAfter((m) => { m.releaseBaseUrl = '' }),
    /releaseBaseUrl must be a non-empty URL/,
  )
})

// ---------------------------------------------------------------------------
// validateContentManifest: model errors
// ---------------------------------------------------------------------------

test('validateContentManifest catches duplicate model id', () => {
  const errors = errorsAfter((m) => { m.models[1].id = m.models[0].id })
  assertSomeError(errors, /Duplicate model id "prism-lite"/)
})

test('validateContentManifest catches duplicate model file', () => {
  const errors = errorsAfter((m) => { m.models[1].file = m.models[0].file })
  assertSomeError(errors, /Duplicate model file/)
})

test('validateContentManifest catches invalid model tier', () => {
  assertSomeError(errorsAfter((m) => { m.models[0].tier = 'ultra' }), /\.tier must be one of small, balanced, high/)
  assertSomeError(errorsAfter((m) => { m.models[0].tier = '' }), /\.tier must be one of small, balanced, high/)
  assertSomeError(errorsAfter((m) => { delete m.models[0].tier }), /\.tier must be one of small, balanced, high/)
  assertSomeError(errorsAfter((m) => { m.models[0].tier = 'SMALL' }), /\.tier must be one of small, balanced, high/)
})

test('validateContentManifest catches unsafe model file names', () => {
  const unsafe = ['dir/model.gguf', '../model.gguf', '..', '.', 'dir\\model.gguf', 'a..b.gguf', ' model.gguf']
  for (const file of unsafe) {
    const errors = errorsAfter((m) => { m.models[0].file = file })
    assertSomeError(errors, /\.file must be a safe file name/, `file ${JSON.stringify(file)} should be unsafe`)
  }
})

test('validateContentManifest catches unsafe pack file names', () => {
  const unsafe = ['dir/file.zim', '../file.zim', 'dir\\file.zim']
  for (const name of unsafe) {
    const errors = errorsAfter((m) => { m.packs[0].files[0].name = name })
    assertSomeError(errors, /\.name must be a safe file name/, `name ${JSON.stringify(name)} should be unsafe`)
  }
})

test('validateContentManifest catches invalid model sha256', () => {
  const invalid = ['xyz', 'A'.repeat(64), 'g'.repeat(64), 'a'.repeat(63), 'a'.repeat(65), '']
  for (const sha256 of invalid) {
    const errors = errorsAfter((m) => { m.models[0].sha256 = sha256 })
    assertSomeError(errors, /\.sha256 must be 64 lowercase hex characters/)
  }
})

test('validateContentManifest catches invalid pack file sha256', () => {
  const errors = errorsAfter((m) => { m.packs[0].files[0].sha256 = 'NOT-HEX' })
  assertSomeError(errors, /\.sha256 must be 64 lowercase hex characters/)
})

test('validateContentManifest catches non-positive bytes', () => {
  for (const bytes of [0, -1, -1000, 1.5, Number.NaN]) {
    assertSomeError(
      errorsAfter((m) => { m.models[0].bytes = bytes }),
      /\.bytes must be a positive integer/,
    )
    assertSomeError(
      errorsAfter((m) => { m.packs[0].files[0].bytes = bytes }),
      /\.bytes must be a positive integer/,
    )
  }
})

// ---------------------------------------------------------------------------
// validateContentManifest: parts
// ---------------------------------------------------------------------------

test('valid manifest with parts summing to bytes passes validation', () => {
  const errors = errorsAfter((m) => {
    const total = m.models[0].bytes as number
    m.models[0].parts = [
      { name: 'prism-qwen.gguf.part-1', bytes: 1000, sha256: HEX_A },
      { name: 'prism-qwen.gguf.part-2', bytes: total - 1000, sha256: HEX_B },
    ]
    // A GitHub-hosted pack (Kiwix files with a url cannot be split).
    const file = m.packs.find((p: any) => !p.files[0].url).files[0]
    file.parts = [
      { name: 'pack.part-1', bytes: 12345, sha256: HEX_B },
      { name: 'pack.part-2', bytes: file.bytes - 12345, sha256: HEX_C },
    ]
  })
  assert.deepEqual(errors, [])
})

test('validateContentManifest catches parts byte sum mismatch', () => {
  const errors = errorsAfter((m) => {
    m.models[0].parts = [
      { name: 'part-1', bytes: 1000, sha256: HEX_A },
      { name: 'part-2', bytes: 1000, sha256: HEX_B },
    ]
  })
  assertSomeError(errors, /models\[0\]\.parts byte total \(2000\) must equal bytes/)
})

test('validateContentManifest catches parts byte sum mismatch on pack files', () => {
  const errors = errorsAfter((m) => {
    m.packs[0].files[0].parts = [{ name: 'only-part', bytes: 1, sha256: HEX_A }]
  })
  assertSomeError(errors, /packs\[0\]\.files\[0\]\.parts byte total \(1\) must equal bytes/)
})

test('validateContentManifest catches empty parts array and invalid part entries', () => {
  assertSomeError(
    errorsAfter((m) => { m.models[0].parts = [] }),
    /\.parts must be a non-empty array when provided/,
  )
  assertSomeError(
    errorsAfter((m) => {
      m.models[0].parts = [
        { name: 'bad/name', bytes: 100, sha256: HEX_A },
        { name: 'ok-part', bytes: -5, sha256: 'nope' },
        { name: 'ok-part', bytes: m.models[0].bytes - 95, sha256: HEX_B },
      ]
    }),
    /\.parts\[0\]\.name must be a safe file name/,
  )
  assertSomeError(
    errorsAfter((m) => {
      m.models[0].parts = [
        { name: 'dup', bytes: 100, sha256: HEX_A },
        { name: 'dup', bytes: m.models[0].bytes - 100, sha256: HEX_B },
      ]
    }),
    /\.parts\[1\]\.name "dup" is duplicated/,
  )
})

// ---------------------------------------------------------------------------
// validateContentManifest: pack / field errors
// ---------------------------------------------------------------------------

test('validateContentManifest catches duplicate pack id', () => {
  const errors = errorsAfter((m) => { m.packs[1].id = m.packs[0].id })
  assertSomeError(errors, /Duplicate pack id/)
})

test('validateContentManifest catches unknown pack kind', () => {
  assertSomeError(errorsAfter((m) => { m.packs[0].kind = 'epub' }), /\.kind must be "zim" or "tessdata"/)
  assertSomeError(errorsAfter((m) => { m.packs[0].kind = 'ZIM' }), /\.kind must be "zim" or "tessdata"/)
  assertSomeError(errorsAfter((m) => { delete m.packs[0].kind }), /\.kind must be "zim" or "tessdata"/)
})

test('validateContentManifest catches unknown packId referenced by a field', () => {
  const errors = errorsAfter((m) => { m.fields[0].packIds.push('no-such-pack') })
  assertSomeError(errors, /fields\[0\]\.packIds references unknown pack "no-such-pack"/)
})

test('validateContentManifest catches empty and missing top-level collections', () => {
  assertSomeError(errorsAfter((m) => { m.models = [] }), /models must be a non-empty array/)
  assertSomeError(errorsAfter((m) => { m.packs = [] }), /packs must be a non-empty array/)
  assertSomeError(errorsAfter((m) => { m.fields = [] }), /fields must be a non-empty array/)
})

// ---------------------------------------------------------------------------
// Helper functions on a small synthetic manifest (exact arithmetic)
// ---------------------------------------------------------------------------

function syntheticManifest(): ContentManifest {
  return {
    version: 'test-1',
    releaseBaseUrl: 'https://example.com/releases',
    models: [
      { id: 'model-1', label: 'Model 1', tier: 'small', file: 'model-1.gguf', bytes: 1000, sha256: HEX_A },
      { id: 'model-2', label: 'Model 2', tier: 'balanced', file: 'model-2.gguf', bytes: 2000, sha256: HEX_B },
    ],
    fields: [
      { id: 'field-a', label: 'A', description: 'Field A', packIds: ['pack-1', 'pack-2'] },
      { id: 'field-b', label: 'B', description: 'Field B', packIds: ['pack-2', 'pack-3'] },
      { id: 'field-c', label: 'C', description: 'Field C', packIds: ['pack-3', 'pack-1'] },
    ],
    packs: [
      {
        id: 'pack-1', label: 'Pack 1', kind: 'zim', license: 'CC0', attribution: 'Test',
        files: [
          { name: 'p1-a.zim', bytes: 100, sha256: HEX_A },
          { name: 'p1-b.zim', bytes: 200, sha256: HEX_B },
        ],
      },
      {
        id: 'pack-2', label: 'Pack 2', kind: 'zim', license: 'CC0', attribution: 'Test',
        files: [{ name: 'p2.zim', bytes: 400, sha256: HEX_C }],
      },
      {
        id: 'pack-3', label: 'Pack 3', kind: 'tessdata', license: 'Apache-2.0', attribution: 'Test',
        files: [
          { name: 'p3-a.zim', bytes: 500, sha256: HEX_A },
          { name: 'p3-b.zim', bytes: 600, sha256: HEX_B },
        ],
      },
    ],
  }
}

test('synthetic manifest itself is valid', () => {
  assert.deepEqual(validateContentManifest(syntheticManifest()), [])
})

test('packTotalBytes sums all files in a pack', () => {
  const manifest = syntheticManifest()
  assert.equal(packTotalBytes(manifest.packs[0]), 300)
  assert.equal(packTotalBytes(manifest.packs[1]), 400)
  assert.equal(packTotalBytes(manifest.packs[2]), 1100)
})

test('getFieldPacks deduplicates overlapping packs across multiple fields', () => {
  const manifest = syntheticManifest()
  // field-a: pack-1, pack-2 | field-b: pack-2, pack-3 -> pack-2 must appear once
  assert.deepEqual(
    getFieldPacks(manifest, ['field-a', 'field-b']).map((pack) => pack.id),
    ['pack-1', 'pack-2', 'pack-3'],
  )
  // Order follows first occurrence across the requested fields.
  assert.deepEqual(
    getFieldPacks(manifest, ['field-b', 'field-c']).map((pack) => pack.id),
    ['pack-2', 'pack-3', 'pack-1'],
  )
  assert.deepEqual(getFieldPacks(manifest, ['field-a']).map((pack) => pack.id), ['pack-1', 'pack-2'])
  assert.deepEqual(getFieldPacks(manifest, []), [])
  assert.deepEqual(getFieldPacks(manifest, ['no-such-field']), [])
  // Repeating a field id must not duplicate its packs either.
  assert.deepEqual(
    getFieldPacks(manifest, ['field-a', 'field-a']).map((pack) => pack.id),
    ['pack-1', 'pack-2'],
  )
})

test('getFieldTotalBytes computes exact per-field sums', () => {
  const manifest = syntheticManifest()
  assert.equal(getFieldTotalBytes(manifest, 'field-a'), 300 + 400)
  assert.equal(getFieldTotalBytes(manifest, 'field-b'), 400 + 1100)
  assert.equal(getFieldTotalBytes(manifest, 'field-c'), 1100 + 300)
  assert.equal(getFieldTotalBytes(manifest, 'no-such-field'), 0)
})

test('getSelectedTotalBytes computes exact sums without double counting', () => {
  const manifest = syntheticManifest()
  // field-a + field-b share pack-2 (400) -> counted once: 300+400+1100 = 1800
  assert.equal(getSelectedTotalBytes(manifest, ['field-a', 'field-b']), 1800)
  assert.equal(getSelectedTotalBytes(manifest, ['field-a', 'field-b', 'field-c']), 1800)
  assert.equal(getSelectedTotalBytes(manifest, ['field-a']), 700)
  assert.equal(getSelectedTotalBytes(manifest, []), 0)
  // With a selected model its bytes are added exactly once.
  assert.equal(getSelectedTotalBytes(manifest, ['field-a', 'field-b'], 'model-1'), 2800)
  assert.equal(getSelectedTotalBytes(manifest, ['field-a'], 'model-2'), 2700)
  assert.equal(getSelectedTotalBytes(manifest, [], 'model-1'), 1000)
  // Null / undefined / unknown model adds nothing.
  assert.equal(getSelectedTotalBytes(manifest, ['field-a'], null), 700)
  assert.equal(getSelectedTotalBytes(manifest, ['field-a'], undefined), 700)
  assert.equal(getSelectedTotalBytes(manifest, ['field-a'], 'no-such-model'), 700)
})

// ---------------------------------------------------------------------------
// Helper functions against the bundled manifest (overlapping real fields)
// ---------------------------------------------------------------------------

test('getFieldPacks deduplicates overlapping packs in bundledManifest', () => {
  // electrical and civil both reference wikipedia-en-physics and
  // wikipedia-en-mathematics, so the union must not repeat them.
  const packs = getFieldPacks(bundledManifest, ['electrical', 'civil'])
  const ids = packs.map((pack) => pack.id)
  assert.equal(new Set(ids).size, ids.length, 'pack ids must be unique')
  const expectedIds = new Set([
    'wikipedia-en-physics',
    'wikipedia-en-mathematics',
    'devdocs-c',
    'devdocs-python',
    'wikibooks-en',
  ])
  assert.deepEqual(new Set(ids), expectedIds)
})

test('getFieldTotalBytes / getSelectedTotalBytes match manual sums on bundledManifest', () => {
  const byId = new Map(bundledManifest.packs.map((pack) => [pack.id, pack]))
  const manualFieldBytes = (fieldId: string): number => {
    const field = bundledManifest.fields.find((item) => item.id === fieldId)
    assert.ok(field, `field ${fieldId} exists`)
    return field.packIds.reduce((sum, id) => sum + packTotalBytes(byId.get(id)!), 0)
  }

  for (const field of bundledManifest.fields) {
    assert.equal(getFieldTotalBytes(bundledManifest, field.id), manualFieldBytes(field.id), field.id)
  }

  // Overlapping selection: selected bytes < naive per-field sum (no double count),
  // and equal to the sum over the deduplicated union plus the model.
  const unionIds = new Set<string>()
  for (const fieldId of ['electrical', 'civil', 'chemistry']) {
    for (const packId of bundledManifest.fields.find((f) => f.id === fieldId)!.packIds) unionIds.add(packId)
  }
  const unionBytes = [...unionIds].reduce((sum, id) => sum + packTotalBytes(byId.get(id)!), 0)
  const naiveBytes = ['electrical', 'civil', 'chemistry'].reduce(
    (sum, fieldId) => sum + manualFieldBytes(fieldId),
    0,
  )
  assert.ok(unionBytes < naiveBytes, 'test fields should actually overlap')

  const lite = bundledManifest.models.find((model) => model.id === 'prism-lite')!
  assert.equal(getSelectedTotalBytes(bundledManifest, ['electrical', 'civil', 'chemistry']), unionBytes)
  assert.equal(getSelectedTotalBytes(bundledManifest, ['electrical', 'civil', 'chemistry'], 'prism-lite'), unionBytes + lite.bytes)
  assert.equal(getSelectedTotalBytes(bundledManifest, ['electrical', 'civil', 'chemistry'], null), unionBytes)
})

// ---------------------------------------------------------------------------
// formatBytes
// ---------------------------------------------------------------------------

test('formatBytes formats zero, negative and non-finite values as 0 MB', () => {
  assert.equal(formatBytes(0), '0 MB')
  assert.equal(formatBytes(-1), '0 MB')
  assert.equal(formatBytes(-1024 * 1024), '0 MB')
  assert.equal(formatBytes(Number.NaN), '0 MB')
  assert.equal(formatBytes(Number.POSITIVE_INFINITY), '0 MB')
})

test('formatBytes formats KB cleanly', () => {
  assert.equal(formatBytes(1), '1 KB')
  assert.equal(formatBytes(512), '1 KB')
  assert.equal(formatBytes(1024), '1 KB')
  assert.equal(formatBytes(2048), '2 KB')
  assert.equal(formatBytes(1536), '2 KB')
  assert.equal(formatBytes(10240), '10 KB')
  assert.equal(formatBytes(1024 * 1024 - 1), '1024 KB')
})

test('formatBytes formats MB cleanly', () => {
  assert.equal(formatBytes(1024 * 1024), '1 MB')
  assert.equal(formatBytes(3 * 1024 * 1024), '3 MB')
  assert.equal(formatBytes(Math.round(1.5 * 1024 * 1024)), '2 MB')
  assert.equal(formatBytes(100 * 1024 * 1024), '100 MB')
  assert.equal(formatBytes(500 * 1024 * 1024), '500 MB')
})

test('formatBytes formats GB cleanly with two decimals', () => {
  assert.equal(formatBytes(1024 ** 3), '1.00 GB')
  assert.equal(formatBytes(1.5 * 1024 ** 3), '1.50 GB')
  assert.equal(formatBytes(2 * 1024 ** 3), '2.00 GB')
  assert.equal(formatBytes(1024 ** 3 + 512 * 1024 ** 2), '1.50 GB')
  assert.match(formatBytes(7 * 1024 ** 3 + 123 * 1024 ** 2), /^\d+\.\d{2} GB$/)
})

test('formatBytes output matches expected unit pattern for representative sizes', () => {
  for (const bytes of [1, 1024, 1024 ** 2, 1024 ** 3, 5 * 1024 ** 3]) {
    assert.match(formatBytes(bytes), /^\d+(\.\d{2})? (KB|MB|GB)$/, `bytes=${bytes}`)
  }
})

// ---------------------------------------------------------------------------
// Profile -> Plan logic & releaseBaseUrl
// ---------------------------------------------------------------------------

test('bundledManifest releaseBaseUrl points to content-v1 release', () => {
  assert.equal(
    bundledManifest.releaseBaseUrl,
    'https://github.com/arjunsinghmehrsort-cell/Prism/releases/download/content-v1',
  )
})

test('recommendModelTier picks Small (<4 GB), Balanced (4-8 GB), High (>=8 GB)', () => {
  assert.equal(recommendModelTier(2 * 1024 ** 3), 'small')
  assert.equal(recommendModelTier(3_900_000_000), 'small')
  assert.equal(recommendModelTier(4 * 1024 ** 3), 'balanced')
  assert.equal(recommendModelTier(6 * 1024 ** 3), 'balanced')
  assert.equal(recommendModelTier(8 * 1000 ** 3), 'high')
  assert.equal(recommendModelTier(16 * 1024 ** 3), 'high')
  assert.equal(recommendModelTier(0), 'balanced')
})

test('recommendModelId maps RAM and goals to default model id', () => {
  assert.equal(recommendModelId(bundledManifest, 2 * 1024 ** 3, ['study']), 'prism-lite')
  assert.equal(recommendModelId(bundledManifest, 6 * 1024 ** 3, ['learn']), 'prism-balanced')
  assert.equal(recommendModelId(bundledManifest, 16 * 1024 ** 3, ['write']), 'prism-quality')
  assert.equal(recommendModelId(bundledManifest, 16 * 1024 ** 3, ['tools']), '')
})

test('buildCapabilityPlan unions packs across fields without double counting and excludes installed items', () => {
  const plan = buildCapabilityPlan(bundledManifest, {
    fieldIds: ['cs', 'electrical'],
    modelId: 'prism-balanced',
  })
  // Both CS and Electrical include devdocs-c and devdocs-python; union must deduplicate them.
  const ids = plan.packs.map((p) => p.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.equal(plan.totalSelectedBytes, getSelectedTotalBytes(bundledManifest, ['cs', 'electrical'], 'prism-balanced'))
  assert.equal(plan.downloadBytes, plan.totalSelectedBytes)
  assert.equal(plan.upgradeModels.map((u) => u.model.id).join(','), 'prism-quality')

  // When balanced model + devdocs-c are already installed, downloadBytes and targets exclude them.
  const partialPlan = buildCapabilityPlan(bundledManifest, {
    fieldIds: ['cs', 'electrical'],
    modelId: 'prism-balanced',
    installedModelIds: new Set(['prism-balanced']),
    installedPackIds: new Set(['devdocs-c']),
  })
  const cPack = bundledManifest.packs.find((p) => p.id === 'devdocs-c')!
  const balancedModel = bundledManifest.models.find((m) => m.id === 'prism-balanced')!
  assert.equal(
    partialPlan.downloadBytes,
    plan.totalSelectedBytes - balancedModel.bytes - packTotalBytes(cPack),
  )
  assert.ok(!partialPlan.targets.some((t) => t.id === 'prism-balanced' || t.id === 'devdocs-c'))
})

test('START_LANGUAGES includes all 9 choices and marks Python/Java/C/C++ coming soon', () => {
  assert.equal(START_LANGUAGES.length, 9)
  const tagged = START_LANGUAGES.filter((l) => Boolean(l.comingSoonTag)).map((l) => l.id)
  assert.deepEqual(tagged, ['python', 'java', 'c', 'cpp'])
})

// ---------------------------------------------------------------------------
// Wikipedia by topic (direct Kiwix downloads)
// ---------------------------------------------------------------------------

test('bundled manifest has 26 Wikipedia topics, each a direct Kiwix ZIM with a description', () => {
  const topics = getTopicPacks(bundledManifest)
  assert.equal(topics.length, 26)
  for (const topic of topics) {
    assert.equal(topic.kind, 'zim')
    assert.ok(topic.description && topic.description.length > 10, topic.id)
    assert.ok(['study', 'general', 'interests'].includes(topic.category ?? ''), topic.id)
    assert.equal(topic.files.length, 1)
    const file = topic.files[0]
    assert.ok(isAllowedKiwixUrl(file.url, file.name), `${topic.id}: ${file.url}`)
    assert.equal(file.parts, undefined)
  }
  const ids = topics.map((t) => t.id)
  for (const id of ['wikipedia-en-knots', 'wikipedia-en-nollywood', 'wikipedia-en-climate-change', 'wikispecies-en', 'wikipedia-en-top', 'wikipedia-en-history']) {
    assert.ok(ids.includes(id), id)
  }
  assert.match(topics.find((t) => t.id === 'wikispecies-en')!.label, /Animals & plants/)
  assert.match(topics.find((t) => t.id === 'wikipedia-en-history')!.files[0].name, /_nopic_/)
  assert.ok(topics.every((t) => packTotalBytes(t) < 3_000_000_000), 'every topic is under 3 GB')
})

test('isAllowedKiwixUrl accepts only https://download.kiwix.org/zim/... ending with the file name', () => {
  const name = 'wikipedia_en_knots_maxi_2026-10.zim'
  assert.ok(isAllowedKiwixUrl(`https://download.kiwix.org/zim/wikipedia/${name}`, name))
  for (const bad of [
    `http://download.kiwix.org/zim/wikipedia/${name}`,
    `https://mirrors.dotsrc.org/kiwix/zim/wikipedia/${name}`,
    `https://download.kiwix.org:8443/zim/wikipedia/${name}`,
    `https://download.kiwix.org/zim/wikipedia/${name}?a=1`,
    `https://download.kiwix.org/files/${name}`,
    'https://download.kiwix.org/zim/wikipedia/other.zim',
    'not a url',
  ]) {
    assert.equal(isAllowedKiwixUrl(bad, name), false, bad)
  }
})

test('validateContentManifest rejects unsafe or incomplete topic entries', () => {
  const topicIndex = (m: any) => m.packs.findIndex((p: any) => p.group === 'wikipedia-topics')
  assertSomeError(errorsAfter((m) => { m.packs[topicIndex(m)].files[0].url = 'https://evil.example/zim/a.zim' }), /url must be https:\/\/download\.kiwix\.org/)
  assertSomeError(errorsAfter((m) => { delete m.packs[topicIndex(m)].files[0].url }), /url is required/)
  assertSomeError(errorsAfter((m) => { m.packs[topicIndex(m)].category = 'games' }), /category must be one of/)
  assertSomeError(errorsAfter((m) => { delete m.packs[topicIndex(m)].description }), /description must be a non-empty string/)
  assertSomeError(errorsAfter((m) => { m.packs[topicIndex(m)].group = 'other' }), /group must be/)
  assertSomeError(errorsAfter((m) => { m.packs[topicIndex(m)].files[0].parts = [{ name: 'a.part', bytes: m.packs[topicIndex(m)].files[0].bytes, sha256: HEX_A }] }), /both url and parts/)
  assertSomeError(errorsAfter((m) => { m.packs.push({ ...m.packs[topicIndex(m)], id: 'copy' }) }), /used by another pack/)
  assertSomeError(errorsAfter((m) => { m.fields[0].topicIds = ['nope'] }), /unknown Wikipedia topic "nope"/)
  assertSomeError(errorsAfter((m) => { m.packs[0].description = 'x'; delete m.packs[0].group }), /only allowed on Wikipedia topic packs/)
})

test('study fields suggest matching topics, and every topic stays selectable on its own', () => {
  const s = getSuggestedTopics(bundledManifest, ['biotech', 'math-physics'])
  for (const id of ['wikipedia-en-molcell', 'wikipedia-en-medicine', 'wikipedia-en-chemistry', 'wikipedia-en-astronomy', 'wikipedia-en-mathematics']) {
    assert.ok(s.has(id), id)
  }
  assert.deepEqual(s.get('wikipedia-en-mathematics'), ['Mathematics & Physics'])
  assert.ok(getSuggestedTopics(bundledManifest, ['cs']).has('wikipedia-en-computer'))
  assert.equal(getSuggestedTopics(bundledManifest, []).size, 0)

  const knots = bundledManifest.packs.find((p) => p.id === 'wikipedia-en-knots')!
  const plan = buildCapabilityPlan(bundledManifest, { fieldIds: [], modelId: null, topicIds: ['wikipedia-en-knots', 'wikipedia-en-knots', 'not-a-topic', 'devdocs-c'] })
  assert.deepEqual(plan.targets, [{ kind: 'pack', id: 'wikipedia-en-knots' }])
  assert.equal(plan.downloadBytes, packTotalBytes(knots))
  assert.equal(plan.topicBytesToDownload, packTotalBytes(knots))

  // A topic already inside a chosen field is not queued twice.
  const cs = buildCapabilityPlan(bundledManifest, { fieldIds: ['cs'], modelId: null, topicIds: ['wikipedia-en-computer'] })
  assert.equal(cs.targets.filter((t) => t.id === 'wikipedia-en-computer').length, 1)
  assert.equal(cs.topicPacks.length, 0)

  const installed = buildCapabilityPlan(bundledManifest, { fieldIds: [], modelId: null, topicIds: ['wikipedia-en-knots'], installedPackIds: new Set(['wikipedia-en-knots']) })
  assert.equal(installed.targets.length, 0)
  assert.equal(installed.downloadBytes, 0)
})
