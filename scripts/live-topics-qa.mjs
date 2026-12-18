// LIVE QA for "Wikipedia by topic": the REAL prism.exe downloads real ZIM files straight from
// download.kiwix.org (through its mirror redirects) with its own engine. Isolated: own engine folder
// (engines hard-linked, only the Small model linked in), own data folder, own WebView2 profile.
// PRISM_CONTENT_URL is removed, so nothing is served locally. The owner's install is never touched.
//
// Steps: tick 3 topics (knots 14 MB, nollywood 22 MB, climate-change 190 MB) -> Download selected topics
// -> hard-kill Prism in the middle of climate-change -> start Prism again -> Resume (HTTP Range through
// the Kiwix redirects) -> all three Installed, SHA-256 checked again here -> Study library lists them
// (no restart) -> library lookup finds an article -> Study AI (Small model) answers a climate question
// from the library -> Remove all three -> delete the workspace.
// Usage: node scripts/live-topics-qa.mjs     (PRISM_QA_KEEP=1 keeps the workspace for inspection)
import { spawn, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync, createReadStream, existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const exe = resolve(process.env.PRISM_QA_EXE || 'src-tauri/target/release/prism.exe')
const sourceEngines = resolve(join(process.env.USERPROFILE, 'prism-engines'))
const manifest = JSON.parse(readFileSync(resolve('src/content-manifest.json'), 'utf8'))
const TOPICS = ['wikipedia-en-climate-change', 'wikipedia-en-nollywood', 'wikipedia-en-knots']
const topicFiles = Object.fromEntries(TOPICS.map(id => [id, manifest.packs.find(p => p.id === id).files[0]]))
const climate = topicFiles['wikipedia-en-climate-change']

if (!existsSync(exe)) throw new Error(`Missing built exe: ${exe}`)
const smallModel = join(sourceEngines, 'models', 'prism-qwen.gguf')
const haveModel = existsSync(smallModel)

const sleep = ms => new Promise(r => setTimeout(r, ms))
const mb = bytes => `${(bytes / 1048576).toFixed(1)} MB`
const sizeOf = p => { try { return statSync(p).size } catch { return -1 } }
const sha256File = p => new Promise((ok, fail) => {
  const h = createHash('sha256')
  createReadStream(p, { highWaterMark: 4 << 20 }).on('data', c => h.update(c)).on('end', () => ok(h.digest('hex'))).on('error', fail)
})

function stageEngines(target) {
  const walk = (src, dst, rel = '') => {
    mkdirSync(dst, { recursive: true })
    for (const e of readdirSync(src, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name
      if (r === 'models' || r === 'zim' || r === '.downloads') continue
      const s = join(src, e.name), d = join(dst, e.name)
      if (e.isDirectory()) walk(s, d, r)
      else { try { linkSync(s, d) } catch { copyFileSync(s, d) } }
    }
  }
  walk(sourceEngines, target)
  mkdirSync(join(target, 'models'), { recursive: true })
  mkdirSync(join(target, 'zim'), { recursive: true })
  if (haveModel) { try { linkSync(smallModel, join(target, 'models', 'prism-qwen.gguf')) } catch { copyFileSync(smallModel, join(target, 'models', 'prism-qwen.gguf')) } }
}

async function connectCdp(port) {
  let ws
  for (let i = 0; i < 80 && !ws; i++) {
    try {
      const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(p => p.type === 'page')
      if (page) {
        const sock = new WebSocket(page.webSocketDebuggerUrl)
        await new Promise((ok, fail) => { sock.onopen = ok; sock.onerror = fail })
        ws = sock
      }
    } catch {}
    if (!ws) await sleep(500)
  }
  if (!ws) throw new Error(`Could not attach to the app on port ${port}`)
  let id = 0
  const pending = new Map()
  const errors = []
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data)
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text)
  }
  const send = (method, params = {}) => new Promise(ok => { const n = ++id; pending.set(n, ok); ws.send(JSON.stringify({ id: n, method, params })) })
  await send('Runtime.enable')
  const ev = async (expression, timeout = 600000) => {
    const res = await Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), sleep(timeout).then(() => ({ timeout: true }))])
    if (res.timeout) throw new Error('UI step timed out')
    if (res.result?.exceptionDetails) throw new Error(res.result.exceptionDetails.exception?.description ?? res.result.exceptionDetails.text)
    return res.result?.result?.value
  }
  return { ws, ev, errors }
}

const HELPERS = `
window.__sleep = (ms = 250) => new Promise(r => setTimeout(r, ms));
window.__wait = async (fn, ms = 90000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await __sleep(200) } throw new Error('UI wait timed out') };
window.__nav = async label => { const b = [...document.querySelectorAll('nav[aria-label="Workspace"] button, .sidebar-bottom button')].find(x => x.textContent.trim() === label); if (!b) throw new Error('No nav button: ' + label); b.click(); await __sleep(500) };
window.__btn = (root, text) => [...root.querySelectorAll('button')].find(b => b.textContent.trim() === text);
window.__type = (el, value) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })) };
window.__topics = async () => { await __nav('Capabilities'); return __wait(() => document.querySelector('[aria-label="Wikipedia by topic"]'), 20000) };
true`

const scratch = mkdtempSync(join(tmpdir(), 'prism-topics-qa-'))
const engineDir = join(scratch, 'engines')
const dataDir = join(scratch, 'data')
const webviewDir = join(scratch, 'webview')
mkdirSync(dataDir, { recursive: true })
mkdirSync(webviewDir, { recursive: true })
stageEngines(engineDir)
const staging = join(engineDir, '.downloads')
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !['PRISM_CONTENT_URL', 'PRISM_ENGINE_DIR', 'PRISM_CONTENT_DATA_DIR', 'PRISM_MANIFEST_PATH'].includes(k)))
const port = 9461
let passed = 0
let failed = 0
const ok = (label, detail = '') => { passed++; console.log(`PASS ${label}${detail ? ` — ${detail}` : ''}`) }
const bad = (label, detail = '') => { failed++; console.log(`FAIL ${label}${detail ? ` — ${detail}` : ''}`) }
const expect = (cond, label, detail) => (cond ? ok : bad)(label, typeof detail === 'string' ? detail : JSON.stringify(detail))

let app
const launch = async () => {
  app = spawn(exe, [], {
    env: { ...env, PRISM_ENGINE_DIR: engineDir, PRISM_CONTENT_DATA_DIR: dataDir, WEBVIEW2_USER_DATA_FOLDER: webviewDir, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` },
    stdio: 'ignore',
  })
  const cdp = await connectCdp(port)
  await sleep(1500)
  await cdp.ev(HELPERS)
  // First run opens the tutorial; skip it so the app is in its normal state.
  await cdp.ev(`(async () => { await __sleep(800); const skip = [...document.querySelectorAll('.tour button')].find(b => b.textContent.includes('Skip setup')); if (skip) { skip.click(); await __sleep(800) } return true })()`)
  return cdp
}
const killApp = () => { try { execFileSync('taskkill', ['/PID', String(app.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }) } catch {} }

console.log(`Workspace: ${scratch}`)
console.log(`Small model linked: ${haveModel}`)
let cdp
try {
  // ---- Session 1: choose 3 topics and start; hard-kill during climate-change ----
  cdp = await launch()
  const shown = await cdp.ev(`(async () => {
    const sec = await __topics();
    const rows = [...sec.querySelectorAll('.topic-row')];
    for (const id of ${JSON.stringify(TOPICS)}) {
      const row = sec.querySelector('[data-topic-id="' + id + '"]');
      if (!row) throw new Error('missing topic row ' + id);
      row.querySelector('input[type=checkbox]').click();
      await __sleep(120);
    }
    await __sleep(300);
    return { rows: rows.length, footer: sec.querySelector('.topics-footer').textContent, heading: sec.querySelector('h2').textContent };
  })()`)
  expect(shown.rows === 26 && /Selected: 3 topics/.test(shown.footer) && /Free on drive/.test(shown.footer), 'Capabilities shows "Wikipedia by topic" with 26 topics; 3 ticked; total and free disk shown', shown)

  const t0 = Date.now()
  await cdp.ev(`(async () => { const sec = await __topics(); __btn(sec, 'Download selected topics').click(); await __wait(() => document.querySelector('.download-card [role="progressbar"]'), 30000); return true })()`)
  const climatePart = join(staging, `${climate.name}.part`)
  let killedAt = -1
  for (let i = 0; i < 1200; i++) {
    const n = sizeOf(climatePart)
    if (n >= 40 * 1048576) { killedAt = n; break }
    await sleep(250)
  }
  if (killedAt < 0) throw new Error('climate-change did not reach 40 MB in 5 minutes')
  const label = await cdp.ev(`document.querySelector('.download-card strong')?.textContent ?? ''`)
  killApp()
  try { cdp.ws.close() } catch {}
  await sleep(1500)
  const afterKill = sizeOf(climatePart)
  expect(afterKill >= killedAt && afterKill < climate.bytes, 'Interrupted: Prism hard-killed in the middle of climate-change', `${mb(afterKill)} of ${mb(climate.bytes)} on disk (${label.trim()})`)

  // ---- Session 2: start again, the partial is shown, Resume continues with Range through the redirects ----
  cdp = await launch()
  const partialUi = await cdp.ev(`(async () => {
    const sec = await __topics();
    const row = sec.querySelector('[data-topic-id="wikipedia-en-climate-change"]');
    await __wait(() => /downloaded/.test(row.textContent), 15000);
    return { row: row.textContent, hasResume: !!__btn(row, 'Resume') };
  })()`)
  expect(partialUi.hasResume && /\d+% downloaded/.test(partialUi.row), 'After restart the topic shows "% downloaded" and a Resume button', partialUi.row)

  const resumeStart = sizeOf(climatePart)
  await cdp.ev(`(async () => {
    const sec = await __topics();
    for (const id of ${JSON.stringify(TOPICS)}) {
      const box = sec.querySelector('[data-topic-id="' + id + '"] input[type=checkbox]');
      if (!box.checked && !box.disabled) { box.click(); await __sleep(120) }
    }
    await __sleep(300);
    __btn(sec, 'Download selected topics').click();
    return true;
  })()`)
  let minDuringResume = Infinity
  for (let i = 0; i < 20; i++) {
    const n = sizeOf(climatePart)
    if (n >= 0) minDuringResume = Math.min(minDuringResume, n)
    await sleep(100)
  }
  expect(minDuringResume >= resumeStart, 'Resume kept the partial file (HTTP Range through Kiwix redirects, no restart from 0)', `partial ${mb(resumeStart)}; smallest size seen while resuming ${mb(minDuringResume === Infinity ? 0 : minDuringResume)}`)

  const done = await cdp.ev(`(async () => {
    const sec = await __topics();
    const ids = ${JSON.stringify(TOPICS)};
    await __wait(() => ids.every(id => sec.querySelector('[data-topic-id="' + id + '"]')?.textContent.includes('Installed')) || document.querySelector('.download-card .error'), 1500000);
    const err = document.querySelector('.download-card .error')?.textContent ?? '';
    return { err, rows: ids.map(id => sec.querySelector('[data-topic-id="' + id + '"]').textContent) };
  })()`, 1600000)
  const seconds = ((Date.now() - t0) / 1000).toFixed(1)
  expect(!done.err && done.rows.every(r => r.includes('Installed')), 'All three topics Installed', `${seconds} s total incl. restart; ${done.err || 'no error'}`)

  for (const id of TOPICS) {
    const f = topicFiles[id]
    const p = join(engineDir, 'zim', f.name)
    const exists = existsSync(p)
    const sha = exists ? await sha256File(p) : ''
    expect(exists && sizeOf(p) === f.bytes && sha === f.sha256, `Hash verified again outside the app: ${f.name}`, `${sizeOf(p)} bytes, sha256 ${sha.slice(0, 16)}…`)
  }
  const leftovers = existsSync(staging) ? readdirSync(staging) : []
  expect(leftovers.length === 0, 'No partial files left in .downloads', leftovers.join(', ') || 'empty')

  // ---- Library: Study lists them without a restart, and a lookup finds articles ----
  const lib = await cdp.ev(`(async () => {
    await __nav('Study tutor');
    const study = await __wait(() => [...document.querySelectorAll('.main-content > div:not([hidden])')].find(d => d.querySelector('[aria-label="Study question"]')), 30000);
    const details = study.querySelector('details.library-simple');
    details.open = true;
    const other = details.querySelector('details.library-other'); if (other) other.open = true;
    await __wait(() => ['Climate change', 'Knots & rope tying', 'Nollywood'].every(t => details.textContent.includes(t)), 20000);
    const input = details.querySelector('input[aria-label="Kiwix query"]');
    __type(input, 'greenhouse effect');
    __btn(details, 'Look up').click();
    await __wait(() => details.querySelectorAll('.library-result').length || study.querySelector('[role="alert"]'), 120000);
    const results = [...details.querySelectorAll('.library-result')].map(r => r.querySelector('.library-result-head').textContent.trim());
    __type(input, 'bowline');
    __btn(details, 'Look up').click();
    await __sleep(500);
    await __wait(() => !study.querySelector('.busy-pill') && details.querySelectorAll('.library-result').length, 120000);
    const knots = [...details.querySelectorAll('.library-result')].map(r => r.querySelector('.library-result-head').textContent.trim());
    return { listed: details.querySelector('.library-list')?.textContent ?? '', results, knots };
  })()`)
  expect(lib.results.some(r => /Climate change/.test(r)), 'Study library lists the new topics (no restart) and a lookup for "greenhouse effect" finds a Climate change article', lib.results.slice(0, 4).join(' | '))
  expect(lib.knots.some(r => /Knots/.test(r) && /bowline/i.test(r)), 'Lookup for "bowline" finds the article in Knots & rope tying', lib.knots.slice(0, 3).join(' | '))

  // ---- Study AI answers from the climate-change library ----
  if (haveModel) {
    const ai = await cdp.ev(`(async () => {
      await __nav('Study tutor');
      const study = await __wait(() => [...document.querySelectorAll('.main-content > div:not([hidden])')].find(d => d.querySelector('[aria-label="Study question"]')), 30000);
      const before = study.querySelectorAll('.msg-assistant').length;
      __type(study.querySelector('[aria-label="Study question"]'), 'What is the greenhouse effect?');
      await __sleep(200);
      __btn(study, 'Ask').click();
      await __wait(() => study.querySelectorAll('.msg-assistant').length > before || study.querySelector('[role="alert"]'), 600000);
      const msgs = [...study.querySelectorAll('.msg-assistant')];
      return { answer: msgs[0]?.textContent ?? '', alert: study.querySelector('[role="alert"]')?.textContent ?? '' };
    })()`, 650000)
    console.log(`  Study answer: ${ai.answer.slice(0, 900)}`)
    expect(!ai.alert && /greenhouse/i.test(ai.answer) && /References: .*Library: /.test(ai.answer), 'Study AI (Small model) answers a climate question and cites the offline library', (ai.alert || ai.answer.match(/References:.*$/s)?.[0] || '').slice(0, 300))
  } else {
    bad('Study AI answer', `Small model not found at ${smallModel}; not verified`)
  }

  // ---- Clean up through the app: Remove all three ----
  const removed = await cdp.ev(`(async () => {
    const ids = ${JSON.stringify(TOPICS)};
    for (const id of ids) {
      const sec = await __topics();
      const row = sec.querySelector('[data-topic-id="' + id + '"]');
      const b = await __wait(() => { const x = __btn(row, 'Remove'); return x && !x.disabled && x }, 20000);
      b.click();
      await __wait(() => !row.textContent.includes('Installed'), 20000);
    }
    return true;
  })()`)
  const gone = TOPICS.every(id => !existsSync(join(engineDir, 'zim', topicFiles[id].name)))
  expect(removed && gone, 'Remove deletes all three topic files')
  expect(cdp.errors.length === 0, 'No uncaught page errors', cdp.errors.join(' || ') || 'none')
} catch (error) {
  bad('Live topics QA stopped', error?.message ?? String(error))
} finally {
  try { cdp?.ws.close() } catch {}
  killApp()
  await sleep(1500)
  if (!process.env.PRISM_QA_KEEP) { try { rmSync(scratch, { recursive: true, force: true }) } catch {} }
  console.log(`\n${passed} passed, ${failed} failed${process.env.PRISM_QA_KEEP ? ` (workspace kept: ${scratch})` : ' (workspace deleted)'}`)
  process.exit(failed ? 1 : 0)
}
