import assert from 'node:assert/strict'
import { test } from 'node:test'
import { markdownPage } from '../src/markdown'

const body = (markdown: string) => markdownPage(markdown).split('<body>')[1]

test('Markdown page renders headings, tables, task lists and code', () => {
  const page = markdownPage('# Sorting *notes*\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n\n```c\nif (a < b) {}\n```')
  assert.match(page, /^<!DOCTYPE html>/)
  assert.match(page, /<title>Sorting notes<\/title>/)
  assert.match(page, /<h1>Sorting <em>notes<\/em><\/h1>/)
  assert.match(page, /<td>1<\/td>/)
  assert.match(page, /type="checkbox"/)
  assert.match(page, /if \(a &lt; b\)/)
})

test('Markdown page cannot carry scripts, remote pictures or unsafe links', () => {
  const html = body([
    '<script>alert(1)</script>', 'text <img src=x onerror=alert(1)> text', '[a](javascript:alert(1))', '[b](java&#10;script:alert(1))', '[c](data:text/html,hi)',
    '![pic](https://example.com/a.png)', '![x](data:image/png;base64,AAAA"onerror=1)', '[ok](https://example.com/?a=1&b="2")', '[mail](mailto:a@example.com)', '[part](#part)',
  ].join('\n\n'))
  assert.doesNotMatch(html, /<script|<img|javascript:|href="data:/i)
  assert.deepEqual([...html.matchAll(/<(\w+)/g)].map(match => match[1]).filter(tag => !['p', 'em', 'a'].includes(tag)), [])
  // The first link is escaped twice, so it is a harmless relative address and not a script.
  assert.deepEqual([...html.matchAll(/<a ([^>]*)>/g)].map(match => match[1]), ['href="java&#38;#10;script:alert(1)"', 'href="https://example.com/?a=1&#38;b=&#34;2&#34;"', 'href="mailto:a@example.com"', 'href="#part"'])
  assert.match(html, /\[Image: pic\]/)
})

test('Markdown keeps embedded pictures, escapes the title and limits length', () => {
  assert.match(body('![dot](data:image/png;base64,iVBORw0K)'), /<img src="data:image\/png;base64,iVBORw0K" alt="dot">/)
  assert.match(markdownPage('# </title><script>'), /<title>&#60;&#47;title|<title>&#60;\/title&#62;&#60;script&#62;<\/title>/)
  assert.throws(() => markdownPage('a'.repeat(200_001)), /200,000/)
})
