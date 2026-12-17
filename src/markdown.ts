import { Marked } from 'marked'

export const MARKDOWN_LIMIT = 200_000

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`)

/** Only ordinary links stay clickable. Control characters and spaces can hide a scheme from a simple check. */
const safeLink = (href: string) => {
  const scheme = href.replace(/[\u0000-\u0020]/g, '').match(/^([a-z][a-z\d+.-]*):/i)?.[1].toLowerCase()
  return !scheme || ['http', 'https', 'mailto'].includes(scheme)
}

// HTML inside the Markdown is shown as text, so a pasted document cannot run scripts or load remote files.
const parser = new Marked({
  gfm: true,
  renderer: {
    html: ({ text }) => escapeHtml(text),
    link({ href, title, tokens }) {
      const label = this.parser.parseInline(tokens)
      return safeLink(href) ? `<a href="${escapeHtml(href)}"${title ? ` title="${escapeHtml(title)}"` : ''}>${label}</a>` : label
    },
    // Prism works offline and the page is one file, so linked pictures appear as a note.
    image: ({ href, text }) => /^data:image\/(?:png|jpeg|gif|webp);base64,[a-z\d+/=]+$/i.test(href)
      ? `<img src="${href}" alt="${escapeHtml(text)}">`
      : `<em>[Image: ${escapeHtml(text || href)}]</em>`,
  },
})

const styles = `body{max-width:46rem;margin:2.5rem auto;padding:0 1.25rem;font:16px/1.65 "Segoe UI",system-ui,sans-serif;color:#1c2333;background:#fff;overflow-wrap:anywhere}
h1,h2,h3,h4{line-height:1.25;margin:1.6em 0 .5em}h1{margin-top:0}a{color:#1d4ed8}
pre{padding:1rem;overflow:auto;border-radius:8px;background:#f1f4f9}code{font-family:Consolas,monospace;font-size:.92em;background:#f1f4f9;padding:.1em .3em;border-radius:4px}pre code{padding:0}
blockquote{margin:1em 0;padding:.1em 1em;border-left:4px solid #b9c4da;color:#4a5570}
table{border-collapse:collapse}th,td{border:1px solid #c8d0e0;padding:.4em .7em}img{max-width:100%}`

/** Turns Markdown into one complete HTML page that needs no other files. */
export function markdownPage(markdown: string): string {
  if (markdown.length > MARKDOWN_LIMIT) throw new Error('Markdown is limited to 200,000 characters.')
  const title = markdown.match(/^#\s+(.+?)\s*#*\s*$/m)?.[1].replace(/[*_`]/g, '') ?? 'Document'
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${styles}</style>
</head>
<body>
${parser.parse(markdown, { async: false })}</body>
</html>
`
}
