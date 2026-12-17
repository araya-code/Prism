// Learn sweep: opens EVERY course and 3 random lessons in each, walks every step (Learn, Example, Flow, Question),
// answers the quiz, checks the HTML/CSS Try-it panes, and saves one screenshot per course. Zero page errors required.
// usage: node scripts/learn-sweep.mjs <outDir> [lessonsPerCourse]
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const out = resolve(process.argv[2] ?? 'shots-tour')
const perCourse = Number(process.argv[3] ?? 3)
const exe = resolve(process.env.PRISM_TOUR_EXE ?? 'src-tauri/target/release/prism.exe')
const engines = join(process.env.USERPROFILE, 'prism-engines')
const scratch = mkdtempSync(join(tmpdir(), 'prism-tour-'))
mkdirSync(out, { recursive: true })
const port = 9462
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


await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
await sleep(2500)
const courses = await ev(`(async () => { await __nav('Learn to code'); await __learnHome(); await __wait(() => document.querySelector('.learn-card')); return [...document.querySelectorAll('.learn-card')].map(c => c.querySelector('strong')?.textContent) })()`)
console.log('courses:', courses.join(', '))
let problems = 0
const picked = {}
try {
  for (const course of courses) {
    const count = await ev(`(async () => { await __nav('Learn to code'); await __learnHome(); const c = [...document.querySelectorAll('.learn-card')].find(c => c.querySelector('strong')?.textContent === ${JSON.stringify(course)}); c.click(); await __wait(() => document.querySelectorAll('.learn-topics li button').length); return document.querySelectorAll('.learn-topics li button').length })()`)
    const idx = new Set()
    while (idx.size < Math.min(perCourse, count)) idx.add(Math.floor(Math.random() * count))
    picked[course] = []
    for (const i of idx) {
      const res = await ev(`(async () => {
        const btn = document.querySelectorAll('.learn-topics li button')[${i}]
        btn.click(); await __sleep(500)
        const title = document.querySelector('.lesson-head h2')?.textContent ?? ''
        const __teachesJs = ${JSON.stringify(["JavaScript", "React", "C"].includes(course))}
        const out = { title, steps: [], issues: [] }
        const stepButtons = () => [...document.querySelectorAll('.lesson-steps button')]
        const n = stepButtons().length
        for (let s = 0; s < n; s++) {
          stepButtons()[s].click(); await __sleep(350)
          const label = stepButtons()[s].textContent.replace(/^\\d+/, '').trim()
          const card = document.querySelector('.lesson-card, .learn-quiz, .lesson article')
          const text = document.querySelector('.lesson')?.innerText ?? ''
          out.steps.push(label)
          if (!__teachesJs && /undefined|NaN|\\[object/.test(text)) out.issues.push(label + ": bad text")
          if (label === 'Learn' && document.querySelectorAll('.lesson-points li').length < 2) out.issues.push('Learn: fewer than 2 points')
          if (label === 'Example') {
            if (!document.querySelectorAll('.learn-code li').length) out.issues.push('Example: no code lines')
            const first = document.querySelector('.learn-code li button, .learn-code li'); first?.click(); await __sleep(150)
            const run = [...document.querySelectorAll('.learn-try button')].find(b => b.textContent.trim() === 'Run')
            if (run) {
              run.click(); await __sleep(700)
              const frame = document.querySelector('.learn-preview')
              if (!frame || !frame.getAttribute('srcdoc')?.length) out.issues.push('Try it: empty preview')
              const editors = document.querySelectorAll('.learn-try textarea').length
              if (/CSS/.test(document.querySelector('.learn-head, .lesson-head, h1, h2')?.textContent ?? '') && editors < 1) out.issues.push('Try it: no editor')
              out.tryIt = editors + ' editor(s)'
            }
          }
          if (label === 'Flow' && !document.querySelectorAll('.learn-flow .flow-box').length) out.issues.push('Flow: no boxes')
          if (label === 'Question') {
            let answered = 0
            for (let q = 0; q < 6; q++) {
              const opt = document.querySelector('.learn-option input:not(:disabled)')
              if (!opt) break
              opt.click(); await __sleep(250); answered++
              if (!document.querySelector('.learn-why')) out.issues.push('Question: no explanation shown')
              if (!document.querySelector('.learn-why button')) out.issues.push('Question: no Ask AI button')
              const next = document.querySelector('.quiz-next'); if (!next) break
              next.click(); await __sleep(250)
              if (document.querySelector('.learn-score')) break
            }
            if (!answered) out.issues.push('Question: no options')
            if (!document.querySelector('.learn-score')) out.issues.push('Question: no result after answering')
            out.answered = answered
          }
        }
        return out
      })()`, 120000).catch(e => ({ title: 'topic #' + i, steps: [], issues: ['SCRIPT ERROR: ' + String(e.message).slice(0, 200)] }))
      picked[course].push(res.title)
      if (res.issues.length) problems += res.issues.length
      console.log(`${res.issues.length ? 'ISSUE' : 'ok   '} ${course} / ${res.title} [${res.steps.join(' > ')}]${res.answered ? ' answered ' + res.answered : ''}${res.tryIt ? ' ' + res.tryIt : ''}${res.issues.length ? '  ' + res.issues.join(' | ') : ''}`)
    }
    const shot = await send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(out, `learn-${course.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`), Buffer.from(shot.result.data, 'base64'))
  }
} finally {
  try { ws.close() } catch {}
  app.kill()
  await sleep(500)
  try { rmSync(scratch, { recursive: true, force: true }) } catch {}
}
console.log(`\\n${courses.length} courses swept, ${problems} problem(s), ${errors.length} page error(s)`)
if (errors.length) console.log(errors.slice(0, 8).join('\n'))
process.exit(problems || errors.length ? 1 : 0)
