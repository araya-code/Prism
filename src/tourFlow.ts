// First-run tutorial: pure logic (no React), so it can be unit-tested.
import {
  getTopicPacks,
  packTotalBytes,
  recommendModelTier,
  WIKIPEDIA_TOPICS_GROUP,
  type ContentManifest,
  type ContentModelTier,
  type ContentPack,
} from './contentManifest'
import type { ContentState, DownloadProgressEvent, DownloadTarget } from './contentClient'

export const TOUR_STEPS = ['welcome', 'model', 'field', 'interests', 'finish'] as const
export type TourStep = (typeof TOUR_STEPS)[number]
export const WELCOME_SLIDES = 4

/** Where the tour's progress is kept. A new key (".v1") means older profiles never had it. */
export const TOUR_KEY = 'prism.tour.v1'
export const TOUR_HINT_KEY = 'prism.tourHint.v1'

export type TourRecord = { status: 'done' | 'skipped'; at: number }

type Store = Pick<Storage, 'getItem' | 'setItem'>
const storage = (): Store | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function loadTourRecord(store: Store | null = storage()): TourRecord | null {
  try {
    const raw = store?.getItem(TOUR_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<TourRecord>
    if (parsed.status === 'done' || parsed.status === 'skipped') return { status: parsed.status, at: Number(parsed.at) || 0 }
  } catch {
    // a damaged value counts as "no record"
  }
  return null
}

export function saveTourRecord(status: TourRecord['status'], store: Store | null = storage(), now = Date.now()) {
  try {
    store?.setItem(TOUR_KEY, JSON.stringify({ status, at: now }))
  } catch {
    // storage full or blocked: the content state's wizardCompleted still stops the tour from coming back
  }
}

export function hintSeen(store: Store | null = storage()): boolean {
  try {
    return store?.getItem(TOUR_HINT_KEY) === 'seen'
  } catch {
    return true
  }
}

export function markHintSeen(store: Store | null = storage()) {
  try {
    store?.setItem(TOUR_HINT_KEY, 'seen')
  } catch {
    // ignore
  }
}

/**
 * What to show when Prism starts.
 * - 'tour': a fresh profile (nothing set up, nothing downloaded) gets the full tutorial.
 * - 'hint': someone who finished the older setup (or already has downloads) is never forced through it,
 *   but sees a one-time "New: take the tour" hint.
 * - 'none': the tour was finished or skipped before, or the hint was already shown.
 */
export function firstRunAction(
  state: Pick<ContentState, 'needsSetup'>,
  record: TourRecord | null,
  hintAlreadySeen: boolean,
): 'tour' | 'hint' | 'none' {
  if (record) return 'none'
  if (state.needsSetup) return 'tour'
  return hintAlreadySeen ? 'none' : 'hint'
}

// ---------- Step 2: AI model ----------

const TIER_RAM_NEED: Record<ContentModelTier, number> = {
  small: 2_000_000_000,
  balanced: 4_000_000_000,
  high: 8_000_000_000,
}

export const TIER_WORDS: Record<ContentModelTier, { title: string; quality: string; speed: string; ram: string; stars: number }> = {
  small: { title: 'Small', quality: 'Simple, short answers', speed: 'Fastest', ram: 'Needs 2 GB RAM', stars: 1 },
  balanced: { title: 'Balanced', quality: 'Good, clear answers', speed: 'Fast', ram: 'Needs 4 GB RAM', stars: 2 },
  high: { title: 'High', quality: 'Best, most detailed answers', speed: 'Slower', ram: 'Needs 8 GB RAM', stars: 3 },
}

/** True when this PC has less memory than the tier needs (unknown RAM is never "too heavy"). */
export function tierTooHeavy(tier: ContentModelTier, totalRamBytes: number): boolean {
  return totalRamBytes > 0 && totalRamBytes < TIER_RAM_NEED[tier]
}

/** The model id marked "Recommended for this PC" (empty when the manifest has no models). */
export function recommendedModelForPc(manifest: ContentManifest, totalRamBytes: number): string {
  const tier = recommendModelTier(totalRamBytes)
  return manifest.models.find(m => m.tier === tier)?.id ?? manifest.models[0]?.id ?? ''
}

/** "High (Qwen2.5 3B)" -> "Qwen2.5 3B": the tier name is already shown next to it. */
export function modelShortName(label: string): string {
  const inner = /\(([^()]+)\)\s*$/.exec(label)
  return inner ? inner[1] : label
}

export function ramLabel(totalRamBytes: number): string {
  if (totalRamBytes <= 0) return 'RAM not detected'
  return `This PC has ${Math.round(totalRamBytes / 1024 ** 3)} GB RAM`
}

// ---------- Step 3: field ----------

/** Short, plain words for the libraries that are not Wikipedia topics (those carry their own description). */
const PACK_BLURBS: Record<string, string> = {
  'cs-stackexchange': 'Real questions and answers about computer science.',
  freecodecamp: 'Free coding lessons and guides.',
  'math-stackexchange': 'Real questions and answers about maths.',
  'wikibooks-en': 'Free open textbooks on many subjects.',
  'wikipedia-en-simple': 'Wikipedia in easy English.',
  'tessdata-eng': 'Helps Prism read English text in photos.',
}

export function packBlurb(pack: ContentPack): string {
  if (pack.description) return pack.description
  if (PACK_BLURBS[pack.id]) return PACK_BLURBS[pack.id]
  if (pack.id.startsWith('devdocs-')) return `Offline reference for ${pack.label.replace(/ reference$/, '')}.`
  return 'Offline library you can search and ask about.'
}

export type FieldItems = {
  /** Field libraries that are not Wikipedia topics (Q&A, textbooks, programming references). */
  libraries: ContentPack[]
  /** Wikipedia topics that belong to this field (its own topic packs + suggested topics). */
  topics: ContentPack[]
}

/** Everything a field offers, without duplicates (a topic that is also a field pack is listed once, as a topic). */
export function fieldItems(manifest: ContentManifest, fieldId: string | null): FieldItems {
  const field = manifest.fields.find(f => f.id === fieldId)
  if (!field) return { libraries: [], topics: [] }
  const byId = new Map(manifest.packs.map(p => [p.id, p] as const))
  const seen = new Set<string>()
  const libraries: ContentPack[] = []
  const topics: ContentPack[] = []
  for (const id of [...field.packIds, ...(field.topicIds ?? [])]) {
    const pack = byId.get(id)
    if (!pack || seen.has(id)) continue
    seen.add(id)
    if (pack.group === WIKIPEDIA_TOPICS_GROUP) topics.push(pack)
    else libraries.push(pack)
  }
  return { libraries, topics }
}

/** Picking a field ticks all its libraries and suggested topics (the user can untick any). */
export function preselectForField(manifest: ContentManifest, fieldId: string | null): string[] {
  const { libraries, topics } = fieldItems(manifest, fieldId)
  return [...libraries, ...topics].map(p => p.id)
}

/** When the field changes, drop only what the old field had ticked and add the new field's items. */
export function switchField(manifest: ContentManifest, current: string[], from: string | null, to: string | null): string[] {
  const old = new Set(preselectForField(manifest, from))
  const kept = current.filter(id => !old.has(id))
  return [...new Set([...kept, ...preselectForField(manifest, to)])]
}

// ---------- Step 4: interests ----------

/** Topics for step 4: hobbies, general knowledge, and other school subjects not already offered by the field. */
export function interestGroups(manifest: ContentManifest, fieldId: string | null) {
  const fieldTopicIds = new Set(fieldItems(manifest, fieldId).topics.map(t => t.id))
  const topics = getTopicPacks(manifest)
  return {
    interests: topics.filter(t => t.category === 'interests'),
    general: topics.filter(t => t.category === 'general'),
    moreStudy: topics.filter(t => (t.category ?? 'study') === 'study' && !fieldTopicIds.has(t.id)),
  }
}

// ---------- Step 5: summary ----------

export type TourPlan = {
  model: ContentManifest['models'][number] | null
  modelInstalled: boolean
  packs: ContentPack[]
  /** What actually gets downloaded (installed items are skipped; a part already downloaded is subtracted). */
  targets: DownloadTarget[]
  downloadBytes: number
  fits: boolean
}

/** Same 5% / 64 MB safety margin the download engine uses before it starts. */
export function fitsOnDisk(bytes: number, freeBytes: number): boolean {
  if (bytes <= 0) return true
  return freeBytes >= bytes + Math.min(bytes / 20, 64 * 1024 * 1024)
}

export function buildTourPlan(
  manifest: ContentManifest,
  state: Pick<ContentState, 'installedModels' | 'installedPacks' | 'partials' | 'freeDiskBytes'>,
  modelId: string,
  packIds: string[],
): TourPlan {
  const installedModels = new Set(state.installedModels.map(m => m.id))
  const installedPacks = new Set(state.installedPacks.map(p => p.id))
  const partial = (kind: 'model' | 'pack', id: string) =>
    state.partials.find(p => p.kind === kind && p.id === id)?.downloadedBytes ?? 0
  const model = manifest.models.find(m => m.id === modelId) ?? null
  const modelInstalled = model ? installedModels.has(model.id) : false
  const byId = new Map(manifest.packs.map(p => [p.id, p] as const))
  const packs = [...new Set(packIds)].map(id => byId.get(id)).filter((p): p is ContentPack => Boolean(p))
  const targets: DownloadTarget[] = []
  let downloadBytes = 0
  if (model && !modelInstalled) {
    targets.push({ kind: 'model', id: model.id })
    downloadBytes += Math.max(0, model.bytes - partial('model', model.id))
  }
  for (const pack of packs) {
    if (installedPacks.has(pack.id)) continue
    targets.push({ kind: 'pack', id: pack.id })
    downloadBytes += Math.max(0, packTotalBytes(pack) - partial('pack', pack.id))
  }
  return { model, modelInstalled, packs, targets, downloadBytes, fits: fitsOnDisk(downloadBytes, state.freeDiskBytes) }
}

/** Picks to start the tour with: saved choices when replaying, otherwise the PC's recommended model. */
export function initialTourChoices(manifest: ContentManifest, state: ContentState) {
  const fieldId = state.selectedFieldIds.find(id => manifest.fields.some(f => f.id === id)) ?? null
  const installedModel = state.installedModels.find(m => manifest.models.some(x => x.id === m.id))?.id
  const selected = state.selectedModelId && manifest.models.some(m => m.id === state.selectedModelId) ? state.selectedModelId : ''
  const modelId = selected || installedModel || recommendedModelForPc(manifest, state.totalRamBytes)
  const installedPacks = state.installedPacks.map(p => p.id).filter(id => manifest.packs.some(p => p.id === id))
  const packIds = state.wizardCompleted ? installedPacks : preselectForField(manifest, fieldId)
  return { modelId, fieldId, packIds }
}

// ---------- Capabilities hub: row status ----------

export type ItemStatus =
  | { kind: 'installed' }
  | { kind: 'downloading'; pct: number }
  | { kind: 'queued' }
  | { kind: 'partial'; pct: number }
  | { kind: 'available' }

const pctOf = (done: number, total: number) => Math.min(99, Math.max(0, Math.floor((done / Math.max(1, total)) * 100)))

export function itemStatus(
  kind: 'model' | 'pack',
  id: string,
  state: Pick<ContentState, 'installedModels' | 'installedPacks' | 'partials'>,
  progress: DownloadProgressEvent | null,
  running: boolean,
  queued: ReadonlySet<string> = new Set(),
): ItemStatus {
  const installed = kind === 'model' ? state.installedModels : state.installedPacks
  if (installed.some(item => item.id === id)) return { kind: 'installed' }
  if (running && progress && progress.itemKind === kind && progress.itemId === id) {
    return { kind: 'downloading', pct: pctOf(progress.downloadedBytes, progress.totalBytes) }
  }
  if (running && queued.has(`${kind}:${id}`)) return { kind: 'queued' }
  const part = state.partials.find(p => p.kind === kind && p.id === id)
  if (part) return { kind: 'partial', pct: pctOf(part.downloadedBytes, part.totalBytes) }
  return { kind: 'available' }
}
