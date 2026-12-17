import assert from 'node:assert/strict'
import test from 'node:test'
import { proposeCommand } from '../src/router'

const plan = (prompt: string) => proposeCommand(prompt, 'test-model', false)
const ids = (steps: { tool: { id: string } }[]) => steps.map(step => step.tool.id)

test('routes page numbering, UUID and case conversion commands', async () => {
  const cases = [
    ['Add page numbers to this PDF starting at 7', 'number-pdf', { start: '7' }],
    ['Generate 3 UUIDs', 'uuid', { count: '3' }],
    ['Convert "Prism Ready" to snake_case', 'text-case', { text: 'Prism Ready', format: 'snake_case' }],
  ] as const
  for (const [prompt, id, params] of cases) {
    const { steps } = await plan(prompt)
    assert.deepEqual(ids(steps), [id])
    assert.deepEqual(steps[0].params, params)
  }
})

test('routes new image commands and JPEG export from PDF', async () => {
  assert.equal((await plan('Watermark this image with "Prism"')).steps[0].tool.id, 'watermark-image')
  assert.equal((await plan('Pixelate these photos')).steps[0].tool.id, 'pixelate-image')
  assert.equal((await plan('Make a round profile photo')).steps[0].tool.id, 'round-image')
  assert.equal((await plan('Extract a color palette from this image')).steps[0].tool.id, 'image-palette')
  const jpeg = (await plan('Convert PDF to JPEG')).steps[0]
  assert.equal(jpeg.tool.id, 'pdf-images')
  assert.equal(jpeg.params.format, 'jpeg')
})

test('routes resolution, GIF and playback speed', async () => {
  assert.deepEqual((await plan('Resize this video to 480p')).steps[0].params, { height: '480' })
  assert.deepEqual((await plan('Convert this video to GIF for 2 seconds')).steps[0].params, { seconds: '2', width: '480' })
  assert.deepEqual((await plan('Speed up this audio to 2x')).steps[0].params, { speed: '2', format: 'mp3' })
})

test('routes calculators and XML conversion', async () => {
  assert.deepEqual((await plan('Convert -40 Celsius to Fahrenheit')).steps[0].params, { amount: '-40', conversion: 'Celsius to Fahrenheit' })
  assert.deepEqual((await plan('Convert FF from hexadecimal to decimal')).steps[0].params, { amount: 'FF', source: 'Hexadecimal', target: 'Decimal' })
  assert.deepEqual(ids((await plan('Calculate my CGPA')).steps), ['cgpa'])
  assert.deepEqual(ids((await plan('Convert XML to JSON')).steps), ['xml-json'])
  assert.deepEqual(ids((await plan('Convert CSV to Excel')).steps), ['csv-xlsx'])
})

test('routes Wi-Fi QR and text comparison to their own tools', async () => {
  const wifi = (await plan('Make an open Wi-Fi QR for "Prism Lab"')).steps[0]
  assert.equal(wifi.tool.id, 'wifi-qr')
  assert.equal(wifi.params.ssid, 'Prism Lab')
  assert.equal(wifi.params.security, 'Open network')
  assert.deepEqual(ids((await plan('Compare these two texts')).steps), ['text-diff'])
})

test('routes signing, blur, icon, percentage and Markdown commands', async () => {
  const sign = (await plan('Sign this PDF on page 2')).steps[0]
  assert.equal(sign.tool.id, 'sign-pdf')
  assert.equal(sign.params.page, '2')
  const blur = (await plan('Blur these photos by 20px')).steps[0]
  assert.equal(blur.tool.id, 'blur-image')
  assert.equal(blur.params.radius, '20')
  const icon = (await plan('Convert this image to ICO')).steps[0]
  assert.equal(icon.tool.id, 'convert-image')
  assert.equal(icon.params.format, 'ico')
  const half = (await plan('Resize images to 50%')).steps[0]
  assert.equal(half.tool.id, 'resize-image')
  assert.deepEqual([half.params.unit, half.params.percent], ['Percentage', '50'])
  assert.equal((await plan('Convert Markdown to HTML')).steps[0].tool.id, 'markdown-html')
})

test('resize plus WebP becomes one resize-image step', async () => {
  const { steps } = await plan('Resize these images to 640px wide and convert to WebP')
  assert.deepEqual(ids(steps), ['resize-image'])
  assert.deepEqual(steps[0].params, { unit: 'Width', width: '640', percent: '50', format: 'webp', quality: '80' })
})

test('resize keeps a width and fills the remaining defaults', async () => {
  const { steps } = await plan('resize images to 800')
  assert.deepEqual(ids(steps), ['resize-image'])
  assert.deepEqual(steps[0].params, { unit: 'Width', width: '800', percent: '50', format: 'png', quality: '80' })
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

test('merge videos routes video clips and chains cleanly', async () => {
  assert.deepEqual(ids((await plan('merge these videos')).steps), ['merge-video'])
  assert.deepEqual(ids((await plan('combine two mp4 clips')).steps), ['merge-video'])
  assert.deepEqual(ids((await plan('join video clips then compress video')).steps), ['merge-video', 'compress-video'])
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
  assert.deepEqual(steps[0].params, { unit: 'Width', width: '800', percent: '50', format: 'png', quality: '80' })
  assert.notEqual(steps[0].params.format, 'tiff')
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
