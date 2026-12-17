import { useDeferredValue, useMemo, useRef, useState } from 'react'
import { FileText } from 'lucide-react'
import { MARKDOWN_LIMIT, markdownPage } from './markdown'
import { errorMessage } from './platform'

/** Live preview beside the Markdown field, with a button to open an existing file. */
export function MarkdownPreview({ text, onOpen }: { text: string; onOpen: (text: string) => void }) {
  const chooser = useRef<HTMLInputElement>(null)
  const [openError, setOpenError] = useState('')
  const settled = useDeferredValue(text)
  const { page, error } = useMemo(() => {
    try { return { page: markdownPage(settled), error: '' } } catch (error) { return { page: '', error: errorMessage(error) } }
  }, [settled])
  return <div className="stack markdown-preview">
    <input ref={chooser} type="file" className="sr-only" tabIndex={-1} accept=".md,.markdown,.txt,text/markdown,text/plain" aria-label="Markdown file" onChange={async event => {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (!file) return
      setOpenError('')
      try {
        if (file.size > MARKDOWN_LIMIT * 4) throw new Error('Markdown is limited to 200,000 characters.')
        const bytes = await file.arrayBuffer()
        let content: string
        try { content = new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { throw new Error(`${file.name} is not a text file. Choose a Markdown or text file.`) }
        if (content.includes('\0')) throw new Error(`${file.name} is not a text file. Choose a Markdown or text file.`)
        onOpen(content)
      } catch (error) { setOpenError(errorMessage(error)) }
    }} />
    <button type="button" className="secondary" onClick={() => chooser.current?.click()}><FileText size={15} /> Open a Markdown file</button>
    {(openError || error) && <p role="alert" className="error">{openError || error}</p>}
    {page && <><strong>Preview</strong>
      {/* The empty sandbox blocks scripts, forms and navigation. */}
      <iframe title="Markdown preview" sandbox="" srcDoc={page} /></>}
  </div>
}
