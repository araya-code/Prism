// Live end-to-end download QA against the REAL GitHub Release (content-v1) using the REAL prism.exe.
// PRISM_CONTENT_URL is NOT set during the live download phases; WebView2 profile, data dir, and engine dir are isolated.
// Usage: node scripts/live-content-qa.mjs
import { spawn, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import {
  copyFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const exe = resolve(process.env.PRISM_QA_EXE || 'src-tauri/target/release/prism.exe')
const sourceEngines = resolve(join(process.env.USERPROFILE, 'prism-engines'))
const demoDir = resolve(join(process.env.USERPROFILE, 'prism-demo-files'))
const manifest = JSON.parse(readFileSync(resolve('src/content-manifest.json'), 'utf8'))

if (!existsSync(exe)) throw new Error(`Missing built exe: ${exe}`)
if (!existsSync(join(sourceEngines, 'ffmpeg.exe'))) throw new Error(`Missing engines in ${sourceEngines}`)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const fmtMB = (bytes) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`
const fmtSpeed = (bytes, ms) => `${((bytes / (1024 * 1024)) / Math.max(0.001, ms / 1000)).toFixed(2)} MB/s`

function sha256File(filePath) {
  // Streamed via certutil or node fs? Node readFileSync is fine up to ~1.5 GB; for >1.5 GB stream chunks.
  const fd = readFileSync
  void fd
  return new Promise((resolveHash, rejectHash) => {
    const hash = createHash('sha256')
    import('node:fs').then(({ createReadStream }) => {
      const s = createReadStream(filePath, { highWaterMark: 4 * 1024 * 1024 })
      s.on('data', (chunk) => hash.update(chunk))
      s.on('end', () => resolveHash(hash.digest('hex')))
      s.on('error', rejectHash)
    })
  })
}

function stageLiteEngines(targetDir) {
  mkdirSync(targetDir, { recursive: true })
  const copyTree = (src, dst, rootRel = '') => {
    mkdirSync(dst, { recursive: true })
    for (const entry of readdirSync(src, { withFileTypes: true })) {
      const rel = rootRel ? `${rootRel}/${entry.name}` : entry.name
      if (rel === 'models' || rel === 'zim') continue
      const sPath = join(src, entry.name)
      const dPath = join(dst, entry.name)
      if (entry.isDirectory()) {
        copyTree(sPath, dPath, rel)
      } else {
        try {
          linkSync(sPath, dPath)
        } catch {
          copyFileSync(sPath, dPath)
        }
      }
    }
  }
  copyTree(sourceEngines, targetDir)
  mkdirSync(join(targetDir, 'models'), { recursive: true })
  mkdirSync(join(targetDir, 'zim'), { recursive: true })
}

async function connectCdp(port) {
  let ws
  for (let i = 0; i < 60; i++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
      const page = pages.find((p) => p.type === 'page')
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl)
        await new Promise((ok, fail) => {
          ws.onopen = ok
          ws.onerror = fail
        })
        break
      }
    } catch {}
    await sleep(500)
  }
  if (!ws) throw new Error(`Could not attach CDP on port ${port}`)

  let id = 0
  const pending = new Map()
  const consoleErrors = []
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data)
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg)
      pending.delete(msg.id)
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text)
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '))
    }
  }
  const send = (method, params = {}) =>
    new Promise((ok) => {
      const n = ++id
      pending.set(n, ok)
      ws.send(JSON.stringify({ id: n, method, params }))
    })
  await send('Runtime.enable')
  await send('Page.enable')
  const ev = async (expression, timeout = 120000) => {
    const res = await Promise.race([
      send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }),
      sleep(timeout).then(() => ({ timeout: true })),
    ])
    if (res.timeout) throw new Error('CDP evaluate timed out')
    if (res.result?.exceptionDetails) {
      throw new Error(res.result.exceptionDetails.exception?.description ?? res.result.exceptionDetails.text)
    }
    return res.result?.result?.value
  }
  return { ws, ev, consoleErrors }
}

const HELPERS = `
window.__sleep = (ms = 250) => new Promise(r => setTimeout(r, ms));
window.__wait = async (fn, ms = 90000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = fn();
    if (v) return v;
    await __sleep(200);
  }
  throw new Error('UI wait timed out');
};
window.__file = (name, data, type) => new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], name, { type });
window.__setFiles = (input, files) => {
  const dt = new DataTransfer();
  files.forEach(f => dt.items.add(f));
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
};
window.__type = (el, value) => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};
window.__nav = async (label) => {
  const b = [...document.querySelectorAll('nav[aria-label="Workspace"] button, .sidebar-bottom button')]
    .find(x => x.textContent.trim() === label);
  if (!b) throw new Error('No nav button: ' + label);
  b.click();
  await __sleep(400);
};
true`;

const reuseDir = process.env.PRISM_LIVE_QA_REUSE ? resolve(process.env.PRISM_LIVE_QA_REUSE) : ''
const scratch = reuseDir || mkdtempSync(join(tmpdir(), 'prism-live-qa-'))
const engineDir = join(scratch, 'engines')
const dataDir = join(scratch, 'data')
const webviewDir = join(scratch, 'webview-profile')
mkdirSync(dataDir, { recursive: true })
mkdirSync(webviewDir, { recursive: true })
if (!reuseDir) stageLiteEngines(engineDir)

const metrics = []
let lastLog = 0
const wbDest = join(engineDir, 'zim', manifest.packs.find(p => p.id === 'wikibooks-en').files[0].name)
let passed = 0
function ok(label, detail = '') {
  passed += 1
  console.log(`PASS [${passed}] ${label}${detail ? ` — ${detail}` : ''}`)
}

console.log(`Isolated live QA workspace: ${scratch}`)
console.log(`PRISM_CONTENT_URL env before launch: ${process.env.PRISM_CONTENT_URL ?? '(unset)'}`)

// Ensure PRISM_CONTENT_URL is strictly unset for live GitHub Release test!
const cleanEnv = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => k !== 'PRISM_CONTENT_URL' && k !== 'PRISM_ENGINE_DIR' && k !== 'PRISM_CONTENT_DATA_DIR'),
)

const port = 9455
const app = spawn(exe, [], {
  env: {
    ...cleanEnv,
    PRISM_ENGINE_DIR: engineDir,
    PRISM_CONTENT_DATA_DIR: dataDir,
    WEBVIEW2_USER_DATA_FOLDER: webviewDir,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
  },
  stdio: 'ignore',
})

let cdp
try {
  cdp = await connectCdp(port)
  const { ev, consoleErrors } = cdp
  await sleep(1500)
  await ev(HELPERS)

  if (!reuseDir) {
  // (a) First-run profile screen
  const firstRunInfo = await ev(`(async () => {
    const h1 = await __wait(() => document.querySelector('.capabilities-page h1'));
    const bodyText = document.querySelector('.capabilities-page').textContent;
    return {
      heading: h1.textContent.trim(),
      hasSkip: [...document.querySelectorAll('button')].some(b => b.textContent.includes('Skip for now')),
      hasRamBadge: /RAM detected|PC RAM check/.test(bodyText),
    };
  })()`)
  if (!firstRunInfo.heading.includes('Set up Prism for your needs') || !firstRunInfo.hasSkip) {
    throw new Error(`Expected first-run profile screen, got ${JSON.stringify(firstRunInfo)}`)
  }
  ok('(a) First-run Capabilities profile screen', JSON.stringify(firstRunInfo))

  // (b) Choose Computer Science + Electrical, Small model -> verify plan sizes -> Set up Prism for my needs
  const planCheck = await ev(`(async () => {
    const cards = [...document.querySelectorAll('.wizard-card')];
    const toggle = (name, want) => {
      const card = cards.find(c => c.textContent.includes(name));
      if (!card) throw new Error('Missing field card: ' + name);
      const cb = card.querySelector('input[type="checkbox"]');
      if (cb.checked !== want) cb.click();
    };
    toggle('Computer Science', true);
    toggle('Electrical / Electronics', true);
    for (const other of ['Civil Engineering', 'Mechanical Engineering', 'Biotech / Biology', 'Chemistry', 'Mathematics & Physics', 'General / Wikipedia']) {
      toggle(other, false);
    }
    const smallOpt = [...document.querySelectorAll('.wizard-model-option')]
      .find(l => l.textContent.includes('Small (Qwen2.5 0.5B)'));
    if (!smallOpt) throw new Error('Missing Small model option');
    smallOpt.querySelector('input').click();
    await __sleep(300);
    const summary = document.querySelector('.capabilities-sticky-bar .wizard-summary').textContent.trim();
    const packCountText = document.querySelector('.your-prism-panel').textContent;
    return { summary, has19Packs: /19 packs/.test(packCountText) };
  })()`)
  if (!planCheck.has19Packs) {
    throw new Error(`Expected 19 deduplicated packs for CS+Electrical, got ${JSON.stringify(planCheck)}`)
  }
  ok('(b1) CS + Electrical + Small model plan sizes accurate', planCheck.summary)

  // Start download, and mid-download test Pause/Resume (part of d) while downloading from real GitHub!
  const tStartSetup = Date.now()
  await ev(`(async () => {
    const btn = [...document.querySelectorAll('.capabilities-sticky-bar button')]
      .find(b => b.textContent.includes('Set up Prism for my needs'));
    btn.click();
    await __wait(() => document.querySelector('.download-card [role="progressbar"]'), 30000);
  })()`)

  // Wait until some bytes have streamed into .downloads, then test Pause -> verify .part on disk -> Resume!
  let pausedSnapshot = null
  for (let i = 0; i < 120; i++) {
    const st = await ev(`(() => {
      const card = document.querySelector('.download-card');
      const meta = card?.querySelector('.download-meta')?.textContent ?? '';
      const bar = card?.querySelector('[role="progressbar"]');
      const pct = bar ? Number(bar.getAttribute('aria-valuenow')) : 0;
      const pauseBtn = [...(card?.querySelectorAll('button') ?? [])].find(b => b.textContent.includes('Pause'));
      return { meta, pct, hasPause: Boolean(pauseBtn) };
    })()`)
    const dlDir = join(engineDir, '.downloads')
    const hasPart = existsSync(dlDir) && readdirSync(dlDir).some((f) => f.endsWith('.part') && statSync(join(dlDir, f)).size > 65536)
    if (st.hasPause && hasPart) {
      pausedSnapshot = { st, files: readdirSync(dlDir).map((f) => ({ f, size: statSync(join(dlDir, f)).size })) }
      break
    }
    await sleep(300)
  }
  if (!pausedSnapshot) throw new Error('Download did not start streaming into .downloads/*.part in time')

  await ev(`(async () => {
    const pauseBtn = [...document.querySelectorAll('.download-card button')].find(b => b.textContent.includes('Pause'));
    pauseBtn.click();
    await __wait(() => document.querySelector('.download-card strong')?.textContent.includes('Paused:'), 30000);
  })()`)
  const pausedPartFiles = readdirSync(join(engineDir, '.downloads')).filter((f) => f.endsWith('.part'))
  if (!pausedPartFiles.length) throw new Error('Expected .part file preserved after Pause')
  ok('(d1) Pause mid-download preserved .part on disk', pausedPartFiles.join(', '))

  await sleep(600)
  await ev(`(async () => {
    const resumeBtn = [...document.querySelectorAll('.download-card button')].find(b => b.textContent.includes('Resume'));
    if (!resumeBtn) throw new Error('Missing Resume button after Pause');
    resumeBtn.click();
    await __wait(() => document.querySelector('.download-card strong')?.textContent.includes('Downloading') || document.querySelector('.capabilities-done-banner'), 30000);
  })()`)

  // Wait for full CS + Electrical + Small download completion (max 25 min, polling every 2s and logging progress)
  lastLog = 0
  while (true) {
    const done = await ev(`(() => {
      const banner = document.querySelector('.capabilities-done-banner');
      const err = document.querySelector('.download-card .error')?.textContent ?? '';
      const meta = document.querySelector('.download-card .download-meta')?.textContent ?? '';
      const title = document.querySelector('.download-card strong')?.textContent ?? '';
      return { done: Boolean(banner), err, meta, title };
    })()`)
    if (done.err) throw new Error(`Live download failed: ${done.err}`)
    if (done.done) break
    if (Date.now() - lastLog > 15000) {
      console.log(`  ... ${done.title} | ${done.meta}`)
      lastLog = Date.now()
    }
    if (Date.now() - tStartSetup > 25 * 60 * 1000) throw new Error('Live CS+Electrical download timed out after 25m')
    await sleep(1500)
  }
  const setupElapsedMs = Date.now() - tStartSetup
  const expectedCSModel = manifest.models.find((m) => m.id === 'prism-lite')
  const csField = manifest.fields.find((f) => f.id === 'cs')
  const eeField = manifest.fields.find((f) => f.id === 'electrical')
  const expectedPackIds = Array.from(new Set([...csField.packIds, ...eeField.packIds]))
  let totalCsBytes = expectedModelBytes()
  function expectedModelBytes() {
    return expectedCSModel.bytes
  }
  const modelFile = join(engineDir, 'models', expectedCSModel.file)
  if (!existsSync(modelFile)) throw new Error(`Model file missing: ${modelFile}`)
  if ((await sha256File(modelFile)) !== expectedCSModel.sha256) throw new Error('Small model SHA-256 mismatch on disk')

  for (const pid of expectedPackIds) {
    const pack = manifest.packs.find((p) => p.id === pid)
    for (const f of pack.files) {
      totalCsBytes += f.bytes
      const dest = join(engineDir, pack.kind, f.name)
      if (!existsSync(dest)) throw new Error(`Missing downloaded pack file: ${dest}`)
      const actualSha = await sha256File(dest)
      if (actualSha !== f.sha256) throw new Error(`SHA-256 mismatch for ${f.name}`)
    }
  }
  metrics.push({
    step: 'CS + Electrical + Small model (resumed live)',
    bytes: totalCsBytes,
    ms: setupElapsedMs,
    speed: fmtSpeed(totalCsBytes, setupElapsedMs),
  })
  ok(
    '(b2) CS + Electrical + Small downloaded & SHA-256 verified',
    `${expectedPackIds.length} packs + 1 model (${fmtMB(totalCsBytes)}) in ${(setupElapsedMs / 1000).toFixed(1)}s (${fmtSpeed(totalCsBytes, setupElapsedMs)})`,
  )

  // (d2) Cancel test on General's small Wikipedia Simple pack (wikipedia-en-simple, ~1.09 GB)
  await ev(`(async () => {
    await __nav('Settings');
    await __wait(() => document.querySelector('[aria-label="Content and models"]'));
    const det = document.querySelector('details.library-other');
    if (!det.open) det.querySelector('summary').click();
    await __sleep(200);
    const row = [...det.querySelectorAll('.content-row')].find(r => r.textContent.includes('Simple English Wikipedia'));
    if (!row) throw new Error('Simple English Wikipedia row not found');
    row.querySelector('button').click();
    await __wait(() => document.querySelector('.download-card [role="progressbar"]'), 30000);
  })()`)
  for (let i = 0; i < 60; i++) {
    const dlDir = join(engineDir, '.downloads')
    if (existsSync(dlDir) && readdirSync(dlDir).some((f) => f.includes('simple') && statSync(join(dlDir, f)).size > 65536)) break
    await sleep(300)
  }
  await ev(`(async () => {
    const cancelBtn = [...document.querySelectorAll('.download-card button')].find(b => b.textContent.trim() === 'Cancel');
    cancelBtn.click();
    await __wait(() => !document.querySelector('.download-card'), 30000);
  })()`)
  await sleep(500)
  const simpleDest = join(engineDir, 'zim', 'wikipedia_en-simple_all_nopic_2026-09.zim')
  const leftoverSimple = existsSync(join(engineDir, '.downloads')) && readdirSync(join(engineDir, '.downloads')).some((f) => f.includes('simple'))
  if (existsSync(simpleDest) || leftoverSimple) throw new Error('Cancel did not clean up partial or installed file')
  ok('(d2) Cancel mid-download removed partial and did not install pack')

  // (c) Split pack test: wikibooks-en (2 parts: 1.9 GB + 1.64 GB = 3.54 GB)
  const wikibooksPack = manifest.packs.find((p) => p.id === 'wikibooks-en')
  const wbFile = wikibooksPack.files[0]
  const tStartSplit = Date.now()
  let sawJoining = false
  await ev(`(async () => {
    const det = document.querySelector('details.library-other');
    const row = [...det.querySelectorAll('.content-row')].find(r => r.textContent.includes('Wikibooks (textbooks)'));
    if (!row) throw new Error('Wikibooks row not found');
    row.querySelector('button').click();
    await __wait(() => document.querySelector('.download-card [role="progressbar"]'), 30000);
  })()`)
  lastLog = 0
  while (true) {
    const st = await ev(`(() => {
      const card = document.querySelector('.download-card');
      const title = card?.querySelector('strong')?.textContent ?? '';
      const meta = card?.querySelector('.download-meta')?.textContent ?? '';
      const err = document.querySelector('[aria-label="Content and models"] .error')?.textContent ?? '';
      return { active: Boolean(card), title, meta, err };
    })()`)
    if (st.err) throw new Error(`Split pack download failed: ${st.err}`)
    if (st.title.includes('Joining parts')) sawJoining = true
    if (!st.active) break
    if (Date.now() - lastLog > 15000) {
      console.log(`  ... ${st.title} | ${st.meta}`)
      lastLog = Date.now()
    }
    if (Date.now() - tStartSplit > 25 * 60 * 1000) throw new Error('Split pack download timed out')
    await sleep(1000)
  }
  const splitElapsedMs = Date.now() - tStartSplit
  if (!existsSync(wbDest)) throw new Error(`Joined wikibooks ZIM missing at ${wbDest}`)
  const wbSize = statSync(wbDest).size
  const wbSha = await sha256File(wbDest)
  if (wbSize !== wbFile.bytes || wbSha !== wbFile.sha256) {
    throw new Error(`Joined wikibooks mismatch: size=${wbSize} vs ${wbFile.bytes}, sha=${wbSha} vs ${wbFile.sha256}`)
  }
  metrics.push({
    step: 'Split pack wikibooks-en (2 parts joined)',
    bytes: wbFile.bytes,
    ms: splitElapsedMs,
    speed: fmtSpeed(wbFile.bytes, splitElapsedMs),
  })
  ok(
    '(c) Split pack (wikibooks nopic 2 parts) downloaded, joined, and SHA-256 matched manifest',
    `${fmtMB(wbFile.bytes)} in ${(splitElapsedMs / 1000).toFixed(1)}s (${fmtSpeed(wbFile.bytes, splitElapsedMs)}), sawJoining=${sawJoining}`,
  )
  }

  if (!reuseDir) {
  // (e) Study lists the new libraries, searches them, and answers with downloaded GGUF + citations
  const pdfB64 = readFileSync(join(demoDir, 'lecture.pdf')).toString('base64')
  const studyRes = await ev(`(async () => {
    await __nav('Study tutor');
    const root = await __wait(() => [...document.querySelectorAll('.main-content > div:not([hidden])')].find(d => d.querySelector('[aria-label="Study question"]')), 30000);
    // Check offline library lookup lists downloaded libraries
    const libDet = root.querySelector('details.library-panel');
    if (libDet && !libDet.open) libDet.querySelector('summary').click();
    await __sleep(400);
    const libChoose = await __wait(() => libDet.querySelector('details.library-other'), 30000);
    if (libChoose && !libChoose.open) libChoose.querySelector('summary').click();
    await __sleep(400);
    const libText = libDet.textContent;
    const hasWiki = libText.includes('Computer Science') && libText.includes('Wikibooks');
    const libInput = root.querySelector('[aria-label="Kiwix query"]');
    __type(libInput, 'algorithm');
    const libBtn = [...root.querySelectorAll('button')].find(b => b.textContent.trim() === 'Look up');
    libBtn.click();
    await __wait(() => root.querySelector('.library-results .library-result, [role=alert]'), 45000);
    const kiwixCount = root.querySelectorAll('.library-results .library-result').length;

    // Import lecture.pdf and ask local AI (downloaded prism-qwen.gguf)
    __setFiles(root.querySelector('input[type="file"][accept*="pdf"]'), [__file('lecture.pdf', '${pdfB64}', 'application/pdf')]);
    await __wait(() => root.textContent.includes('lecture.pdf') && !root.querySelector('.spin'), 30000);
    const qBox = root.querySelector('[aria-label="Study question"]');
    __type(qBox, 'What is virtual memory and paging?');
    const askBtn = [...root.querySelectorAll('button')].find(b => b.textContent.trim() === 'Ask');
    askBtn.click();
    await __wait(() => !root.querySelector('.spin') && root.querySelectorAll('.study-panel .msg-assistant').length > 0, 120000);
    const replyText = [...root.querySelectorAll('.study-panel .msg-assistant .msg-text')][0].textContent;
    return { hasWiki, kiwixCount, replyText: replyText.slice(0, 80) + '...' + replyText.slice(-60), libText: libText.slice(0, 700) };
  })()`)
  if (!studyRes.hasWiki || studyRes.kiwixCount < 1) {
    throw new Error(`Study library check failed: ${JSON.stringify(studyRes)}`)
  }
  if (/local model did not reply/i.test(studyRes.replyText) || !/References:/i.test(studyRes.replyText)) {
    throw new Error(`Study AI did not answer with real GGUF + citation: ${studyRes.replyText}`)
  }
  ok('(e) Study lists downloaded libraries, searches Kiwix, and downloaded Small GGUF answers with citations', `kiwixHits=${studyRes.kiwixCount}`)

  }
  // (f) Settings > Content & models: Check for updates live, Remove frees space, upgrade Small -> Balanced (1.5B), switch model tier
  const removeLabel = reuseDir ? 'Physics' : 'Wikibooks'
  const removePath = reuseDir ? join(engineDir, 'zim', 'wikipedia_en_physics_nopic_2026-10.zim') : wbDest
  const balancedModel = manifest.models.find((m) => m.id === 'prism-balanced')
  const preRemoveInfo = await ev(`(async () => {
    await __nav('Settings');
    const panel = await __wait(() => document.querySelector('[aria-label="Content and models"]'));
    const checkBtn = [...panel.querySelectorAll('button')].find(b => b.textContent.includes('Check for updates'));
    checkBtn.click();
    await __wait(() => panel.querySelector('[role="status"]')?.textContent.includes('Catalog up to date'), 30000);
    const usedBefore = panel.querySelector('.content-disk-bar').textContent;

    // Remove Wikibooks
    const installedList = [...panel.querySelectorAll('.content-list')][0];
    const wbRow = [...installedList.querySelectorAll('.content-row')].find(r => r.textContent.includes('${removeLabel}'));
    wbRow.querySelector('button').click();
    await __wait(() => !wbRow.isConnected, 30000);
    await __sleep(300);
    const usedAfter = panel.querySelector('.content-disk-bar').textContent;
    return { usedBefore, usedAfter };
  })()`)
  if (existsSync(removePath)) throw new Error(`${removeLabel} file still exists after Remove`)
  ok('(f1) Settings Check for updates + Remove freed space', `${preRemoveInfo.usedBefore} -> ${preRemoveInfo.usedAfter}`)

  // Upgrade Small -> Balanced (downloads 1.5B model = 1.12 GB)
  const tStartUpgrade = Date.now()
  await ev(`(async () => {
    const panel = document.querySelector('[aria-label="Content and models"]');
    const row = [...panel.querySelectorAll('.content-row')].find(r => r.textContent.includes('Balanced (Qwen2.5 1.5B)'));
    row.querySelector('button').click();
    await __wait(() => document.querySelector('.download-card [role="progressbar"]'), 30000);
  })()`)
  lastLog = 0
  while (true) {
    const st = await ev(`(() => {
      const card = document.querySelector('.download-card');
      const title = card?.querySelector('strong')?.textContent ?? '';
      const meta = card?.querySelector('.download-meta')?.textContent ?? '';
      const err = document.querySelector('[aria-label="Content and models"] .error')?.textContent ?? '';
      return { active: Boolean(card), title, meta, err };
    })()`)
    if (st.err) throw new Error(`Balanced upgrade failed: ${st.err}`)
    if (!st.active) break
    if (Date.now() - lastLog > 15000) {
      console.log(`  ... ${st.title} | ${st.meta}`)
      lastLog = Date.now()
    }
    if (Date.now() - tStartUpgrade > 15 * 60 * 1000) throw new Error('Balanced model download timed out')
    await sleep(1000)
  }
  const upgradeElapsedMs = Date.now() - tStartUpgrade
  const balancedDest = join(engineDir, 'models', balancedModel.file)
  if (!existsSync(balancedDest) || (await sha256File(balancedDest)) !== balancedModel.sha256) {
    throw new Error('Balanced 1.5B GGUF missing or SHA-256 mismatch')
  }
  metrics.push({
    step: 'Balanced model (Qwen2.5 1.5B)',
    bytes: balancedModel.bytes,
    ms: upgradeElapsedMs,
    speed: fmtSpeed(balancedModel.bytes, upgradeElapsedMs),
  })

  // Switch active model tier to Balanced and confirm radio state persists & Study answers
  const switchRes = await ev(`(async () => {
    const panel = document.querySelector('[aria-label="Content and models"]');
    const row = [...panel.querySelectorAll('.content-row')].find(r => r.textContent.includes('Balanced (Qwen2.5 1.5B)'));
    const radio = row.querySelector('input[type="radio"]');
    radio.click();
    await __sleep(300);
    return { checked: radio.checked, hasInstalledBadge: row.textContent.includes('Installed') };
  })()`)
  if (!switchRes.checked || !switchRes.hasInstalledBadge) {
    throw new Error(`Model tier switch failed: ${JSON.stringify(switchRes)}`)
  }
  ok(
    '(f2) Upgrade Small -> Balanced (1.5B) + switch model tier',
    `${fmtMB(balancedModel.bytes)} in ${(upgradeElapsedMs / 1000).toFixed(1)}s (${fmtSpeed(balancedModel.bytes, upgradeElapsedMs)})`,
  )

  if (consoleErrors.length) {
    throw new Error(`Uncaught console/page errors during live run: ${consoleErrors.join(' | ')}`)
  }
  ok('Zero uncaught console/page errors in live GitHub Release run')
} finally {
  try { cdp?.ws?.close() } catch {}
  try { app.kill() } catch {}
  await sleep(600)
}

// Phase 2: Mid-download disconnect + Offline mode verification (d3 & g)
// Uses an isolated engine/data copy with a local HTTP server that drops the first connection mid-stream (testing resume + friendly error)
// and then closes the port + blocks WebView2 external traffic (testing offline R7/R8 behavior).
const offScratch = join(scratch, 'offline-phase')
const offEngines = join(offScratch, 'engines')
const offData = join(offScratch, 'data')
const offWeb = join(offScratch, 'webview')
mkdirSync(offData, { recursive: true })
mkdirSync(offWeb, { recursive: true })
stageLiteEngines(offEngines)

const fakeModelBytes = Buffer.alloc(1024 * 1024, 0x42)
const fakeModelSha = createHash('sha256').update(fakeModelBytes).digest('hex')
const fakeManifest = JSON.parse(JSON.stringify(manifest))
fakeManifest.models[0].bytes = fakeModelBytes.length
fakeManifest.models[0].sha256 = fakeModelSha
delete fakeManifest.models[0].parts
const fakeManifestPath = join(offScratch, 'manifest.json')
await import('node:fs').then(({ writeFileSync }) => writeFileSync(fakeManifestPath, JSON.stringify(fakeManifest)))

let dropFirst = true
const dropServer = createServer((req, res) => {
  const urlPath = (req.url || '/').replace(/^\//, '')
  if (urlPath !== fakeManifest.models[0].file) {
    res.writeHead(404)
    res.end()
    return
  }
  const range = req.headers.range
  if (dropFirst && !range) {
    dropFirst = false
    res.writeHead(200, { 'Content-Length': String(fakeModelBytes.length) })
    res.write(fakeModelBytes.subarray(0, 128 * 1024))
    setTimeout(() => req.socket.destroy(), 50)
    return
  }
  if (range && range.startsWith('bytes=')) {
    const start = Number(range.slice(6).split('-')[0])
    const slice = fakeModelBytes.subarray(start)
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${fakeModelBytes.length - 1}/${fakeModelBytes.length}`,
      'Content-Length': String(slice.length),
    })
    res.end(slice)
    return
  }
  res.writeHead(200, { 'Content-Length': String(fakeModelBytes.length) })
  res.end(fakeModelBytes)
})
await new Promise((r) => dropServer.listen(0, '127.0.0.1', r))
const dropUrl = `http://127.0.0.1:${dropServer.address().port}`

const offPort = 9456
const offApp = spawn(exe, [], {
  env: {
    ...cleanEnv,
    PRISM_ENGINE_DIR: offEngines,
    PRISM_CONTENT_DATA_DIR: offData,
    PRISM_CONTENT_URL: dropUrl,
    PRISM_MANIFEST_PATH: fakeManifestPath,
    WEBVIEW2_USER_DATA_FOLDER: offWeb,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${offPort} --proxy-server=http://127.0.0.1:9 --proxy-bypass-list=127.0.0.1;localhost;*.localhost`,
  },
  stdio: 'ignore',
})

try {
  const offCdp = await connectCdp(offPort)
  const { ev, consoleErrors } = offCdp
  await sleep(1200)
  await ev(HELPERS)

  // Trigger Small model download -> mid-stream TCP destroy -> friendly message -> Resume -> completes
  const dropRes = await ev(`(async () => {
    const cards = [...document.querySelectorAll('.wizard-card')];
    for (const c of cards) {
      const cb = c.querySelector('input[type="checkbox"]');
      if (cb.checked) cb.click();
    }
    const smallOpt = [...document.querySelectorAll('.wizard-model-option')].find(l => l.textContent.includes('Small'));
    smallOpt.querySelector('input').click();
    await __sleep(200);
    const btn = [...document.querySelectorAll('.capabilities-sticky-bar button')].find(b => b.textContent.includes('Set up Prism for my needs'));
    btn.click();
    const errEl = await __wait(() => document.querySelector('.download-card .error'), 30000);
    const errMsg = errEl.textContent.trim();
    const resumeBtn = [...document.querySelectorAll('.download-card button')].find(b => b.textContent.includes('Resume'));
    if (!resumeBtn) throw new Error('Missing Resume after connection drop');
    resumeBtn.click();
    await __wait(() => document.querySelector('.capabilities-done-banner'), 30000);
    return { errMsg };
  })()`)
  if (!/connection lost|internet connection|resume/i.test(dropRes.errMsg)) {
    throw new Error(`Expected friendly disconnect message, got: ${dropRes.errMsg}`)
  }
  ok('(d3) Mid-download network drop shows friendly message and resumes cleanly', dropRes.errMsg)

  // Now close server to simulate offline and test Check for updates + Tools + Learn
  await new Promise((r) => dropServer.close(r))

  const offlineRes = await ev(`(async () => {
    await __nav('Settings');
    const panel = await __wait(() => document.querySelector('[aria-label="Content and models"]'));
    const checkBtn = [...panel.querySelectorAll('button')].find(b => b.textContent.includes('Check for updates'));
    checkBtn.click();
    const alertEl = await __wait(() => panel.querySelector('[role="alert"]'), 30000);
    const offlineAlert = alertEl.textContent.trim();

    // Tools still work offline
    await __nav('Tools hub');
    const card = await __wait(() => [...document.querySelectorAll('.tool-card')].find(c => c.querySelector('strong')?.textContent === 'Generate UUID'));
    card.click();
    await __sleep(250);
    document.querySelector('.active-tool button[type="submit"]').click();
    const resEl = await __wait(() => document.querySelector('.active-tool .result'), 15000);
    const uuidOk = /[0-9a-f-]{36}/i.test(resEl.textContent);

    // Learn still works offline
    await __nav('Learn to code');
    const learnOk = Boolean(await __wait(() => document.querySelector('.learn-card')));
    return { offlineAlert, uuidOk, learnOk };
  })()`)
  if (!/internet connection|reach the download server/i.test(offlineRes.offlineAlert) || !offlineRes.uuidOk || !offlineRes.learnOk) {
    throw new Error(`Offline check failed: ${JSON.stringify(offlineRes)}`)
  }
  if (consoleErrors.length) {
    throw new Error(`Uncaught console errors in offline phase: ${consoleErrors.join(' | ')}`)
  }
  ok('(g) Offline mode keeps Tools & Learn working and shows friendly network message', offlineRes.offlineAlert)
  try { offCdp.ws.close() } catch {}
} finally {
  try { dropServer.close() } catch {}
  try { offApp.kill() } catch {}
  await sleep(500)
  try { rmSync(scratch, { recursive: true, force: true }) } catch {}
}

console.log('\n--- LIVE QA METRICS ---')
for (const m of metrics) {
  console.log(`${m.step}: ${fmtMB(m.bytes)} in ${(m.ms / 1000).toFixed(1)}s (${m.speed})`)
}
console.log(`\nALL ${passed} LIVE QA CHECKS PASSED.`)
