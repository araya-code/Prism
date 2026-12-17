import rawManifest from './content-manifest.json'

export type ContentModelTier = 'small' | 'balanced' | 'high'
export type ContentPackKind = 'zim' | 'tessdata'

export interface ContentFilePart {
  name: string
  bytes: number
  sha256: string
}

export interface ContentModel {
  id: string
  label: string
  tier: ContentModelTier
  file: string
  bytes: number
  sha256: string
  parts?: ContentFilePart[]
}

export interface ContentField {
  id: string
  label: string
  description: string
  packIds: string[]
}

export interface ContentPackFile {
  name: string
  bytes: number
  sha256: string
  parts?: ContentFilePart[]
}

export interface ContentPack {
  id: string
  label: string
  kind: ContentPackKind
  files: ContentPackFile[]
  license: string
  attribution: string
}

export interface ContentManifest {
  version: string
  releaseBaseUrl: string
  models: ContentModel[]
  fields: ContentField[]
  packs: ContentPack[]
}

const SHA256_RE = /^[0-9a-f]{64}$/
const MODEL_TIERS = new Set<ContentModelTier>(['small', 'balanced', 'high'])
const PACK_KINDS = new Set<ContentPackKind>(['zim', 'tessdata'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isSafeFilename(value: unknown): value is string {
  if (!isNonEmptyString(value)) return false
  if (value.includes('/') || value.includes('\\') || value.includes('\0')) return false
  if (value === '.' || value === '..' || value.includes('..')) return false
  return value.trim() === value
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && Number.isSafeInteger(value) && value > 0
}

function validateParts(parts: unknown, expectedTotal: number, context: string, errors: string[]) {
  if (parts === undefined) return
  if (!Array.isArray(parts) || parts.length === 0) {
    errors.push(`${context}.parts must be a non-empty array when provided.`)
    return
  }
  let sum = 0
  const names = new Set<string>()
  for (const [index, part] of parts.entries()) {
    const label = `${context}.parts[${index}]`
    if (!isRecord(part)) {
      errors.push(`${label} must be an object.`)
      continue
    }
    if (!isSafeFilename(part.name)) {
      errors.push(`${label}.name must be a safe file name.`)
    } else if (names.has(part.name)) {
      errors.push(`${label}.name "${part.name}" is duplicated.`)
    } else {
      names.add(part.name)
    }
    if (!isPositiveInt(part.bytes)) {
      errors.push(`${label}.bytes must be a positive integer.`)
    } else {
      sum += part.bytes
    }
    if (typeof part.sha256 !== 'string' || !SHA256_RE.test(part.sha256)) {
      errors.push(`${label}.sha256 must be 64 lowercase hex characters.`)
    }
  }
  if (isPositiveInt(expectedTotal) && sum !== expectedTotal) {
    errors.push(`${context}.parts byte total (${sum}) must equal bytes (${expectedTotal}).`)
  }
}

/** Validates a parsed content-manifest.json object and returns human-readable errors (empty when valid). */
export function validateContentManifest(raw: unknown): string[] {
  const errors: string[] = []
  if (!isRecord(raw)) return ['Manifest must be a JSON object.']

  if (!isNonEmptyString(raw.version)) errors.push('version must be a non-empty string.')
  if (!isNonEmptyString(raw.releaseBaseUrl)) {
    errors.push('releaseBaseUrl must be a non-empty URL.')
  } else {
    try {
      const url = new URL(raw.releaseBaseUrl)
      if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        errors.push('releaseBaseUrl must use https:// or http://.')
      }
    } catch {
      errors.push('releaseBaseUrl must be a valid URL.')
    }
  }

  if (!Array.isArray(raw.models) || raw.models.length === 0) {
    errors.push('models must be a non-empty array.')
  } else {
    const ids = new Set<string>()
    const files = new Set<string>()
    for (const [index, item] of raw.models.entries()) {
      const ctx = `models[${index}]`
      if (!isRecord(item)) {
        errors.push(`${ctx} must be an object.`)
        continue
      }
      if (!isNonEmptyString(item.id)) errors.push(`${ctx}.id must be a non-empty string.`)
      else if (ids.has(item.id)) errors.push(`Duplicate model id "${item.id}".`)
      else ids.add(item.id)

      if (!isNonEmptyString(item.label)) errors.push(`${ctx}.label must be a non-empty string.`)
      if (typeof item.tier !== 'string' || !MODEL_TIERS.has(item.tier as ContentModelTier)) {
        errors.push(`${ctx}.tier must be one of small, balanced, high.`)
      }
      if (!isSafeFilename(item.file)) errors.push(`${ctx}.file must be a safe file name.`)
      else if (files.has(item.file)) errors.push(`Duplicate model file "${item.file}".`)
      else files.add(item.file)

      if (!isPositiveInt(item.bytes)) errors.push(`${ctx}.bytes must be a positive integer.`)
      if (typeof item.sha256 !== 'string' || !SHA256_RE.test(item.sha256)) {
        errors.push(`${ctx}.sha256 must be 64 lowercase hex characters.`)
      }
      validateParts(item.parts, typeof item.bytes === 'number' ? item.bytes : 0, ctx, errors)
    }
  }

  const packIds = new Set<string>()
  if (!Array.isArray(raw.packs) || raw.packs.length === 0) {
    errors.push('packs must be a non-empty array.')
  } else {
    for (const [index, pack] of raw.packs.entries()) {
      const ctx = `packs[${index}]`
      if (!isRecord(pack)) {
        errors.push(`${ctx} must be an object.`)
        continue
      }
      if (!isNonEmptyString(pack.id)) errors.push(`${ctx}.id must be a non-empty string.`)
      else if (packIds.has(pack.id)) errors.push(`Duplicate pack id "${pack.id}".`)
      else packIds.add(pack.id)

      if (!isNonEmptyString(pack.label)) errors.push(`${ctx}.label must be a non-empty string.`)
      if (typeof pack.kind !== 'string' || !PACK_KINDS.has(pack.kind as ContentPackKind)) {
        errors.push(`${ctx}.kind must be "zim" or "tessdata".`)
      }
      if (!isNonEmptyString(pack.license)) errors.push(`${ctx}.license must be a non-empty string.`)
      if (!isNonEmptyString(pack.attribution)) errors.push(`${ctx}.attribution must be a non-empty string.`)

      if (!Array.isArray(pack.files) || pack.files.length === 0) {
        errors.push(`${ctx}.files must be a non-empty array.`)
      } else {
        const names = new Set<string>()
        for (const [fileIndex, file] of pack.files.entries()) {
          const fctx = `${ctx}.files[${fileIndex}]`
          if (!isRecord(file)) {
            errors.push(`${fctx} must be an object.`)
            continue
          }
          if (!isSafeFilename(file.name)) errors.push(`${fctx}.name must be a safe file name.`)
          else if (names.has(file.name)) errors.push(`${fctx}.name "${file.name}" is duplicated.`)
          else names.add(file.name)

          if (!isPositiveInt(file.bytes)) errors.push(`${fctx}.bytes must be a positive integer.`)
          if (typeof file.sha256 !== 'string' || !SHA256_RE.test(file.sha256)) {
            errors.push(`${fctx}.sha256 must be 64 lowercase hex characters.`)
          }
          validateParts(file.parts, typeof file.bytes === 'number' ? file.bytes : 0, fctx, errors)
        }
      }
    }
  }

  if (!Array.isArray(raw.fields) || raw.fields.length === 0) {
    errors.push('fields must be a non-empty array.')
  } else {
    const fieldIds = new Set<string>()
    for (const [index, field] of raw.fields.entries()) {
      const ctx = `fields[${index}]`
      if (!isRecord(field)) {
        errors.push(`${ctx} must be an object.`)
        continue
      }
      if (!isNonEmptyString(field.id)) errors.push(`${ctx}.id must be a non-empty string.`)
      else if (fieldIds.has(field.id)) errors.push(`Duplicate field id "${field.id}".`)
      else fieldIds.add(field.id)

      if (!isNonEmptyString(field.label)) errors.push(`${ctx}.label must be a non-empty string.`)
      if (!isNonEmptyString(field.description)) errors.push(`${ctx}.description must be a non-empty string.`)
      if (!Array.isArray(field.packIds)) {
        errors.push(`${ctx}.packIds must be an array.`)
      } else {
        for (const packId of field.packIds) {
          if (!isNonEmptyString(packId)) {
            errors.push(`${ctx}.packIds contains an empty id.`)
          } else if (packIds.size > 0 && !packIds.has(packId)) {
            errors.push(`${ctx}.packIds references unknown pack "${packId}".`)
          }
        }
      }
    }
  }

  return errors
}

export function assertValidContentManifest(raw: unknown): ContentManifest {
  const errors = validateContentManifest(raw)
  if (errors.length) throw new Error(`Invalid content manifest: ${errors.join('; ')}`)
  return raw as ContentManifest
}

export const bundledManifest: ContentManifest = assertValidContentManifest(rawManifest)

export function packTotalBytes(pack: ContentPack): number {
  return pack.files.reduce((sum, file) => sum + file.bytes, 0)
}

export function getFieldPacks(manifest: ContentManifest, fieldIds: string[]): ContentPack[] {
  const packMap = new Map(manifest.packs.map(pack => [pack.id, pack] as const))
  const seen = new Set<string>()
  const result: ContentPack[] = []
  for (const fieldId of fieldIds) {
    const field = manifest.fields.find(item => item.id === fieldId)
    if (!field) continue
    for (const packId of field.packIds) {
      if (seen.has(packId)) continue
      seen.add(packId)
      const pack = packMap.get(packId)
      if (pack) result.push(pack)
    }
  }
  return result
}

export function getFieldTotalBytes(manifest: ContentManifest, fieldId: string): number {
  return getFieldPacks(manifest, [fieldId]).reduce((sum, pack) => sum + packTotalBytes(pack), 0)
}

export function getSelectedTotalBytes(manifest: ContentManifest, fieldIds: string[], modelId?: string | null): number {
  const packsBytes = getFieldPacks(manifest, fieldIds).reduce((sum, pack) => sum + packTotalBytes(pack), 0)
  const model = modelId ? manifest.models.find(item => item.id === modelId) : undefined
  return packsBytes + (model?.bytes ?? 0)
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB'
  const gb = 1024 ** 3
  const mb = 1024 ** 2
  if (bytes >= gb) return `${(bytes / gb).toFixed(2)} GB`
  if (bytes >= mb) return `${Math.max(1, Math.round(bytes / mb))} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

export const MODEL_TIER_EXPLANATION: Record<ContentModelTier, string> = {
  small: 'Fast on old PCs and uses minimal RAM (~0.5 GB download).',
  balanced: 'Good quality and speed for everyday study (~1.0 GB download).',
  high: 'Best answers; needs 8 GB RAM or more (~2.0 GB download).',
}

export const MODEL_TIER_DETAILS: Record<
  ContentModelTier,
  { name: string; ramNeeded: string; speedQuality: string; upgradeGain: string }
> = {
  small: {
    name: 'Small',
    ramNeeded: '2 GB+ RAM',
    speedQuality: 'Fastest replies on older PCs; shorter, simpler answers.',
    upgradeGain: 'Runs on almost any PC with minimal memory.',
  },
  balanced: {
    name: 'Balanced',
    ramNeeded: '4 GB+ RAM',
    speedQuality: 'Good everyday speed and clear explanations for study and writing.',
    upgradeGain: 'Better reasoning, clearer step-by-step explanations, and fewer mistakes.',
  },
  high: {
    name: 'High',
    ramNeeded: '8 GB+ RAM',
    speedQuality: 'Most accurate, detailed answers; needs 8 GB RAM or more.',
    upgradeGain: 'Strongest tutor quality for complex coding, maths, and science questions.',
  },
}

export type ProfileGoalId = 'learn' | 'study' | 'tools' | 'write'

export const PROFILE_GOALS: Array<{ id: ProfileGoalId; label: string; description: string }> = [
  { id: 'learn', label: 'Learn to code', description: 'Interactive lessons, flowcharts, and quizzes.' },
  { id: 'study', label: 'Study with the AI tutor', description: 'Ask questions on PDFs, notes, and offline books.' },
  { id: 'tools', label: 'Use the tools (PDF/image/video)', description: 'All 51 file tools work right away with nothing extra.' },
  { id: 'write', label: 'Write documents', description: 'Draft, rewrite, and export documents with local AI.' },
]

export type StartLanguageId =
  | 'html'
  | 'javascript'
  | 'python'
  | 'java'
  | 'c'
  | 'cpp'
  | 'sql'
  | 'react'
  | 'excel'

export const START_LANGUAGES: Array<{
  id: StartLanguageId
  label: string
  included?: boolean
  comingSoonTag?: string
}> = [
  { id: 'html', label: 'HTML & CSS', included: true },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'python', label: 'Python', comingSoonTag: 'runs code in Prism after a one-click download - coming soon' },
  { id: 'java', label: 'Java', comingSoonTag: 'runs code in Prism after a one-click download - coming soon' },
  { id: 'c', label: 'C', comingSoonTag: 'runs code in Prism after a one-click download - coming soon' },
  { id: 'cpp', label: 'C++', comingSoonTag: 'runs code in Prism after a one-click download - coming soon' },
  { id: 'sql', label: 'SQL' },
  { id: 'react', label: 'React' },
  { id: 'excel', label: 'Excel' },
]

/**
 * Recommends a model tier from total physical RAM.
 * Uses decimal GB thresholds (4 GB / 8 GB) so real 8 GB PCs with shared iGPU memory still qualify for High.
 */
export function recommendModelTier(totalRamBytes: number): ContentModelTier {
  if (totalRamBytes > 0 && totalRamBytes < 4_000_000_000) return 'small'
  if (totalRamBytes >= 8_000_000_000) return 'high'
  return 'balanced'
}

export function recommendModelId(
  manifest: ContentManifest,
  totalRamBytes: number,
  goals?: ProfileGoalId[],
): string {
  if (goals && goals.length > 0 && !goals.some(g => g === 'study' || g === 'learn' || g === 'write')) {
    return ''
  }
  const tier = recommendModelTier(totalRamBytes)
  const match = manifest.models.find(m => m.tier === tier)
  return match?.id ?? manifest.models[0]?.id ?? ''
}

export interface CapabilityPlan {
  selectedModel: ContentModel | null
  modelAlreadyInstalled: boolean
  packs: ContentPack[]
  packsToDownload: ContentPack[]
  fieldSummaries: Array<{ field: ContentField; bytes: number; packCount: number }>
  totalSelectedBytes: number
  downloadBytes: number
  targets: Array<{ kind: 'model' | 'pack'; id: string }>
  upgradeModels: Array<{ model: ContentModel; deltaBytes: number }>
  suggestedFields: Array<{ field: ContentField; bytes: number }>
}

const TIER_ORDER: Record<ContentModelTier, number> = { small: 0, balanced: 1, high: 2 }

export function buildCapabilityPlan(
  manifest: ContentManifest,
  options: {
    fieldIds: string[]
    modelId: string | null | undefined
    installedModelIds?: ReadonlySet<string>
    installedPackIds?: ReadonlySet<string>
  },
): CapabilityPlan {
  const installedModels = options.installedModelIds ?? new Set<string>()
  const installedPacks = options.installedPackIds ?? new Set<string>()
  const selectedModel = options.modelId
    ? manifest.models.find(m => m.id === options.modelId) ?? null
    : null
  const modelAlreadyInstalled = selectedModel ? installedModels.has(selectedModel.id) : false
  const packs = getFieldPacks(manifest, options.fieldIds)
  const packsToDownload = packs.filter(p => !installedPacks.has(p.id))

  const fieldSummaries = options.fieldIds
    .map(id => manifest.fields.find(f => f.id === id))
    .filter((f): f is ContentField => Boolean(f))
    .map(field => ({
      field,
      bytes: getFieldTotalBytes(manifest, field.id),
      packCount: field.packIds.length,
    }))

  const totalSelectedBytes = getSelectedTotalBytes(
    manifest,
    options.fieldIds,
    selectedModel?.id ?? null,
  )
  const downloadBytes =
    (selectedModel && !modelAlreadyInstalled ? selectedModel.bytes : 0) +
    packsToDownload.reduce((sum, pack) => sum + packTotalBytes(pack), 0)

  const targets: Array<{ kind: 'model' | 'pack'; id: string }> = []
  if (selectedModel && !modelAlreadyInstalled) {
    targets.push({ kind: 'model', id: selectedModel.id })
  }
  for (const pack of packsToDownload) {
    targets.push({ kind: 'pack', id: pack.id })
  }

  const currentRank = selectedModel ? TIER_ORDER[selectedModel.tier] : -1
  const upgradeModels = manifest.models
    .filter(m => TIER_ORDER[m.tier] > currentRank)
    .sort((a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier])
    .map(model => ({
      model,
      deltaBytes: Math.max(0, model.bytes - (selectedModel?.bytes ?? 0)),
    }))

  const selectedFieldSet = new Set(options.fieldIds)
  const suggestedFields = manifest.fields
    .filter(f => !selectedFieldSet.has(f.id))
    .map(field => ({ field, bytes: getFieldTotalBytes(manifest, field.id) }))

  return {
    selectedModel,
    modelAlreadyInstalled,
    packs,
    packsToDownload,
    fieldSummaries,
    totalSelectedBytes,
    downloadBytes,
    targets,
    upgradeModels,
    suggestedFields,
  }
}
