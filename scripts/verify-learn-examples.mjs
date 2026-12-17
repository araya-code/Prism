// Runs every Learn example that a local toolchain can execute and checks its output matches the lesson.
// Usage: node scripts/verify-learn-examples.mjs [trackId ...]
// JavaScript runs in Node. Python, C and C++ run when their tools are on PATH.
// Java runs when PRISM_JDK points at a JDK folder or java is on PATH. Browser-only examples are skipped.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = new URL('../src/learn/tracks/', import.meta.url)
const wanted = process.argv.slice(2)
const has = cmd => spawnSync(cmd, ['--version'], { encoding: 'utf8', shell: false }).status === 0
const tools = { gcc: has('gcc'), gpp: has('g++') }
const python = ['python3', 'python', 'py'].find(has)
const jdk = [process.env.PRISM_JDK && join(process.env.PRISM_JDK, 'bin'), ''].filter(dir => dir !== undefined).find(dir => has(join(dir, 'javac')))
const normal = text => text.replace(/\r\n/g, '\n').split('\n').map(line => line.replace(/\s+$/, '')).join('\n').trim()
const work = mkdtempSync(join(tmpdir(), 'prism-learn-'))
let passed = 0, failed = 0, skipped = 0

function run(language, code) {
  if (language === 'javascript') {
    if (/\b(document|window|alert|prompt|fetch|localStorage)\b/.test(code)) return null
    const file = join(work, 'example.mjs'); writeFileSync(file, code)
    return execFileSync(process.execPath, [file], { encoding: 'utf8', timeout: 10000 })
  }
  if (language === 'python' && python) {
    const file = join(work, 'example.py')
    writeFileSync(file, code)
    return execFileSync(python, ['-X', 'utf8', file], { cwd: work, encoding: 'utf8', timeout: 10000 })
  }
  if (language === 'java' && jdk !== undefined) {
    const file = join(work, 'Main.java')
    writeFileSync(file, code)
    execFileSync(join(jdk, 'javac'), ['-encoding', 'UTF-8', file], { cwd: work, encoding: 'utf8', timeout: 60000 })
    return execFileSync(join(jdk, 'java'), ['-Dstdout.encoding=UTF-8', '-cp', work, 'Main'], { cwd: work, encoding: 'utf8', timeout: 10000 })
  }
  if ((language === 'c' && tools.gcc) || (language === 'cpp' && tools.gpp)) {
    const src = join(work, language === 'c' ? 'example.c' : 'example.cpp'), exe = join(work, 'example.exe')
    writeFileSync(src, code)
    execFileSync(language === 'c' ? 'gcc' : 'g++', language === 'c' ? ['-std=c11', '-Wall', '-o', exe, src, '-lm'] : ['-std=c++17', '-Wall', '-o', exe, src], { encoding: 'utf8', timeout: 60000 })
    return execFileSync(exe, [], { encoding: 'utf8', timeout: 10000 })
  }
  return null
}

for (const name of readdirSync(dir).filter(n => n.endsWith('.json'))) {
  const id = name.replace(/\.json$/, '')
  if (wanted.length && !wanted.includes(id)) continue
  const track = JSON.parse(readFileSync(new URL(name, dir), 'utf8'))
  for (const [levelId, level] of Object.entries(track.levels)) for (const topic of level.topics) {
    const { language, code, output } = topic.example
    let actual
    try { actual = run(language, code) } catch (error) { failed++; console.log(`FAIL ${id}/${levelId}/${topic.id}: ${String(error.stderr || error.message).split('\n').slice(0, 6).join(' | ')}`); continue }
    if (actual === null) { skipped++; continue }
    if (normal(actual) === normal(output)) passed++
    else { failed++; console.log(`FAIL ${id}/${levelId}/${topic.id}: output differs\n  expected: ${JSON.stringify(normal(output))}\n  actual:   ${JSON.stringify(normal(actual))}`) }
  }
}
rmSync(work, { recursive: true, force: true })
console.log(`Learn examples: ${passed} passed, ${failed} failed, ${skipped} skipped (no local runner).`)
process.exit(failed ? 1 : 0)
