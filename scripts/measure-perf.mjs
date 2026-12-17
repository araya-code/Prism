// Measures start-up time (process start -> sidebar visible) and idle memory of the real Prism app.
// usage: node scripts/measure-perf.mjs [prism.exe] [runs]
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const exe = resolve(process.argv[2] ?? 'src-tauri/target/release/prism.exe')
const runs = Number(process.argv[3] ?? 3)
const sleep = ms => new Promise(r => setTimeout(r, ms))
const ps = script => spawnSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' }).stdout.trim()
const rows = []
for (let n = 0; n < runs; n++) {
  const scratch = mkdtempSync(join(tmpdir(), 'prism-perf-'))
  const port = 9470 + n
  const t0 = Date.now()
  const app = spawn(exe, [], { env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('PRISM_'))), PRISM_ENGINE_DIR: join(process.env.USERPROFILE, 'prism-engines'), PRISM_CONTENT_DATA_DIR: join(scratch, 'data'), PRISM_UPDATE_URL: 'http://127.0.0.1:9/', WEBVIEW2_USER_DATA_FOLDER: join(scratch, 'web'), WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` }, stdio: 'ignore' })
  let visibleMs = null
  let ws
  while (Date.now() - t0 < 60000 && visibleMs === null) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
      const page = pages.find(p => p.type === 'page')
      if (page) {
        ws ??= new WebSocket(page.webSocketDebuggerUrl)
        await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail })
        const res = await new Promise(ok => { ws.onmessage = ({ data }) => ok(JSON.parse(data)); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `Boolean(document.querySelector('nav[aria-label="Workspace"]'))`, returnByValue: true } })) })
        if (res.result?.result?.value) visibleMs = Date.now() - t0
        else { ws.close(); ws = undefined }
      }
    } catch { ws = undefined }
    if (visibleMs === null) await sleep(100)
  }
  await sleep(15000) // let it settle idle
  const pid = app.pid
  const mem = JSON.parse(ps(`$ids = @(${pid}); $all = @(); $queue = @(${pid}); while ($queue.Count) { $cur = $queue[0]; $queue = $queue[1..($queue.Count)]; $all += $cur; $kids = Get-CimInstance Win32_Process -Filter "ParentProcessId=$cur" | ForEach-Object { $_.ProcessId }; foreach ($k in $kids) { $queue += $k } }; $procs = Get-Process -Id $all -ErrorAction SilentlyContinue; @{ count = $procs.Count; wsMB = [math]::Round(($procs | Measure-Object WorkingSet64 -Sum).Sum / 1MB); privMB = [math]::Round(($procs | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB) } | ConvertTo-Json -Compress`))
  rows.push({ run: n + 1, startMs: visibleMs, ...mem })
  console.log(JSON.stringify(rows.at(-1)))
  try { ws?.close() } catch {}
  app.kill()
  await sleep(1500)
  ps(`Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${scratch.replace(/\\/g, '\\\\')}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`)
  await sleep(500)
  try { rmSync(scratch, { recursive: true, force: true }) } catch {}
}
const avg = k => Math.round(rows.reduce((s, r) => s + r[k], 0) / rows.length)
console.log(`average over ${rows.length} runs: start-up ${avg('startMs')} ms to a visible window, idle ${avg('wsMB')} MB working set / ${avg('privMB')} MB private across ${avg('count')} processes`)
