// Signs a Prism update zip and writes latest.json (the update feed file).
// usage: node scripts/sign-update.mjs <zip> <version> <downloadUrl> <notesFile|-> <minVersion> <outJson>
// The signature is ed25519 over the zip's raw SHA-256 digest (32 bytes), made with the private key that
// lives only outside the repo (C:\Users\<you>\Prism-secrets\update-signing.key, or $PRISM_UPDATE_KEY).
// The private key is read here and never printed.
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [zipPath, version, url, notesFile, minVersion, outJson] = process.argv.slice(2)
if (!zipPath || !version || !url || !outJson) {
  console.error('usage: node scripts/sign-update.mjs <zip> <version> <downloadUrl> <notesFile|-> <minVersion> <outJson>')
  process.exit(2)
}
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Bad version: ${version}`)
const keyPath = process.env.PRISM_UPDATE_KEY || join(process.env.USERPROFILE || process.env.HOME, 'Prism-secrets', 'update-signing.key')
const privateKey = createPrivateKey(readFileSync(keyPath, 'utf8'))

const zip = readFileSync(zipPath)
const digest = createHash('sha256').update(zip).digest()
const signature = sign(null, digest, privateKey)

// Self-check: the signature must verify against the public key that is embedded in the app.
const embeddedHex = readFileSync(new URL('../src-tauri/src/update-public-key.txt', import.meta.url), 'utf8').trim()
const spki = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(embeddedHex, 'hex')])
if (!process.env.PRISM_UPDATE_SKIP_EMBEDDED_CHECK && !verify(null, digest, createPublicKey({ key: spki, format: 'der', type: 'spki' }), signature)) {
  throw new Error('The signing key does not match the public key embedded in the app. Refusing to publish an update that no installed app would accept.')
}

const notes = notesFile && notesFile !== '-' ? readFileSync(notesFile, 'utf8').trim() : ''
const feed = {
  version,
  notes,
  url,
  bytes: statSync(zipPath).size,
  sha256: digest.toString('hex'),
  signature: signature.toString('hex'),
  minVersion: minVersion || '0.2.0',
}
writeFileSync(outJson, JSON.stringify(feed, null, 2) + '\n')
console.log(`Wrote ${outJson}: version ${version}, ${feed.bytes} bytes, sha256 ${feed.sha256}`)
