import assert from 'node:assert/strict'
import test from 'node:test'
import { proposeCommand } from '../src/router'

const plan = (prompt: string) => proposeCommand(prompt, 'test-model', false)
const ids = (steps: { tool: { id: string } }[]) => steps.map(step => step.tool.id)

test('resize plus WebP becomes one resize-image step', async () => {
  const { steps } = await plan('Resize these images to 640px wide and convert to WebP')
  assert.deepEqual(ids(steps), ['resize-image'])
  assert.deepEqual(steps[0].params, { width: '640', format: 'webp' })
})

test('resize keeps a width even without a format', async () => {
  const { steps } = await plan('resize images to 800')
  assert.deepEqual(ids(steps), ['resize-image'])
  assert.deepEqual(steps[0].params, { width: '800' })
})

test('images to PDF', async () => {
  const { steps } = await plan('turn these photos into a PDF')
  assert.deepEqual(ids(steps), ['images-pdf'])
  assert.deepEqual(steps[0].params, {})
})

test('PDF to images is not confused with images to PDF', async () => {
  const { steps } = await plan('export pages 2-4 of this PDF to PNG')
  assert.deepEqual(ids(steps), ['pdf-images'])
  assert.equal(steps[0].params.pages, '2-4')
})

test('merge PDFs', async () => {
  const { steps } = await plan('merge these PDFs')
  assert.deepEqual(ids(steps), ['merge-pdf'])
})

test('then chains two validated steps', async () => {
  const { steps } = await plan('merge the PDFs then compress the PDF')
  assert.deepEqual(ids(steps), ['merge-pdf', 'compress-pdf'])
})

test('a bare second step inherits the previous category', async () => {
  const { steps } = await plan('convert images to PDF then compress')
  assert.deepEqual(ids(steps), ['images-pdf', 'compress-pdf'])
})

test('more than three steps is rejected', async () => {
  await assert.rejects(
    () => plan('merge pdf then compress pdf then split pdf then rotate pdf'),
    /3 steps/,
  )
})

test('media conversion picks the target format', async () => {
  const { steps } = await plan('convert this video to mp3')
  assert.deepEqual(ids(steps), ['convert-media'])
  assert.deepEqual(steps[0].params, { format: 'mp3' })
})

test('mp4 to mp3 keeps the output format', async () => {
  const { steps } = await plan('convert mp4 to mp3')
  assert.deepEqual(steps[0].params, { format: 'mp3' })
})

test('OCR', async () => {
  const { steps } = await plan('OCR this screenshot')
  assert.deepEqual(ids(steps), ['ocr-image'])
})

test('extract text from a photo uses OCR, from a PDF uses pdf-text', async () => {
  assert.deepEqual(ids((await plan('extract the text from this photo')).steps), ['ocr-image'])
  assert.deepEqual(ids((await plan('extract the text from this PDF')).steps), ['pdf-text'])
})

test('page lists are normalized', async () => {
  const { steps } = await plan('split PDF pages 1 – 3, 5')
  assert.deepEqual(ids(steps), ['split-pdf'])
  assert.equal(steps[0].params.pages, '1-3,5')
})

test('option values outside the schema are never invented', async () => {
  const { steps } = await plan('resize images to 800px wide as TIFF')
  assert.deepEqual(ids(steps), ['resize-image'])
  assert.deepEqual(steps[0].params, { width: '800' })
  assert.equal('format' in steps[0].params, false)
})

test('only defined fields are filled', async () => {
  const { steps } = await plan('merge PDFs with quality 40')
  assert.deepEqual(steps[0].params, {})
})

test('unknown requests fail with an actionable message', async () => {
  await assert.rejects(() => plan('make it better somehow'), /Couldn't match that request/)
  await assert.rejects(() => plan('make it better somehow'), /then/)
})

test('empty prompts are rejected', async () => {
  await assert.rejects(() => plan('   '), /Describe the job/)
})
