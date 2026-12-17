// Smoke test for an INSTALLED copy of Prism (the Lite or full installer's output).
// Launches the given prism.exe with NO engine override (so it must find prism-engines next to itself), an isolated
// WebView2 profile and an isolated content data folder, then checks: every engine is found, the real GitHub catalog
// loads, one small real download (the C reference library, ~1.3 MB) completes with a verified hash, and there are no page errors.
// usage: node scripts/installed-smoke.mjs <path-to-installed-prism.exe>
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const exe = resolve(process.argv[2] ?? '')
if (!existsSync(exe)) { console.error('usage: node scripts/installed-smoke.mjs <prism.exe>'); process.exit(2) }
const scratch = mkdtempSync(join(tmpdir(), 'prism-installed-'))
const port = 9463
const sleep = ms => new Promise(r => setTimeout(r, ms))
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('PRISM_')))
const app = spawn(exe, [], {
  cwd: dirname(exe),
  env: { ...env, PRISM_CONTENT_DATA_DIR: join(scratch, 'data'), PRISM_UPDATE_URL: 'http://127.0.0.1:9/', WEBVIEW2_USER_DATA_FOLDER: join(scratch, 'web'), WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` },
  stdio: 'ignore',
})
let ws, id = 0
const pending = new Map()
const errors = []
for (let i = 0; i < 60 && !ws; i++) {
  try {
    const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(p => p.type === 'page')
    if (page) {
      ws = new WebSocket(page.webSocketDebuggerUrl)
      await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail })
      ws.onmessage = ({ data }) => {
        const m = JSON.parse(data)
        if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
        if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text)
      }
    }
  } catch {}
  await sleep(500)
}
if (!ws) { app.kill(); throw new Error('no webview') }
const send = (method, params = {}) => new Promise(ok => { const n = ++id; pending.set(n, ok); ws.send(JSON.stringify({ id: n, method, params })) })
const ev = async (expression) => {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (res.result?.exceptionDetails) throw new Error(res.result.exceptionDetails.exception?.description ?? res.result.exceptionDetails.text)
  return res.result?.result?.value
}
await send('Runtime.enable')
const results = []
const check = async (name, fn, ok) => {
  let value, pass = false
  try { value = await fn(); pass = ok(value) } catch (e) { value = String(e.message ?? e) }
  results.push(pass)
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(value)?.slice(0, 220)}`)
}
const inv = (cmd, args = {}) => `window.__TAURI_INTERNALS__.invoke(${JSON.stringify(cmd)}, ${JSON.stringify(args)})`
try {
  await sleep(2500)
  await check('Window shows the Prism workspace', () => ev(`document.body.innerText.slice(0, 300)`), t => /Tools hub|Prism/.test(t))
  await check('Engines are found next to the installed exe (ffmpeg, qpdf, tesseract, kiwix, llama-server.exe)', () => ev(inv('engine_status')), s => s.qpdf && s.ffmpeg && s.tesseract && s.kiwix && existsSync(join(dirname(exe), 'prism-engines', 'llama-server.exe')))
  await check('Engine folder is the installed prism-engines', () => ev(inv('get_content_state')), s => s.engineDir.toLowerCase().startsWith(dirname(exe).toLowerCase()))
  await check('Real GitHub catalog loads', () => ev(inv('refresh_content_manifest')), m => Array.isArray(m.packs) && m.packs.length > 10)
  await ev(`window.__done = null; window.__TAURI_INTERNALS__.invoke('plugin:event|listen', { event: 'content-download-progress', target: { kind: 'Any' }, handler: window.__TAURI_INTERNALS__.transformCallback(e => { const p = e.payload; if (p.state === 'completed' || p.state === 'error') window.__done = p }) }); 0`)
  await ev(`${inv('start_content_download', { targets: [{ kind: 'pack', id: 'devdocs-c' }] })}.then(() => 0)`)
  let done = null
  for (let i = 0; i < 120 && !done; i++) { await sleep(1000); done = await ev(`window.__done`) }
  await check('Real download of a small pack completes (SHA-256 verified by the app)', async () => done, d => d && d.state === 'completed')
  await check('The pack is listed as installed', () => ev(inv('get_content_state')), s => s.installedPacks.some(p => p.id === 'devdocs-c') && !s.downloading)
  await check('No uncaught page errors', async () => errors, e => e.length === 0)
} finally {
  try { await send('Browser.close') } catch {}
  await sleep(1000)
  app.kill()
  await sleep(1000)
  try { rmSync(scratch, { recursive: true, force: true }) } catch {}
}
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} passed`)
process.exit(passed === results.length ? 0 : 1)
