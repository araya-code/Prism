// End-to-end smoke test of the real Prism desktop app on Windows.
// Launches prism.exe with WebView2 remote debugging, then drives the actual IPC and UI.
// Usage: node scripts/e2e-windows.mjs [path\to\prism.exe] [engineDir] [demoFilesDir]
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { readFileSync, existsSync, readdirSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, statSync, openSync, readSync, closeSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { BlobReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js'

const exe = resolve(process.argv[2] ?? 'src-tauri/target/release/prism.exe')
const engines = resolve(process.argv[3] ?? join(process.env.USERPROFILE, 'prism-engines'))
const demo = resolve(process.argv[4] ?? join(process.env.USERPROFILE, 'prism-demo-files'))
const port = 9333
if (!existsSync(exe)) throw new Error(`Missing ${exe}`)

// Extra inputs for the per-tool and negative checks, rebuilt on every run.
const extra = join(demo, 'extra')
mkdirSync(extra, { recursive: true })
const scratch = mkdtempSync(join(tmpdir(), 'prism-e2e-'))
const qpdf = (...args) => spawnSync(join(engines, 'qpdf.exe'), args, { encoding: 'latin1', maxBuffer: 64 * 1024 * 1024 })
const made = qpdf('--encrypt', '--user-password=demo123', '--owner-password=owner123', '--bits=256', '--', join(demo, 'lecture.pdf'), join(extra, 'protected.pdf'))
if (made.status !== 0) throw new Error(`Could not create protected.pdf: ${made.stderr}`)
writeFileSync(join(extra, 'not-a-pdf.pdf'), 'These are lecture notes saved with the wrong extension.\n')
writeFileSync(join(extra, 'students.json'), JSON.stringify([{ name: 'Asha', marks: 91 }, { name: 'Ravi', marks: 84 }]))
writeFileSync(join(extra, 'not-array.json'), JSON.stringify({ name: 'Asha', marks: 91 }))
writeFileSync(join(extra, 'broken.json'), 'name: Asha, marks: 91')
const zipWriter = new ZipWriter(new Uint8ArrayWriter())
await zipWriter.add('notes/hello.txt', new BlobReader(new Blob(['hello from prism'])), { useWebWorkers: false })
await zipWriter.add('students.csv', new BlobReader(new Blob([readFileSync(join(demo, 'students.csv'))])), { useWebWorkers: false })
writeFileSync(join(extra, 'bundle.zip'), await zipWriter.close())
const duplicateZip = new ZipWriter(new Uint8ArrayWriter())
await duplicateZip.add('a/report.txt', new BlobReader(new Blob(['first'])), { useWebWorkers: false })
await duplicateZip.add('b/REPORT.TXT', new BlobReader(new Blob(['second'])), { useWebWorkers: false })
writeFileSync(join(extra, 'duplicate-names.zip'), await duplicateZip.close())
// A solid red 96 × 64 Windows bitmap makes the watermark and palette checks deterministic.
const redBitmap = Buffer.alloc(54 + 96 * 64 * 3)
redBitmap.write('BM')
redBitmap.writeUInt32LE(redBitmap.length, 2)
redBitmap.writeUInt32LE(54, 10)
redBitmap.writeUInt32LE(40, 14)
redBitmap.writeInt32LE(96, 18)
redBitmap.writeInt32LE(64, 22)
redBitmap.writeUInt16LE(1, 26)
redBitmap.writeUInt16LE(24, 28)
for (let i = 56; i < redBitmap.length; i += 3) redBitmap[i] = 255
writeFileSync(join(extra, 'red.bmp'), redBitmap)
// A page stored sideways, as phone scanners save them.
qpdf('--rotate=90', join(demo, 'lecture.pdf'), join(extra, 'lecture-rotated-90.pdf'))
writeFileSync(join(extra, 'course.xml'), '<course id="cs"><name>A &amp; B</name><credits>3</credits></course>')
writeFileSync(join(extra, 'course.json'), JSON.stringify({ name: 'course', attributes: { id: 'cs' }, children: [{ name: 'name', children: ['A & B'] }, { name: 'credits', children: ['3'] }] }))
writeFileSync(join(extra, 'malformed.xml'), '<course><name></course>')
const { default: writeWorkbook } = await import('write-excel-file/universal')
const { readSheet } = await import('read-excel-file/universal-single-thread')
const workbookRows = [['Roll', 'Value'], ['001', '=1+1'], ['002', 'A,B']]
const workbookBlob = await writeWorkbook(workbookRows).toBlob()
writeFileSync(join(extra, 'table.xlsx'), new Uint8Array(await workbookBlob.arrayBuffer()))
writeFileSync(join(extra, 'table.csv'), 'Roll,Value\n001,=1+1\n002,"A,B"')
const ff = (...args) => spawnSync(join(engines, 'ffmpeg.exe'), args, { encoding: 'utf8' })
const clipA = ff('-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=24:duration=1.5', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=1.5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(extra, 'merge-a.mp4'))
const clipB = ff('-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=navy:size=480x360:rate=15:duration=2.0', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', join(extra, 'merge-b.mp4'))
const copyA = ff('-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=24:duration=1.5', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=1.5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(extra, 'copy-a.mp4'))
const copyB = ff('-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=teal:size=320x240:rate=24:duration=2.0', '-f', 'lavfi', '-i', 'sine=frequency=660:sample_rate=44100:duration=2.0', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(extra, 'copy-b.mp4'))
if (clipA.status !== 0 || clipB.status !== 0 || copyA.status !== 0 || copyB.status !== 0) throw new Error(`Could not create sample videos: ${clipA.stderr || clipB.stderr || copyA.stderr || copyB.stderr}`)

// Windows can start Prism with C:\Windows\System32 as the working directory. Do exactly that, and
// give the app a throw-away Downloads folder, so a leaked file would be caught below.
const sysDir = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32')
const downloads = join(scratch, 'downloads')
const customFolder = join(scratch, 'My Saved Files')
const listDir = d => { try { return readdirSync(d) } catch { return [] } }
const sysBefore = new Set(listDir(sysDir)), exeDirBefore = new Set(listDir(dirname(exe)))
const app = spawn(exe, [], {
  cwd: sysDir,
  // PRISM_E2E_DISCOVER=1 tests the app's own engine discovery instead of forcing PRISM_ENGINE_DIR.
  env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'PRISM_ENGINE_DIR')), ...(process.env.PRISM_E2E_DISCOVER ? {} : { PRISM_ENGINE_DIR: engines }), PRISM_DOWNLOADS_DIR: downloads, WEBVIEW2_USER_DATA_FOLDER: join(scratch, 'webview-profile'), WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}${process.env.PRISM_E2E_OFFLINE ? ' --proxy-server=http://127.0.0.1:9 --proxy-bypass-list=127.0.0.1;localhost;*.localhost' : ''}` },
  stdio: 'ignore',
})
const sleep = ms => new Promise(r => setTimeout(r, ms))
let ws, id = 0
const pending = new Map()
const consoleErrors = []

async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
      const page = pages.find(p => p.type === 'page')
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl)
        await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail })
        ws.onmessage = ({ data }) => {
          const msg = JSON.parse(data)
          if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id) }
          if (msg.method === 'Runtime.exceptionThrown') consoleErrors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text)
          if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') consoleErrors.push(msg.params.args.map(a => a.value ?? a.description).join(' '))
        }
        return
      }
    } catch {}
    await sleep(500)
  }
  throw new Error('Could not attach to the Prism webview.')
}
const send = (method, params = {}, sessionId) => new Promise(ok => { const n = ++id; pending.set(n, ok); ws.send(JSON.stringify({ id: n, method, params, sessionId })) })
async function evaluate(expression, timeout = 120000) {
  const res = await Promise.race([
    send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }),
    sleep(timeout).then(() => ({ timeout: true })),
  ])
  if (res.timeout) throw new Error('timed out')
  if (res.result?.exceptionDetails) throw new Error(res.result.exceptionDetails.exception?.description ?? res.result.exceptionDetails.text)
  return res.result?.result?.value
}
const b64 = name => readFileSync(join(demo, name)).toString('base64')
// Defines window.__file(name, base64, type) -> File inside the page.
const helpers = `window.__file = (name, data, type) => new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], name, { type });
window.__invoke = (cmd, args, opts) => window.__TAURI_INTERNALS__.invoke(cmd, args, opts);
window.__wait = async (fn, ms = 90000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await new Promise(r => setTimeout(r, 200)) } throw new Error('UI wait timed out') };
window.__click = text => { const el = [...document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith(text) && !b.disabled); if (!el) throw new Error('No enabled button: ' + text); el.click() };
window.__setFiles = (input, files) => { const dt = new DataTransfer(); files.forEach(f => dt.items.add(f)); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })) };
window.__sleep = (ms = 250) => new Promise(r => setTimeout(r, ms));
window.__view = async label => { const b = [...document.querySelectorAll('nav[aria-label="Workspace"] button')].find(b => b.textContent.trim() === label); if (!b) throw new Error('No nav button: ' + label); await __wait(() => { b.click(); return b.getAttribute('aria-current') === 'page' }, 120000); await __sleep() };
// Study tutor and AI writing stay mounted while hidden, so always pick the visible one.
window.__pane = async (nav, field) => { await __view(nav); const root = await __wait(() => [...document.querySelectorAll('.main-content > div:not([hidden])')].find(d => d.querySelector('[aria-label="' + field + '"]')), 30000); await __wait(() => !root.querySelector('.spin'), 120000); return root };
window.__button = (root, text) => [...root.querySelectorAll('button')].find(b => b.textContent.trim() === text);
window.__press = async (root, text) => { const b = await __wait(() => { const el = __button(root, text); return el && !el.disabled && el }, 30000); b.click(); await __sleep() };
window.__type = (el, value) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })) };
window.__alert = root => root.querySelector('[role=alert]')?.textContent ?? '';
window.__sources = root => [...root.querySelectorAll('button[aria-label^="Remove "]')].map(b => b.getAttribute('aria-label').slice(7));
window.__replies = root => { const panel = [...root.querySelectorAll('.panel')].find(p => p.querySelector(':scope > strong')?.textContent === 'Results'); return [...panel.querySelectorAll(':scope > div > div')].filter(c => c.children[0]?.textContent === 'Prism (local)').map(c => ({ text: c.children[1].textContent, refs: [...c.querySelectorAll('details > div > div > div:first-child')].map(e => e.textContent) })) };
// Newest reply is listed first. Resolves once a new one arrives and the pane is idle.
window.__reply = async (root, act) => { const before = __replies(root).length; await act(); await __wait(() => !root.querySelector('.spin') && (__replies(root).length > before || __alert(root)), 120000); if (__replies(root).length <= before) throw new Error('No reply: ' + __alert(root)); const reply = __replies(root)[0]; if (/local model did not reply/i.test(reply.text)) throw new Error('Model fallback used: ' + __alert(root)); return reply };
true`
const native = (tool, file, type, params) => `(async () => {
  const f = __file(${JSON.stringify(file)}, ${JSON.stringify(b64(file))}, ${JSON.stringify(type)});
  const bytes = await __invoke('process_file', new Uint8Array(await f.arrayBuffer()), { headers: { 'X-Prism-Tool': ${JSON.stringify(tool)}, 'X-Prism-Params': encodeURIComponent(JSON.stringify(${JSON.stringify(params)})) } });
  const out = new Uint8Array(bytes); return { size: out.length, head: new TextDecoder().decode(out.slice(0, 200)) };
})()`
// Runs a tool through the real Tools hub UI: open card, add files, set fields, run, wait for the outcome.
const exercised = new Set()
const openAndRun = (name, files, fields) => {
  exercised.add(name)
  return `
  document.querySelector('.brand').click(); await __sleep(300);
  const back = [...document.querySelectorAll('button')].find(b => b.textContent.includes('All tools')); if (back) { back.click(); await __sleep(200) }
  const card = [...document.querySelectorAll('.tool-card')].find(c => c.querySelector('strong')?.textContent === ${JSON.stringify(name)});
  if (!card) throw new Error('No tool card ' + ${JSON.stringify(name)}); card.click(); await __sleep(300);
  const files = [${files.map(([f, t]) => `__file(${JSON.stringify(basename(f))}, ${JSON.stringify(b64(f))}, ${JSON.stringify(t)})`).join(',')}];
  if (files.length) { __setFiles(document.querySelector('.active-tool input[type=file]'), files); await __sleep(100) }
  for (const [key, value] of Object.entries(${JSON.stringify(fields)})) {
    const el = [...document.querySelectorAll('.active-tool .field')].find(l => l.querySelector('span')?.textContent === key)?.querySelector('input,select,textarea');
    if (!el) throw new Error('No field: ' + key);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    await __sleep(80);
    if (el.value !== value) throw new Error('Field did not accept value: ' + key);
  }
  const run = await __wait(() => [...document.querySelectorAll('.active-tool button[type=submit]')].find(b => !b.disabled && b.textContent.trim() === 'Run tool'), 20000);
  run.click();
  const outcome = await __wait(() => document.querySelector('.active-tool .result') || document.querySelector('.active-tool .error'));
`
}
const uiTool = (name, files, fields = {}) => `(async () => {${openAndRun(name, files, fields)}
  if (outcome.classList.contains('error')) throw new Error(outcome.textContent);
  return [...outcome.querySelectorAll('.download span, pre')].map(e => e.textContent.slice(0, 80)).join(' | ');
})()`
// Returns the error text a failed run shows, plus whether the form recovered.
const uiToolError = (name, files, fields = {}) => `(async () => {${openAndRun(name, files, fields)}
  if (!outcome.classList.contains('error')) throw new Error('Expected an error but got: ' + outcome.textContent.slice(0, 120));
  await __sleep(300);
  const button = document.querySelector('.active-tool button[type=submit]');
  return { error: outcome.textContent, alert: outcome.getAttribute('role') === 'alert', button: button.textContent.trim(), enabled: !button.disabled, result: !!document.querySelector('.active-tool .result') };
})()`
// Returns the actual output blobs (read from the result component's props), so content can be checked.
const uiToolOutput = async (name, files, fields = {}) => {
  const out = await evaluate(`(async () => {${openAndRun(name, files, fields)}
    if (outcome.classList.contains('error')) throw new Error(outcome.textContent);
    let fiber = outcome[Object.keys(outcome).find(k => k.startsWith('__reactFiber'))];
    while (fiber && !fiber.memoizedProps?.output) fiber = fiber.return;
    if (!fiber) throw new Error('Could not read the tool output.');
    const { output } = fiber.memoizedProps;
    const shown = [...outcome.querySelectorAll('.download span')].map(e => e.textContent);
    const results = [];
    for (const { name, blob } of output.files ?? []) {
      const data = await new Promise(r => { const reader = new FileReader(); reader.onload = () => r(reader.result.split(',')[1] ?? ''); reader.readAsDataURL(blob) });
      let image;
      if (/\\.(png|jpg|webp|bmp|ico)$/.test(name)) {
        const bitmap = await createImageBitmap(blob);
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height); const context = canvas.getContext('2d'); context.drawImage(bitmap, 0, 0);
        const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
        let gray = true, min = 255, max = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i] !== pixels[i + 1] || pixels[i] !== pixels[i + 2]) gray = false;
          if (pixels[i + 1] < min) min = pixels[i + 1]; if (pixels[i + 1] > max) max = pixels[i + 1];
        }
        const block = [];
        for (let y = 0; y < Math.min(8, bitmap.height); y++) {
          for (let x = 0; x < Math.min(8, bitmap.width); x++) {
            const position = 4 * (y * bitmap.width + x);
            block.push(Array.from(pixels.subarray(position, position + 4)).join(','));
          }
        }
        image = { width: bitmap.width, height: bitmap.height, corner: [pixels[0], pixels[1], pixels[2]], cornerAlpha: pixels[3], cornerBlock: new Set(block).size, gray, contrast: max - min };
      }
      results.push({ name, data, image });
    }
    const comparison = [...outcome.querySelectorAll('.diff-added, .diff-removed')].map(cell => cell.textContent.trim());
    return { text: output.text ?? '', shown, comparison, files: results };
  })()`)
  return { text: out.text, shown: out.shown, comparison: out.comparison, files: out.files.map(f => ({ name: f.name, image: f.image, bytes: Buffer.from(f.data, 'base64') })) }
}

// Output inspectors, using the same engines the app ships with.
let scratchCount = 0
const save = (bytes, ext) => { const path = join(scratch, `${++scratchCount}.${ext}`); writeFileSync(path, bytes); return path }
function pdfInfo(bytes, password) {
  const path = save(bytes, 'pdf'), auth = password ? [`--password=${password}`] : []
  const encrypted = qpdf('--is-encrypted', path).status === 0
  const expanded = `${path}.qdf`
  const run = qpdf(...auth, '--qdf', '--object-streams=disable', '--decrypt', path, expanded)
  if (run.status !== 0 && run.status !== 3) return { encrypted, pages: 0, error: run.stderr }
  const text = readFileSync(expanded, 'latin1')
  // Concatenated content stream of each page, in page order.
  const contents = qpdf(expanded, '--show-pages').stdout.split(/^page \d+:/m).slice(1).map(block =>
    [...(block.split(/content:/)[1] ?? '').matchAll(/^\s+(\d+) (\d+) R/gm)]
      .map(([, n, g]) => qpdf(expanded, `--show-object=${n},${g}`, '--filtered-stream-data').stdout).join('\n').trim())
  return { encrypted, pages: (text.match(/\/Type \/Page\b/g) ?? []).length, rotated90: (text.match(/\/Rotate 90\b/g) ?? []).length, contents }
}
function mediaInfo(bytes, ext) {
  const log = spawnSync(join(engines, 'ffmpeg.exe'), ['-hide_banner', '-i', save(bytes, ext)], { encoding: 'utf8' }).stderr
  const [, h, m, sec] = log.match(/Duration: (\d+):(\d+):([\d.]+)/) ?? []
  const line = log.match(/Stream #.*Video: [^\n]*/)?.[0] ?? ''
  const [, width, height] = line.match(/\b(\d{2,5})x(\d{2,5})\b/) ?? []
  return { seconds: h === undefined ? 0 : h * 3600 + m * 60 + Number(sec), video: /Video: (\w+)/.exec(line)?.[1], audio: /Stream #.*Audio: (\w+)/.exec(log)?.[1], width: Number(width), height: Number(height) }
}
// What the app should write for the solid red test bitmap, keeping the header it chose.
const redBitmapOut = header => Buffer.concat([header.subarray(0, 54), redBitmap.subarray(54)])
const names = out => out.files.map(f => f.name).join(',')

// Runs an async body in the page; the body may use the helpers above.
const page = body => evaluate(`(async () => { ${body} })()`, 180000)
async function reload() {
  await evaluate(`window.__stale = true; setTimeout(() => location.reload(), 50); true`)
  for (let i = 0; i < 100; i++) {
    await sleep(300)
    try {
      if (await evaluate(`!window.__stale && document.readyState === 'complete' && !!document.querySelector('.sidebar')`, 5000)) return await evaluate(helpers)
    } catch {}
  }
  throw new Error('Page did not come back after reload.')
}
// The editor, planner and Learn checks write to the real app profile. Save and restore those values.
const learnStorageKey = 'prism.learn.v1'
const timerStorageKey = 'prism.focusTimer.v1'
const storageKeys = ['prism.workspace.editorStyle.v1', 'prism.workspace.editorTitle.v1', 'prism.workspace.editorDraft.v1', 'prism.workspace.plannerTasks.v1', learnStorageKey, timerStorageKey, 'prism.model']
let savedStorage

const results = []
let inLitePhase = false
async function check(name, fn, verify = () => true) {
  if (process.env.PRISM_E2E_LITE_ONLY && !inLitePhase) return
  if (process.env.PRISM_E2E_ONLY && !new RegExp(process.env.PRISM_E2E_ONLY, 'i').test(name)) return
  const start = Date.now()
  let result
  try {
    const value = await fn()
    result = { ok: !!verify(value), detail: typeof value === 'string' ? value : JSON.stringify(value)?.slice(0, 160) }
  } catch (error) {
    result = { ok: false, detail: String(error.message ?? error).slice(0, 240) }
  }
  results.push(result)
  console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${name}  ${Date.now() - start}ms  ${result.detail ?? ''}`)
}

try {
  await connect()
  await send('Runtime.enable')
  await evaluate(`new Promise(r => document.readyState === 'complete' ? r() : addEventListener('load', r))`)
  await sleep(1500)
  await evaluate(helpers)
  // Use a complete ZIM and a known entry for the single-archive search.
  const complete = f => { try { const fd = openSync(join(engines, 'zim', f), 'r'); const h = Buffer.alloc(80); readSync(fd, h, 0, 80, 0); closeSync(fd); return h.readUInt32LE(0) === 0x044D495A && statSync(join(engines, 'zim', f)).size === Number(h.readBigUInt64LE(72)) + 16 } catch { return false } }
  const zims = readdirSync(join(engines, 'zim')).filter(f => f.endsWith('.zim') && complete(f)).sort((x, y) => statSync(join(engines, 'zim', x)).size - statSync(join(engines, 'zim', y)).size)
  const bash = zims.find(file => /^devdocs_en_bash_/.test(file))
  const zim = bash ?? zims.find(file => /stackexchange|computer/.test(file)) ?? zims[0]
  const zimQuery = bash ? 'Shell Compatibility Mode' : 'algorithm'
  if (!zim) throw new Error('No complete ZIM library in ' + join(engines, 'zim'))

  await check('Engine status: all available', () => evaluate(`__invoke('engine_status')`), s => s.qpdf && s.ffmpeg && s.tesseract && s.kiwix && s.ollama)
  await check('Tour tip: a profile that already has content sees the one-time "New: take the tour" tip, not the tour; it can be hidden', () => page(`
    const tip = await __wait(() => document.querySelector('.tour-hint'), 10000);
    const text = tip.textContent;
    const tour = Boolean(document.querySelector('.tour'));
    const seen = localStorage.getItem('prism.tourHint.v1');
    tip.querySelector('button[aria-label="Hide this tip"]').click();
    await __sleep(200);
    return { text, tour, seen, hidden: !document.querySelector('.tour-hint') };
  `), r => r.text.includes('take a short tour') && !r.tour && r.seen === 'seen' && r.hidden)
  await check('MP4 to MP3 (FFmpeg)', () => evaluate(native('extract-audio', 'clip.mp4', 'video/mp4', {})), r => r.size > 50000)
  await check('Compress video (FFmpeg)', () => evaluate(native('compress-video', 'clip.mp4', 'video/mp4', { crf: '28' })), r => r.size > 1000)
  await check('Photo OCR (Tesseract)', () => evaluate(native('ocr-image', 'photo-notes.png', 'image/png', {})), r => /merge sort/i.test(r.head) && /pivot/i.test(r.head))
  await check('Compress PDF (qpdf)', () => evaluate(native('compress-pdf', 'lecture.pdf', 'application/pdf', {})), r => r.head.startsWith('%PDF'))
  await check('Protect then unlock PDF (qpdf)', () => evaluate(`(async () => {
    const f = __file('lecture.pdf', ${JSON.stringify(b64('lecture.pdf'))}, 'application/pdf');
    const hdr = (tool, p) => ({ headers: { 'X-Prism-Tool': tool, 'X-Prism-Params': encodeURIComponent(JSON.stringify(p)) } });
    const locked = await __invoke('process_file', new Uint8Array(await f.arrayBuffer()), hdr('protect-pdf', { password: 'demo123' }));
    const open = await __invoke('process_file', new Uint8Array(locked), hdr('unlock-pdf', { password: 'demo123' }));
    let wrong = ''; try { await __invoke('process_file', new Uint8Array(locked), hdr('unlock-pdf', { password: 'nope' })) } catch (e) { wrong = String(e) }
    return { locked: new Uint8Array(locked).length, open: new Uint8Array(open).length, wrong: wrong.slice(0, 80) };
  })()`), r => r.locked > 0 && r.open > 0 && r.wrong === 'The password is incorrect.')
  await check('Local AI answer (llama.cpp)', () => evaluate(`__invoke('local_chat', { model: 'prism-local', messages: [{ role: 'user', content: 'In one sentence, what is an algorithm?' }] })`, 180000), t => typeof t === 'string' && t.length > 20)
  await check('Course library: list and search all', () => evaluate(`(async () => { const libs = await __invoke('list_libraries'); const hits = await __invoke('search_libraries', { archives: libs.map(l => l.path), query: 'algorithm' }); return { libs: libs.map(l => l.title), hits: hits.length, library: hits[0]?.library } })()`), r => r.libs.length > 0 && r.hits > 0 && !!r.library)
  await check('Encyclopedia search (Kiwix)', () => evaluate(`__invoke('search_archive', { archive: ${JSON.stringify(join(engines, 'zim', zim))}, query: ${JSON.stringify(zimQuery)} })`), h => Array.isArray(h) && h.length > 0 && h[0].text.length > 50 && (!bash || h.some(hit => hit.title === zimQuery)) && !h.some(x => /\/\*|\{|mw-parser/.test(x.text)))

  await check('UI: Merge PDF', () => evaluate(uiTool('Merge PDF', [['chapter-1.pdf', 'application/pdf'], ['chapter-2.pdf', 'application/pdf']])), r => /merged\.pdf/.test(r))
  await check('UI: Images to PDF', () => evaluate(uiTool('Images to PDF', [['photo-1.jpg', 'image/jpeg'], ['photo-2.jpg', 'image/jpeg']])), r => /\.pdf/.test(r))
  await check('UI: Resize images to WebP', () => evaluate(uiTool('Resize Images', [['photo-3.jpg', 'image/jpeg']], { 'Width in pixels': '640', 'Output format': 'webp' })), r => /\.webp/.test(r))
  await check('UI: CSV to JSON', () => evaluate(uiTool('CSV ↔ JSON', [['students.csv', 'text/csv']])), r => /\.json/.test(r))
  await check('UI: Extract audio', () => evaluate(uiTool('Extract Audio', [['clip.mp4', 'video/mp4']])), r => /\.mp3/.test(r))
  await check('UI: Photo to text', () => evaluate(uiTool('Photo to Text', [['photo-notes.png', 'image/png']])), r => /sort|\.txt/i.test(r))
  await check('Command bar: resize to WebP', () => evaluate(`(async () => {
    document.querySelector('.command-button').click(); await __wait(() => document.querySelector('dialog.palette[open]'));
    const d = document.querySelector('dialog.palette'); const input = d.querySelector('input:not([type=file])');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Resize images to 640px and convert to WebP'); input.dispatchEvent(new Event('input', { bubbles: true }));
    __setFiles(d.querySelector('input[type=file]'), [__file('photo-1.jpg', ${JSON.stringify(b64('photo-1.jpg'))}, 'image/jpeg')]);
    await new Promise(r => setTimeout(r, 200)); [...d.querySelectorAll('button')].find(b => b.textContent.startsWith('Review plan')).click();
    await __wait(() => d.querySelector('.plan')); await new Promise(r => setTimeout(r, 200));
    [...d.querySelectorAll('button')].find(b => b.textContent.startsWith('Approve and run')).click();
    const res = await __wait(() => d.querySelector('.result') || d.querySelector('.error')); if (res.classList.contains('error')) throw new Error(res.textContent);
    const text = res.textContent; d.querySelector('[aria-label="Close command bar"]').click(); return text;
  })()`), r => /\.webp/.test(r))
  // A failed UI check reloads the app so a stuck state cannot spill into the next one.
  async function uiCheck(name, fn, verify) {
    await check(name, fn, verify)
    if (results.at(-1) && !results.at(-1).ok) await reload().catch(() => {})
  }
  // verify returns an object of named conditions; the check passes only if all are true.
  const toolCheck = (label, tool, files, fields, verify) => uiCheck(label, async () => {
    const out = await uiToolOutput(tool, files, fields)
    const conditions = { listed: out.shown.join(',') === names(out), ...verify(out) }
    const wrong = Object.keys(conditions).filter(key => !conditions[key])
    if (wrong.length) throw new Error(`failed: ${wrong.join(', ')} (outputs: ${names(out) || out.text.slice(0, 80)})`)
    return names(out) || out.text.replace(/\n/g, ' ').slice(0, 80)
  })
  const pdfFile = name => [name, 'application/pdf']
  const jpg = name => [name, 'image/jpeg']
  const png = name => [name, 'image/png']
  const clip = ['clip.mp4', 'video/mp4']
  const size = file => statSync(join(demo, file)).size
  const source = pdfInfo(readFileSync(join(demo, 'lecture.pdf')))
  // Dimensions of an input photo, read from its JPEG start-of-frame marker.
  const jpegSize = file => { const b = readFileSync(join(demo, file)); let i = 2; while (i < b.length) { const marker = b[i + 1]; if (marker >= 0xc0 && marker <= 0xc3) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) }; i += 2 + b.readUInt16BE(i + 2) } throw new Error(`No JPEG size: ${file}`) }
  const photo = jpegSize('photo-1.jpg')

  await toolCheck('UI: Split PDF', 'Split PDF', [pdfFile('lecture.pdf')], { 'Pages, e.g. 1–3, 5 (blank for all)': '1-2' }, out => {
    const parts = out.files.map(f => pdfInfo(f.bytes))
    return { names: names(out) === 'lecture-page-1.pdf,lecture-page-2.pdf', onePageEach: parts.every(p => p.pages === 1), rightPages: parts.every((p, i) => p.contents[0] === source.contents[i]) }
  })
  await toolCheck('UI: Compress PDF', 'Compress PDF', [pdfFile('lecture.pdf')], {}, out => {
    const pdf = pdfInfo(out.files[0].bytes)
    return { name: names(out) === 'lecture-compress-pdf.pdf', header: out.files[0].bytes.subarray(0, 5).toString() === '%PDF-', pages: pdf.pages === source.pages }
  })
  await toolCheck('UI: Rotate PDF', 'Rotate PDF', [pdfFile('lecture.pdf')], { 'Degrees clockwise': '90' }, out => {
    const pdf = pdfInfo(out.files[0].bytes)
    return { name: names(out) === 'lecture-rotated.pdf', pages: pdf.pages === source.pages, rotated: pdf.rotated90 === source.pages }
  })
  await toolCheck('UI: Rearrange PDF', 'Rearrange PDF', [pdfFile('lecture.pdf')], { 'New page order, e.g. 3, 1, 2': '2,1,4,3' }, out => {
    const pdf = pdfInfo(out.files[0].bytes)
    return { name: names(out) === 'lecture-reordered.pdf', pages: pdf.pages === 4, distinctSource: new Set(source.contents).size === 4, order: [1, 0, 3, 2].every((from, i) => pdf.contents[i] === source.contents[from]) }
  })
  await toolCheck('UI: PDF to Images', 'PDF to Images', [pdfFile('lecture.pdf')], { 'Pages (blank for all)': '1-2' }, out => ({
    names: names(out) === 'lecture-page-1.png,lecture-page-2.png', rendered: out.files.every(f => f.image.width > 500 && f.image.height > 500 && f.image.contrast > 100),
  }))
  await toolCheck('UI: Extract PDF Text', 'Extract PDF Text', [pdfFile('lecture.pdf')], {}, out => {
    const text = out.files[0].bytes.toString('utf8')
    return { name: names(out) === 'lecture.txt', pages: ['Page 1', 'Page 2', 'Page 3', 'Page 4'].every(p => text.includes(p)), words: /deadlock/i.test(text) }
  })
  await toolCheck('UI: Watermark PDF', 'Watermark PDF', [pdfFile('lecture.pdf')], { 'Watermark text': 'PRISM DEMO' }, out => {
    const pdf = pdfInfo(out.files[0].bytes), hex = Buffer.from('PRISM DEMO').toString('hex')
    return { name: names(out) === 'lecture-watermarked.pdf', pages: pdf.pages === source.pages, stamped: pdf.contents.length === source.pages && pdf.contents.every(c => c.toLowerCase().includes(hex) || c.includes('PRISM DEMO')) }
  })
  // Signs, renders the signed page with Prism, then finds the blue ink in the picture.
  const signed = (label, file, page, at) => uiCheck(label, async () => {
    const out = await uiToolOutput('Sign PDF', [pdfFile(file)], { Signature: 'Asha Rao', Page: String(page), 'Signature width (5–100% of the page)': '30', 'From left (%)': String(at.x), 'From top (%)': String(at.y) })
    writeFileSync(join(extra, 'signed.pdf'), out.files[0].bytes)
    const picture = (await uiToolOutput('PDF to Images', [pdfFile('extra/signed.pdf')], { 'Pages (blank for all)': String(page) })).files[0]
    const { width, height } = picture.image
    const pixels = spawnSync(join(engines, 'ffmpeg.exe'), ['-v', 'error', '-i', save(picture.bytes, 'png'), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 64 * 1024 * 1024 }).stdout
    const box = { left: width, top: height, right: 0, bottom: 0 }
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3
      if (pixels[i] < 60 && pixels[i + 1] < 75 && pixels[i + 2] > 80 && pixels[i + 2] < 130) { box.left = Math.min(box.left, x); box.right = Math.max(box.right, x); box.top = Math.min(box.top, y); box.bottom = Math.max(box.bottom, y) }
    }
    const seen = { left: Math.round(box.left / width * 100), top: Math.round(box.top / height * 100), right: Math.round(box.right / width * 100), pages: pdfInfo(out.files[0].bytes).pages, name: names(out) }
    if (Math.abs(seen.left - at.x) > 2 || Math.abs(seen.top - at.y) > 2 || Math.abs(seen.right - at.x - 30) > 2 || seen.pages !== source.pages) throw new Error(JSON.stringify(seen))
    return seen
  })
  await signed('UI: Sign PDF', 'lecture.pdf', 2, { x: 60, y: 80 })
  await signed('UI: Sign a rotated PDF', 'extra/lecture-rotated-90.pdf', 1, { x: 20, y: 70 })
  await uiCheck('UI: Draw and place a signature', () => page(`${openAndRun('Sign PDF', [pdfFile('lecture.pdf')], {}).split('const run =')[0]}
    const pad = document.querySelector('.signature-pad');
    const fire = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y }));
    Element.prototype.setPointerCapture = () => {}; // synthetic events have no real pointer to capture
    const p = pad.getBoundingClientRect();
    fire(pad, 'pointerdown', p.left + 40, p.top + 60); fire(pad, 'pointermove', p.left + 160, p.top + 20); fire(pad, 'pointermove', p.left + 240, p.top + 80); fire(pad, 'pointerup', p.left + 240, p.top + 80);
    const mark = await __wait(() => document.querySelector('.signature-sheet:not([hidden]) img'), 15000); await __sleep(300);
    const sheet = document.querySelector('.signature-sheet'); sheet.scrollIntoView({ block: 'center' }); await __sleep();
    const s = sheet.getBoundingClientRect();
    fire(sheet, 'pointerdown', s.left + s.width * .4, s.top + s.height * .5); await __sleep();
    const m = mark.getBoundingClientRect();
    const value = label => [...document.querySelectorAll('.active-tool .field')].find(l => l.querySelector('span').textContent === label).querySelector('input').value;
    const at = { x: value('From left (%)'), y: value('From top (%)'), centred: Math.abs((m.left + m.right) / 2 - s.left - s.width * .4) < 6 && Math.abs((m.top + m.bottom) / 2 - s.top - s.height * .5) < 6 };
    __click('Run tool'); const outcome = await __wait(() => document.querySelector('.active-tool .result') || document.querySelector('.active-tool form > .error'));
    return { ...at, result: outcome.textContent };`), r => r.centred && r.result.includes('lecture-signed.pdf'))
  await toolCheck('UI: Protect PDF', 'Protect PDF', [pdfFile('lecture.pdf')], { Password: 'demo123' }, out => {
    const open = pdfInfo(out.files[0].bytes, 'demo123'), closed = pdfInfo(out.files[0].bytes)
    return { name: names(out) === 'lecture-protect-pdf.pdf', encrypted: open.encrypted, opensWithPassword: open.pages === source.pages, closedWithout: closed.pages === 0 }
  })
  await toolCheck('UI: Unlock PDF', 'Unlock PDF', [pdfFile('extra/protected.pdf')], { Password: 'demo123' }, out => {
    const pdf = pdfInfo(out.files[0].bytes)
    return { name: names(out) === 'protected-unlock-pdf.pdf', decrypted: !pdf.encrypted, pages: pdf.pages === source.pages }
  })

  await toolCheck('UI: Compress Images', 'Compress Images', [jpg('photo-2.jpg')], { 'Output format': 'jpeg', 'Quality (1–100)': '40' }, out => ({
    name: names(out) === 'photo-2-compress-image.jpg', jpeg: out.files[0].bytes.readUInt16BE(0) === 0xffd8, smaller: out.files[0].bytes.length < size('photo-2.jpg'),
    sameSize: out.files[0].image.width === jpegSize('photo-2.jpg').width && out.files[0].image.height === jpegSize('photo-2.jpg').height,
  }))
  await toolCheck('UI: Crop Image', 'Crop Image', [jpg('photo-1.jpg')], { 'Left in pixels': '10', 'Top in pixels': '20', 'Width in pixels': '200', 'Height in pixels': '150' }, out => ({
    name: names(out) === 'photo-1-crop-image.png', cropped: out.files[0].image.width === 200 && out.files[0].image.height === 150,
  }))
  await uiCheck('UI: Crop Image editor shows crop box', () => page(`${openAndRun('Crop Image', [jpg('photo-1.jpg')], {}).split('const run =')[0]}
    const editor = await __wait(() => document.querySelector('.active-tool .crop-editor'), 15000);
    const box = await __wait(() => editor.querySelector('.crop-box'), 15000);
    return { editor: editor.getAttribute('aria-label'), box: box.getAttribute('aria-label'), handles: box.querySelectorAll('.crop-handle').length, shape: editor.querySelector('select[aria-label="Crop shape"]')?.value };
  `), r => r.editor === 'Crop editor' && r.box === 'Crop area' && r.handles === 8 && r.shape === 'Free')
  await toolCheck('UI: Rotate or Flip Images', 'Rotate or Flip Images', [jpg('photo-1.jpg')], { Transform: '90° clockwise' }, out => ({
    name: names(out) === 'photo-1-rotate-image.png', notSquare: photo.width !== photo.height, swapped: out.files[0].image.width === photo.height && out.files[0].image.height === photo.width,
  }))
  await toolCheck('UI: Convert Images', 'Convert Images', [png('photo-notes.png')], { 'Output format': 'webp' }, out => ({
    name: names(out) === 'photo-notes-convert-image.webp', webp: out.files[0].bytes.subarray(8, 12).toString() === 'WEBP', content: out.files[0].image.contrast > 100,
  }))
  await toolCheck('UI: Grayscale Images', 'Grayscale Images', [jpg('photo-1.jpg'), jpg('photo-3.jpg')], {}, out => ({
    names: names(out) === 'photo-1-gray-image.png,photo-3-gray-image.png', gray: out.files.every(f => f.image.gray && f.image.contrast > 0), sameSize: out.files[0].image.width === photo.width,
  }))
  await toolCheck('UI: Add Image Border', 'Add Image Border', [jpg('photo-1.jpg')], { 'Border in pixels': '25', 'Hex color': '#ff0000' }, out => ({
    name: names(out) === 'photo-1-border-image.png', grown: out.files[0].image.width === photo.width + 50 && out.files[0].image.height === photo.height + 50, red: String(out.files[0].image.corner) === '255,0,0',
  }))
  await toolCheck('UI: Convert to BMP', 'Convert Images', [['extra/red.bmp', 'image/bmp']], { 'Output format': 'bmp' }, out => ({
    name: names(out) === 'red-convert-image.bmp', same: out.files[0].bytes.equals(redBitmapOut(out.files[0].bytes)), size: out.files[0].image.width === 96 && out.files[0].image.height === 64, red: out.files[0].image.corner.join() === '255,0,0',
  }))
  await toolCheck('UI: Convert to ICO', 'Convert Images', [jpg('photo-1.jpg')], { 'Output format': 'ico' }, out => ({
    name: names(out) === 'photo-1.ico', header: out.files[0].bytes.readUInt16LE(2) === 1 && out.files[0].bytes.readUInt16LE(4) === 4, opens: out.files[0].image.width > 0,
  }))
  await toolCheck('UI: Resize by percentage', 'Resize Images', [['extra/red.bmp', 'image/bmp']], { 'Resize by': 'Percentage', 'Percentage (1–400)': '50' }, out => ({
    size: out.files[0].image.width === 48 && out.files[0].image.height === 32,
  }))
  await toolCheck('UI: Blur Images', 'Blur Images', [jpg('photo-1.jpg')], { 'Blur strength in pixels (1–100)': '30' }, out => ({
    name: names(out) === 'photo-1-blur-image.png', size: out.files[0].image.width === photo.width && out.files[0].image.height === photo.height, solidEdge: out.files[0].image.cornerAlpha === 255,
  }))
  await toolCheck('UI: Blur keeps a solid colour', 'Blur Images', [['extra/red.bmp', 'image/bmp']], {}, out => ({ red: out.files[0].image.corner.join() === '255,0,0' && out.files[0].image.contrast === 0 }))
  await toolCheck('UI: Pixelate Images', 'Pixelate Images', [jpg('photo-1.jpg')], { 'Pixel size': '32' }, out => ({
    name: names(out) === 'photo-1-pixelate-image.png', size: out.files[0].image.width === photo.width && out.files[0].image.height === photo.height,
    blocks: out.files[0].image.cornerBlock === 1 && out.files[0].image.contrast > 20,
  }))
  await toolCheck('UI: Round Profile Photo', 'Round Profile Photo', [jpg('photo-1.jpg')], {}, out => ({
    name: names(out) === 'photo-1-round-image.png', size: Math.min(photo.width, photo.height) === out.files[0].image.width && out.files[0].image.width === out.files[0].image.height,
    transparent: out.files[0].image.cornerAlpha === 0, content: out.files[0].image.contrast > 20,
  }))
  await toolCheck('UI: Watermark Images', 'Watermark Images', [['extra/red.bmp', 'image/bmp']], { 'Watermark text': 'Prism' }, out => ({
    name: names(out) === 'red-watermark-image.png', redBackground: String(out.files[0].image.corner) === '255,0,0',
    textChangedPixels: out.files[0].image.contrast > 100,
  }))
  await toolCheck('UI: Extract Image Palette', 'Extract Image Palette', [['extra/red.bmp', 'image/bmp']], { 'Number of colors': '3' }, out => ({
    red: out.text === '#ff0000',
  }))
  await toolCheck('UI: PDF to JPEG', 'PDF to Images', [pdfFile('lecture.pdf')], { 'Pages (blank for all)': '1', 'Output format': 'jpeg' }, out => ({
    name: names(out) === 'lecture-page-1.jpg', jpeg: out.files[0].bytes.readUInt16BE(0) === 0xffd8,
    visible: out.files[0].image.contrast > 50,
  }))

  const original = mediaInfo(readFileSync(join(demo, 'clip.mp4')), 'mp4')
  await toolCheck('UI: Compress Video', 'Compress Video', [clip], { 'CRF (18–40, higher means smaller)': '35' }, out => {
    const info = mediaInfo(out.files[0].bytes, 'mp4')
    return { name: names(out) === 'clip-compress-video.mp4', smaller: out.files[0].bytes.length < size('clip.mp4'), h264: info.video === 'h264', audio: !!info.audio, length: Math.abs(info.seconds - original.seconds) < 0.3 }
  })
  await toolCheck('UI: Trim Media', 'Trim Media', [clip], { 'Start in seconds': '1', 'Duration in seconds': '3', 'Output format': 'mp4' }, out => {
    const info = mediaInfo(out.files[0].bytes, 'mp4')
    return { name: names(out) === 'clip-trim-media.mp4', video: info.video === 'h264', length: Math.abs(info.seconds - 3) < 0.3 }
  })
  await uiCheck('UI: Trim Media editor shows trim editor', () => page(`${openAndRun('Trim Media', [clip], {}).split('const run =')[0]}
    const editor = await __wait(() => document.querySelector('.active-tool .trim-editor'), 15000);
    const video = await __wait(() => editor.querySelector('video[aria-label="Video to trim"]'), 15000);
    return { label: editor.getAttribute('aria-label'), heading: editor.querySelector('.preview-head strong')?.textContent, video: video.getAttribute('aria-label') };
  `), r => r.label === 'Trim editor' && r.heading === 'Pick the part to keep' && r.video === 'Video to trim')
  await toolCheck('UI: Convert Media', 'Convert Media', [clip], { 'Output format': 'wav' }, out => {
    const info = mediaInfo(out.files[0].bytes, 'wav')
    return { name: names(out) === 'clip-convert-media.wav', wav: out.files[0].bytes.subarray(8, 12).toString() === 'WAVE', pcm: info.audio === 'pcm_s16le', length: Math.abs(info.seconds - original.seconds) < 0.3 }
  })
  await toolCheck('UI: Mute Video', 'Mute Video', [clip], {}, out => {
    const info = mediaInfo(out.files[0].bytes, 'mp4')
    return { name: names(out) === 'clip-mute-video.mp4', hadAudio: !!original.audio, muted: !info.audio, video: info.video === 'h264', length: Math.abs(info.seconds - original.seconds) < 0.3 }
  })

  await toolCheck('UI: Resize Video', 'Resize Video', [clip], { 'Maximum height': '480' }, out => {
    const video = mediaInfo(out.files[0].bytes, 'mp4')
    return { name: names(out) === 'clip-resize-video.mp4', resolution: video.height === 480 && Math.abs(video.width / video.height - original.width / original.height) < 0.01, audio: !!video.audio }
  })
  await toolCheck('UI: Video to GIF', 'Video to GIF', [clip], { 'Seconds (1–15)': '2', 'Maximum width (96–640)': '240' }, out => {
    const { bytes } = out.files[0]
    const video = mediaInfo(bytes, 'gif')
    return { name: names(out) === 'clip-video-gif.gif', header: /^GIF8[79]a/.test(bytes.toString('latin1', 0, 6)), width: bytes.readUInt16LE(6) === 240, duration: video.seconds > 1.8 && video.seconds < 2.2 }
  })
  await toolCheck('UI: Change Video Playback Speed', 'Change Playback Speed', [clip], { 'Speed multiplier (0.5–2)': '2' }, out => {
    const video = mediaInfo(out.files[0].bytes, 'mp4')
    return { name: names(out) === 'clip-speed-media.mp4', duration: Math.abs(video.seconds - original.seconds / 2) < 0.4, audio: !!video.audio }
  })
  await toolCheck('UI: Change Audio Playback Speed', 'Change Playback Speed', [clip], { 'Speed multiplier (0.5–2)': '2', 'Output format': 'wav' }, out => {
    const audio = mediaInfo(out.files[0].bytes, 'wav')
    return { name: names(out) === 'clip-speed-media.wav', duration: Math.abs(audio.seconds - original.seconds / 2) < 0.4, audioOnly: !!audio.audio && !audio.video }
  })
  await uiCheck('UI: Merge Videos preview reorders clips', () => page(`${openAndRun('Merge Videos', [['extra/merge-a.mp4', 'video/mp4'], ['extra/merge-b.mp4', 'video/mp4']], {}).split('const run =')[0]}
    const preview = await __wait(() => document.querySelector('.active-tool [aria-label="Merge videos preview"]'), 15000);
    await __wait(() => preview.querySelectorAll('.merge-thumb img').length === 2, 15000);
    const before = [...preview.querySelectorAll('.merge-info strong')].map(el => el.textContent);
    preview.querySelector('button[aria-label="Move merge-a.mp4 down"]').click();
    await __sleep(100);
    const after = [...preview.querySelectorAll('.merge-info strong')].map(el => el.textContent);
    const meta = [...preview.querySelectorAll('.merge-info span')].map(el => el.textContent);
    return { before, after, hasDuration: meta.every(t => /0:0\\d\\.\\d/.test(t)) };
  `), r => r.before.join(',') === 'merge-a.mp4,merge-b.mp4' && r.after.join(',') === 'merge-b.mp4,merge-a.mp4' && r.hasDuration)
  await toolCheck('UI: Merge Videos', 'Merge Videos', [['extra/merge-a.mp4', 'video/mp4'], ['extra/merge-b.mp4', 'video/mp4']], {}, out => {
    const info = mediaInfo(out.files[0].bytes, 'mp4')
    return {
      name: names(out) === 'merged.mp4',
      h264: info.video === 'h264',
      aac: info.audio === 'aac',
      size: info.width === 320 && info.height === 240,
      duration: Math.abs(info.seconds - 3.5) <= 0.5,
    }
  })
  await uiCheck('UI: Merge Videos shows merged result player before saving', () => page(`${openAndRun('Merge Videos', [['extra/merge-a.mp4', 'video/mp4'], ['extra/merge-b.mp4', 'video/mp4']], {})}
    if (outcome.classList.contains('error')) throw new Error(outcome.textContent);
    const modeNote = outcome.querySelector('[role=status]')?.textContent ?? '';
    const video = await __wait(() => outcome.querySelector('video[aria-label="Video preview of merged.mp4"]'), 15000);
    await __wait(() => video.readyState >= 1 && Number.isFinite(video.duration) && video.duration > 2.5, 15000);
    return { src: video.getAttribute('src') ?? '', duration: video.duration, modeNote };
  `), r => r.src.startsWith('blob:') && Math.abs(r.duration - 3.5) <= 0.5 && r.modeNote.includes('re-encoded them to join them'))
  await toolCheck('UI: Merge Videos stream copy (identical clips)', 'Merge Videos', [['extra/copy-a.mp4', 'video/mp4'], ['extra/copy-b.mp4', 'video/mp4']], {}, out => {
    const info = mediaInfo(out.files[0].bytes, 'mp4')
    return {
      name: names(out) === 'merged.mp4',
      h264: info.video === 'h264',
      aac: info.audio === 'aac',
      size: info.width === 320 && info.height === 240,
      duration: Math.abs(info.seconds - 3.5) <= 0.5,
    }
  })
  await check('Merge Videos: two clips over 100 MB each join by path (stream copy) and play back', async () => {
    const bigA = join(extra, 'big-a.mp4'), bigB = join(extra, 'big-b.mp4')
    for (const [file, src] of [[bigA, null], [bigB, 'negate']]) {
      if (existsSync(file) && statSync(file).size > 100 * 1024 * 1024) continue
      const made = ff('-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30:duration=62', '-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=44100:duration=62', ...(src ? ['-vf', src] : []), '-c:v', 'libx264', '-preset', 'ultrafast', '-b:v', '15M', '-minrate', '15M', '-maxrate', '15M', '-bufsize', '30M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file)
      if (made.status !== 0) throw new Error('could not generate the large clip: ' + made.stderr)
    }
    const sizes = [statSync(bigA).size, statSync(bigB).size]
    if (sizes.some(n => n < 100 * 1024 * 1024)) throw new Error('large clips are smaller than 100 MB: ' + sizes)
    const start = Date.now()
    const res = await page(`
      const paths = [${JSON.stringify(bigA)}, ${JSON.stringify(bigB)}];
      const reg = await __invoke('register_media_paths', { paths });
      const out = await __invoke('merge_video_paths', { paths });
      const url = window.__TAURI_INTERNALS__.convertFileSrc(out.token, 'prismfile');
      const v = document.createElement('video');
      v.muted = true; v.preload = 'metadata'; v.src = url; document.body.appendChild(v);
      let duration = 0;
      try {
        await new Promise((resolve, reject) => { v.onloadedmetadata = () => { duration = v.duration; resolve() }; v.onerror = () => reject(new Error('video failed to load')); setTimeout(() => reject(new Error('metadata timed out')), 15000) });
      } finally { v.removeAttribute('src'); v.remove() }
      await __invoke('release_media_tokens', { tokens: [...reg.map(r => r.token), out.token] });
      return { reencoded: out.reencoded, size: out.size, duration };
    `)
    return { ...res, inputMB: Math.round((sizes[0] + sizes[1]) / 1048576), ms: Date.now() - start }
  }, r => r.reencoded === false && Math.abs(r.duration - 124) <= 2 && r.size > 200 * 1024 * 1024)

  await check('Merge Videos: disk paths stream copy, prismfile video preview, and copy save', async () => {
    const copyOutPath = join(scratch, 'stream-copied.mp4')
    const start = Date.now()
    const res = await page(`
      const paths = [${JSON.stringify(join(extra, 'copy-a.mp4'))}, ${JSON.stringify(join(extra, 'copy-b.mp4'))}];
      const reg = await __invoke('register_media_paths', { paths });
      const probes = await Promise.all(reg.map(r => __invoke('probe_media_clip', { path: r.path })));
      const out = await __invoke('merge_video_paths', { paths });
      const url = window.__TAURI_INTERNALS__.convertFileSrc(out.token, 'prismfile');
      const v = document.createElement('video');
      v.muted = true;
      v.preload = 'metadata';
      v.src = url;
      document.body.appendChild(v);
      let loadedDuration = 0;
      try {
        await new Promise((resolve, reject) => {
          v.onloadedmetadata = () => { loadedDuration = v.duration; resolve(); };
          v.onerror = () => reject(new Error('Video failed to load from ' + url));
          setTimeout(() => reject(new Error('Video metadata timed out')), 10000);
        });
      } finally {
        v.removeAttribute('src');
        v.remove();
      }
      await __invoke('copy_allowed_file', { token: out.token, destination: ${JSON.stringify(copyOutPath)} });
      await __invoke('release_media_tokens', { tokens: [...reg.map(r => r.token), out.token] });
      return {
        regCount: reg.length,
        codecs: probes.map(p => p.video_codec + ':' + p.audio_codec),
        reencoded: out.reencoded,
        url,
        loadedDuration,
      };
    `)
    const elapsed = Date.now() - start
    const info = mediaInfo(readFileSync(copyOutPath), 'mp4')
    return { ...res, elapsed, info }
  }, r => !r.reencoded && r.url.includes('prismfile') && Math.abs(r.loadedDuration - 3.5) <= 0.5 && r.elapsed < 10000 && r.info.video === 'h264' && r.info.audio === 'aac' && Math.abs(r.info.seconds - 3.5) <= 0.5)
  await toolCheck('UI: JSON to CSV (CSV ↔ JSON)', 'CSV ↔ JSON', [['extra/students.json', 'application/json']], {}, out => ({
    name: names(out) === 'students.csv', rows: out.files[0].bytes.toString('utf8').replace(/\r/g, '') === 'name,marks\nAsha,91\nRavi,84',
  }))
  await toolCheck('UI: Create ZIP', 'Create ZIP', [pdfFile('chapter-1.pdf'), ['students.csv', 'text/csv']], {}, out => {
    const zip = out.files[0].bytes.toString('latin1')
    return { name: names(out) === 'files.zip', magic: zip.startsWith('PK'), entries: zip.includes('chapter-1.pdf') && zip.includes('students.csv') }
  })
  await toolCheck('UI: Extract ZIP', 'Extract ZIP', [['extra/bundle.zip', 'application/zip']], {}, out => ({
    names: names(out) === 'hello.txt,students.csv', text: out.files[0].bytes.toString() === 'hello from prism', csv: out.files[1].bytes.equals(readFileSync(join(demo, 'students.csv'))),
  }))
  await toolCheck('UI: Generate QR Code', 'Generate QR Code', [], { 'Text or URL': 'https://example.com/prism' }, out => ({
    name: names(out) === 'qr-code.png', square: out.files[0].image.width === 600 && out.files[0].image.height === 600, blackAndWhite: out.files[0].image.gray && out.files[0].image.contrast === 255,
  }))
  await toolCheck('UI: Generate Password', 'Generate Password', [], { 'Length (12–128)': '32' }, out => ({
    length: out.text.length === 32, noSpaces: !/\s/.test(out.text),
  }))
  await toolCheck('UI: Word Count', 'Word Count', [], { Text: 'Prism works fully offline on Windows.' }, out => ({
    words: out.text.startsWith('6 words\n'), characters: out.text.includes('37 characters'), time: out.text.includes('1 min'),
  }))

  await toolCheck('UI: Add PDF Page Numbers', 'Add PDF Page Numbers', [pdfFile('lecture.pdf')], { 'Starting number': '17' }, out => {
    const pdf = pdfInfo(out.files[0].bytes)
    return {
      name: names(out) === 'lecture-numbered.pdf',
      pages: pdf.pages === source.pages,
      numbers: pdf.contents.length === source.pages && pdf.contents.every((stream, index) => stream.includes(`(${17 + index}) Tj`)),
    }
  })
  await toolCheck('UI: Generate UUID', 'Generate UUID', [], { 'Number of UUIDs': '3' }, out => {
    const ids = out.text.trim().split('\n')
    return {
      count: ids.length === 3 && new Set(ids).size === 3,
      version: ids.every(id => /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id)),
    }
  })
  await toolCheck('UI: Convert Text Case', 'Convert Text Case', [], { Text: 'Prism HTTPServer', Case: 'snake_case' }, out => ({
    converted: out.text === 'prism_http_server',
  }))
  await toolCheck('UI: Extract ZIP with duplicate filenames', 'Extract ZIP', [['extra/duplicate-names.zip', 'application/zip']], {}, out => ({
    names: names(out) === 'report.txt,REPORT (2).TXT',
    contents: out.files.map(file => file.bytes.toString()).join(',') === 'first,second',
  }))

  await toolCheck('UI: Unit Converter', 'Unit Converter', [], { Value: '-40', Conversion: 'Celsius to Fahrenheit' }, out => ({ value: out.text === '-40 fahrenheit' }))
  await toolCheck('UI: Number Base Converter', 'Number Base Converter', [], { Integer: '9007199254740993', 'From base': 'Decimal', 'To base': 'Hexadecimal' }, out => ({ exact: out.text === '20000000000001' }))
  await toolCheck('UI: CGPA Calculator', 'CGPA Calculator', [], { 'Credits, grade point': '3,9\n4,8' }, out => ({ weighted: out.text === '8.43 / 10' }))
  await toolCheck('UI: XML to JSON', 'XML ↔ JSON', [['extra/course.xml', 'application/xml']], {}, out => ({
    name: names(out) === 'course.json',
    content: JSON.stringify(JSON.parse(out.files[0].bytes.toString())) === readFileSync(join(extra, 'course.json'), 'utf8'),
  }))
  await toolCheck('UI: JSON to XML', 'XML ↔ JSON', [['extra/course.json', 'application/json']], {}, out => ({
    name: names(out) === 'course.xml',
    content: out.files[0].bytes.toString().trim().split('\n')[1] === readFileSync(join(extra, 'course.xml'), 'utf8'),
  }))
  await toolCheck('UI: Wi-Fi QR Code', 'Wi-Fi QR Code', [], { 'Network name': 'Prism Demo', Security: 'Open network' }, out => ({
    name: names(out) === 'wifi-qr.png', code: out.files[0].image.width === 600 && out.files[0].image.contrast === 255,
  }))
  await toolCheck('UI: Markdown to HTML', 'Markdown to HTML', [], { Markdown: '# Notes\n\n**Bold** <script>alert(1)</script>' }, out => {
    const html = out.files[0].bytes.toString('utf8')
    return { name: names(out) === 'document.html', heading: html.includes('<h1>Notes</h1>'), bold: html.includes('<strong>Bold</strong>'), safe: !html.includes('<script') }
  })
  await uiCheck('Markdown: live preview and opening files', () => page(`${openAndRun('Markdown to HTML', [], { Markdown: '## Live *now*' }).split('const run =')[0]}
    const frame = await __wait(() => document.querySelector('iframe[title="Markdown preview"]'), 15000);
    await __wait(() => frame.srcdoc.includes('<h2>Live <em>now</em></h2>'), 10000);
    const input = document.querySelector('[aria-label="Markdown file"]'), area = document.querySelector('.active-tool textarea');
    __setFiles(input, [new File([new Uint8Array([0xff, 0xfe, 0, 1])], 'photo.md')]);
    const error = (await __wait(() => document.querySelector('.markdown-preview .error'), 10000)).textContent;
    __setFiles(input, [new File(['# From file'], 'notes.md')]); await __wait(() => area.value === '# From file', 10000);
    await __wait(() => frame.srcdoc.includes('<h1>From file</h1>'), 10000);
    return { error, cleared: !document.querySelector('.markdown-preview .error'), sandbox: frame.getAttribute('sandbox') };
  `), r => /not a text file/.test(r.error) && r.cleared && r.sandbox === '')
  await toolCheck('UI: Compare Text', 'Compare Text', [], { 'Original text': 'Prism\nBefore', 'Revised text': 'Prism\nAfter' }, out => ({
    summary: out.text === '1 added, 1 removed', visible: out.comparison.length === 2 && out.comparison[0].endsWith('Before') && out.comparison[1].endsWith('After'),
  }))
  await uiCheck('UI: CSV to Excel', async () => {
    const out = await uiToolOutput('CSV ↔ Excel', [['extra/table.csv', 'text/csv']])
    const rows = await readSheet(new Blob([out.files[0].bytes]), 1)
    if (names(out) !== 'table.xlsx' || out.shown[0] !== 'table.xlsx' || JSON.stringify(rows) !== JSON.stringify(workbookRows)) throw new Error('Workbook rows did not match the CSV input.')
    return names(out)
  })
  await toolCheck('UI: Excel to CSV', 'CSV ↔ Excel', [['extra/table.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']], {}, out => ({
    name: names(out) === 'table.csv',
    contents: out.files[0].bytes.toString().replace(/\r/g, '') === `Roll,Value\n001,"'=1+1"\n002,"A,B"`,
  }))

  // Likely demo mistakes: a readable message, no stack trace, and a form that is ready again.
  const readable = expected => r => r.error.includes(expected) && r.alert && r.button === 'Run tool' && r.enabled && !r.result &&
    !/\n\s*at |\[object |undefined|TypeError|SyntaxError/.test(r.error)
  const errorCheck = (label, tool, files, fields, expected) => uiCheck(label, () => evaluate(uiToolError(tool, files, fields)), readable(expected))
  await errorCheck('Error: Invalid XML', 'XML ↔ JSON', [['extra/malformed.xml', 'application/xml']], {}, 'This XML could not be read.')
  await errorCheck('Error: Unlock PDF wrong password', 'Unlock PDF', [pdfFile('extra/protected.pdf')], { Password: 'nope' }, 'The password is incorrect.')
  await errorCheck('Error: Merge PDF with a non-PDF', 'Merge PDF', [pdfFile('chapter-1.pdf'), pdfFile('extra/not-a-pdf.pdf')], {}, 'not a readable PDF')
  await errorCheck('Error: Merge PDF with a protected PDF', 'Merge PDF', [pdfFile('chapter-1.pdf'), pdfFile('extra/protected.pdf')], {}, 'password-protected')
  await errorCheck('Error: Merge Videos with one clip', 'Merge Videos', [['extra/merge-a.mp4', 'video/mp4']], {}, 'Choose at least two videos to merge.')
  await uiCheck('UI: Merge Videos error disappears after removing the clip', () => page(`${openAndRun('Merge Videos', [['extra/merge-a.mp4', 'video/mp4']], {})}
    if (!outcome.classList.contains('error')) throw new Error('Expected error first');
    document.querySelector('button[aria-label="Remove merge-a.mp4"]').click();
    await __sleep(100);
    const submitBtn = document.querySelector('.active-tool button[type=submit]');
    return { hasError: !!document.querySelector('.active-tool .error'), disabled: !!submitBtn?.disabled };
  `), r => !r.hasError && r.disabled)
  await uiCheck('UI: Merge PDF error disappears after removing bad file', () => page(`${openAndRun('Merge PDF', [pdfFile('chapter-1.pdf'), pdfFile('extra/not-a-pdf.pdf')], {})}
    if (!outcome.classList.contains('error')) throw new Error('Expected error first');
    document.querySelector('button[aria-label="Remove not-a-pdf.pdf"]').click();
    await __sleep(100);
    return { hasError: !!document.querySelector('.active-tool .error') };
  `), r => !r.hasError)
  await errorCheck('Error: Merge Videos with an unreadable file', 'Merge Videos', [['extra/merge-a.mp4', 'video/mp4'], ['extra/not-a-pdf.pdf', 'video/mp4']], {}, 'not a supported audio or video format')
  await errorCheck('Error: CSV↔JSON non-array JSON', 'CSV ↔ JSON', [['extra/not-array.json', 'application/json']], {}, 'array of objects')
  // Malformed JSON must be explained in plain words, not with the JavaScript parser's message.
  await uiCheck('Error: CSV↔JSON malformed JSON', () => evaluate(uiToolError('CSV ↔ JSON', [['extra/broken.json', 'application/json']])),
    r => readable('JSON')(r) && !/Unexpected (token|non-whitespace|end)|"(\.\.\.)? is not valid JSON|at position/.test(r.error))
  await errorCheck('Error: Sign PDF without a signature', 'Sign PDF', [pdfFile('lecture.pdf')], {}, 'Draw or type your signature first.')
  await errorCheck('Error: Sign PDF page out of range', 'Sign PDF', [pdfFile('lecture.pdf')], { Signature: 'Asha', Page: '99' }, 'Page must be between 1 and 4.')
  await errorCheck('Error: Blur strength out of range', 'Blur Images', [jpg('photo-1.jpg')], { 'Blur strength in pixels (1–100)': '500' }, 'Blur strength must be between 1 and 100.')
  await errorCheck('Error: Empty Markdown', 'Markdown to HTML', [], {}, 'Enter some Markdown first.')
  // After all those failures the same window must still do real work.
  await uiCheck('Recovery: Merge PDF after errors', () => evaluate(uiTool('Merge PDF', [pdfFile('chapter-1.pdf'), pdfFile('chapter-2.pdf')])), r => r === 'merged.pdf')
  await check('Every catalog tool ran through the UI', async () => {
    const catalog = [...readFileSync(new URL('../src/catalog.ts', import.meta.url), 'utf8').matchAll(/\{ id: '[^']+', name: '([^']+)'/g)].map(m => m[1])
    const missing = catalog.filter(name => !exercised.has(name))
    return missing.length || !catalog.length ? `missing: ${missing.join(', ')}` : `${catalog.length} tools`
  }, v => /^\d+ tools$/.test(v))

  savedStorage = await evaluate(`Object.fromEntries(${JSON.stringify(storageKeys)}.map(k => [k, localStorage.getItem(k)]))`)
  const stamp = Date.now().toString(36)

  await check('Study: screen shows question box, Ask and offline library', () => page(`
    const root = await __pane('Study tutor', 'Study question');
    const question = root.querySelector('textarea[aria-label="Study question"]');
    const ask = __button(root, 'Ask');
    const details = [...root.querySelectorAll('details')].find(d => d.querySelector('summary')?.textContent.includes('Look something up in the offline library'));
    return { question: !!question, ask: !!ask && ask.textContent.trim() === 'Ask', details: !!details, summary: details?.querySelector('summary')?.textContent.trim() ?? '' };
  `), r => r.question && r.ask && r.details && r.summary.includes('Look something up in the offline library'))
  await check('Study: import PDF and ask', () => page(`
    const root = await __pane('Study tutor', 'Study question');
    __setFiles(root.querySelector('input[type=file][accept*=".pdf"]'), [__file('lecture.pdf', ${JSON.stringify(b64('lecture.pdf'))}, 'application/pdf')]);
    await __wait(() => !root.querySelector('.spin') && (__sources(root).includes('lecture.pdf') || __alert(root)), 60000);
    if (!__sources(root).includes('lecture.pdf')) throw new Error(__alert(root));
    __type(root.querySelector('[aria-label="Study question"]'), 'What is a deadlock?');
    const reply = await __reply(root, () => __press(root, 'Ask'));
    return { citedInText: /p\\.\\s*\\d|page \\d/i.test(reply.text), refs: reply.refs, text: reply.text };
  `), r => /resource|process|wait|block/i.test(r.text) && r.refs.some(x => /^lecture\.pdf p\.\d+$/.test(x)))
  await check('Study: photo OCR + summarize all', () => page(`
    const root = await __pane('Study tutor', 'Study question');
    __setFiles(root.querySelector('input[type=file][accept="image/*"]'), [__file('photo-notes.png', ${JSON.stringify(b64('photo-notes.png'))}, 'image/png')]);
    await __wait(() => !root.querySelector('.spin') && (__sources(root).includes('photo-notes.png') || __alert(root)), 60000);
    if (!__sources(root).includes('photo-notes.png')) throw new Error(__alert(root));
    const reply = await __reply(root, () => __press(root, 'Summarize all sources'));
    return { sources: __sources(root), refs: [...new Set(reply.refs)], text: reply.text };
  `), r => r.sources.includes('photo-notes.png') && r.sources.length >= 2 && r.text.trim().length > 40 && r.refs.includes('photo-notes.png'))
  await check('Study: state survives navigation', () => page(`
    let root = await __pane('Study tutor', 'Study question');
    const state = () => JSON.stringify({ sources: __sources(root), replies: __replies(root) });
    const before = state(), sources = __sources(root).length, replies = __replies(root).length;
    await __view('Daily planner');
    root = await __pane('Study tutor', 'Study question');
    return { sources, replies, same: state() === before };
  `), r => r.sources > 0 && r.replies > 0 && r.same)
  await check('Study: Kiwix lookup to source', () => page(`
    const root = await __pane('Study tutor', 'Study question');
    const lib = root.querySelector('details.library-simple');
    if (lib && !lib.open) { lib.querySelector('summary').click(); await __sleep(100); }
    __type(root.querySelector('[aria-label="Kiwix query"]'), 'algorithm');
    const before = __sources(root).length;
    await __press(root, 'Look up');
    await __wait(() => !root.querySelector('.spin') && (__button(root, 'Add as source') || __alert(root)), 60000);
    if (!__button(root, 'Add as source')) throw new Error(__alert(root));
    await __press(root, 'Add as source');
    return { added: __sources(root).length - before, name: __sources(root).at(-1) };
  `), r => r.added === 1 && r.name.startsWith('Kiwix: '))
  await check('AI writing: fix grammar and undo', () => page(`
    const root = await __pane('AI writing', 'Draft text');
    const draft = root.querySelector('[aria-label="Draft text"]');
    const original = 'She go to school yesterday and she have a apple.';
    __type(draft, original); await __sleep();
    await __reply(root, () => __press(root, 'Fix grammar'));
    const fixed = draft.value;
    await __press(root, 'Undo rewrite');
    return { changed: fixed !== original && fixed.trim().length > 0, restored: draft.value === original, undoGone: !__button(root, 'Undo rewrite'), fixed };
  `), r => r.changed && r.restored && r.undoGone)
  await check('Editor: title and body persist', async () => {
    const title = `E2E note ${stamp}`, body = `Persistence body ${stamp}`
    const find = `await __view('Document editor');
      const input = await __wait(() => document.querySelector('[aria-label="Note title"]'), 30000);
      const editor = document.querySelector('[contenteditable][aria-label="Document editor"]');`
    await page(`${find}
      __type(input, ${JSON.stringify(title)});
      editor.focus(); document.execCommand('selectAll'); document.execCommand('insertText', false, ${JSON.stringify(body)});
      await __sleep(500);
    `)
    await reload()
    return page(`${find}
      return { title: input.value === ${JSON.stringify(title)}, body: editor.textContent.trim() === ${JSON.stringify(body)}, text: editor.textContent.slice(0, 60) };
    `)
  }, r => r.title && r.body)
  await check('Editor: exports preserve chosen font, size and inline formatting', async () => {
    // Default setting = save automatically into <Downloads>\Prism, no dialog. Read the files from disk.
    await page(`await __invoke('set_save_settings', { folder: null, mode: 'auto' })`)
    const look = await page(`
      await __view('Document editor');
      const editor = document.querySelector('[contenteditable][aria-label="Document editor"]');
      __type(document.querySelector('[aria-label="Note title"]'), 'Export check');
      editor.innerHTML = '<p>Binary search halves the range.</p><p><strong>BoldRun</strong> <em>ItalicRun</em> <u>UnderlinedRun</u></p>';
      editor.dispatchEvent(new InputEvent('input', { bubbles: true }));
      const pick = (label, value) => { const el = [...document.querySelectorAll('.field')].find(l => l.querySelector(':scope > span')?.textContent === label).querySelector('select'); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })) };
      pick('Document font', 'Times New Roman'); pick('Text size', '14'); await __sleep();
      const shown = getComputedStyle(editor); const look = shown.fontFamily + ' ' + shown.fontSize;
      const root = document.querySelector('section[aria-label="Editor"]');
      for (const type of ['DOCX', 'PDF']) { await __press(root, 'Export ' + type); await __wait(() => root.querySelector('p[role=status]')?.textContent === type + ' exported.', 20000) }
      return look;
    `)
    const files = { look, saved: { 'Export check.docx': readFileSync(join(downloads, 'Prism', 'Export check.docx')).toString('base64'), 'Export check.pdf': readFileSync(join(downloads, 'Prism', 'Export check.pdf')).toString('base64') } }
    const { BlobReader: Reader, TextWriter, ZipReader } = await import('@zip.js/zip.js')
    const entries = await new ZipReader(new Reader(new Blob([Buffer.from(files.saved['Export check.docx'], 'base64')]))).getEntries()
    const part = name => entries.find(entry => entry.filename === name).getData(new TextWriter(), { useWebWorkers: false })
    const styles = await part('word/styles.xml'), body = await part('word/document.xml')
    const pdfPath = save(Buffer.from(files.saved['Export check.pdf'], 'base64'), 'pdf')
    const pdf = qpdf('--qdf', '--object-streams=disable', pdfPath, '-').stdout
    const bold = /\/F10 14(?:\.0*)? Tf[^)]*\(BoldRun\) Tj/.test(pdf)
    const italic = /\/F11 14(?:\.0*)? Tf[^)]*\(ItalicRun\) Tj/.test(pdf)
    const underline = /\(UnderlinedRun\) Tj[\s\S]*?\n[\d.]+ [\d.]+ m\n[\d.]+ [\d.]+ l\nS/.test(pdf)
    return { look: files.look, docx: /Times New Roman/.test(styles) && /<w:sz w:val="28"\/>/.test(styles) && body.includes('Binary search halves the range.'), pdf: pdf.includes('Binary search halves the range.') && /\/F\d+ 14(\.0*)? Tf/.test(pdf) && pdf.includes('/Times-Roman'), bold, italic, underline }
  }, r => /Times New Roman/.test(r.look) && r.docx && r.pdf && r.bold && r.italic && r.underline)
  // ---- Save files to (0.2.1): nothing may ever be written relative to the working directory ----
  let originalSaveSettings
  const settingsView = () => page(`return await __invoke('get_save_settings')`)
  const openSettings = () => page(`[...document.querySelectorAll('.sidebar-bottom button')].find(b => b.textContent.includes('Settings')).click(); await __wait(() => document.querySelector('[aria-label="Save files to"]'), 20000); return true`)
  const outputToken = () => page(`const out = await __invoke('process_media_path', { tool: 'mute-video', path: ${JSON.stringify(join(extra, 'copy-a.mp4'))}, params: {} }); return out.token`)
  await check('Save files: default is Downloads\\Prism from the Windows known folder, automatic', async () => {
    originalSaveSettings = await settingsView()
    await page(`await __invoke('set_save_settings', { folder: null, mode: 'auto' })`)
    const s = await settingsView()
    return { ...s, expected: join(downloads, 'Prism') }
  }, r => r.mode === 'auto' && r.folder === null && r.effectiveFolder === r.expected && r.defaultFolder === r.expected && !r.notice)
  await check('Save files: Settings shows the folder, Change folder / Open folder and the automatic/ask choice', async () => {
    await openSettings()
    return page(`
      const panel = document.querySelector('[aria-label="Save files to"]');
      return { folder: panel.querySelector('[data-testid=save-folder]').textContent, buttons: [...panel.querySelectorAll('button')].map(b => b.textContent.trim()), pressed: [...panel.querySelectorAll('button[aria-pressed=true]')].map(b => b.textContent.trim()) };
    `)
  }, r => r.folder.startsWith(join(downloads, 'Prism')) && ['Change folder', 'Open folder', 'Save automatically', 'Ask every time'].every(t => r.buttons.includes(t)) && r.pressed.join() === 'Save automatically')
  await check('Save files: second export of the same name gets " (2)", shows full path and Show in folder', async () => {
    const out = await page(`
      await __view('Document editor');
      const root = document.querySelector('section[aria-label="Editor"]');
      await __press(root, 'Export DOCX');
      const notice = await __wait(() => root.querySelector('[data-testid=saved-notice]'), 20000);
      return { text: notice.textContent, hasShow: [...notice.querySelectorAll('button')].some(b => b.textContent.includes('Show in folder')) };
    `)
    const first = join(downloads, 'Prism', 'Export check.docx'), second = join(downloads, 'Prism', 'Export check (2).docx')
    return { ...out, second, same: existsSync(second) && statSync(second).size > 1000 && statSync(first).size > 1000 && readFileSync(first).toString('hex').slice(0, 8) === readFileSync(second).toString('hex').slice(0, 8) }
  }, r => r.text.includes(r.second) && r.hasShow && r.same)
  await check('Save files: tool output saved automatically (copy of a real FFmpeg result), never overwritten', async () => {
    const t1 = await outputToken(), t2 = await outputToken()
    const one = await page(`return await __invoke('save_output_token', { name: 'copy-a-mute-video.mp4', token: ${JSON.stringify(t1)} })`)
    const two = await page(`return await __invoke('save_output_token', { name: 'copy-a-mute-video.mp4', token: ${JSON.stringify(t2)} })`)
    return { one: one.path, two: two.path, sizes: [statSync(one.path).size, statSync(two.path).size] }
  }, r => r.one === join(downloads, 'Prism', 'copy-a-mute-video.mp4') && r.two === join(downloads, 'Prism', 'copy-a-mute-video (2).mp4') && r.sizes[0] > 1000 && r.sizes[0] === r.sizes[1])
  await check('Save files: Change folder (native picker stubbed) moves the next save, Use default restores it', async () => {
    mkdirSync(customFolder, { recursive: true })
    await openSettings()
    const picked = await page(`
      const real = window.fetch;
      window.fetch = async (url, options) => { if (decodeURIComponent(String(url)).endsWith('plugin:dialog|open')) return new Response(JSON.stringify(${JSON.stringify(customFolder)}), { headers: { 'Content-Type': 'application/json', 'Tauri-Response': 'ok' } }); return real(url, options) };
      try { const panel = document.querySelector('[aria-label="Save files to"]'); await __press(panel, 'Change folder'); await __wait(() => panel.querySelector('[data-testid=save-folder]').textContent.startsWith(${JSON.stringify(customFolder)}), 15000); return panel.querySelector('[data-testid=save-folder]').textContent } finally { window.fetch = real }
    `)
    const t = await outputToken()
    const saved = await page(`return await __invoke('save_output_token', { name: 'to-custom.mp4', token: ${JSON.stringify(t)} })`)
    const inCustom = existsSync(join(customFolder, 'to-custom.mp4')) && !existsSync(join(downloads, 'Prism', 'to-custom.mp4'))
    await page(`await __press(document.querySelector('[aria-label="Save files to"]'), 'Use default'); await __wait(() => document.querySelector('[data-testid=save-folder]').textContent.startsWith(${JSON.stringify(join(downloads, 'Prism'))}), 15000)`)
    return { picked, saved: saved.path, inCustom, afterReset: (await settingsView()).folder }
  }, r => r.picked.startsWith(customFolder) && r.saved === join(customFolder, 'to-custom.mp4') && r.inCustom && r.afterReset === null)
  await check('Save files: "Ask every time" opens the Save dialog inside the folder (absolute path), cancel is clean', async () => {
    await openSettings()
    await page(`await __press(document.querySelector('[aria-label="Save files to"]'), 'Ask every time'); await __wait(() => document.querySelector('[aria-label="Save files to"] button[aria-pressed=true]')?.textContent.trim() === 'Ask every time', 10000)`)
    const out = await page(`
      await __view('Document editor');
      const root = document.querySelector('section[aria-label="Editor"]');
      const real = window.fetch; let offered = '', written = '';
      let answer = 'save';
      const ok = value => new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json', 'Tauri-Response': 'ok' } });
      window.fetch = async (url, options) => {
        const command = decodeURIComponent(String(url));
        if (command.endsWith('plugin:dialog|save')) { offered = JSON.parse(options.body).options.defaultPath; return ok(answer === 'save' ? offered.replace('Export check', 'Chosen by user') : null) }
        if (command.endsWith('plugin:fs|write_file')) { written = String((await new Response(options.body).arrayBuffer()).byteLength); return ok(null) }
        return real(url, options);
      };
      try {
        await __press(root, 'Export DOCX'); await __wait(() => root.querySelector('p[role=status]')?.textContent === 'DOCX exported.', 20000);
        const notice = root.querySelector('[data-testid=saved-notice]')?.textContent ?? '';
        answer = 'cancel';
        await __press(root, 'Export DOCX'); await __wait(() => root.querySelector('p[role=status]')?.textContent === 'Export cancelled.', 20000);
        return { offered, written, notice, noticeAfterCancel: !!root.querySelector('[data-testid=saved-notice]') };
      } finally { window.fetch = real }
    `)
    // a token output copied to an absolute chosen path works; a relative one is refused
    const t = await outputToken()
    const refused = await page(`try { await __invoke('copy_allowed_file', { token: ${JSON.stringify(t)}, destination: 'relative-output.mp4' }); return 'accepted' } catch (e) { return String(e) }`)
    const chosen = join(scratch, 'chosen-by-dialog.mp4')
    await page(`await __invoke('copy_allowed_file', { token: ${JSON.stringify(t)}, destination: ${JSON.stringify(chosen)} })`)
    const leaked = [join(sysDir, 'relative-output.mp4'), join(dirname(exe), 'relative-output.mp4')].filter(existsSync)
    await page(`await __invoke('set_save_settings', { folder: null, mode: 'auto' })`)
    return { ...out, refused, chosenSize: statSync(chosen).size, leaked }
  }, r => r.offered.startsWith(join(downloads, 'Prism') + '\\') && r.offered.endsWith('Export check.docx') && Number(r.written) > 1000 && r.notice.includes('Chosen by user.docx') && !r.noticeAfterCancel && /full file location/i.test(r.refused) && r.chosenSize > 1000 && r.leaked.length === 0)
  await check('Save files: unusable folder falls back to Downloads\\Prism with a plain-words message', async () => {
    await page(`await __invoke('set_save_settings', { folder: null, mode: 'auto' })`)
    const blocker = join(scratch, 'blocker.txt'); writeFileSync(blocker, 'a file, not a folder')
    const refused = await page(`try { await __invoke('set_save_settings', { folder: ${JSON.stringify(join(blocker, 'inside'))}, mode: 'auto' }); return 'accepted' } catch (e) { return String(e) }`)
    // The folder is valid when chosen, then disappears (replaced by a file): saves must still succeed.
    const gone = join(scratch, 'vanishing'); mkdirSync(gone, { recursive: true })
    await page(`await __invoke('set_save_settings', { folder: ${JSON.stringify(gone)}, mode: 'auto' })`)
    rmSync(gone, { recursive: true, force: true }); writeFileSync(gone, 'now a file')
    const t = await outputToken()
    const saved = await page(`return await __invoke('save_output_token', { name: 'fallback.mp4', token: ${JSON.stringify(t)} })`)
    const view = await settingsView()
    await page(`await __invoke('set_save_settings', { folder: null, mode: 'auto' })`)
    return { refused, saved: saved.path, notice: saved.notice, viewNotice: view.notice, exists: existsSync(saved.path) }
  }, r => /cannot save into/i.test(r.refused) && r.saved === join(downloads, 'Prism', 'fallback.mp4') && /instead/.test(r.notice) && /instead/.test(r.viewNotice) && r.exists)
  await check('Save files: nothing leaked into System32 or the install folder, app started from System32', async () => {
    const pattern = /export check|chosen by user|copy-a|to-custom|fallback|relative-output|merged|prism/i
    const sysNew = listDir(sysDir).filter(n => !sysBefore.has(n) && pattern.test(n))
    const exeNew = listDir(dirname(exe)).filter(n => !exeDirBefore.has(n) && pattern.test(n))
    await page(`await __invoke('set_save_settings', { folder: ${JSON.stringify(originalSaveSettings?.folder ?? null)}, mode: ${JSON.stringify(originalSaveSettings?.mode ?? 'auto')} })`)
    return { sysNew, exeNew }
  }, r => r.sysNew.length === 0 && r.exeNew.length === 0)
  await check('Planner: add, done, persist', async () => {
    const task = `E2E task ${stamp}`
    const box = `document.querySelector('[aria-label^="Mark ${task} "]')`
    const before = await page(`
      await __view('Daily planner');
      const input = await __wait(() => document.querySelector('[aria-label="Task title"]'), 30000);
      const planner = document.querySelector('section[aria-label="Planner"]');
      const count = planner.querySelectorAll('input[type=checkbox]').length;
      __type(input, ${JSON.stringify(task)}); await __sleep();
      await __press(planner, 'Add task');
      (await __wait(() => ${box}, 10000)).click();
      await __wait(() => ${box}.checked, 10000); await __sleep(500);
      return count;
    `)
    await reload()
    return page(`
      await __view('Daily planner');
      const done = (await __wait(() => ${box}, 10000)).checked;
      document.querySelector('[aria-label="Remove ${task}"]').click(); await __sleep(500);
      return { done, removed: !${box}, tasksBefore: ${before} };
    `)
  }, r => r.done && r.removed)

  await check('AI writing: presets', () => page(`
    const root = await __pane('AI writing', 'Draft text');
    const run = async (label, text) => { __type(root.querySelector('[aria-label="Draft text"]'), text); await __sleep(); return (await __reply(root, () => __press(root, label))).text };
    const email = await run('Formal email', 'Ask the professor for a two-day extension on the database assignment');
    const kept = root.querySelector('[aria-label="Draft text"]').value.startsWith('Ask the professor');
    const simple = await run('Explain simply', 'What is recursion?');
    const code = await run('Fix code', 'def total(items):\\n    sum = 0\\n    for i in items:\\n        sum =+ i\\n    return sum');
    const tone = await run('Academic tone', 'The app is really cool and it does not need the internet.');
    const replaced = !root.querySelector('[aria-label="Draft text"]').value.startsWith('The app is really cool');
    __type(root.querySelector('[aria-label="Draft text"]'), ''); await __sleep(); await __press(root, 'Academic tone');
    return { kept, replaced, email, simple, code, tone, empty: __alert(root) };
  `), r => { console.log(JSON.stringify(r, null, 1)); return r.kept && r.replaced && /subject:/i.test(r.email) && r.simple.length > 80 && /sum \+= i|sum = sum \+ i/.test(r.code) && /Add draft text/.test(r.empty) })

  const nativeCount = () => Number(spawnSync('powershell.exe', ['-NoProfile', '-Command', "[void][Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]; @([Windows.UI.Notifications.ToastNotificationManager]::History.GetHistory('dev.prism.workspace')).Count"], { encoding: 'utf8' }).stdout.trim())
  await check('Planner: due reminder appears on another screen and in Windows', async () => {
    const before = nativeCount()
    const due = new Date(Date.now() + 2000)
    const local = new Date(due - due.getTimezoneOffset() * 60000).toISOString().slice(0, 19)
    await page(`localStorage.setItem('prism.workspace.plannerTasks.v1', JSON.stringify([{ id: 'e2e', title: 'Submit <report> & slides', dueAt: ${JSON.stringify(local)}, done: false }]))`)
    await reload()
    const shown = await page(`
      await __view('Document editor');
      const notice = await __wait(() => [...document.querySelectorAll('.notice')].find(n => n.textContent.includes('Submit <report> & slides')), 15000);
      await __sleep(2500);
      const count = document.querySelectorAll('.notice').length;
      notice.querySelector('button').click(); await __sleep();
      await __view('Daily planner');
      return { count, dismissed: !document.querySelector('.notice'), marked: document.querySelector('.task-due').textContent, warning: document.querySelector('section[aria-label="Planner"] > div > p[role=status]')?.textContent ?? '' };
    `)
    return { ...shown, native: nativeCount() - before }
  }, r => r.count === 1 && r.dismissed && /reminder shown/.test(r.marked) && (r.native >= 1 || /turned off|policy/.test(r.warning)))
  await check('Focus timer: finishes on another screen, then offers a break', async () => {
    await page(`localStorage.setItem(${JSON.stringify(timerStorageKey)}, JSON.stringify({ phase: 'focus', endsAt: Date.now() + 4000 }))`)
    await reload()
    return page(`
      await __view('Focus timer'); const running = document.querySelector('.timer-clock').textContent;
      await __view('Tools hub');
      const notice = (await __wait(() => document.querySelector('.notice'), 15000)).textContent;
      await __view('Focus timer');
      const root = document.querySelector('[aria-label="Focus timer"].workspace');
      const next = root.querySelector('.segmented .selected').textContent, count = root.querySelector('.view-meta').textContent;
      await __press(root, 'Start'); await __sleep(1500); await __press(root, 'Pause');
      const paused = root.querySelector('.timer-clock').textContent; await __sleep(1300);
      const held = root.querySelector('.timer-clock').textContent === paused;
      await __press(root, 'Reset'); const reset = root.querySelector('.timer-clock').textContent;
      const field = root.querySelector('.timer-settings input'); __type(field, '0'); await __sleep();
      const error = __alert(root); __type(field, '30'); await __sleep();
      return { running, notice, next, count, paused, held, reset, error, cleared: !__alert(root) };
    `)
  }, r => /^00:0/.test(r.running) && /Focus finished/.test(r.notice) && r.next === 'Short break' && r.count.startsWith('1 focus') && r.paused === '04:59' && r.held && r.reset === '05:00' && /1 to 180/.test(r.error) && r.cleared)

  await evaluate(`localStorage.removeItem(${JSON.stringify(learnStorageKey)}); localStorage.setItem('prism.model', 'prism-local')`)
  await reload()
  const learnRoot = `const root = document.querySelector('section[aria-label="Learn to code"]');`
  // Learn content is read from the track JSON files so rewritten courses stay in step with the checks.
  const readTrack = id => JSON.parse(readFileSync(new URL(`../src/learn/tracks/${id}.json`, import.meta.url), 'utf8'))
  const htmlTrack = readTrack('html')
  const htmlBasic = htmlTrack.levels.basic.topics
  if (!Array.isArray(htmlBasic) || !htmlBasic.length) throw new Error('The HTML track has no Basic topics.')
  const htmlFirst = htmlBasic[0]
  const stripTags = value => value.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
  const lessonImages = new Set([...readFileSync(new URL('../src/learn/preview.ts', import.meta.url), 'utf8').matchAll(/^\s*'([^']+)':/gm)].map(match => match[1]))
  const imgTopics = htmlBasic.map(topic => ({
    topic,
    names: [...topic.example.code.matchAll(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)].map(match => match[1].split('/').pop().toLowerCase()),
  })).filter(item => item.names.length)
  const knownImageTopics = imgTopics.filter(item => item.names.every(name => lessonImages.has(name)))
  const imageTopic = (knownImageTopics.length ? knownImageTopics : imgTopics).sort((a, b) => b.names.length - a.names.length)[0]
  const previewTopic = imageTopic?.topic ?? htmlFirst
  const previewImages = imageTopic ? imageTopic.names.length : 0
  const trackIds = ['html', 'css', 'javascript', 'python', 'java', 'c', 'cpp', 'react', 'sql', 'excel']
  const tracks = []
  for (const id of trackIds) {
    try {
      const track = readTrack(id)
      if (track?.levels?.basic?.topics?.length) tracks.push(track)
    } catch {}
  }
  const flowPick = (() => {
    for (const track of tracks) {
      const index = track.levels.basic.topics.findIndex(topic => Array.isArray(topic.flow) && topic.flow.length > 0)
      if (index >= 0) return { track, topic: track.levels.basic.topics[index] }
    }
    return null
  })()
  const expectedH1 = stripTags(/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(htmlFirst.example.code)?.[1] ?? '')
  const expectedP = stripTags(/<p[^>]*>([\s\S]*?)<\/p>/i.exec(htmlFirst.example.code)?.[1] ?? '')
  await check('Learn: show ten courses and open HTML', () => page(`
    await __view('Learn to code');
    ${learnRoot}
    const card = await __wait(() => [...root.querySelectorAll('button')].find(b => b.querySelector('strong')?.textContent === 'HTML'), 15000);
    const courses = root.querySelectorAll('.learn-card').length;
    card.click();
    const topics = await __wait(() => root.querySelector('nav[aria-label="Basic topics"]'), 15000);
    return { courses, title: root.querySelector('h1').textContent, topics: topics.querySelectorAll('li').length, overview: root.querySelector('.learn-overview h2')?.textContent };
  `), r => r.courses === 10 && r.title === 'HTML' && r.topics === htmlBasic.length && r.topics >= 1 && r.overview === 'HTML · Basic')
  await check('Learn: Intermediate is locked', () => page(`
    ${learnRoot}
    const tabs = [...root.querySelectorAll('[role="tab"]')];
    return { basic: tabs.find(t => t.textContent.trim() === 'Basic')?.getAttribute('aria-selected'), medium: tabs.find(t => t.textContent.trim() === 'Intermediate')?.disabled };
  `), r => r.basic === 'true' && r.medium === true)
  await check('Learn: pass the first HTML quiz', () => page(`
    ${learnRoot}
    await __press(root, 'Start with topic 1');
    await __wait(() => root.querySelector('.lesson-head h2')?.textContent === ${JSON.stringify(htmlFirst.title)}, 15000);
    const exampleHiddenOnLearn = !root.querySelector('section[aria-label="Example"]');
    const step = label => [...root.querySelectorAll('.lesson-steps button')].find(b => b.textContent.trim().endsWith(label));
    step('Question').click();
    await __wait(() => root.querySelector('section[aria-label="Quiz"] .learn-mcq'), 15000);
    const questions = ${JSON.stringify(htmlFirst.mcq)};
    const feedback = [];
    let single = false;
    for (let i = 0; i < questions.length; i++) {
      await __wait(() => !root.querySelector('.learn-why') && root.querySelectorAll('.learn-mcq').length === 1 && root.querySelector('.learn-mcq .learn-option'), 10000);
      if (i === 0) single = root.querySelectorAll('.learn-mcq').length === 1;
      const option = [...root.querySelectorAll('.learn-mcq .learn-option')].find(o => o.querySelector('.learn-option-text')?.textContent === questions[i].options[questions[i].answer]);
      if (!option) throw new Error('Expected answer missing for question ' + (i + 1));
      option.querySelector('input').click();
      const why = await __wait(() => root.querySelector('.learn-why'), 5000);
      feedback.push(why.classList.contains('ok') && why.textContent.includes('Correct!'));
      const next = await __wait(() => [...root.querySelectorAll('.lesson-card button')].find(b => /^(Next question|See my result)$/.test(b.textContent.trim()) && !b.disabled), 5000);
      const label = next.textContent.trim();
      if (i < questions.length - 1 && label !== 'Next question') throw new Error('Expected Next question, got ' + label);
      if (i === questions.length - 1 && label !== 'See my result') throw new Error('Expected See my result, got ' + label);
      next.click();
      await __sleep(120);
      if (i === questions.length - 1) await __wait(() => root.querySelector('.learn-score'), 5000);
    }
    return { score: root.querySelector('.learn-score').textContent, badge: root.querySelector('.lesson-head .learn-pill')?.textContent.trim(), progress: root.querySelector('.learn-meter').getAttribute('aria-label'), feedback, single, exampleHiddenOnLearn, buttons: [...root.querySelectorAll('.learn-score button')].map(b => b.textContent.trim()) };
  `), r => r.score.includes(`${htmlFirst.mcq.length} of ${htmlFirst.mcq.length} correct.`) && r.badge === 'Passed' && r.progress === `1 of ${htmlBasic.length} topics passed` && r.feedback.length === htmlFirst.mcq.length && r.feedback.every(Boolean) && r.single && r.exampleHiddenOnLearn && r.buttons.some(label => label === 'Try again'))
  await check('Learn: Example step, click-to-explain and Explain every line', () => page(`
    ${learnRoot}
    const step = label => [...root.querySelectorAll('.lesson-steps button')].find(b => b.textContent.trim().endsWith(label));
    step('Example').click();
    const example = await __wait(() => root.querySelector('section[aria-label="Example"]'), 15000);
    const lines = ${JSON.stringify(htmlFirst.lines)};
    const output = ${JSON.stringify(htmlFirst.example.output)};
    const codeLines = example.querySelectorAll('.learn-code > li').length;
    const learnHidden = !root.querySelector('section[aria-label="Learn"]');
    example.querySelector('.learn-code > li > button').click();
    const first = await __wait(() => example.querySelector('.learn-explain'), 5000);
    const clickExplain = first.querySelector(':scope > span')?.textContent ?? '';
    const inlineAsk = [...first.querySelectorAll('button')].some(b => b.textContent.trim() === 'Ask AI');
    await __press(example, 'Explain every line');
    await __wait(() => example.querySelectorAll('.learn-explain').length === codeLines, 5000);
    const explanations = [...example.querySelectorAll('.learn-explain > span')];
    const outputEl = example.querySelector('.learn-output pre');
    return { codeLines, expectedLines: lines.length, first: clickExplain, expectedFirst: lines[0].explain, inlineAsk, explanations: explanations.length, allFilled: explanations.every(line => line.textContent.trim().length > 0), learnHidden, output: output ? outputEl?.textContent === output : !outputEl };
  `), r => r.codeLines === r.expectedLines && r.codeLines > 0 && r.first === r.expectedFirst && r.inlineAsk && r.explanations === r.codeLines && r.allFilled && r.learnHidden && r.output)
  await check('Learn: Ask AI inside details gets a local explanation', () => page(`
    ${learnRoot}
    const example = root.querySelector('section[aria-label="Example"]');
    const inlineAsk = [...example.querySelectorAll('.learn-explain button')].find(b => b.textContent.trim() === 'Ask AI');
    if (!inlineAsk) throw new Error('No Ask AI button on the explained line.');
    inlineAsk.click();
    const details = await __wait(() => root.querySelector('details.lesson-ask[open]'), 5000);
    const tutor = details.querySelector('section[aria-label="Ask AI"]');
    if (!tutor) throw new Error('Ask AI is not inside the lesson details.');
    const line = ${JSON.stringify(htmlFirst.lines[0].code.trim())};
    await __wait(() => tutor.querySelector('[aria-label="Your question"]')?.value.includes(line), 5000);
    await __press(tutor, 'Ask');
    const text = await __wait(() => tutor.querySelector('[role="status"]')?.textContent.trim() || __alert(tutor), 150000);
    if (__alert(tutor)) throw new Error(text);
    return { text, inDetails: root.querySelector('details.lesson-ask section[aria-label="Ask AI"]') === tutor, seeded: tutor.querySelector('[aria-label="Your question"]').value.includes(line) };
  `), r => r.inDetails && r.seeded && r.text.length > 20 && /html/i.test(r.text))
  await check("Learn: Today's interview uses the passed topic", () => page(`
    ${learnRoot}
    await __press(root, 'All courses');
    await __wait(() => root.querySelector('.learn-daily'), 15000);
    await __press(root.querySelector('.learn-daily'), 'Start');
    const view = await __wait(() => root.querySelector('.learn-daily-view .learn-quiz'), 15000);
    const progress = view.querySelector('.quiz-progress').getAttribute('aria-label');
    const source = view.querySelector('.learn-mcq legend small')?.textContent ?? '';
    return { title: root.querySelector('.learn-daily-view h1').textContent, progress, source, shown: view.querySelectorAll('.learn-mcq').length, total: Number(/of (\\d+)/.exec(progress)?.[1]) };
  `), r => r.title === "Today's interview" && r.total === htmlFirst.mcq.length && r.source === `HTML · ${htmlFirst.title}` && r.shown === 1)
  await check('Learn: HTML Try it renders a sandboxed page', async () => {
    const shown = await page(`
      ${learnRoot}
      await __press(root, 'All courses');
      const card = await __wait(() => [...root.querySelectorAll('button.learn-card')].find(b => b.querySelector('strong')?.textContent === 'HTML'), 15000);
      card.click();
      const nav = await __wait(() => root.querySelector('nav[aria-label="Basic topics"]'), 15000);
      const topic = [...nav.querySelectorAll('li button')].find(b => b.textContent.trim().endsWith(${JSON.stringify(htmlFirst.title)}));
      if (!topic) throw new Error('Topic missing from list: ' + ${JSON.stringify(htmlFirst.title)});
      topic.click();
      await __wait(() => root.querySelector('.lesson-head h2')?.textContent === ${JSON.stringify(htmlFirst.title)}, 15000);
      const step = [...root.querySelectorAll('.lesson-steps button')].find(b => b.textContent.trim().endsWith('Example'));
      step.click();
      const example = await __wait(() => root.querySelector('section[aria-label="Example"]'), 15000);
      const tryIt = await __wait(() => example.querySelector('.learn-try'), 15000);
      await __press(tryIt, 'Run');
      const iframe = await __wait(() => tryIt.querySelector('iframe[title="Result of your code"]'), 15000);
      return { sandboxed: iframe.getAttribute('sandbox') === '', code: tryIt.querySelector('textarea[aria-label="HTML code"]')?.value };
    `)
    let frame, target
    for (let attempt = 0; attempt < 30 && !frame && !target; attempt++) {
      const { frameTree } = (await send('Page.getFrameTree')).result
      frame = frameTree.childFrames?.find(child => child.frame.url === 'about:srcdoc')?.frame
      if (frame) break
      // With site isolation, the sandbox is a separate CDP target instead of a local frame.
      const { targetInfos } = (await send('Target.getTargets')).result
      target = targetInfos.find(info => info.type === 'iframe' && info.url === 'about:srcdoc' && info.parentFrameId === frameTree.frame.id)
      if (!target) await sleep(100)
    }
    if (!frame && !target) throw new Error('The HTML preview did not load a document.')
    let sessionId, contextId
    if (frame) {
      const world = await send('Page.createIsolatedWorld', { frameId: frame.id })
      if (world.error) throw new Error(world.error.message)
      contextId = world.result.executionContextId
    } else {
      const attached = await send('Target.attachToTarget', { targetId: target.targetId, flatten: true })
      if (attached.error) throw new Error(attached.error.message)
      sessionId = attached.result.sessionId
    }
    try {
      const reply = await send('Runtime.evaluate', {
        contextId,
        expression: `({ heading: document.querySelector('h1')?.innerText, paragraph: document.querySelector('p')?.innerText })`,
        returnByValue: true,
      }, sessionId)
      if (reply.error) throw new Error(reply.error.message)
      return { ...shown, ...reply.result.result.value }
    } finally {
      if (sessionId) await send('Target.detachFromTarget', { sessionId })
    }
  }, r => r.sandboxed && r.code === htmlFirst.example.code && (expectedH1 ? r.heading === expectedH1 : !!r.heading) && (expectedP ? r.paragraph === expectedP : true))
  await check('Learn: Images lesson shows its pictures offline', () => page(`
    ${learnRoot}
    const nav = root.querySelector('nav[aria-label="Basic topics"]');
    const topic = [...nav.querySelectorAll('li button')].find(b => b.textContent.trim().endsWith(${JSON.stringify(previewTopic.title)}));
    if (!topic) throw new Error('Topic missing from list: ' + ${JSON.stringify(previewTopic.title)});
    topic.click();
    await __wait(() => root.querySelector('.lesson-head h2')?.textContent === ${JSON.stringify(previewTopic.title)}, 15000);
    const step = [...root.querySelectorAll('.lesson-steps button')].find(b => b.textContent.trim().endsWith('Example'));
    step.click();
    const example = await __wait(() => root.querySelector('section[aria-label="Example"]'), 15000);
    const tryIt = await __wait(() => example.querySelector('.learn-try'), 15000);
    await __press(tryIt, 'Run');
    const iframe = await __wait(() => tryIt.querySelector('iframe[title="Result of your code"]'), 15000);
    const doc = new DOMParser().parseFromString(iframe.srcdoc, 'text/html');
    const sources = [...doc.images].map(image => image.getAttribute('src'));
    const widths = await Promise.all(sources.map(async src => { const image = new Image(); image.src = src; await image.decode(); return image.naturalWidth; }));
    return { embedded: sources.length > 0 && sources.every(src => src.startsWith('data:image/svg+xml')), widths, count: sources.length, text: doc.body?.textContent.trim() ?? '' };
  `), r => previewImages > 0 ? r.count === previewImages && r.embedded && r.widths.length === previewImages && r.widths.every(width => width > 0) : r.text.length > 0)
  await check('Learn: Flow step shows the topic flowchart', flowPick ? () => page(`
    ${learnRoot}
    await __press(root, 'All courses');
    const card = await __wait(() => [...root.querySelectorAll('button.learn-card')].find(b => b.querySelector('strong')?.textContent === ${JSON.stringify(flowPick.track.title)}), 15000);
    card.click();
    const nav = await __wait(() => root.querySelector('nav[aria-label="Basic topics"]'), 15000);
    const topic = [...nav.querySelectorAll('li button')].find(b => b.textContent.trim().endsWith(${JSON.stringify(flowPick.topic.title)}));
    if (!topic) throw new Error('Topic missing from list: ' + ${JSON.stringify(flowPick.topic.title)});
    topic.click();
    await __wait(() => root.querySelector('.lesson-head h2')?.textContent === ${JSON.stringify(flowPick.topic.title)}, 15000);
    const buttons = [...root.querySelectorAll('.lesson-steps button')];
    const steps = buttons.map(b => b.textContent.trim().replace(/^\\d+/, ''));
    const flow = buttons.find(b => b.textContent.trim().endsWith('Flow'));
    if (!flow) throw new Error('No Flow step: ' + steps.join(', '));
    flow.click();
    const chart = await __wait(() => root.querySelector('section[aria-label="Flowchart"] .learn-flow'), 15000);
    return { steps, nodes: chart.querySelectorAll(':scope > li').length, expected: ${flowPick.topic.flow.length} };
  `) : () => page(`
    ${learnRoot}
    const steps = [...root.querySelectorAll('.lesson-steps button')].map(b => b.textContent.trim().replace(/^\\d+/, ''));
    return { steps };
  `), r => flowPick ? r.steps.includes('Flow') && r.nodes === r.expected : r.steps.includes('Learn') && r.steps.includes('Example') && r.steps.includes('Question') && !r.steps.includes('Flow'))
  await check('Zoom: Ctrl + Plus zooms in and Ctrl + Minus restores', async () => {
    const press = async (key, code, vk) => {
      for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, modifiers: 2, key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk })
      await sleep(250)
    }
    const widthUntil = async predicate => {
      let width = await evaluate('window.innerWidth')
      for (let i = 0; i < 50 && !predicate(width); i++) { await sleep(100); width = await evaluate('window.innerWidth') }
      if (!predicate(width)) throw new Error('Window width stayed at ' + width)
      return width
    }
    const before = await evaluate('window.innerWidth')
    const savedZoom = await evaluate(`localStorage.getItem('prism.zoom')`)
    await press('=', 'Equal', 187)
    await press('=', 'Equal', 187)
    const zoomed = await widthUntil(width => width < before)
    await press('-', 'Minus', 189)
    await press('-', 'Minus', 189)
    const restored = await widthUntil(width => width === before)
    await evaluate(savedZoom === null ? `localStorage.removeItem('prism.zoom')` : `localStorage.setItem('prism.zoom', ${JSON.stringify(savedZoom)})`)
    return { before, zoomed, restored }
  }, r => r.zoomed < r.before && r.restored === r.before)
  await check('No uncaught page errors', async () => consoleErrors.join(' || ') || 'none', v => v === 'none')
} finally {
  if (savedStorage) {
    // Leave the workspace before restoring storage, then close the test app.
    try {
      await page(`await __view('Tools hub'); for (const [k, v] of Object.entries(${JSON.stringify(savedStorage)})) v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v)`)
      await sleep(1000)
    } catch (error) { console.error(`Could not restore test profile data: ${error.message}`) }
  }
  try { ws?.close() } catch {}
  app.kill()
  await new Promise(resolve => app.once('exit', resolve))
}

// Phase 2: Lite mode (empty models/zim) against a local HTTP server (PRISM_CONTENT_URL).
inLitePhase = true
const litePort = 9334
const liteEngines = join(scratch, 'lite-engines')
const liteData = join(scratch, 'lite-data')
mkdirSync(join(liteEngines, 'models'), { recursive: true })
mkdirSync(join(liteEngines, 'zim'), { recursive: true })
mkdirSync(liteData, { recursive: true })

// Build a minimal valid ZIM buffer so Rust's zim_complete() accepts it after download.
function makeValidZim(bodyText) {
  const payload = Buffer.from(bodyText, 'utf8')
  const header = Buffer.alloc(80 + payload.length + 16)
  header.writeUInt32LE(0x044D495A, 0) // ZIM\x04 magic
  header.writeBigUInt64LE(BigInt(80 + payload.length), 72) // checksum_pos = total - 16
  payload.copy(header, 80)
  return header
}
const sha256Hex = buf => createHash('sha256').update(buf).digest('hex')

const goodZimBuf = makeValidZim('Prism test ZIM archive content for E2E verification.')
const goodZimSha = sha256Hex(goodZimBuf)
const corruptZimExpectedBuf = makeValidZim('Expected valid ZIM bytes.')
const corruptZimWrongBuf = makeValidZim('Tampered bytes sent over network!')
const topicZimBuf = makeValidZim('Prism test Wikipedia topic: knots and rope tying.')
const topicZimSha = sha256Hex(topicZimBuf)
let topicRequests = 0
// 256 KB fake GGUF streamed slowly so Pause/Range-Resume can interrupt mid-transfer deterministically.
const fakeModelBuf = Buffer.alloc(256 * 1024, 0x4d)
const fakeModelSha = sha256Hex(fakeModelBuf)

let rangeRequests = 0
const contentRoutes = {
  '/wikipedia_en_computer_e2e.zim': { buf: goodZimBuf, slow: false },
  '/electrical_e2e.zim': { buf: goodZimBuf, slow: false },
  '/corrupt.zim': { buf: corruptZimWrongBuf, slow: false },
  '/wikipedia_en_knots_e2e.zim': { buf: topicZimBuf, slow: false },
  '/prism-qwen.gguf': { buf: fakeModelBuf, slow: true },
}
const server = createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0]
  if (urlPath === '/content-manifest.json') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(liteManifest))
    return
  }
  const entry = contentRoutes[urlPath]
  if (urlPath === '/wikipedia_en_knots_e2e.zim') topicRequests++
  if (!entry) {
    res.writeHead(404)
    res.end()
    return
  }
  const data = entry.buf
  const rangeHeader = req.headers.range
  let start = 0
  let status = 200
  const headers = { 'Accept-Ranges': 'bytes', 'Content-Type': 'application/octet-stream' }
  if (rangeHeader && /^bytes=(\d+)-$/.test(rangeHeader)) {
    rangeRequests++
    start = Number(rangeHeader.match(/^bytes=(\d+)-$/)[1])
    if (start >= data.length) {
      res.writeHead(416, { 'Content-Range': `bytes */${data.length}` })
      res.end()
      return
    }
    status = 206
    headers['Content-Range'] = `bytes ${start}-${data.length - 1}/${data.length}`
  }
  const slice = data.subarray(start)
  headers['Content-Length'] = String(slice.length)
  res.writeHead(status, headers)
  if (!entry.slow) {
    res.end(slice)
    return
  }
  let offset = 0
  const chunk = 4096
  const timer = setInterval(() => {
    if (res.destroyed || offset >= slice.length) {
      clearInterval(timer)
      if (!res.destroyed) res.end()
      return
    }
    const end = Math.min(offset + chunk, slice.length)
    res.write(slice.subarray(offset, end))
    offset = end
  }, 35)
  req.on('close', () => clearInterval(timer))
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const srvPort = server.address().port
const liteBaseUrl = `http://127.0.0.1:${srvPort}`

const liteManifest = {
  version: 'e2e-lite-1',
  releaseBaseUrl: liteBaseUrl,
  models: [
    { id: 'prism-lite', label: 'Small (Qwen2.5 0.5B)', tier: 'small', file: 'prism-qwen.gguf', bytes: fakeModelBuf.length, sha256: fakeModelSha },
    { id: 'prism-balanced', label: 'Balanced (Qwen2.5 1.5B)', tier: 'balanced', file: 'prism-qwen-1.5b.gguf', bytes: 1117320736, sha256: '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e' },
    { id: 'prism-quality', label: 'High (Qwen2.5 3B)', tier: 'high', file: 'prism-qwen-3b.gguf', bytes: 2104932768, sha256: '626b4a6678b86442240e33df819e00132d3ba7dddfe1cdc4fbb18e0a9615c62d' },
  ],
  fields: [
    { id: 'cs', label: 'Computer Science', description: 'CS test library pack.', packIds: ['good-cs'] },
    { id: 'electrical', label: 'Electrical / Electronics', description: 'Electrical test library pack.', packIds: ['good-electrical'] },
    { id: 'general', label: 'General / Wikipedia', description: 'Corrupt checksum test pack.', packIds: ['corrupt-pack'] },
  ],
  packs: [
    { id: 'good-cs', label: 'Computer Science Wikipedia', kind: 'zim', files: [{ name: 'wikipedia_en_computer_e2e.zim', bytes: goodZimBuf.length, sha256: goodZimSha }], license: 'CC BY-SA 4.0', attribution: 'Prism E2E' },
    { id: 'good-electrical', label: 'Electrical Reference', kind: 'zim', files: [{ name: 'electrical_e2e.zim', bytes: goodZimBuf.length, sha256: goodZimSha }], license: 'CC BY-SA 4.0', attribution: 'Prism E2E' },
    { id: 'corrupt-pack', label: 'Corrupt Test Pack', kind: 'zim', files: [{ name: 'corrupt.zim', bytes: corruptZimExpectedBuf.length, sha256: sha256Hex(corruptZimExpectedBuf) }], license: 'CC BY-SA 4.0', attribution: 'Prism E2E' },
    // A Wikipedia topic: in real use it downloads from download.kiwix.org; with PRISM_CONTENT_URL set the
    // engine must use the local test server instead (tests never reach the internet).
    { id: 'topic-knots-e2e', label: 'Knots & rope tying', kind: 'zim', group: 'wikipedia-topics', category: 'interests', description: 'Knots, hitches and how to tie them (E2E).', files: [{ name: 'wikipedia_en_knots_e2e.zim', bytes: topicZimBuf.length, sha256: topicZimSha, url: 'https://download.kiwix.org/zim/wikipedia/wikipedia_en_knots_e2e.zim' }], license: 'CC BY-SA 4.0', attribution: 'Prism E2E' },
  ],
}
const liteManifestPath = join(scratch, 'lite-manifest.json')
writeFileSync(liteManifestPath, JSON.stringify(liteManifest))

const liteConsoleErrors = []
const liteApp = spawn(exe, [], {
  env: {
    ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'PRISM_ENGINE_DIR')),
    PRISM_ENGINE_DIR: liteEngines,
    PRISM_CONTENT_DATA_DIR: liteData,
    PRISM_CONTENT_URL: liteBaseUrl,
    PRISM_MANIFEST_PATH: liteManifestPath,
    WEBVIEW2_USER_DATA_FOLDER: join(scratch, 'webview-profile-lite'),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${litePort}`,
  },
  stdio: 'ignore',
})

try {
  // Reconnect CDP helpers against the Lite instance on litePort.
  ws = null
  pending.clear()
  for (let i = 0; i < 60; i++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${litePort}/json`)).json()
      const p = pages.find(item => item.type === 'page')
      if (p) {
        ws = new WebSocket(p.webSocketDebuggerUrl)
        await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail })
        ws.onmessage = ({ data }) => {
          const msg = JSON.parse(data)
          if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id) }
          if (msg.method === 'Runtime.exceptionThrown') liteConsoleErrors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text)
          if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') liteConsoleErrors.push(msg.params.args.map(a => a.value ?? a.description).join(' '))
        }
        break
      }
    } catch {}
    await sleep(500)
  }
  if (!ws) throw new Error('Could not attach to Lite Prism webview.')
  await send('Runtime.enable')
  await evaluate(`new Promise(r => document.readyState === 'complete' ? r() : addEventListener('load', r))`)
  await sleep(1200)
  await evaluate(helpers)

  // ---------- First-run tutorial (fresh, isolated profile) ----------
  const tourHelpers = `
window.__tour = () => document.querySelector('.tour');
window.__tourH1 = () => document.querySelector('.tour h1')?.textContent ?? '';
window.__tourBtn = text => [...document.querySelectorAll('.tour-footer button, .tour-header button')].find(b => b.textContent.trim().startsWith(text));
window.__tourGo = async text => { const b = await __wait(() => { const el = __tourBtn(text); return el && !el.disabled && el }, 10000); b.click(); await __sleep(200) };
window.__tourStep = () => document.querySelector('.tour-dots li[aria-current=step] span')?.textContent ?? '';
window.__picked = id => document.querySelector('[data-pack-id="' + id + '"] input')?.checked;
true`
  await evaluate(tourHelpers)
  const contentState = () => evaluate(`__invoke('get_content_state')`)

  await check('Tutorial: opens by itself on a fresh profile; 4 welcome slides; Back and Next move between them', () => page(`
    await __wait(() => __tour(), 15000);
    const backDisabledAtStart = __tourBtn('Back').disabled;
    const skipShown = Boolean(__tourBtn('Skip setup'));
    const slides = [__tourH1()];
    for (let i = 0; i < 3; i++) { await __tourGo('Next'); slides.push(__tourH1()) }
    const learnChips = [...document.querySelectorAll('.tour-chip')].map(c => c.textContent);
    await __tourGo('Back');
    const afterBack = __tourH1();
    await __tourGo('Next'); await __tourGo('Next');
    return { backDisabledAtStart, skipShown, slides, afterBack, modelH1: __tourH1(), step: __tourStep(), dialog: __tour().getAttribute('role'), appInert: document.querySelector('.app-shell').inert };
  `), r => r.backDisabledAtStart && r.skipShown && /51 file tools/.test(r.slides[0]) && r.slides[1] === 'Learn to code' && r.slides[2] === 'Study with AI'
    && /Write, plan and focus/.test(r.slides[3]) && r.afterBack === 'Study with AI' && r.modelH1 === 'Choose your AI model' && r.step === 'AI model'
    && r.dialog === 'dialog' && r.appInert === true)

  await check('Tutorial: AI model step shows every tier in plain words, RAM and one "Recommended for this PC"', async () => {
    const r = await page(`
      const cards = [...document.querySelectorAll('.tour-model')];
      return { ids: cards.map(c => c.dataset.modelId), texts: cards.map(c => c.textContent), recommended: cards.filter(c => c.textContent.includes('Recommended for this PC')).map(c => c.dataset.modelId),
        checked: cards.find(c => c.querySelector('input').checked)?.dataset.modelId, ram: document.querySelector('.tour-ram')?.textContent ?? '', lead: document.querySelector('.tour-lead')?.textContent ?? '' };
    `)
    const st = await contentState()
    const ramTier = st.totalRamBytes < 4e9 ? 'prism-lite' : st.totalRamBytes >= 8e9 ? 'prism-quality' : 'prism-balanced'
    return { ...r, ramTier }
  }, r => r.ids.join() === 'prism-lite,prism-balanced,prism-quality,none' && r.recommended.length === 1 && r.recommended[0] === r.ramTier && r.checked === r.ramTier
    && /Fastest/.test(r.texts[0]) && /Needs 8 GB RAM/.test(r.texts[2]) && /No AI for now/.test(r.texts[3]) && /This PC has \d+ GB RAM/.test(r.ram) && /Bigger/.test(r.lead) && /Smaller/.test(r.lead))

  await check('Tutorial: Skip setup = tools only, opens Tools hub, is remembered (no tour or tip after reload), friendly no-model notices', async () => {
    const skipped = await page(`
      await __tourGo('Skip setup');
      await __wait(() => !__tour(), 5000);
      const crumb = document.querySelector('.breadcrumb strong')?.textContent;
      return { crumb, record: JSON.parse(localStorage.getItem('prism.tour.v1') || '{}').status, inert: document.querySelector('.app-shell').inert };
    `)
    const st = await contentState()
    await reload()
    await evaluate(tourHelpers)
    await sleep(1500)
    const after = await page(`
      const again = Boolean(__tour()) || Boolean(document.querySelector('.tour-hint'));
      const study = await __pane('Study tutor', 'Study question');
      const studyBanner = study.querySelector('.missing-banner')?.textContent ?? '';
      const write = await __pane('AI writing', 'Draft text');
      const writeBanner = write.querySelector('.missing-banner')?.textContent ?? '';
      return { again, studyBanner, writeBanner };
    `)
    return { ...skipped, wizardCompleted: st.wizardCompleted, needsSetup: st.needsSetup, ...after }
  }, r => r.crumb === 'Tools hub' && r.record === 'skipped' && r.inert === false && r.wizardCompleted === true && r.needsSetup === false && r.again === false
    && r.studyBanner.includes('Install an AI model in Settings') && r.writeBanner.includes('Install an AI model in Settings'))

  await check('Capabilities hub: AI model, field libraries and Wikipedia topics in one place, AI line, Take the tour again reopens step 1', () => page(`
    await __view('Capabilities');
    const cap = await __wait(() => document.querySelector('section.capabilities-page'), 10000);
    const sections = [...cap.querySelectorAll('section[aria-label]')].map(s => s.getAttribute('aria-label'));
    const models = [...cap.querySelectorAll('[aria-label="Your AI model"] .hub-row')].map(r => r.textContent);
    const libs = cap.querySelector('[aria-label="Your field libraries"]').textContent;
    const text = cap.textContent;
    await __press(cap, 'Take the tour again');
    await __wait(() => __tour(), 5000);
    const h1 = __tourH1(), step = __tourStep();
    return { sections, models, libs, text, h1, step };
  `), r => r.sections.join('|') === 'Your AI model|Your field libraries|Wikipedia by topic' && r.models.length === 3 && r.models.every(t => t.includes('Available') && t.includes('Add'))
    && r.libs.includes('You have not chosen a field yet') && r.text.includes('Download a topic → the AI knows it better and answers more accurately')
    && r.text.includes('Change my field / interests') && /51 file tools/.test(r.h1) && r.step === 'Welcome')

  await check('Tutorial: full walk (Small model, field preselects its libraries, switching field swaps them, Back keeps choices, interests, summary)', () => page(`
    for (let i = 0; i < 4; i++) await __tourGo('Next');
    document.querySelector('[data-model-id="prism-lite"]').click(); await __sleep(150);
    await __tourGo('Next');
    const fieldH1 = __tourH1();
    const fieldNames = [...document.querySelectorAll('.tour-field')].map(f => f.textContent);
    const nextBeforeField = !__tourBtn('Next').disabled;
    document.querySelector('[data-field-id="cs"]').click(); await __sleep(200);
    const csPicked = __picked('good-cs');
    document.querySelector('[data-field-id="electrical"]').click(); await __sleep(200);
    const swapped = !__picked('good-cs') && __picked('good-electrical');
    await __tourGo('Back');
    const modelKept = document.querySelector('[data-model-id="prism-lite"] input').checked;
    await __tourGo('Next');
    const fieldKept = document.querySelector('[data-field-id="electrical"] input').checked && __picked('good-electrical');
    document.querySelector('[data-field-id="cs"]').click(); await __sleep(200);
    const csAgain = __picked('good-cs') && !__picked('good-electrical');
    await __tourGo('Next');
    const interestsH1 = __tourH1();
    const banner = document.querySelector('.tour-banner')?.textContent ?? '';
    const hobbies = document.querySelector('[aria-label="Hobbies & interests"]')?.textContent ?? '';
    document.querySelector('[data-pack-id="topic-knots-e2e"] input').click(); await __sleep(150);
    await __tourGo('Next');
    const summary = document.querySelector('[aria-label="Your choices"]')?.textContent ?? '';
    const finishBtn = __tourBtn('Start downloads');
    return { fieldH1, fieldNames, nextBeforeField, csPicked, swapped, modelKept, fieldKept, csAgain, interestsH1, banner, hobbies, summary,
      finishH1: __tourH1(), step: __tourStep(), footer: document.querySelector('.tour-footer-note').textContent, canFinish: Boolean(finishBtn && !finishBtn.disabled) };
  `), r => r.fieldH1 === 'What do you study?' && r.fieldNames.includes('General / other') && r.nextBeforeField && r.csPicked && r.swapped && r.modelKept && r.fieldKept && r.csAgain
    && /hobbies/i.test(r.interestsH1) && r.banner.includes('The AI learns from every topic you download') && r.hobbies.includes('Knots & rope tying')
    && r.summary.includes('Small (Qwen2.5 0.5B)') && r.summary.includes('Computer Science Wikipedia') && r.summary.includes('Knots & rope tying') && r.summary.includes('Free on this PC')
    && r.step === 'Finish' && /3 items/.test(r.footer) && r.canFinish)

  await check('Tutorial: Finish queues exactly the chosen items, lands on Capabilities, downloads them (hub shows progress, then Installed)', async () => {
    topicRequests = 0
    const r = await page(`
      await __tourGo('Start downloads');
      await __wait(() => !__tour(), 5000);
      const cap = await __wait(() => document.querySelector('section.capabilities-page'), 10000);
      const sawProgress = await __wait(() => cap.querySelector('.hub-row.is-downloading, .hub-row.is-queued, .download-card') ? true : null, 10000).catch(() => false);
      await __wait(() => cap.textContent.includes('Prism is set up and ready offline'), 30000);
      await __wait(() => cap.querySelector('[data-item="model:prism-lite"]')?.textContent.includes('In use'), 8000).catch(() => null);
      const row = sel => cap.querySelector(sel)?.textContent ?? '';
      return { sawProgress, model: row('[data-item="model:prism-lite"]'), lib: row('[data-item="pack:good-cs"]'), topic: row('[data-topic-id="topic-knots-e2e"]'),
        libsHead: cap.querySelector('[aria-label="Your field libraries"]').textContent };
    `)
    const st = await contentState()
    return { ...r, selectedModelId: st.selectedModelId, fields: st.selectedFieldIds, done: st.wizardCompleted,
      models: st.installedModels.map(m => m.id), packs: st.installedPacks.map(p => p.id).sort(),
      files: ['models/prism-qwen.gguf', 'zim/wikipedia_en_computer_e2e.zim', 'zim/wikipedia_en_knots_e2e.zim'].map(f => existsSync(join(liteEngines, f))),
      electrical: existsSync(join(liteEngines, 'zim', 'electrical_e2e.zim')) }
  }, r => r.sawProgress && r.model.includes('Installed') && r.model.includes('In use') && r.lib.includes('Installed') && r.topic.includes('Installed') && r.libsHead.includes('Computer Science')
    && r.selectedModelId === 'prism-lite' && r.fields.join() === 'cs' && r.done && r.models.join() === 'prism-lite' && r.packs.join() === 'good-cs,topic-knots-e2e'
    && r.files.every(Boolean) && !r.electrical)

  await check('Capabilities hub: Remove works per row; "Change my field / interests" reopens the field step with saved choices; Skip there keeps you on Capabilities', async () => {
    const r = await page(`
      const cap = document.querySelector('section.capabilities-page');
      const topicRow = cap.querySelector('[data-topic-id="topic-knots-e2e"]');
      await __press(topicRow, 'Remove');
      await __wait(() => __button(topicRow, 'Download'), 10000);
      const modelRow = cap.querySelector('[data-item="model:prism-lite"]');
      await __press(modelRow, 'Remove');
      await __wait(() => __button(modelRow, 'Add'), 10000);
      await __press(cap, 'Change my field / interests');
      await __wait(() => __tour(), 5000);
      const h1 = __tourH1(), step = __tourStep();
      const csChecked = document.querySelector('[data-field-id="cs"] input').checked;
      const csInstalled = document.querySelector('[data-pack-id="good-cs"]')?.textContent.includes('Installed');
      await __tourGo('Skip setup');
      await __wait(() => !__tour(), 5000);
      return { h1, step, csChecked, csInstalled, stillHub: Boolean(document.querySelector('section.capabilities-page')), modelRow: modelRow.textContent };
    `)
    return { ...r, topicGone: !existsSync(join(liteEngines, 'zim', 'wikipedia_en_knots_e2e.zim')), modelGone: !existsSync(join(liteEngines, 'models', 'prism-qwen.gguf')) }
  }, r => r.h1 === 'What do you study?' && r.step === 'Your field' && r.csChecked && r.csInstalled && r.stillHub && r.modelRow.includes('Available') && r.topicGone && r.modelGone)

  await check('Content Remove: remove CS pack from Settings before corrupt-pack check', () => page(`
    const settingsBtn = [...document.querySelectorAll('.sidebar-bottom button')].find(b => b.textContent.includes('Settings'));
    settingsBtn.click();
    const settings = await __wait(() => document.querySelector('[aria-label="Content and models"]'), 10000);
    const packRow = [...settings.querySelectorAll('.content-row')].find(r => r.textContent.includes('Computer Science Wikipedia'));
    await __press(packRow, 'Remove');
    await __wait(() => settings.textContent.includes('No offline libraries installed yet'), 10000);
    return { cleared: settings.textContent.includes('No offline libraries installed yet') };
  `), r => r.cleared)

  await check('Content Download: corrupted file rejected with checksum mismatch', () => page(`
    await __view('Study tutor');
    const study = await __pane('Study tutor', 'Study question');
    const libDetails = study.querySelector('details.library-simple');
    libDetails.open = true;
    await __press(study, 'Add libraries');
    const settings = await __wait(() => document.querySelector('[aria-label="Content and models"]'), 10000);
    const browse = [...settings.querySelectorAll('details.library-other')].find(d => d.textContent.includes('Browse all individual packs'));
    browse.open = true;
    const corruptRow = [...browse.querySelectorAll('.content-row')].find(row => row.textContent.includes('Corrupt Test Pack'));
    await __press(corruptRow, 'Install');
    const alert = await __wait(() => settings.querySelector('[role="alert"]')?.textContent ?? '', 15000);
    return { alert };
  `), r => /checksum mismatch|integrity check/i.test(r.alert) && !existsSync(join(liteEngines, 'zim', 'corrupt.zim')))

  await check('Content Download: valid pack downloads, verifies SHA-256, and appears in Study', async () => {
    const res = await page(`
      const settings = document.querySelector('[aria-label="Content and models"]');
      const browse = [...settings.querySelectorAll('details.library-other')].find(d => d.textContent.includes('Browse all individual packs'));
      browse.open = true;
      const row = [...browse.querySelectorAll('.content-row')].find(r => r.textContent.includes('Computer Science Wikipedia'));
      await __press(row, 'Install');
      await __wait(() => row.textContent.includes('Installed'), 20000);
      await __view('Study tutor');
      const study = await __pane('Study tutor', 'Study question');
      const libDetails = study.querySelector('details.library-simple');
      libDetails.open = true;
      await __wait(() => libDetails.textContent.includes('Computer Science'), 10000);
      return { studyHasLib: libDetails.textContent.includes('Computer Science') };
    `)
    const destPath = join(liteEngines, 'zim', 'wikipedia_en_computer_e2e.zim')
    return { ...res, exists: existsSync(destPath), shaMatch: existsSync(destPath) && sha256Hex(readFileSync(destPath)) === goodZimSha }
  }, r => r.studyHasLib && r.exists && r.shaMatch)

  await check('Content Download: pause and HTTP Range resume completes with checksum OK', async () => {
    const paused = await page(`
      const settingsBtn = [...document.querySelectorAll('.sidebar-bottom button')].find(b => b.textContent.includes('Settings'));
      settingsBtn.click();
      const settings = await __wait(() => document.querySelector('[aria-label="Content and models"]'), 10000);
      const row = [...settings.querySelectorAll('.content-row')].find(r => r.textContent.includes('Small (Qwen2.5 0.5B)'));
      await __press(row, 'Install');
      const pauseBtn = await __wait(() => __button(settings, 'Pause'), 10000);
      await __sleep(120);
      pauseBtn.click();
      await __wait(() => settings.textContent.includes('Paused'), 10000);
      return { pausedText: settings.querySelector('.download-card')?.textContent ?? '' };
    `)
    const partExists = existsSync(join(liteEngines, '.downloads', 'prism-qwen.gguf.part'))
    const resumed = await page(`
      const settings = document.querySelector('[aria-label="Content and models"]');
      await __press(settings, 'Resume');
      const row = [...settings.querySelectorAll('.content-row')].find(r => r.textContent.includes('Small (Qwen2.5 0.5B)'));
      await __wait(() => row.textContent.includes('Installed'), 20000);
      return { installed: row.textContent.includes('Installed') };
    `)
    const modelPath = join(liteEngines, 'models', 'prism-qwen.gguf')
    return { ...paused, partExists, ...resumed, rangeRequests, modelExists: existsSync(modelPath), shaMatch: existsSync(modelPath) && sha256Hex(readFileSync(modelPath)) === fakeModelSha }
  }, r => r.partExists && r.installed && r.rangeRequests >= 1 && r.modelExists && r.shaMatch)

  await check('Content Resume: Resume in Settings continues the WHOLE setup that was started and paused on Capabilities', async () => {
    await page(`
      const settingsBtn = [...document.querySelectorAll('.sidebar-bottom button')].find(b => b.textContent.includes('Settings'));
      settingsBtn.click();
      const settings = await __wait(() => document.querySelector('[aria-label="Content and models"]'), 10000);
      const packRow = [...settings.querySelectorAll('.content-row')].find(r => r.textContent.includes('Computer Science Wikipedia'));
      await __press(packRow, 'Remove');
      await __wait(() => settings.textContent.includes('No offline libraries installed yet'), 10000);
      const modelRow = [...settings.querySelectorAll('.content-row')].find(r => r.textContent.includes('Small (Qwen2.5 0.5B)'));
      await __press(modelRow, 'Remove');
      await __wait(() => settings.textContent.includes('No AI model is installed yet'), 10000);
      await __view('Capabilities');
      const cap = await __wait(() => document.querySelector('section.capabilities-page'), 10000);
      await __press(cap, 'Take the tour again');
      await __wait(() => __tour(), 5000);
      for (let i = 0; i < 4; i++) await __tourGo('Next');
      document.querySelector('[data-model-id="prism-lite"]').click(); await __sleep(150);
      await __tourGo('Next');
      document.querySelector('[data-field-id="cs"]').click(); await __sleep(150);
      if (!__picked('good-cs')) document.querySelector('[data-pack-id="good-cs"] input').click();
      await __tourGo('Next');
      for (const box of document.querySelectorAll('.tour-item input:checked:not(:disabled)')) box.click();
      await __tourGo('Next');
      await __tourGo('Start downloads');
      await __wait(() => !__tour(), 5000);
      const pauseBtn = await __wait(() => __button(cap, 'Pause'), 10000);
      await __sleep(120);
      pauseBtn.click();
      await __wait(() => cap.textContent.includes('Paused'), 10000);
      return true;
    `)
    const res = await page(`
      const settingsBtn = [...document.querySelectorAll('.sidebar-bottom button')].find(b => b.textContent.includes('Settings'));
      settingsBtn.click();
      const settings = await __wait(() => document.querySelector('[aria-label="Content and models"]'), 10000);
      await __press(settings, 'Resume');
      return true;
    `)
    const modelPath = join(liteEngines, 'models', 'prism-qwen.gguf')
    const zimPath = join(liteEngines, 'zim', 'wikipedia_en_computer_e2e.zim')
    for (let i = 0; i < 80 && !(existsSync(modelPath) && existsSync(zimPath)); i++) await sleep(250)
    return { res, model: existsSync(modelPath), zim: existsSync(zimPath), zimSha: existsSync(zimPath) && sha256Hex(readFileSync(zimPath)) === goodZimSha }
  }, r => r.model && r.zim && r.zimSha)

  await check('Content Remove: remove deletes files and removes library from Study', async () => {
    const out = await page(`
      const settings = document.querySelector('[aria-label="Content and models"]');
      const packRow = [...settings.querySelectorAll('.content-row')].find(r => r.textContent.includes('Computer Science Wikipedia'));
      await __press(packRow, 'Remove');
      await __wait(() => settings.textContent.includes('No offline libraries installed yet'), 10000);
      const modelRow = [...settings.querySelectorAll('.content-row')].find(r => r.textContent.includes('Small (Qwen2.5 0.5B)'));
      await __press(modelRow, 'Remove');
      await __wait(() => settings.textContent.includes('No AI model is installed yet'), 10000);
      await __view('Study tutor');
      const study = await __pane('Study tutor', 'Study question');
      study.querySelector('details.library-simple').open = true;
      await __wait(() => study.textContent.includes('No offline libraries installed yet'), 10000);
      return { studyCleared: study.textContent.includes('No offline libraries installed yet') };
    `)
    return {
      ...out,
      zimDeleted: !existsSync(join(liteEngines, 'zim', 'wikipedia_en_computer_e2e.zim')),
      modelDeleted: !existsSync(join(liteEngines, 'models', 'prism-qwen.gguf')),
    }
  }, r => r.studyCleared && r.zimDeleted && r.modelDeleted)

  await check('Wikipedia by topic: section lists the topic, downloads it, Study sees it, Remove deletes it', async () => {
    const shown = await page(`
      await __view('Capabilities');
      const cap = await __wait(() => document.querySelector('section.capabilities-page'), 10000);
      const sec = await __wait(() => cap.querySelector('[aria-label="Wikipedia by topic"]'), 10000);
      const row = await __wait(() => sec.querySelector('[data-topic-id="topic-knots-e2e"]'), 5000);
      const before = { heading: sec.querySelector('h2')?.textContent ?? '', row: row.textContent, footer: sec.querySelector('.topics-footer')?.textContent ?? '' };
      const box = row.querySelector('input[type=checkbox]');
      box.click();
      await __wait(() => sec.querySelector('.topics-footer').textContent.includes('Selected: 1 topic'), 5000);
      const plan = '';
      await __press(sec, 'Download selected topics');
      await __wait(() => row.textContent.includes('Installed'), 20000);
      const installedRow = row.textContent;
      await __view('Study tutor');
      const study = await __pane('Study tutor', 'Study question');
      const lib = study.querySelector('details.library-simple');
      lib.open = true;
      await __wait(() => /knots/i.test(lib.textContent), 10000);
      return { ...before, plan, installedRow, studyHasTopic: /knots/i.test(lib.textContent) };
    `)
    const topicPath = join(liteEngines, 'zim', 'wikipedia_en_knots_e2e.zim')
    const downloaded = { exists: existsSync(topicPath), shaMatch: existsSync(topicPath) && sha256Hex(readFileSync(topicPath)) === topicZimSha, topicRequests }
    const removed = await page(`
      await __view('Capabilities');
      const sec = await __wait(() => document.querySelector('[aria-label="Wikipedia by topic"]'), 10000);
      const row = sec.querySelector('[data-topic-id="topic-knots-e2e"]');
      await __press(row, 'Remove');
      await __wait(() => !row.textContent.includes('Installed') && !!__button(row, 'Download'), 10000);
      return { afterRemove: row.textContent };
    `)
    return { ...shown, ...downloaded, ...removed, deleted: !existsSync(topicPath) }
  }, r => /Wikipedia topics/.test(r.heading) && r.row.includes('Knots & rope tying') && r.row.includes('Knots, hitches')
    && /Free on drive/.test(r.footer) && r.installedRow.includes('Installed')
    && r.studyHasTopic && r.exists && r.shaMatch && r.topicRequests >= 1 && r.deleted && !r.afterRemove.includes('Installed'))

  await new Promise(resolve => server.close(resolve))
  await check('Content Offline: server down shows friendly message', () => page(`
    const settingsBtn = [...document.querySelectorAll('.sidebar-bottom button')].find(b => b.textContent.includes('Settings'));
    settingsBtn.click();
    const settings = await __wait(() => document.querySelector('[aria-label="Content and models"]'), 10000);
    await __press(settings, 'Check for updates');
    const alert = await __wait(() => settings.querySelector('[role="alert"]')?.textContent ?? '', 15000);
    return { alert };
  `), r => /internet connection|reach the download server/i.test(r.alert) && !/at\s+\w+\.rs/i.test(r.alert))

  await check('Lite instance: no uncaught page errors', async () => liteConsoleErrors.join(' || ') || 'none', v => v === 'none')
} finally {
  try { server?.close() } catch {}
  try { ws?.close() } catch {}
  liteApp.kill()
  try { rmSync(scratch, { recursive: true, force: true }) } catch {}
}

const failed = results.filter(r => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
