// End-to-end test of Prism's signed auto-update using the REAL prism.exe, a local fake update feed
// (PRISM_UPDATE_URL) and a throwaway signing key (PRISM_UPDATE_PUBKEY). Nothing touches GitHub or
// the owner's real install: every scenario runs from a temp "install" folder with its own profile.
//
// usage: node scripts/e2e-update.mjs [prism-0.2.0.exe] [prism-0.2.1.exe]
// The 0.2.1 exe is the same app built with Cargo.toml version 0.2.1 (see docs/HANDOFF.md).
import { spawn, spawnSync } from 'node:child_process'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { BlobReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js'

const exe020 = resolve(process.argv[2] ?? 'src-tauri/target/release/prism.exe')
const exe021 = resolve(process.argv[3] ?? join(process.env.USERPROFILE, 'prism-test-assets', 'prism-0.2.1.exe'))
for (const p of [exe020, exe021]) if (!existsSync(p)) throw new Error(`Missing ${p}`)
const sleep = ms => new Promise(r => setTimeout(r, ms))
const sha256 = buf => createHash('sha256').update(buf).digest()
const hash020 = sha256(readFileSync(exe020)).toString('hex')
const hash021 = sha256(readFileSync(exe021)).toString('hex')
const scratch = mkdtempSync(join(tmpdir(), 'prism-e2e-update-'))
const install = join(scratch, 'Prism Install') // a path with a space, like Program Files
const installExe = join(install, 'prism.exe')
mkdirSync(install, { recursive: true })
const results = []
const ok = (name, detail = '') => { results.push(true); console.log(`PASS  ${name}${detail ? '  ' + detail : ''}`) }
const fail = (name, detail) => { results.push(false); console.log(`FAIL  ${name}  ${detail}`) }
const only = process.env.E2E_ONLY ? new RegExp(process.env.E2E_ONLY, 'i') : null
async function check(name, fn) {
  if (only && !only.test(name)) return
  try { ok(name, (await fn()) ?? '') } catch (e) { fail(name, String(e.message ?? e).slice(0, 1500)) }
}

// ---- signing + fake feed -------------------------------------------------------------------
const good = generateKeyPairSync('ed25519')
const other = generateKeyPairSync('ed25519')
const pubHex = Buffer.from(good.publicKey.export({ format: 'jwk' }).x, 'base64url').toString('hex')
async function makeZip(version, exeBytes, extra = []) {
  const zw = new ZipWriter(new Uint8ArrayWriter())
  await zw.add('prism.exe', new BlobReader(new Blob([exeBytes])), { useWebWorkers: false })
  await zw.add('update-info.json', new BlobReader(new Blob([JSON.stringify({ version })])), { useWebWorkers: false })
  for (const [name, data] of extra) await zw.add(name, new BlobReader(new Blob([data])), { useWebWorkers: false })
  return Buffer.from(await zw.close())
}
function feedFor(version, zip, key = good.privateKey, notes = `Notes for ${version}\n- faster\n- fixes`) {
  const digest = sha256(zip)
  return { version, notes, url: `${base}/prism-update-${version}.zip`, bytes: zip.length, sha256: digest.toString('hex'), signature: sign(null, digest, key).toString('hex'), minVersion: '0.2.0' }
}
let feedJson = null
let zipBytes = new Map()
const requests = []
const server = createServer((req, res) => {
  requests.push(req.url)
  if (req.url === '/latest.json' && feedJson) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(feedJson)); return }
  const m = /^\/(prism-update-[\d.]+\.zip)$/.exec(req.url)
  if (m && zipBytes.has(m[1])) { const b = zipBytes.get(m[1]); res.writeHead(200, { 'Content-Length': b.length }); res.end(b); return }
  res.writeHead(404); res.end()
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${server.address().port}`
const deadBase = await new Promise(r => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const u = `http://127.0.0.1:${s.address().port}`; s.close(() => r(u)) }) })

// ---- app control ---------------------------------------------------------------------------
const cim = script => spawnSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' }).stdout.trim()
const running = () => cim(`(Get-CimInstance Win32_Process -Filter "Name='prism.exe'" | Where-Object { $_.ExecutablePath -eq '${installExe.replace(/'/g, "''")}' } | Measure-Object).Count`) | 0
function killInstall() {
  cim(`Get-CimInstance Win32_Process -Filter "Name='prism.exe'" | Where-Object { $_.ExecutablePath -eq '${installExe.replace(/'/g, "''")}' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`)
  cim(`Get-CimInstance Win32_Process | Where-Object { $_.Name -in 'llama-server.exe','kiwix-serve.exe' -and $_.ExecutablePath -like '${scratch.replace(/'/g, "''")}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`)
}
let portCounter = 9500
async function attach(port, wantVersion, timeoutMs = 90000) {
  const end = Date.now() + timeoutMs
  while (Date.now() < end) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
      const page = pages.find(p => p.type === 'page')
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl)
        await new Promise((o, f) => { ws.onopen = o; ws.onerror = f })
        let id = 0
        const pend = new Map()
        const errors = []
        const closed = new Promise(r => { ws.onclose = r })
        ws.onmessage = ({ data }) => {
          const msg = JSON.parse(data)
          if (msg.id && pend.has(msg.id)) { pend.get(msg.id)(msg); pend.delete(msg.id) }
          if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text)
        }
        const send = (method, params = {}) => new Promise(o => { const n = ++id; pend.set(n, o); ws.send(JSON.stringify({ id: n, method, params })) })
        await send('Runtime.enable')
        const ev = async (expression, t = 60000) => {
          const r = await Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), sleep(t).then(() => ({ timeout: true }))])
          if (r.timeout) throw new Error('evaluate timed out')
          if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text)
          return r.result?.result?.value
        }
        await ev(HELPERS)
        const api = { ev, errors, closed, close: () => { try { ws.close() } catch {} } }
        if (!wantVersion) return api
        const v = await ev(`(async () => { await __nav('Settings'); const el = await __wait(() => document.querySelector('[data-testid="app-version"]'), 8000).catch(() => null); return el ? el.textContent : null })()`).catch(() => null)
        if (v === wantVersion) return api
        api.close()
      }
    } catch {}
    await sleep(700)
  }
  throw new Error(`Prism ${wantVersion ?? ''} did not appear on port ${port}`)
}
const HELPERS = `
window.__sleep = (ms = 250) => new Promise(r => setTimeout(r, ms));
window.__wait = async (fn, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await __sleep(150); } throw new Error('UI wait timed out'); };
window.__nav = async (label) => { const b = [...document.querySelectorAll('nav[aria-label="Workspace"] button, .sidebar-bottom button')].find(x => x.textContent.trim() === label); if (!b) throw new Error('No nav button: ' + label); b.click(); await __sleep(400); };
window.__panel = async () => { await __nav('Settings'); return await __wait(() => document.querySelector('[aria-label="About and updates"]'), 15000); };
window.__press = async (panel, text) => { const b = await __wait(() => [...panel.querySelectorAll('button')].find(x => x.textContent.includes(text) && !x.disabled), 20000); b.click(); };
true`

async function launch(name, { feedUrl, exeSource = exe020, keepData = false } = {}) {
  killInstall()
  await sleep(500)
  for (let i = 0; i < 20; i++) { try { copyFileSync(exeSource, installExe); break } catch { await sleep(500) } }
  const dir = join(scratch, name)
  if (!keepData) rmSync(dir, { recursive: true, force: true })
  const data = join(dir, 'data'), web = join(dir, 'web'), engines = join(dir, 'engines')
  for (const d of [data, web, engines]) mkdirSync(d, { recursive: true })
  const port = ++portCounter
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('PRISM_'))),
    PRISM_ENGINE_DIR: engines, PRISM_CONTENT_DATA_DIR: data, ...(feedUrl ? { PRISM_UPDATE_URL: feedUrl, PRISM_UPDATE_PUBKEY: pubHex } : {}),
    WEBVIEW2_USER_DATA_FOLDER: web, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
  }
  const proc = spawn(installExe, [], { env, stdio: 'ignore', cwd: install })
  const cdp = await attach(port, '0.2.0')
  return { cdp, data, port, proc }
}
const settingsPanel = cdp => cdp.ev(`(async () => { const p = await __panel(); return p.textContent.length })()`)
const clickCheck = (cdp) => cdp.ev(`(async () => { const p = await __panel(); await __press(p, 'Check for app updates'); return true })()`)
const panelText = (cdp, waitFor) => cdp.ev(`(async () => { const p = await __panel(); ${waitFor ? `await __wait(() => ${waitFor}, 30000);` : ''} return p.textContent })()`)

try {
  if (process.env.PRISM_LIVE_UPDATE) {
    // LIVE: the real app with the real embedded key talks to the real GitHub 'app-feed' release.
    // Run after publishing a newer test update there (see docs/NIGHT-LOG.md). PRISM_LIVE_UPDATE=<expected new version>
    const want = process.env.PRISM_LIVE_UPDATE
    await check(`LIVE: real GitHub feed offers ${want}; update installs through the real UI and Prism restarts as ${want}`, async () => {
      const { cdp, data, port } = await launch('live', { feedUrl: null })
      await clickCheck(cdp)
      const t = await panelText(cdp, `p.textContent.includes('Prism ${want} is available') || p.querySelector('[role="alert"]')`)
      if (!t.includes(`Prism ${want} is available`)) throw new Error('feed did not offer ' + want + ': ' + t.slice(0, 300))
      const t0 = Date.now()
      await cdp.ev(`(async () => { const p = await __panel(); await __press(p, 'Update to ${want}'); await __wait(() => [...p.querySelectorAll('button')].find(b => b.textContent.includes('Restart to finish update')), 120000) })()`)
      const dl = ((Date.now() - t0) / 1000).toFixed(1)
      await cdp.ev(`(async () => { const p = await __panel(); await __press(p, 'Restart to finish update'); return true })()`)
      await Promise.race([cdp.closed, sleep(20000)])
      const next = await attach(port, want, 120000)
      try {
        const banner = await next.ev(`(async () => { const p = await __panel(); return await __wait(() => p.querySelector('.update-result')?.textContent, 30000) })()`)
        if (!banner.includes(want)) throw new Error('banner: ' + banner)
        await next.ev(`(async () => { const p = await __panel(); await __press(p, 'Check for app updates'); await __wait(() => p.textContent.includes('latest version') || p.textContent.includes('is available'), 30000) })()`)
        return `updated to ${want}; download+verify ${dl}s; total ${((Date.now() - t0) / 1000).toFixed(1)}s; exe sha256 ${sha256(readFileSync(installExe)).toString('hex').slice(0, 12)}`
      } finally { next.close(); killInstall() }
    })
  } else {
  // 1. Offline: the quiet daily check stays silent; the manual check explains in plain words.
  await check('Offline: quiet check is silent, manual check gives a friendly message', async () => {
    const { cdp, data } = await launch('s1', { feedUrl: deadBase })
    try {
      await sleep(9000)
      const quiet = await cdp.ev(`(async () => { const p = await __panel(); return { alerts: p.querySelectorAll('[role="alert"]').length, card: p.textContent.includes('is available'), attempted: Boolean(localStorage.getItem('prism.update.lastAttempt')) } })()`)
      if (quiet.alerts || quiet.card) throw new Error('quiet check was not silent: ' + JSON.stringify(quiet))
      if (!quiet.attempted) throw new Error('the daily check never ran')
      await clickCheck(cdp)
      const text = await cdp.ev(`(async () => { const p = await __panel(); const a = await __wait(() => p.querySelector('[role="alert"]'), 20000); return a.textContent })()`)
      if (!/internet connection/i.test(text) || /\.rs|panicked|undefined/i.test(text)) throw new Error('unfriendly message: ' + text)
      const tools = await cdp.ev(`(async () => { await __nav('Tools hub'); return Boolean(await __wait(() => document.querySelector('.tool-card'), 10000)) })()`)
      if (!tools) throw new Error('tools did not open offline')
      if (cdp.errors.length) throw new Error('page errors: ' + cdp.errors.join(' | '))
      return text
    } finally { cdp.close(); killInstall() }
  })

  // 2. A newer signed version is offered with its notes and size; nothing installs by itself.
  await check('Newer version is offered with notes; nothing installs until Update is pressed', async () => {
    const zip = await makeZip('0.2.1', readFileSync(exe021))
    zipBytes = new Map([['prism-update-0.2.1.zip', zip]]); feedJson = feedFor('0.2.1', zip)
    const { cdp } = await launch('s2', { feedUrl: base })
    try {
      await clickCheck(cdp)
      const text = await panelText(cdp, `p.textContent.includes('Prism 0.2.1 is available')`)
      if (!text.includes('faster') || !/MB|KB/.test(text) || !text.includes('Update to 0.2.1')) throw new Error('card incomplete: ' + text.slice(0, 300))
      const dot = await cdp.ev(`Boolean(document.querySelector('.sidebar-bottom .nav-dot'))`)
      if (!dot) throw new Error('no update dot on the Settings item')
      if (sha256(readFileSync(installExe)).toString('hex') !== hash020) throw new Error('exe changed before pressing Update')
      return 'offered 0.2.1'
    } finally { cdp.close(); killInstall() }
  })

  // 3-5. Refusals: wrong signature, corrupted bytes, downgrade / same version.
  await check('Bad signature is refused with a clear message and nothing is installed', async () => {
    const zip = await makeZip('0.2.1', readFileSync(exe021))
    zipBytes = new Map([['prism-update-0.2.1.zip', zip]]); feedJson = feedFor('0.2.1', zip, other.privateKey)
    const { cdp, data } = await launch('s3', { feedUrl: base })
    try {
      await clickCheck(cdp)
      const err = await cdp.ev(`(async () => { const p = await __panel(); await __press(p, 'Update to 0.2.1'); const a = await __wait(() => p.querySelector('[role="alert"]'), 60000); return a.textContent })()`)
      if (!/not signed by Prism/i.test(err)) throw new Error('wrong message: ' + err)
      const left = existsSync(join(data, 'updates')) ? readdirSync(join(data, 'updates')).filter(f => f.endsWith('.zip') || f.endsWith('.part')) : []
      if (left.length) throw new Error('refused file was kept: ' + left)
      if (sha256(readFileSync(installExe)).toString('hex') !== hash020) throw new Error('exe was replaced')
      return err
    } finally { cdp.close(); killInstall() }
  })
  await check('Corrupted download is refused (checksum mismatch)', async () => {
    const zip = await makeZip('0.2.1', readFileSync(exe021))
    const damaged = Buffer.from(zip); damaged[Math.floor(damaged.length / 2)] ^= 0xff
    zipBytes = new Map([['prism-update-0.2.1.zip', damaged]]); feedJson = feedFor('0.2.1', zip)
    const { cdp } = await launch('s4', { feedUrl: base })
    try {
      await clickCheck(cdp)
      const err = await cdp.ev(`(async () => { const p = await __panel(); await __press(p, 'Update to 0.2.1'); const a = await __wait(() => p.querySelector('[role="alert"]'), 60000); return a.textContent })()`)
      if (!/damaged/i.test(err)) throw new Error('wrong message: ' + err)
      if (sha256(readFileSync(installExe)).toString('hex') !== hash020) throw new Error('exe was replaced')
      return err
    } finally { cdp.close(); killInstall() }
  })
  for (const version of ['0.2.0', '0.1.0']) {
    await check(`Feed advertising ${version} (same or older) is not offered`, async () => {
      const zip = await makeZip(version, readFileSync(exe021))
      zipBytes = new Map([[`prism-update-${version}.zip`, zip]]); feedJson = feedFor(version, zip)
      const { cdp } = await launch('s5', { feedUrl: base })
      try {
        await clickCheck(cdp)
        const text = await panelText(cdp, `p.textContent.includes('latest version')`)
        if (text.includes('Update to')) throw new Error('offered a downgrade')
        return 'not offered'
      } finally { cdp.close(); killInstall() }
    })
  }

  // 6. Apply: download, Restart, helper replaces prism.exe, new version runs, user data is kept.
  await check('Update applied: version changes after restart, user data kept, backup cleaned', async () => {
    const zip = await makeZip('0.2.1', readFileSync(exe021))
    zipBytes = new Map([['prism-update-0.2.1.zip', zip]]); feedJson = feedFor('0.2.1', zip)
    const { cdp, data, port } = await launch('s6', { feedUrl: base })
    writeFileSync(join(data, 'keep-me.txt'), 'user data')
    await cdp.ev(`localStorage.setItem('e2e-keep', 'yes')`)
    await sleep(7000) // WebView2 saves local storage a few seconds after it changes
    await clickCheck(cdp)
    try {
      await cdp.ev(`(async () => { const p = await __panel(); await __press(p, 'Update to 0.2.1'); await __wait(() => [...p.querySelectorAll('button')].find(b => b.textContent.includes('Restart to finish update')), 90000) })()`)
    } catch (e) {
      throw new Error(e.message + ' | panel: ' + (await panelText(cdp)).slice(0, 500) + ' | updates dir: ' + (existsSync(join(data, 'updates')) ? readdirSync(join(data, 'updates')).join(',') : 'none'))
    }
    const t0 = Date.now()
    await cdp.ev(`(async () => { const p = await __panel(); await __press(p, 'Restart to finish update'); return true })()`)
    await Promise.race([cdp.closed, sleep(20000)])
    let next
    try { next = await attach(port, '0.2.1', 120000) } catch (e) {
      const log = join(data, 'update.log'); throw new Error(e.message + ' | helper log: ' + (existsSync(log) ? readFileSync(log, 'utf8') : '(none)') + ' | exe running=' + running() + ' exeHash=' + sha256(readFileSync(installExe)).toString('hex').slice(0, 8) + ' install=' + readdirSync(install).join(','))
    }
    try {
      let banner
      try { banner = await next.ev(`(async () => { const p = await __panel(); return await __wait(() => p.querySelector('.update-result')?.textContent, 15000) })()`) } catch (e) {
        const rp = join(data, 'update-result.json'), lp = join(data, 'update.log')
        throw new Error('no banner | panel=' + (await panelText(next)).slice(0, 40) + ' | result=' + (existsSync(rp) ? readFileSync(rp, 'utf8') : 'none') + ' | log=' + (existsSync(lp) ? readFileSync(lp, 'utf8') : 'none'))
      }
      if (!/updated to version 0\.2\.1/i.test(banner)) throw new Error('banner: ' + banner)
      const kept = await next.ev(`localStorage.getItem('e2e-keep')`)
      if (kept !== 'yes') throw new Error('browser data lost')
      if (!existsSync(join(data, 'keep-me.txt'))) throw new Error('data file lost')
      if (sha256(readFileSync(installExe)).toString('hex') !== hash021) throw new Error('installed exe is not the 0.2.1 build')
      await sleep(1500)
      if (existsSync(join(install, '.prism-update-backup'))) throw new Error('backup folder was not cleaned up')
      if (existsSync(join(data, 'updates', 'stage'))) throw new Error('stage folder was not cleaned up')
      // The update is not offered again once installed.
      await next.ev(`(async () => { const p = await __panel(); await __press(p, 'Check for app updates'); await __wait(() => p.textContent.includes('latest version'), 30000) })()`)
      return `0.2.1 running after ${((Date.now() - t0) / 1000).toFixed(1)}s`
    } finally { next.close(); killInstall() }
  })

  // 7. Rollback: a signed update whose program cannot start puts the old Prism back.
  await check('Rollback: an update that fails to start restores the previous version', async () => {
    const bad = readFileSync('C:\\Windows\\System32\\whoami.exe')
    const zip = await makeZip('0.2.2', bad)
    zipBytes = new Map([['prism-update-0.2.2.zip', zip]]); feedJson = feedFor('0.2.2', zip)
    const { cdp, data, port } = await launch('s7', { feedUrl: base })
    await clickCheck(cdp)
    await cdp.ev(`(async () => { const p = await __panel(); await __press(p, 'Update to 0.2.2'); await __wait(() => [...p.querySelectorAll('button')].find(b => b.textContent.includes('Restart to finish update')), 90000) })()`)
    await cdp.ev(`(async () => { const p = await __panel(); await __press(p, 'Restart to finish update'); return true })()`)
    await Promise.race([cdp.closed, sleep(20000)])
    const next = await attach(port, '0.2.0', 120000)
    try {
      const banner = await next.ev(`(async () => { const p = await __panel(); return await __wait(() => p.querySelector('.update-result.warn')?.textContent, 20000) })()`)
      if (!/went back to the previous version/i.test(banner)) throw new Error('banner: ' + banner)
      if (sha256(readFileSync(installExe)).toString('hex') !== hash020) throw new Error('old exe was not restored')
      await sleep(1500)
      if (existsSync(join(install, '.prism-update-backup'))) throw new Error('backup folder left behind')
      return banner
    } finally { next.close(); killInstall() }
  })

  // 8. All-users style install (folder Prism cannot write to): Prism says so and offers the installer.
  await check('Read-only install folder: clear message and installer button, no self-update', async () => {
    const zip = await makeZip('0.2.1', readFileSync(exe021))
    zipBytes = new Map([['prism-update-0.2.1.zip', zip]]); feedJson = feedFor('0.2.1', zip)
    const user = process.env.USERNAME
    const dir = join(scratch, 'ro-install'); mkdirSync(dir, { recursive: true })
    const roExe = join(dir, 'prism.exe'); copyFileSync(exe020, roExe)
    const deny = spawnSync('icacls', [dir, '/deny', `${user}:(OI)(CI)(WD,AD)`], { encoding: 'utf8' })
    if (deny.status !== 0) throw new Error('could not make the folder read-only: ' + deny.stdout)
    const data = join(scratch, 's8-data'), web = join(scratch, 's8-web'), engines = join(scratch, 's8-eng')
    for (const d of [data, web, engines]) mkdirSync(d, { recursive: true })
    const port = ++portCounter
    const proc = spawn(roExe, [], { stdio: 'ignore', cwd: dir, env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('PRISM_'))), PRISM_ENGINE_DIR: engines, PRISM_CONTENT_DATA_DIR: data, PRISM_UPDATE_URL: base, PRISM_UPDATE_PUBKEY: pubHex, WEBVIEW2_USER_DATA_FOLDER: web, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` } })
    let cdp
    try {
      cdp = await attach(port, '0.2.0')
      await clickCheck(cdp)
      const text = await panelText(cdp, `p.textContent.includes('Prism 0.2.1 is available')`)
      if (!/administrator rights|installed for all users/i.test(text) || !text.includes('Open download page')) throw new Error('message missing: ' + text.slice(0, 400))
      if (text.includes('Update to 0.2.1')) throw new Error('self-update button shown for a read-only folder')
      return 'installer offered'
    } finally {
      cdp?.close(); proc.kill()
      spawnSync('icacls', [dir, '/remove:d', user])
      await sleep(500)
    }
  })
  }
} finally {
  killInstall()
  server.close()
  await sleep(500)
  try { rmSync(scratch, { recursive: true, force: true }) } catch {}
}
const failed = results.filter(r => !r).length
console.log(`\n${results.length - failed}/${results.length} update checks passed`)
process.exit(failed ? 1 : 0)
