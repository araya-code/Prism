import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { DEFAULT_CSS_SAMPLE, LESSON_IMAGES, previewCss, previewPage } from '../src/learn/preview'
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

test('previewPage keeps CSS and HTML separate: CSS-only edits never show CSS text, HTML-only edits work', () => {
  const css = 'h1 { color: red; }'
  const withCss = previewPage(DEFAULT_CSS_SAMPLE, css)
  assert.ok(withCss.includes(`<style>${css}</style>`) && withCss.includes(`<body>${DEFAULT_CSS_SAMPLE}</body>`))
  assert.ok(!withCss.split('<body>')[1].includes('color: red'), 'CSS source is not in the page body')
  const htmlOnly = previewPage('<h1>Hi</h1>', '')
  assert.ok(htmlOnly.includes('<body><h1>Hi</h1></body>') && !htmlOnly.includes('<style>h1'))
  const full = previewPage('<!DOCTYPE html><html><head><title>t</title></head><body><p>x</p></body></html>', 'p{color:blue}')
  assert.ok(full.includes('<style>p{color:blue}</style></head>'), 'CSS is injected into the head of a full page')
  assert.ok(!previewPage('<p>x</p>', 'a{}</style><script>alert(1)</script>').includes('</style><script>'), 'CSS cannot break out of its style tag')
})
