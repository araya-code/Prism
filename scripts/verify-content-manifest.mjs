#!/usr/bin/env node
// Verify src/content-manifest.json against the GitHub release assets, and every direct Kiwix
// file (Wikipedia by topic) against Kiwix itself: HEAD with redirects followed (size, final host is
// HTTPS) and <url>.sha256 (must equal the pinned SHA-256 and name the same file).
// Usage: node scripts/verify-content-manifest.mjs            (GitHub + Kiwix)
//        node scripts/verify-content-manifest.mjs --kiwix-only
// Token sources (first present wins, never printed):
//   1. process.env.GH_TOKEN
//   2. file whose path is in process.env.GH_TOKEN_FILE
//   3. none: the repository is public, so unauthenticated requests work (lower rate limit)
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = 'arjunsinghmehrsort-cell/Prism'
const MAX_ASSET_BYTES = 2147483648
const DEFAULT_TOKEN_FILE = ''

const scriptDir = dirname(fileURLToPath(import.meta.url))
const manifestPath = join(scriptDir, '..', 'src', 'content-manifest.json')

function readToken() {
  const fromEnv = (process.env.GH_TOKEN ?? '').trim()
  if (fromEnv) return fromEnv
  const filePath = (process.env.GH_TOKEN_FILE ?? '').trim() || DEFAULT_TOKEN_FILE
  try {
    if (filePath && existsSync(filePath)) {
      const value = readFileSync(filePath, 'utf8').trim()
      if (value) return value
    }
  } catch {
    // Fall through unauthenticated; the API call will fail loudly if auth is required.
  }
  return ''
}

function releaseTagFromManifest(manifest) {
  try {
    const url = new URL(manifest.releaseBaseUrl)
    const segments = url.pathname.split('/').filter(Boolean)
    const downloadIndex = segments.indexOf('download')
    if (downloadIndex >= 0 && segments[downloadIndex + 1]) {
      return decodeURIComponent(segments[downloadIndex + 1])
    }
    if (segments.length > 0) return decodeURIComponent(segments[segments.length - 1])
  } catch {
    // Fall through to the default.
  }
  return 'content-v1'
}

async function githubFetch(url, token) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'prism-verify-content-manifest',
  }
  if (token) headers.Authorization = `Bearer ${token}`
  const response = await fetch(url, { headers })
  if (!response.ok) {
    let detail = ''
    try {
      const body = await response.text()
      if (body) detail = `: ${body.slice(0, 300)}`
    } catch {
      // Ignore body read errors.
    }
    throw new Error(`GET ${url} failed with HTTP ${response.status}${detail}`)
  }
  return response
}

function nextLinkUrl(linkHeader) {
  if (!linkHeader) return null
  for (const part of linkHeader.split(',')) {
    const match = part.match(/<([^>]+)>;\s*rel="next"/)
    if (match) return match[1]
  }
  return null
}

async function fetchAllAssets(release, token) {
  let assetsUrl = release.assets_url
  if (!assetsUrl && release.id != null) {
    assetsUrl = `https://api.github.com/repos/${REPO}/releases/${release.id}/assets`
  }
  if (!assetsUrl) throw new Error('Release response did not include assets_url or id; cannot list assets.')

  const assets = []
  let url = new URL(assetsUrl)
  url.searchParams.set('per_page', '100')
  url.searchParams.set('page', '1')
  let nextUrl = url.toString()

  while (nextUrl) {
    const response = await githubFetch(nextUrl, token)
    const batch = await response.json()
    if (!Array.isArray(batch)) throw new Error(`Expected an asset array from ${nextUrl}`)
    assets.push(...batch)
    const linkNext = nextLinkUrl(response.headers.get('link'))
    if (linkNext) {
      nextUrl = linkNext
    } else if (batch.length >= 100) {
      const u = new URL(nextUrl)
      const page = Number(u.searchParams.get('page') ?? '1') + 1
      u.searchParams.set('per_page', '100')
      u.searchParams.set('page', String(page))
      nextUrl = u.toString()
    } else {
      nextUrl = null
    }
  }
  return assets
}

const KIWIX_PREFIX = 'https://download.kiwix.org/zim/'

async function fetchWithRetry(url, init, tries = 3) {
  let lastError
  for (let i = 0; i < tries; i += 1) {
    try {
      const response = await fetch(url, { redirect: 'follow', ...init, headers: { 'User-Agent': 'prism-verify-content-manifest', ...(init?.headers ?? {}) } })
      if (response.status >= 500 && i < tries - 1) throw new Error(`HTTP ${response.status}`)
      return response
    } catch (error) {
      lastError = error
      await new Promise((resolve) => setTimeout(resolve, 1500 * (i + 1)))
    }
  }
  throw lastError
}

/** Live check of one Kiwix file. Returns an error string or null. */
async function checkKiwixFile(file) {
  const url = file.url
  if (typeof url !== 'string' || !url.startsWith(KIWIX_PREFIX) || !url.endsWith(`/${file.name}`)) {
    return `url ${JSON.stringify(url)} is not ${KIWIX_PREFIX}.../${file.name}`
  }
  if (file.parts !== undefined) return 'a Kiwix file cannot have parts'
  const head = await fetchWithRetry(url, { method: 'HEAD' })
  if (head.status !== 200) return `HEAD ${url} -> HTTP ${head.status}`
  const finalUrl = new URL(head.url)
  if (finalUrl.protocol !== 'https:') return `redirect ended on a non-HTTPS address ${head.url}`
  if (!finalUrl.pathname.endsWith(`/${file.name}`)) return `redirect ended on another file ${head.url}`
  const length = Number(head.headers.get('content-length'))
  if (length !== file.bytes) return `size ${length} on ${finalUrl.host} !== manifest ${file.bytes}`
  const shaResponse = await fetchWithRetry(`${url}.sha256`, {})
  if (shaResponse.status !== 200) return `${url}.sha256 -> HTTP ${shaResponse.status}`
  const [hash, name] = (await shaResponse.text()).trim().split(/\s+/)
  if (hash?.toLowerCase() !== file.sha256) return `Kiwix SHA-256 ${hash} !== manifest ${file.sha256}`
  if (name && name.replace(/^\*/, '') !== file.name) return `.sha256 names ${name}, expected ${file.name}`
  return `OK via ${finalUrl.host}`
}

function main() {
  return (async () => {
    let failures = 0
    const fail = (message) => {
      failures += 1
      console.log(`  FAIL ${message}`)
    }

    let manifest
    try {
      manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    } catch (error) {
      console.error(`FAIL could not read/parse ${manifestPath}: ${error.message}`)
      process.exitCode = 1
      return
    }

    if (!Array.isArray(manifest.models) || !Array.isArray(manifest.packs)) {
      console.error('FAIL manifest must contain models and packs arrays.')
      process.exitCode = 1
      return
    }

    const kiwixFiles = []
    for (const pack of manifest.packs) {
      for (const file of pack?.files ?? []) {
        if (file && file.url !== undefined) kiwixFiles.push({ pack, file })
      }
    }
    console.log(`Kiwix files (direct downloads): ${kiwixFiles.length}`)
    const kiwixResults = []
    for (let i = 0; i < kiwixFiles.length; i += 6) {
      const batch = kiwixFiles.slice(i, i + 6)
      kiwixResults.push(...(await Promise.all(batch.map(async ({ pack, file }) => {
        try {
          return { pack, file, result: await checkKiwixFile(file) }
        } catch (error) {
          return { pack, file, result: `could not reach Kiwix: ${error?.message ?? error}` }
        }
      }))))
    }
    let kiwixBytes = 0
    for (const { pack, file, result } of kiwixResults) {
      if (result.startsWith('OK')) {
        kiwixBytes += file.bytes
        console.log(`  OK ${pack.id}: ${file.name} (${file.bytes} bytes, sha256 matches Kiwix, ${result.slice(3)})`)
      } else {
        fail(`pack ${pack.id}: ${file.name}: ${result}`)
      }
    }
    console.log(`  Kiwix total: ${kiwixFiles.length} files, ${kiwixBytes} bytes verified`)
    console.log('')
    const kiwixNames = new Set(kiwixFiles.map(({ file }) => file.name))
    if (process.argv.includes('--kiwix-only')) {
      console.log(`Summary: kiwix files checked: ${kiwixFiles.length}, failures: ${failures}`)
      console.log(failures > 0 ? 'Result: FAIL' : 'Result: PASS')
      process.exitCode = failures > 0 ? 1 : 0
      return
    }

    const tag = releaseTagFromManifest(manifest)
    const token = readToken()
    console.log(`Verifying ${manifestPath}`)
    console.log(`Release tag: ${tag} (repo ${REPO})`)
    console.log(`Auth: ${token ? 'token supplied (value hidden)' : 'none (unauthenticated)'}`)

    let release
    let assets
    try {
      const releaseResponse = await githubFetch(
        `https://api.github.com/repos/${REPO}/releases/tags/${encodeURIComponent(tag)}`,
        token,
      )
      release = await releaseResponse.json()
      assets = await fetchAllAssets(release, token)
    } catch (error) {
      console.error(`FAIL could not fetch release/assets from GitHub: ${error.message}`)
      process.exitCode = 1
      return
    }

    const assetByName = new Map()
    for (const asset of assets) {
      if (asset && typeof asset.name === 'string') assetByName.set(asset.name, asset)
    }
    console.log(`Release assets fetched: ${assets.length}`)
    console.log('')

    const referenced = new Set()
    let entriesChecked = 0
    let partsChecked = 0

    function checkAsset(name, expectedBytes, expectedSha256, label) {
      referenced.add(name)
      const asset = assetByName.get(name)
      if (!asset) {
        fail(`${label}: missing release asset "${name}"`)
        return
      }
      if (asset.size !== expectedBytes) {
        fail(`${label}: asset "${name}" size ${asset.size} !== expected ${expectedBytes}`)
        return
      }
      const expectedDigest = `sha256:${expectedSha256}`
      if (asset.digest !== expectedDigest) {
        fail(`${label}: asset "${name}" digest ${JSON.stringify(asset.digest ?? null)} !== expected "${expectedDigest}"`)
        return
      }
      console.log(`  OK ${name} (${expectedBytes} bytes)`)
    }

    function checkEntry(entry, entryName, label) {
      entriesChecked += 1
      console.log(`${label}: ${entryName} (bytes=${entry.bytes})`)
      if ('parts' in entry && entry.parts !== undefined) {
        const parts = entry.parts
        if (!Array.isArray(parts) || parts.length === 0) {
          fail(`${label}: parts must be a non-empty array when present`)
          return
        }
        const sum = parts.reduce((total, part) => total + (typeof part?.bytes === 'number' ? part.bytes : 0), 0)
        if (sum !== entry.bytes) {
          fail(`${label}: sum of parts bytes (${sum}) !== entry bytes (${entry.bytes})`)
        }
        for (const [index, part] of parts.entries()) {
          partsChecked += 1
          const partLabel = `${label} part[${index}]`
          if (!part || typeof part.name !== 'string' || typeof part.bytes !== 'number' || typeof part.sha256 !== 'string') {
            fail(`${partLabel}: malformed part entry`)
            continue
          }
          if (part.bytes > MAX_ASSET_BYTES) {
            fail(`${partLabel} "${part.name}": part.bytes ${part.bytes} > ${MAX_ASSET_BYTES}`)
          }
          checkAsset(part.name, part.bytes, part.sha256, partLabel)
        }
      } else {
        if (!(entry.bytes < MAX_ASSET_BYTES)) {
          fail(`${label}: entry bytes ${entry.bytes} must be < ${MAX_ASSET_BYTES} when parts is absent`)
        }
        checkAsset(entryName, entry.bytes, entry.sha256, label)
      }
    }

    console.log('Models:')
    for (const model of manifest.models) {
      if (!model || typeof model.file !== 'string') {
        fail('model entry missing file name')
        continue
      }
      checkEntry(model, model.file, `model ${model.id ?? '(no id)'}`)
    }

    console.log('')
    console.log('Packs:')
    for (const pack of manifest.packs) {
      const packLabel = `pack ${pack?.id ?? '(no id)'}`
      if (!pack || !Array.isArray(pack.files)) {
        fail(`${packLabel}: missing files array`)
        continue
      }
      for (const file of pack.files) {
        if (!file || typeof file.name !== 'string') {
          fail(`${packLabel}: file entry missing name`)
          continue
        }
        if (file.url !== undefined) continue // checked against Kiwix above
        checkEntry(file, file.name, `${packLabel} file`)
      }
    }

    console.log('')
    console.log('Unexpected release assets:')
    let unexpected = 0
    for (const asset of assets) {
      if (!asset || typeof asset.name !== 'string') continue
      if (asset.name === 'content-manifest.json') continue
      if (kiwixNames.has(asset.name)) {
        console.log(`  note: "${asset.name}" is an older GitHub copy; Prism now downloads it from Kiwix`)
        continue
      }
      if (!referenced.has(asset.name)) {
        unexpected += 1
        fail(`unexpected release asset "${asset.name}" (${asset.size} bytes) is not referenced by the manifest`)
      }
    }
    if (unexpected === 0) console.log('  OK none')

    console.log('')
    console.log('Summary:')
    console.log(`  entries checked: ${entriesChecked}`)
    console.log(`  parts checked: ${partsChecked}`)
    console.log(`  release assets fetched: ${assets.length}`)
    console.log(`  failures: ${failures}`)
    if (failures > 0) {
      console.log('Result: FAIL')
      process.exitCode = 1
    } else {
      console.log('Result: PASS')
      process.exitCode = 0
    }
  })()
}

main().catch((error) => {
  console.error(`FAIL unexpected error: ${error?.message ?? error}`)
  process.exitCode = 1
})
