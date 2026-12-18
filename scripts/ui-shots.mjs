// Opens the real Prism app, walks through a few screens and saves screenshots, so the design can be checked by eye.
// Usage: node scripts/ui-shots.mjs <outDir> [scenario ...]   (scenarios: tools merge learn css-tryit study zoom settings tutorial)
// "tutorial" walks the first-run tour on a fresh, isolated profile (light + dark, 1280x800 + 1024x700 + 125% zoom),
// then the Capabilities hub and the one-time "take the tour" tip, and prints a layout lint (overflow / clipping).
import { spawn, spawnSync } from 'node:child_process'
import { readFileSync, mkdirSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, basename } from 'node:path'

const out = resolve(process.argv[2] ?? 'shots')
const want = process.argv.slice(3)
const exe = resolve('src-tauri/target/release/prism.exe')
const engines = join(process.env.USERPROFILE, 'prism-engines')
const demo = join(process.env.USERPROFILE, 'prism-demo-files')
const port = 9444
mkdirSync(out, { recursive: true })
const mainScenarios = ['tools', 'merge', 'learn', 'css-tryit', 'study', 'zoom', 'settings']
const runMain = !want.length || want.some(w => mainScenarios.includes(w))
const app = runMain && spawn(exe, [], { env: { ...process.env, PRISM_ENGINE_DIR: engines, WEBVIEW2_USER_DATA_FOLDER: join(out, 'webview-profile'), WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` }, stdio: 'ignore' })
const sleep = ms => new Promise(r => setTimeout(r, ms))
let ws, id = 0
const pending = new Map()
async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
      const page = pages.find(p => p.type === 'page')
      if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail }); ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) } }; return }
    } catch {}
    await sleep(500)
  }
  throw new Error('no webview')
}
const send = (method, params = {}) => new Promise(ok => { const n = ++id; pending.set(n, ok); ws.send(JSON.stringify({ id: n, method, params })) })
async function ev(expression) {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (res.result?.exceptionDetails) throw new Error(res.result.exceptionDetails.exception?.description ?? res.result.exceptionDetails.text)
  return res.result?.result?.value
}
async function shot(name) {
  await sleep(500)
  const r = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(join(out, `${name}.png`), Buffer.from(r.result.data, 'base64'))
  console.log('saved', name)
}
const b64 = n => readFileSync(join(demo, n)).toString('base64')
const helpers = `window.__file = (name, data, type) => new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], name, { type });
window.__sleep = (ms = 250) => new Promise(r => setTimeout(r, ms));
window.__wait = async (fn, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await __sleep(150) } throw new Error('wait timed out') };
window.__setFiles = (input, files) => { const dt = new DataTransfer(); files.forEach(f => dt.items.add(f)); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })) };
window.__open = async name => { document.querySelector('.brand').click(); await __sleep(300); const back = [...document.querySelectorAll('button')].find(b => b.textContent.includes('All tools')); if (back) back.click(); await __sleep(200); [...document.querySelectorAll('.tool-card')].find(c => c.querySelector('strong')?.textContent === name).click(); await __sleep(400) };
window.__add = async (file, data, type) => { __setFiles(document.querySelector('.active-tool input[type=file]'), [__file(file, data, type)]); await __sleep(1200) };
window.__field = (label, value) => { const el = [...document.querySelectorAll('.active-tool .field')].find(l => l.querySelector('span')?.textContent === label).querySelector('input,select,textarea'); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })) };
window.__run = async () => { [...document.querySelectorAll('.active-tool button[type=submit]')].find(b => !b.disabled).click(); await __wait(() => document.querySelector('.active-tool .result, .active-tool .error'), 90000); await __sleep(1500) };
window.__nav = async label => { [...document.querySelectorAll('nav[aria-label="Workspace"] button')].find(b => b.textContent.trim() === label).click(); await __sleep(600) };
true`
if (runMain) try {
  await connect()
  await send('Runtime.enable'); await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: Number(process.env.SHOT_HEIGHT ?? 900), deviceScaleFactor: 1, mobile: false })
  await sleep(2500)
  await ev(helpers)
  const on = name => !want.length || want.includes(name)
  if (on('tools')) {
    await ev(`(async () => { await __open('Crop Image'); await __add('photo-1.jpg', '${b64('photo-1.jpg')}', 'image/jpeg') })()`); await shot('crop')
    await ev(`(async () => { await __open('Trim Media'); await __add('clip.mp4', '${b64('clip.mp4')}', 'video/mp4'); })()`); await sleep(1500); await shot('trim')
    await ev(`(async () => { await __open('Rotate or Flip Images'); await __add('photo-1.jpg', '${b64('photo-1.jpg')}', 'image/jpeg'); __field('Transform', '90° clockwise') })()`); await shot('rotate')
    await ev(`(async () => { await __open('Resize Images'); await __add('photo-1.jpg', '${b64('photo-1.jpg')}', 'image/jpeg'); await __run() })()`); await shot('resize-result')
    await ev(`(async () => { await __open('Wi-Fi QR Code'); __field('Network name', 'Prism-Lab'); __field('Password', 'secret1234'); await __run() })()`); await shot('wifi')
    await ev(`(async () => { await __open('Extract Audio'); await __add('clip.mp4', '${b64('clip.mp4')}', 'video/mp4'); await __run() })()`); await shot('audio-result')
    await ev(`(async () => { await __open('Merge PDF'); __setFiles(document.querySelector('.active-tool input[type=file]'), [__file('chapter-1.pdf','${b64('chapter-1.pdf')}','application/pdf'), __file('chapter-2.pdf','${b64('chapter-2.pdf')}','application/pdf')]); await __sleep(1500); await __run() })()`); await shot('pdf-result')
  }
  if (on('merge')) {
    const extraDir = join(demo, 'extra')
    mkdirSync(extraDir, { recursive: true })
    if (!existsSync(join(extraDir, 'merge-a.mp4'))) {
      spawnSync(join(engines, 'ffmpeg.exe'), ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=24:duration=1.5', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=1.5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(extraDir, 'merge-a.mp4')])
    }
    if (!existsSync(join(extraDir, 'merge-b.mp4'))) {
      spawnSync(join(engines, 'ffmpeg.exe'), ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=navy:size=480x360:rate=15:duration=2.0', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', join(extraDir, 'merge-b.mp4')])
    }
    await ev(`(async () => {
      await __open('Merge Videos');
      __setFiles(document.querySelector('.active-tool input[type=file]'), [
        __file('merge-a.mp4', '${b64('extra/merge-a.mp4')}', 'video/mp4'),
        __file('merge-b.mp4', '${b64('extra/merge-b.mp4')}', 'video/mp4')
      ]);
      await __wait(() => document.querySelectorAll('.merge-thumb img').length === 2, 15000);
    })()`); await shot('merge-videos-input')
    await ev(`(async () => { await __run(); const v = await __wait(() => document.querySelector('.active-tool .result video'), 15000); await __wait(() => v.readyState >= 1, 15000); document.querySelector('.active-tool .result').scrollIntoView({ block: 'end' }); await __sleep(300) })()`); await shot('merge-videos-result')
  }
  if (on('learn')) {
    await ev(`(async () => { await __nav('Learn to code'); await __sleep(500); [...document.querySelectorAll('.learn-card')].find(c => c.querySelector('strong')?.textContent === 'Java').click(); await __sleep(1200) })()`); await shot('learn-course')
    await ev(`(async () => { [...document.querySelectorAll('.learn-topics li button')].find(b => /if/.test(b.textContent)).click(); await __sleep(600) })()`); await shot('lesson-learn')
    await ev(`(async () => { [...document.querySelectorAll('.lesson-steps button')][1].click(); await __sleep(400) })()`); await shot('lesson-example')
    await ev(`(async () => { [...document.querySelectorAll('.lesson-steps button')][2].click(); await __sleep(400) })()`); await shot('lesson-flow')
    await ev(`(async () => { [...document.querySelectorAll('.lesson-steps button')].at(-1).click(); await __sleep(400); document.querySelector('.learn-option input').click(); await __sleep(300) })()`); await shot('lesson-quiz')
  }
  if (on('css-tryit')) {
    // Learn > CSS > "Element, class and id" (a basic lesson about selectors and colours) > Example > Try it > Run.
    await ev(`(async () => {
      await __nav('Learn to code'); await __sleep(700);
      const card = [...document.querySelectorAll('.learn-card')].find(c => c.querySelector('strong')?.textContent === 'CSS');
      if (!card) throw new Error('CSS course card not found'); card.click(); await __sleep(1000);
    })()`); await shot('css-course')
    await ev(`(async () => {
      const topic = [...document.querySelectorAll('.learn-topics li button')].find(b => /Element, class and id/.test(b.textContent));
      if (!topic) throw new Error('CSS "Element, class and id" topic not found'); topic.click(); await __sleep(800);
      await __wait(() => [...document.querySelectorAll('.lesson-steps button')].some(b => /Example/.test(b.textContent)), 8000);
    })()`); await shot('css-lesson-learn')
    await ev(`(async () => {
      [...document.querySelectorAll('.lesson-steps button')].find(b => /Example/.test(b.textContent)).click(); await __sleep(700);
      await __wait(() => document.querySelector('.learn-try'), 8000);
      const run = [...document.querySelectorAll('.learn-try button')].find(b => b.textContent.trim() === 'Run');
      if (!run) throw new Error('Try it "Run" button not found'); run.click();
      await __wait(() => document.querySelector('.learn-preview'), 8000);
      await __sleep(1200);
      document.querySelector('.learn-try').scrollIntoView({ block: 'center' }); await __sleep(500);
    })()`); await shot('css-tryit')
  }
  if (on('study')) {
    await ev(`(async () => { await __nav('Study tutor'); await __sleep(800) })()`); await shot('study')
  }
  if (on('zoom')) {
    const before = await ev('innerWidth')
    await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: '=', code: 'Equal', ctrlKey: true, bubbles: true })); window.dispatchEvent(new KeyboardEvent('keydown', { key: '=', code: 'Equal', ctrlKey: true, bubbles: true }))`)
    await sleep(800)
    const after = await ev('innerWidth')
    console.log('zoom in twice: innerWidth', before, '->', after, 'toast:', await ev(`document.querySelector('.zoom-toast')?.textContent`))
    await shot('zoomed')
    await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: '-', code: 'Minus', ctrlKey: true, bubbles: true })); window.dispatchEvent(new KeyboardEvent('keydown', { key: '-', code: 'Minus', ctrlKey: true, bubbles: true }))`)
    await sleep(800)
    console.log('back: innerWidth', await ev('innerWidth'))
  }
  if (on('settings')) {
    await ev(`(async () => { document.querySelector('.sidebar-bottom button').click(); await __wait(() => document.querySelector('[aria-label="Content and models"]'), 10000) })()`); await shot('settings-content')
  }
} finally { try { ws?.close() } catch {} app.kill() }

// Starts prism.exe on a fresh, isolated profile (no engines content, own data and webview folders) and attaches CDP.
async function isolatedApp(isoPort) {
  const dir = mkdtempSync(join(tmpdir(), 'prism-shot-'))
  const eng = join(dir, 'engines')
  mkdirSync(join(eng, 'models'), { recursive: true })
  mkdirSync(join(eng, 'zim'), { recursive: true })
  mkdirSync(join(dir, 'data'), { recursive: true })
  const child = spawn(exe, [], {
    env: {
      ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'PRISM_ENGINE_DIR')),
      PRISM_ENGINE_DIR: eng,
      PRISM_CONTENT_DATA_DIR: join(dir, 'data'),
      PRISM_DOWNLOADS_DIR: join(dir, 'downloads'),
      WEBVIEW2_USER_DATA_FOLDER: join(dir, 'webview-profile'),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${isoPort}`,
    },
    stdio: 'ignore',
  })
  ws = null
  pending.clear()
  for (let i = 0; i < 60 && !ws; i++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${isoPort}/json`)).json()
      const page = pages.find(p => p.type === 'page')
      if (page) {
        const sock = new WebSocket(page.webSocketDebuggerUrl)
        await new Promise((ok, fail) => { sock.onopen = ok; sock.onerror = fail })
        sock.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) } }
        ws = sock
      }
    } catch {}
    if (!ws) await sleep(500)
  }
  if (!ws) throw new Error('no webview (isolated)')
  await send('Runtime.enable'); await send('Page.enable')
  return { stop: () => { try { ws?.close() } catch {} child.kill(); try { rmSync(dir, { recursive: true, force: true }) } catch {} } }
}

// Layout lint: anything wider than the window, text cut off inside a fixed box, or a button outside its frame.
const lint = `(() => {
  const issues = [];
  const W = innerWidth, H = innerHeight;
  if (document.documentElement.scrollWidth > W + 1) issues.push('page scrolls sideways: ' + document.documentElement.scrollWidth + ' > ' + W);
  const root = document.querySelector('.tour') || document.querySelector('.main-content');
  for (const el of root.querySelectorAll('*')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    if (r.right > W + 1 || r.left < -1) issues.push('off-screen ' + el.tagName + '.' + el.className + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
    if (['BUTTON', 'STRONG', 'SPAN', 'SMALL', 'LABEL'].includes(el.tagName) && el.scrollWidth > el.clientWidth + 2 && cs.overflow !== 'visible' && el.clientWidth > 0) issues.push('clipped text ' + el.tagName + ': ' + el.textContent.trim().slice(0, 40));
  }
  const frame = document.querySelector('.tour-frame');
  if (frame) for (const b of frame.querySelectorAll('.tour-header button, .tour-footer button')) { const r = b.getBoundingClientRect(), f = frame.getBoundingClientRect(); if (r.bottom > f.bottom + 1 || r.right > f.right + 1) issues.push('button outside frame: ' + b.textContent.trim()) }
  return [...new Set(issues)].slice(0, 12);
})()`

if (want.includes('tutorial')) {
  const iso = await isolatedApp(9446)
  const report = []
  const sizes = [[1280, 800], [1024, 700]]
  const setTheme = t => ev(`document.documentElement.dataset.theme = '${t}'; true`)
  async function capture(name) {
    for (const theme of ['dark', 'light']) {
      await setTheme(theme)
      for (const [w, h] of sizes) {
        await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
        await sleep(250)
        const file = `${name}-${theme}-${w}x${h}`
        await shot(file)
        const issues = await ev(lint)
        report.push({ file, issues })
        if (issues.length) console.log('  LINT', file, issues)
      }
    }
    await setTheme('dark')
  }
  const next = `(async () => { [...document.querySelectorAll('.tour-footer button')].find(b => b.textContent.includes('Next')).click(); await __sleep(350) })()`
  try {
    await sleep(2000)
    await ev(helpers)
    await ev(`__wait(() => document.querySelector('.tour'), 20000)`)
    for (let i = 1; i <= 4; i++) { await capture(`tour-1-welcome-${i}`); await ev(next) }
    await capture('tour-2-model')
    await ev(next)
    await capture('tour-3-field-empty')
    await ev(`(async () => { document.querySelector('[data-field-id="cs"]').click(); await __sleep(300) })()`)
    await capture('tour-3-field-cs')
    await ev(`(async () => { document.querySelector('.tour-body').scrollTo(0, 99999); await __sleep(200) })()`)
    await capture('tour-3-field-cs-bottom')
    await ev(next)
    await ev(`(async () => { for (const id of ['wikipedia-en-cricket', 'wikipedia-en-knots', 'wikispecies-en']) document.querySelector('[data-pack-id="' + id + '"] input').click(); await __sleep(300) })()`)
    await capture('tour-4-interests')
    await ev(next)
    await capture('tour-5-finish')
    // Zoom 125% on the busiest steps (Ctrl+= twice from 100% -> 110% -> 125%).
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false })
    for (let i = 0; i < 2; i++) await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: '=', code: 'Equal', ctrlKey: true, bubbles: true })); true`)
    await sleep(600)
    await shot('tour-5-finish-zoom125'); report.push({ file: 'tour-5-finish-zoom125', issues: await ev(lint) })
    await ev(`(async () => { [...document.querySelectorAll('.tour-footer button')].find(b => b.textContent.includes('Back')).click(); await __sleep(200); [...document.querySelectorAll('.tour-footer button')].find(b => b.textContent.includes('Back')).click(); await __sleep(200); [...document.querySelectorAll('.tour-footer button')].find(b => b.textContent.includes('Back')).click(); await __sleep(300) })()`)
    await shot('tour-2-model-zoom125'); report.push({ file: 'tour-2-model-zoom125', issues: await ev(lint) })
    for (let i = 0; i < 2; i++) await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: '-', code: 'Minus', ctrlKey: true, bubbles: true })); true`)
    await sleep(600)
    // Skip -> Tools hub; then the Capabilities hub.
    await ev(`(async () => { document.querySelector('.tour-skip').click(); await __wait(() => !document.querySelector('.tour'), 5000); await __nav('Capabilities'); await __wait(() => document.querySelector('section.capabilities-page'), 10000) })()`)
    await capture('hub-capabilities')
    await ev(`(async () => { window.scrollTo(0, 99999); await __sleep(300) })()`)
    await capture('hub-capabilities-bottom')
    // An old profile (set up before the tour existed) sees the one-time tip instead of the tour.
    await ev(`localStorage.removeItem('prism.tour.v1'); localStorage.removeItem('prism.tourHint.v1'); location.reload(); true`)
    await sleep(2500)
    await ev(helpers)
    await ev(`(async () => { await __wait(() => document.querySelector('.tour-hint'), 15000); window.scrollTo(0, 0); await __sleep(300) })()`)
    await capture('hint-old-profile')
  } finally {
    iso.stop()
    writeFileSync(join(out, 'lint-report.json'), JSON.stringify(report, null, 2))
    const bad = report.filter(r => r.issues.length)
    console.log(`tutorial shots: ${report.length}, with layout issues: ${bad.length}`)
  }
}
