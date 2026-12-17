// Visual + layout tour of every main Prism screen in the real app.
// Configurations: dark 1280x860, light 1280x860, narrow 760x580 (dark + light) and 125% zoom (Ctrl+Plus).
// For each screen it saves a PNG and runs automatic checks: horizontal overflow, elements poking outside
// the window, buttons without a label, empty visible text nodes like "undefined"/"NaN", and uncaught errors.
// usage: node scripts/ui-tour.mjs <outDir> [config ...]    configs: dark light narrow narrow-light zoom
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const out = resolve(process.argv[2] ?? 'shots-tour')
const want = process.argv.slice(3)
const exe = resolve(process.env.PRISM_TOUR_EXE ?? 'src-tauri/target/release/prism.exe')
const engines = join(process.env.USERPROFILE, 'prism-engines')
const scratch = mkdtempSync(join(tmpdir(), 'prism-tour-'))
mkdirSync(out, { recursive: true })
const port = 9461
const sleep = ms => new Promise(r => setTimeout(r, ms))
const app = spawn(exe, [], {
  env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('PRISM_'))), PRISM_ENGINE_DIR: engines, PRISM_CONTENT_DATA_DIR: join(scratch, 'data'), PRISM_UPDATE_URL: 'http://127.0.0.1:9/', WEBVIEW2_USER_DATA_FOLDER: join(scratch, 'web'), WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` },
  stdio: 'ignore',
})
let ws, id = 0
const pending = new Map()
const errors = []
for (let i = 0; i < 60 && !ws; i++) {
  try {
    const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
    const page = pages.find(p => p.type === 'page')
    if (page) {
      ws = new WebSocket(page.webSocketDebuggerUrl)
      await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail })
      ws.onmessage = ({ data }) => {
        const m = JSON.parse(data)
        if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
        if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text)
        if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '))
      }
    }
  } catch {}
  await sleep(500)
}
if (!ws) throw new Error('no webview')
const send = (method, params = {}) => new Promise(ok => { const n = ++id; pending.set(n, ok); ws.send(JSON.stringify({ id: n, method, params })) })
async function ev(expression, t = 60000) {
  const res = await Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), sleep(t).then(() => ({ timeout: true }))])
  if (res.timeout) throw new Error('evaluate timed out')
  if (res.result?.exceptionDetails) throw new Error(res.result.exceptionDetails.exception?.description ?? res.result.exceptionDetails.text)
  return res.result?.result?.value
}
await send('Runtime.enable'); await send('Page.enable')
const HELPERS = `
window.__sleep = (ms = 250) => new Promise(r => setTimeout(r, ms));
window.__wait = async (fn, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await __sleep(150) } throw new Error('wait timed out') };
window.__nav = async label => { const b = [...document.querySelectorAll('nav[aria-label="Workspace"] button, .sidebar-bottom button')].find(x => x.textContent.trim() === label); if (!b) throw new Error('no nav ' + label); b.click(); await __sleep(700) };
window.__learnHome = async () => { for (let i = 0; i < 3; i++) { const b = [...document.querySelectorAll('.text-button')].find(x => /All courses/.test(x.textContent)); if (!b) break; b.click(); await __sleep(400) } };
window.__lint = () => {
  const issues = []
  const vw = document.documentElement.clientWidth
  if (document.documentElement.scrollWidth > vw + 1) issues.push('page scrolls sideways: ' + document.documentElement.scrollWidth + ' > ' + vw)
  const seen = new Set()
  for (const el of document.querySelectorAll('main *, aside *')) {
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) continue
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || cs.display === 'none') continue
    if (el.closest('[hidden]')) continue
    if (r.right > vw + 2 && !el.closest('.sr-only') && cs.position !== 'fixed') { const k = el.tagName + '.' + el.className; if (!seen.has(k)) { seen.add(k); issues.push('outside window: <' + el.tagName.toLowerCase() + ' class="' + String(el.className).slice(0, 40) + '"> right=' + Math.round(r.right)) } }
  }
  for (const b of document.querySelectorAll('button, [role=button]')) {
    const r = b.getBoundingClientRect(); if (!r.width || b.closest('[hidden]')) continue
    if (!b.textContent.trim() && !b.getAttribute('aria-label') && !b.getAttribute('title') && !b.querySelector('img,svg[aria-label]')) issues.push('button without a name near: ' + (b.parentElement?.className || '').slice(0, 40))
  }
  const text = document.querySelector('main')?.innerText ?? ''
  for (const bad of ['undefined', 'NaN', '[object Object]', 'null']) if (new RegExp('\\\\b' + bad.replace(/[\\[\\]]/g, '\\\\$&') + '\\\\b').test(text)) issues.push('text contains "' + bad + '"')
  return issues
}
true`
await ev(HELPERS)

const screens = [
  ['tools', `await __nav('Tools hub')`],
  ['tool-merge-pdf', `await __nav('Tools hub'); [...document.querySelectorAll('.tool-card')].find(c => c.querySelector('strong')?.textContent === 'Merge PDF').click(); await __sleep(500)`],
  ['tool-video', `await __nav('Tools hub'); [...document.querySelectorAll('.tool-card')].find(c => c.querySelector('strong')?.textContent === 'Merge Videos').click(); await __sleep(500)`],
  ['command-bar', `await __nav('Tools hub'); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })); await __sleep(700)`],
  ['learn-home', `await __nav('Learn to code'); await __learnHome()`],
  ['learn-lesson', `await __nav('Learn to code'); await __learnHome(); await __wait(() => document.querySelector('.learn-card')); [...document.querySelectorAll('.learn-card')].find(c => c.querySelector('strong')?.textContent === 'Python').click(); await __sleep(900); document.querySelector('.learn-topics li button').click(); await __sleep(600)`],
  ['learn-quiz', `const s = [...document.querySelectorAll('.lesson-steps button')]; s.at(-1).click(); await __sleep(500); document.querySelector('.learn-option input')?.click(); await __sleep(300)`],
  ['learn-html-tryit', `await __nav('Learn to code'); await __learnHome(); document.querySelector('.learn-back, .learn-header button')?.click?.(); await __sleep(400); const c = [...document.querySelectorAll('.learn-card')].find(c => c.querySelector('strong')?.textContent === 'HTML'); if (c) { c.click(); await __sleep(900); document.querySelector('.learn-topics li button').click(); await __sleep(500); [...document.querySelectorAll('.lesson-steps button')].find(b => /Example/.test(b.textContent))?.click(); await __sleep(500); [...document.querySelectorAll('.learn-try button')].find(b => b.textContent.trim() === 'Run')?.click(); await __sleep(900) }`],
  ['study', `await __nav('Study tutor')`],
  ['ai-writing', `await __nav('AI writing')`],
  ['editor', `await __nav('Document editor')`],
  ['planner', `await __nav('Daily planner')`],
  ['timer', `await __nav('Focus timer')`],
  ['capabilities', `await __nav('Capabilities')`],
  ['settings', `await __nav('Settings')`],
  ['settings-bottom', `await __nav('Settings'); document.querySelector('main').scrollTo?.(0, 99999); window.scrollTo(0, 99999); document.querySelector('[aria-label="Local engines"], .engine-list')?.scrollIntoView({ block: 'end' }); await __sleep(400)`],
]
const configs = {
  dark: { w: 1280, h: 860, theme: 'dark', zoom: 1 },
  light: { w: 1280, h: 860, theme: 'light', zoom: 1 },
  narrow: { w: 760, h: 580, theme: 'dark', zoom: 1 },
  'narrow-light': { w: 760, h: 580, theme: 'light', zoom: 1 },
  zoom: { w: 1280, h: 860, theme: 'dark', zoom: 1.25 },
}
const report = []
try {
  await sleep(2500)
  for (const [name, cfg] of Object.entries(configs)) {
    if (want.length && !want.includes(name)) continue
    await send('Emulation.setDeviceMetricsOverride', { width: cfg.w, height: cfg.h, deviceScaleFactor: 1, mobile: false })
    await ev(`(async () => { const want = '${cfg.theme}'; const cur = document.documentElement.dataset.theme || 'dark'; if (cur !== want) document.querySelector('.theme-button')?.click(); await __sleep(300) })()`).catch(() => undefined)
    if (cfg.zoom !== 1) {
      await ev(`(async () => { for (let i = 0; i < 2; i++) { window.dispatchEvent(new KeyboardEvent('keydown', { key: '=', code: 'Equal', ctrlKey: true, bubbles: true })); await __sleep(250) } })()`)
      await sleep(600)
    }
    for (const [sname, body] of screens) {
      let issues
      try {
        await ev(`(async () => { document.querySelector('dialog[open]')?.close?.(); ${body} })()`)
        await sleep(400)
        issues = await ev(`__lint()`)
      } catch (e) { issues = ['SCRIPT ERROR: ' + String(e.message).slice(0, 160)] }
      const r = await send('Page.captureScreenshot', { format: 'png' })
      writeFileSync(join(out, `${name}-${sname}.png`), Buffer.from(r.result.data, 'base64'))
      report.push({ config: name, screen: sname, issues })
      console.log(`${issues.length ? 'ISSUE' : 'ok   '} ${name}/${sname}${issues.length ? '  ' + issues.join(' | ') : ''}`)
      await ev(`document.querySelector('dialog[open]')?.close?.()`).catch(() => undefined)
    }
    if (cfg.zoom !== 1) {
      await ev(`(async () => { for (let i = 0; i < 3; i++) { window.dispatchEvent(new KeyboardEvent('keydown', { key: '-', code: 'Minus', ctrlKey: true, bubbles: true })); await __sleep(250) } })()`)
    }
  }
} finally {
  try { ws.close() } catch {}
  app.kill()
  await sleep(500)
  try { rmSync(scratch, { recursive: true, force: true }) } catch {}
}
const bad = report.filter(r => r.issues.length)
console.log(`\n${report.length - bad.length}/${report.length} screens clean; page errors: ${errors.length}`)
if (errors.length) console.log(errors.slice(0, 10).join('\n'))
writeFileSync(join(out, 'report.json'), JSON.stringify({ report, errors }, null, 2))
process.exit(bad.length || errors.length ? 1 : 0)
