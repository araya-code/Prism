import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { DEFAULT_CSS_SAMPLE, LESSON_IMAGES, previewCss } from '../src/learn/preview'
import { LEVELS, type Track } from '../src/learn/types'

test('every picture used in an HTML or CSS lesson exists in the offline preview', () => {
  for (const id of ['html', 'css']) {
    const track = JSON.parse(readFileSync(new URL(`../src/learn/tracks/${id}.json`, import.meta.url), 'utf8')) as Track
    for (const level of LEVELS) for (const topic of track.levels[level].topics) {
      const html = `${topic.example.code}\n${topic.example.previewHtml ?? ''}`
      for (const [, src] of html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)) {
        if (!src.startsWith('data:')) assert.ok(LESSON_IMAGES[src.split('/').pop()!.toLowerCase()], `${topic.id} uses ${src}`)
      }
    }
  }
})

test('previewCss wraps CSS in a <style> tag with sample HTML body', () => {
  const css = 'h1, h2 { color: #1e3a8a; }\n.card p { color: #475569; }'
  const doc = previewCss(css)
  assert.ok(doc.includes(`<style>${css}</style>`), 'CSS is inside a <style> tag')
  assert.ok(doc.includes(`<body>${DEFAULT_CSS_SAMPLE}</body>`), 'default sample HTML is in <body>')
  assert.ok(!doc.includes(`<body>${css}`), 'CSS source is not dumped into <body> as text')
})

test('previewCss uses custom previewHtml and resolves offline lesson images', () => {
  const track = JSON.parse(readFileSync(new URL('../src/learn/tracks/css.json', import.meta.url), 'utf8')) as Track
  const bgTopic = track.levels.basic.topics.find(topic => topic.id === 'css-background-image')!
  const doc = previewCss(bgTopic.example.code, bgTopic.example.previewHtml)
  assert.ok(doc.includes('<style>') && doc.includes('data:image/svg+xml'), 'resolves campus.jpg url() into inline SVG')
  assert.ok(doc.includes('class="hero"'), 'includes the lesson previewHtml element')
})
