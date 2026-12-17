// Pictures for the HTML lessons' "Try it yourself" preview. The lessons name ordinary files such as campus.jpg, which do
// not exist inside Prism, so the preview swaps in these small drawings. The code the student reads and edits is unchanged.
const svg = (width: number, height: number, body: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`)}`

const repeat = (count: number, draw: (index: number) => string) => Array.from({ length: count }, (_, index) => draw(index)).join('')

export const LESSON_IMAGES: Record<string, string> = {
  'campus.jpg': svg(300, 200, `<path fill="#cfe3f5" d="M0 0h300v200H0z"/><path fill="#8fb58a" d="M0 160h300v40H0z"/><path fill="#d9c4a3" d="M40 80h220v85H40z"/><path fill="#a8835a" d="M105 80l45-38 45 38z"/><path fill="#8c6a45" d="M34 74h232v8H34z"/>${repeat(3, i => `<path fill="#5f7f9e" d="M${56 + i * 22} 98h13v18h-13zM${56 + i * 22} 130h13v18h-13zM${187 + i * 22} 98h13v18h-13zM${187 + i * 22} 130h13v18h-13z"/>`)}<path fill="#6b4d31" d="M137 122h26v43h-26z"/><circle cx="150" cy="66" r="7" fill="#f4ead8"/><path fill="#d8d2c4" d="M137 165h26l18 35h-62z"/>`),
  'logo.png': svg(160, 160, '<path fill="#27466b" d="M80 8l60 20v50c0 38-25 61-60 74-35-13-60-36-60-74V28z"/><path fill="#f3f6fa" d="M38 66c17-6 30-4 42 5 12-9 25-11 42-5v40c-17-6-30-4-42 5-12-9-25-11-42-5z"/><path stroke="#27466b" stroke-width="3" d="M80 71v40"/>'),
  'circuit.png': svg(250, 160, '<path fill="#fff" d="M0 0h250v160H0z"/><path fill="none" stroke="#263648" stroke-width="3" d="M112 130H35V35h70m40 0h70v95h-82"/><circle cx="125" cy="35" r="20" fill="#fde9a9" stroke="#263648" stroke-width="3"/><path stroke="#263648" stroke-width="3" d="M111 21l28 28m0-28l-28 28M112 112v36M133 120v20"/><text x="125" y="76" font-family="sans-serif" font-size="13" text-anchor="middle" fill="#263648">Bulb</text><text x="125" y="104" font-family="sans-serif" font-size="13" text-anchor="middle" fill="#263648">Battery</text>'),
  'library.jpg': svg(300, 190, `<path fill="#efe4d2" d="M0 0h300v190H0z"/><path fill="#8a6543" d="M15 14h270v92H15z"/><path fill="#5f432b" d="M22 21h256v36H22zM22 64h256v36H22z"/>${repeat(20, i => `<path fill="${['#4f7396', '#b5624f', '#6d8f69', '#cda24f'][i % 4]}" d="M${26 + i * 12.5} ${27 + (i % 3) * 3}h9v${30 - (i % 3) * 3}h-9zM${26 + i * 12.5} ${70 + (i % 2) * 4}h9v${30 - (i % 2) * 4}h-9z"/>`)}${repeat(3, i => `<circle cx="${75 + i * 75}" cy="122" r="11" fill="#7a5238"/><path fill="${['#40658a', '#8d4f63', '#4f7d68'][i]}" d="M${55 + i * 75} 158c0-32 40-32 40 0z"/><path fill="#fff" d="M${62 + i * 75} 146l13 4 13-4v10H${62 + i * 75}z"/>`)}<path fill="#a77b50" d="M20 156h260v12H20z"/>`),
  'divider.png': svg(300, 12, '<path stroke="#9aa7b8" stroke-width="2" d="M0 6h300"/><path fill="#5f7590" d="M150 1l6 5-6 5-6-5z"/>'),
}

/** Prepares a student's HTML for the sandboxed preview: lesson pictures appear, and links to other pages do nothing. */
export function previewHtml(source: string) {
  const page = new DOMParser().parseFromString(source, 'text/html')
  for (const image of page.querySelectorAll('img[src]')) {
    const name = image.getAttribute('src')!.split('/').pop()!.toLowerCase()
    if (Object.hasOwn(LESSON_IMAGES, name)) image.setAttribute('src', LESSON_IMAGES[name])
  }
  // The sandbox blocks new windows, so this keeps a click from replacing the preview with a page that does not exist.
  for (const link of page.querySelectorAll('a[href]:not([href^="#"])')) link.setAttribute('target', '_blank')
  return (page.doctype ? '<!DOCTYPE html>\n' : '') + page.documentElement.outerHTML
}

export const DEFAULT_CSS_SAMPLE = `<h1 id="main-title">Sample Heading</h1>
<h2 class="subtitle">Subheading <span class="badge">New</span></h2>
<p class="lead">First paragraph with <a href="#demo">a sample link</a>, <code>inline code</code>, and a <span class="price">$19</span> tag.</p>
<p class="note notice">A notice paragraph for selector and spacing examples.</p>
<div class="card"><p>Inside a card element.</p><span class="tag">Tag</span></div>
<ul class="menu"><li>Home</li><li>Courses</li><li>About</li></ul>
<div><button type="button" class="btn">Click me</button> <input type="text" placeholder="Type here"></div>`

function resolveCssImages(css: string) {
  return css.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (match, _quote, raw) => {
    const name = raw.split('/').pop()!.toLowerCase()
    return Object.hasOwn(LESSON_IMAGES, name) ? `url("${LESSON_IMAGES[name]}")` : match
  })
}

function resolveHtmlImages(html: string) {
  return html.replace(/(<img\b[^>]*\bsrc=)(['"])([^'"]+)\2/gi, (match, prefix, quote, raw) => {
    const name = raw.split('/').pop()!.toLowerCase()
    return Object.hasOwn(LESSON_IMAGES, name) ? `${prefix}${quote}${LESSON_IMAGES[name]}${quote}` : match
  })
}

/** Wraps a student's CSS in a sample HTML page so selectors and styles render visually in the sandboxed iframe. */
export function previewCss(source: string, sampleHtml?: string) {
  if (/^\s*</.test(source)) {
    return typeof DOMParser !== 'undefined' ? previewHtml(source) : resolveHtmlImages(source)
  }
  const safeCss = resolveCssImages(source).replace(/<\/style/gi, '<\\/style')
  const body = resolveHtmlImages(sampleHtml ?? DEFAULT_CSS_SAMPLE)
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>body{margin:16px;font-family:system-ui,-apple-system,sans-serif;color:#1e293b;line-height:1.5}</style>
<style>${safeCss}</style>
</head>
<body>${body}</body>
</html>`
}

const BASE_STYLE = '<style>body{margin:16px;font-family:system-ui,-apple-system,sans-serif;color:#1e293b;line-height:1.5}</style>'
const isFullDocument = (html: string) => /<!doctype|<html[\s>]/i.test(html)

/**
 * Builds the sandboxed preview for the two-pane Try-it editor. The learner's HTML and CSS stay separate: the CSS only ever
 * goes inside a <style> element, so typing CSS alone can never show its source text in the page.
 */
export function previewPage(html: string, css: string) {
  const styles = css.trim() ? `<style>${resolveCssImages(css).replace(/<\/style/gi, '<\\/style')}</style>` : ''
  if (isFullDocument(html)) {
    const page = typeof DOMParser !== 'undefined' ? previewHtml(html) : resolveHtmlImages(html)
    if (!styles) return page
    return /<\/head\s*>/i.test(page) ? page.replace(/<\/head\s*>/i, () => `${styles}</head>`) : `${styles}${page}`
  }
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
${BASE_STYLE}
${styles}
</head>
<body>${resolveHtmlImages(html)}</body>
</html>`
}
