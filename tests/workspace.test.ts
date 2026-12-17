import assert from 'node:assert/strict'
import test from 'node:test'
import { extractBlocks, isPdfSafe, wrapPdfRuns, type BlockNode } from '../src/Workspace'

// Node has no DOM, so these build the few node fields the walker reads.
function text(value: string): BlockNode {
  return { nodeType: 3, nodeName: '#text', textContent: value, childNodes: [] }
}

function el(tag: string, ...childNodes: BlockNode[]): BlockNode {
  return { nodeType: 1, nodeName: tag, textContent: childNodes.map(c => c.textContent).join(''), childNodes }
}

test('a bare first line at the editor root is kept', () => {
  assert.deepEqual(extractBlocks(el('DIV', text('First'), el('P', text('Second')))), [
    { type: 'p', text: 'First' },
    { type: 'p', text: 'Second' },
  ])
})

test('inline nodes at the root join the surrounding text into one paragraph', () => {
  const root = el('DIV', text('a '), el('B', text('bold')), text(' '), el('I', text('word')), el('H1', text('T')), el('U', text('end')))
  assert.deepEqual(extractBlocks(root), [
    { type: 'p', text: 'a bold word' },
    { type: 'h1', text: 'T' },
    { type: 'p', text: 'end' },
  ])
})

test('<br> becomes a line break and a trailing placeholder is dropped', () => {
  const root = el('DIV', text('one'), el('BR'), text('two'), el('UL', el('LI', text('three'), el('BR'), text('four'), el('BR'))), el('P', el('BR')))
  assert.deepEqual(extractBlocks(root), [
    { type: 'p', text: 'one\ntwo' },
    { type: 'li', text: 'three\nfour' },
  ])
})

test('blocks wrapped in an inline element stay separate', () => {
  const root = el('DIV', el('SPAN', el('P', text('one')), el('P', text('two'))))
  assert.deepEqual(extractBlocks(root).map(b => b.text), ['one', 'two'])
})

test('PDF export accepts Windows-1252 text and rejects other scripts', () => {
  assert.ok(isPdfSafe('Caf\u00e9 \u201cquotes\u201d \u2014 \u20ac5 \u2022\nnext'))
  for (const value of ['\u0928\u092e\u0938\u094d\u0924\u0947', '\u20b9100', 'ok \ud83d\ude00']) assert.ok(!isPdfSafe(value))
})

test('PDF line wrapping keeps inline formatting and explicit line breaks', () => {
  const lines = wrapPdfRuns([{ text: 'Plain ' }, { text: 'bold', bold: true }, { text: '\nstart' }, { text: 'end', underline: true }], 8, run => run.text.length)
  assert.deepEqual(lines, [
    [{ text: 'Plain' }],
    [{ text: 'bold', bold: true }],
    [{ text: 'start' }, { text: 'end', underline: true }],
  ])
})
