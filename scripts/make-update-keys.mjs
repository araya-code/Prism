// Creates the ed25519 key pair used to sign Prism app updates.
// The PRIVATE key is written only to C:\Users\<you>\Prism-secrets\update-signing.key (outside the repo) and is never printed.
// The PUBLIC key (raw 32 bytes, hex) is written to src-tauri/src/update-public-key.txt and embedded in the app.
import { generateKeyPairSync } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const keyPath = process.env.PRISM_UPDATE_KEY || join(process.env.USERPROFILE || process.env.HOME, 'Prism-secrets', 'update-signing.key')
const pubPath = resolve('src-tauri/src/update-public-key.txt')

if (existsSync(keyPath)) {
  console.error(`A signing key already exists at ${keyPath}. Refusing to overwrite it (that would lock out installed apps from future updates).`)
  process.exit(1)
}
const { publicKey, privateKey } = generateKeyPairSync('ed25519')
mkdirSync(dirname(keyPath), { recursive: true })
writeFileSync(keyPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
const x = publicKey.export({ format: 'jwk' }).x
const hex = Buffer.from(x, 'base64url').toString('hex')
if (hex.length !== 64) throw new Error('Unexpected public key length')
writeFileSync(pubPath, hex + '\n')
console.log(`Private key saved to ${keyPath} (not printed). Public key written to ${pubPath}`)
console.log(`Public key: ${hex}`)
