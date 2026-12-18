import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { desktop, errorMessage, saveFile, type SavedInfo } from './platform';
import { SavedNotice } from './SaveSettings';
import { getTasks, isDue, newId, subscribeTasks, updateTasks as setTasks, type PlannerTask } from './plannerStore';
import { checkReminders, getNotificationError, remind, subscribeReminders } from './reminders';

type Tab = 'editor' | 'planner';

const TITLE_KEY = 'prism.workspace.editorTitle.v1';
const STYLE_KEY = 'prism.workspace.editorStyle.v1';
const DRAFT_KEY = 'prism.workspace.editorDraft.v1';

const ALLOWED_TAGS = new Set([
  'P',
  'BR',
  'DIV',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'H1',
  'H2',
  'H3',
  'UL',
  'OL',
  'LI',
  'SPAN',
]);

// Fonts that exist in Windows, Word and every PDF reader, so exports match the editor.
const FONTS = { Arial: 'helvetica', 'Times New Roman': 'times', 'Courier New': 'courier' } as const;
const SIZES = [10, 11, 12, 14, 16];
type DocStyle = { font: keyof typeof FONTS; size: number };

function loadStyle(): DocStyle {
  let saved: Partial<DocStyle> | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(STYLE_KEY) ?? 'null');
  } catch {
    // use the defaults
  }
  return {
    font: saved?.font && Object.hasOwn(FONTS, saved.font) ? saved.font : 'Arial',
    size: saved?.size && SIZES.includes(saved.size) ? saved.size : 11,
  };
}

function loadString(key: string): string {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function sanitizeHtml(input: string): string {
  if (!input) return '';
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${input}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';

  const cleanNode = (node: Node): Node | null => {
    if (node.nodeType === Node.TEXT_NODE) {
      return doc.createTextNode(node.textContent ?? '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return null;
    }
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();

    // Drop media/remote-asset carriers and executable containers entirely.
    if (['IMG', 'SVG', 'VIDEO', 'AUDIO', 'SOURCE', 'IFRAME', 'OBJECT', 'EMBED', 'SCRIPT', 'STYLE', 'LINK'].includes(tag)) {
      return null;
    }

    const children: Node[] = [];
    el.childNodes.forEach((child) => {
      const cleaned = cleanNode(child);
      if (cleaned) children.push(cleaned);
    });

    if (!ALLOWED_TAGS.has(tag)) {
      const frag = doc.createDocumentFragment();
      children.forEach((c) => frag.appendChild(c));
      return frag;
    }

    const out = doc.createElement(tag.toLowerCase());
    // No attributes copied: prevents src/href/style/on* and remote asset loads.
    children.forEach((c) => out.appendChild(c));

    // Normalize empty blocks to keep editor usable.
    if (['DIV', 'P', 'H1', 'H2', 'H3', 'LI'].includes(tag) && out.textContent?.trim() === '' && !out.querySelector('br')) {
      out.appendChild(doc.createElement('br'));
    }
    return out;
  };

  const wrapper = doc.createElement('div');
  Array.from(root.childNodes).forEach((child) => {
    const cleaned = cleanNode(child);
    if (cleaned) wrapper.appendChild(cleaned);
  });

  // Avoid storing meaningless wrappers.
  const html = wrapper.innerHTML
    .replace(/<div><br><\/div>/g, '<p><br></p>')
    .replace(/<div>/g, '<p>')
    .replace(/<\/div>/g, '</p>')
    .trim();
  return html;
}

// Editor state is sanitized on load and on every DOM change.
function htmlToPlainText(html: string): string {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';
  // Preserve basic line breaks for exports.
  root.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  root.querySelectorAll('li').forEach((li) => {
    const prefix = li.parentElement?.tagName === 'OL' ? '1. ' : '- ';
    li.prepend(doc.createTextNode(prefix));
    li.append(doc.createTextNode('\n'));
  });
  root.querySelectorAll('p,h1,h2,h3').forEach((block) => {
    if (!block.textContent?.endsWith('\n')) block.append(doc.createTextNode('\n'));
  });
  return (root.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
}

function formatDue(dueAt: string): string {
  if (!dueAt) return 'No date';
  const d = new Date(dueAt);
  if (Number.isNaN(d.getTime())) return 'Invalid date';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function downloadBlob(name: string, blob: Blob): Promise<SavedInfo | null> {
  return saveFile(name, blob);
}

export function Workspace({ tab }: { tab: Tab }): JSX.Element {
  return (
    <div className="stack doc-view">
      {tab === 'editor' ? <EditorView /> : <PlannerView />}
    </div>
  );
}

function EditorView(): JSX.Element {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const [html, setHtml] = useState<string>(() => sanitizeHtml(loadString(DRAFT_KEY)));
  const [title, setTitle] = useState(() => loadString(TITLE_KEY) || 'Prism note');
  const [docStyle, setDocStyle] = useState(loadStyle);
  const [status, setStatus] = useState<string>('');
  const [savedInfo, setSavedInfo] = useState<SavedInfo | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);

  // Initialize editor content once.
  useEffect(() => {
    if (editorRef.current) {
      editorRef.current.innerHTML = html || '<p><br></p>';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Autosave draft locally.
  useEffect(() => {
    try {
      localStorage.setItem(TITLE_KEY, title);
      localStorage.setItem(DRAFT_KEY, html);
      localStorage.setItem(STYLE_KEY, JSON.stringify(docStyle));
      setLastSavedAt(Date.now());
    } catch {
      setLastSavedAt(null);
    }
  }, [html, title, docStyle]);

  const plainText = useMemo(() => htmlToPlainText(html), [html]);

  const syncFromDom = () => {
    const el = editorRef.current;
    if (!el) return;
    const cleaned = sanitizeHtml(el.innerHTML);
    // Only update state; avoid forcing innerHTML to preserve caret on normal input.
    setHtml(cleaned);
  };

  const exec = (command: string, value?: string) => {
    // document.execCommand is deprecated but remains the simplest dependency-free
    // rich-text hook for a controlled local editor; content is sanitized on sync/save.
    document.execCommand(command, false, value);
    editorRef.current?.focus();
    syncFromDom();
  };

  const onPaste: React.ClipboardEventHandler<HTMLDivElement> = (e) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    document.execCommand('insertText', false, text);
    syncFromDom();
  };

  const applyHeading = (level: 'P' | 'H1' | 'H2' | 'H3') => {
    exec('formatBlock', level);
  };

  const onExportDocx = async () => {
    setStatus('');
    setSavedInfo(null);
    try {
      const { exportDocx } = await import('./exportDocx');
      const blob = await exportDocx(html, title, docStyle);
      const name = `${(title.trim() || 'note').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60)}.docx`;
      const saved = await downloadBlob(name, blob);
      setSavedInfo(saved);
      setStatus(saved ? 'DOCX exported.' : 'Export cancelled.');
    } catch (err) {
      setStatus(errorMessage(err, 'Export failed.'));
    }
  };

  const onExportPdf = async () => {
    setStatus('');
    setSavedInfo(null);
    try {
      const root = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html').body.firstElementChild;
      const blocks = root ? extractStyledBlocks(root) : [];
      if (![title.trim(), ...blocks.map((b) => b.text)].every(isPdfSafe)) {
        setStatus('PDF export supports English (Latin) text only. Use DOCX export for other scripts.');
        return;
      }
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      const margin = 48;
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const maxWidth = pageWidth - margin * 2;
      let y = margin;

      const scale = docStyle.size / 11; // sizes below are for 11 pt body text
      for (const block of [
        { type: 'title', runs: [{ text: title.trim() || 'Untitled' }] },
        ...blocks,
      ]) {
        const metrics = PDF_BLOCK_STYLE[block.type as keyof typeof PDF_BLOCK_STYLE];
        const size = metrics.size * scale;
        const lineHeight = (metrics.size + 5) * scale;
        doc.setFontSize(size);
        const selectFont = (run: StyledRun) => {
          const bold = metrics.bold || run.bold;
          doc.setFont(FONTS[docStyle.font], bold ? (run.italic ? 'bolditalic' : 'bold') : (run.italic ? 'italic' : 'normal'));
        };
        const measure = (run: StyledRun) => { selectFont(run); return doc.getTextWidth(run.text); };
        for (const line of wrapPdfRuns(block.runs, maxWidth, measure)) {
          if (y + lineHeight > pageHeight - margin) {
            doc.addPage();
            y = margin;
          }
          let x = margin;
          for (const run of line) {
            const width = measure(run);
            doc.text(run.text, x, y);
            if (run.underline) {
              doc.setLineWidth(Math.max(0.4, size / 20));
              doc.line(x, y + size / 8, x + width, y + size / 8);
            }
            x += width;
          }
          y += lineHeight;
        }
        y += metrics.gap * scale;
      }

      const blob = doc.output('blob');
      const name = `${(title.trim() || 'note').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60)}.pdf`;
      const saved = await downloadBlob(name, blob);
      setSavedInfo(saved);
      setStatus(saved ? 'PDF exported.' : 'Export cancelled.');
    } catch (err) {
      setStatus(errorMessage(err, 'Export failed.'));
    }
  };

  const onClear = () => {
    const empty = '<p><br></p>';
    setHtml(empty);
    if (editorRef.current) editorRef.current.innerHTML = empty;
    setStatus('Draft cleared.');
  };

  return (
    <section className="panel" aria-label="Editor">
      <div className="stack view-body">
        <div className="view-head">
          <div>
            <h2>Editor</h2>
            <p className="muted">
              Local draft. Export to DOCX or PDF.
            </p>
          </div>
          <div className="muted view-meta">
            {lastSavedAt ? `Saved ${new Date(lastSavedAt).toLocaleTimeString()}` : 'Draft not saved. Check local storage.'}
          </div>
        </div>

        <label className="field">
          <span className="muted">Title</span>
          <input
            className="field"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Note title"
            aria-label="Note title"
          />
        </label>

        <div className="fields">
          <label className="field">
            <span>Document font</span>
            <select value={docStyle.font} onChange={(e) => setDocStyle({ ...docStyle, font: e.target.value as DocStyle['font'] })}>
              {Object.keys(FONTS).map((name) => <option key={name}>{name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Text size</span>
            <select value={docStyle.size} onChange={(e) => setDocStyle({ ...docStyle, size: Number(e.target.value) })}>
              {SIZES.map((size) => <option key={size} value={size}>{size} pt</option>)}
            </select>
          </label>
        </div>

        <div className="format-bar">
          <button type="button" className="secondary" onClick={() => exec('bold')} aria-label="Bold"><strong>B</strong></button>
          <button type="button" className="secondary" onClick={() => exec('italic')} aria-label="Italic"><em>I</em></button>
          <button type="button" className="secondary" onClick={() => exec('underline')} aria-label="Underline"><span className="underlined">U</span></button>
          <button type="button" className="secondary" onClick={() => exec('insertUnorderedList')}>Bullet list</button>
          <button type="button" className="secondary" onClick={() => exec('insertOrderedList')}>Numbered list</button>
          <button type="button" className="secondary" onClick={() => applyHeading('P')}>Paragraph</button>
          <button type="button" className="secondary" onClick={() => applyHeading('H1')}>H1</button>
          <button type="button" className="secondary" onClick={() => applyHeading('H2')}>H2</button>
          <button type="button" className="secondary" onClick={() => applyHeading('H3')}>H3</button>
          <button type="button" className="secondary" onClick={() => exec('removeFormat')}>Clear format</button>
        </div>

        <div
          ref={editorRef}
          className="field editor-surface"
          style={{ fontFamily: `"${docStyle.font}"`, fontSize: `${docStyle.size}pt` }}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="Document editor"
          onInput={syncFromDom}
          onBlur={syncFromDom}
          onPaste={onPaste}
        />

        <div className="button-row">
          <button type="button" className="action" onClick={onExportDocx}>Export DOCX</button>
          <button type="button" className="action" onClick={onExportPdf}>Export PDF</button>
          <button type="button" className="secondary" onClick={onClear}>Clear draft</button>
          <span className="muted view-count">
            {plainText.length} chars
          </span>
        </div>

        {status ? <p className="muted" role="status">{status}</p> : null}
        <SavedNotice info={savedInfo} />
      </div>
    </section>
  );
}

type PlainBlock = { type: 'p' | 'h1' | 'h2' | 'h3' | 'li'; text: string };

/** The parts of a DOM node the block extraction reads, so it can run without a DOM in tests. */
export type BlockNode = {
  nodeType: number;
  nodeName: string;
  textContent: string | null;
  childNodes: ArrayLike<BlockNode>;
};

const BLOCK_TYPES: Record<string, PlainBlock['type']> = { P: 'p', H1: 'h1', H2: 'h2', H3: 'h3', LI: 'li' };
const CONTAINER_TAGS = new Set(['UL', 'OL', 'DIV']);

type StyledRun = { text: string; bold?: boolean; italic?: boolean; underline?: boolean };
const PDF_BLOCK_STYLE = {
  title: { size: 18, bold: true, gap: 10 },
  h1: { size: 16, bold: true, gap: 6 },
  h2: { size: 14, bold: true, gap: 5 },
  h3: { size: 12, bold: true, gap: 4 },
  p: { size: 11, bold: false, gap: 6 },
  li: { size: 11, bold: false, gap: 2 },
};

function inlineRuns(node: BlockNode, style: Omit<StyledRun, 'text'> = {}): StyledRun[] {
  if (node.nodeType === 3) return [{ ...style, text: node.textContent ?? '' }];
  if (node.nodeType !== 1) return [];
  const tag = node.nodeName.toUpperCase();
  if (tag === 'BR') return [{ ...style, text: '\n' }];
  const next = {
    bold: style.bold || tag === 'B' || tag === 'STRONG',
    italic: style.italic || tag === 'I' || tag === 'EM',
    underline: style.underline || tag === 'U',
  };
  return Array.from(node.childNodes).flatMap(child => inlineRuns(child, next));
}

export function wrapPdfRuns(runs: StyledRun[], width: number, measure: (run: StyledRun) => number): StyledRun[][] {
  const lines: StyledRun[][] = [];
  let line: StyledRun[] = [], word: StyledRun[] = [];
  let used = 0, space: StyledRun | undefined;
  const breakLine = () => { lines.push(line); line = []; used = 0; };
  const add = (run: StyledRun) => {
    const last = line.at(-1);
    if (last && last.bold === run.bold && last.italic === run.italic && last.underline === run.underline) last.text += run.text;
    else line.push({ ...run });
    used += measure(run);
  };
  const flushWord = () => {
    if (!word.length) return;
    const total = word.reduce((sum, run) => sum + measure(run), 0);
    if (used && used + (space ? measure(space) : 0) + total > width) breakLine();
    if (used && space) add(space);
    for (const run of word) {
      if (measure(run) <= width - used) add(run);
      else for (const char of run.text) {
        const piece = { ...run, text: char };
        if (used && used + measure(piece) > width) breakLine();
        add(piece);
      }
    }
    word = [];
    space = undefined;
  };
  for (const run of runs) {
    const pieces = run.text.replace(/[\u200b\ufeff]/g, '').match(/\n|[^\S\n]+|[^\s]+/g) ?? [];
    for (const text of pieces) {
      if (text === '\n') {
        flushWord();
        breakLine();
        space = undefined;
      } else if (/^\s+$/.test(text)) {
        flushWord();
        space ??= { ...run, text: ' ' };
      } else {
        word.push({ ...run, text });
      }
    }
  }
  flushWord();
  if (line.length) breakLine();
  return lines;
}

function holdsBlocks(node: BlockNode): boolean {
  return Array.from(node.childNodes).some((child) => {
    const tag = child.nodeName.toUpperCase();
    return tag in BLOCK_TYPES || CONTAINER_TAGS.has(tag) || holdsBlocks(child);
  });
}

function extractStyledBlocks(root: BlockNode): (PlainBlock & { runs: StyledRun[] })[] {
  const blocks: (PlainBlock & { runs: StyledRun[] })[] = [];
  let loose: StyledRun[] = []; // consecutive text and inline nodes that have no block of their own
  const push = (type: PlainBlock['type'], runs: StyledRun[]) => {
    const t = runs.map(run => run.text).join('')
      .replace(/[​﻿]/g, '')
      .replace(/[^\S\n]+/g, ' ')
      .replace(/ ?\n ?/g, '\n')
      .trim();
    if (!t) return;
    const hasText = (run: StyledRun) => /[^\s\u200b\ufeff]/.test(run.text);
    const first = runs.findIndex(hasText);
    let last = runs.length - 1;
    while (last > first && !hasText(runs[last])) last--;
    const visible = runs.slice(first, last + 1);
    visible[0] = { ...visible[0], text: visible[0].text.trimStart() };
    visible[visible.length - 1] = { ...visible.at(-1)!, text: visible.at(-1)!.text.trimEnd() };
    blocks.push({ type, text: t, runs: type === 'li' ? [{ text: '\u2022 ' }, ...visible] : visible });
  };
  const flush = () => {
    push('p', loose);
    loose = [];
  };
  const walk = (el: BlockNode) => {
    Array.from(el.childNodes).forEach((child) => {
      const tag = child.nodeName.toUpperCase();
      if (child.nodeType === 1 && tag in BLOCK_TYPES) {
        flush();
        push(BLOCK_TYPES[tag], inlineRuns(child));
      } else if (child.nodeType === 1 && (CONTAINER_TAGS.has(tag) || holdsBlocks(child))) {
        flush();
        walk(child);
        flush();
      } else {
        loose.push(...inlineRuns(child));
      }
    });
  };
  walk(root);
  flush();
  return blocks;
}

// jsPDF's built-in fonts can only draw Windows-1252 characters.
const OUTSIDE_WINDOWS_1252 = /[^\t\n\r\x20-\x7E\xA0-\xFF€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/;

export function isPdfSafe(text: string): boolean {
  return !OUTSIDE_WINDOWS_1252.test(text);
}

export function extractBlocks(root: BlockNode): PlainBlock[] {
  return extractStyledBlocks(root).map(({ type, text }) => ({ type, text }));
}

function PlannerView(): JSX.Element {
  const tasks = useSyncExternalStore(subscribeTasks, getTasks);
  const notificationError = useSyncExternalStore(subscribeReminders, getNotificationError);
  const [title, setTitle] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Keeps the due labels current. Reminders themselves run in reminders.ts on every screen.
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const sorted = useMemo(() => {
    return [...tasks].sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      const at = a.dueAt ? new Date(a.dueAt).getTime() : Number.POSITIVE_INFINITY;
      const bt = b.dueAt ? new Date(b.dueAt).getTime() : Number.POSITIVE_INFINITY;
      if (at !== bt) return at - bt;
      return a.title.localeCompare(b.title);
    });
  }, [tasks]);

  const addTask = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    const task: PlannerTask = {
      id: newId(),
      title: trimmed,
      dueAt: dueAt.trim(),
      done: false,
    };
    setTasks((prev) => [...prev, task]);
    setTitle('');
    setDueAt('');
    checkReminders();
  };

  const toggleDone = (id: string) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, done: !t.done, remindedAt: !t.done ? t.remindedAt : undefined } : t)));
  };

  const removeTask = (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
  };

  const clearCompleted = () => {
    setTasks((prev) => prev.filter((t) => !t.done));
  };

  const overdueCount = tasks.filter((t) => !t.done && isDue(t.dueAt, nowMs)).length;

  return (
    <section className="panel" aria-label="Planner">
      <div className="stack view-body">
        <div className="view-head">
          <div>
            <h2>Planner</h2>
            <p className="muted">
              Tasks are stored on this PC. Prism reminds you when a task is due, as long as it is open or minimized.
            </p>
          </div>
          <div className="muted view-meta">
            {tasks.length} task{tasks.length === 1 ? '' : 's'}{overdueCount ? ` · ${overdueCount} due` : ''}
          </div>
        </div>

        <form onSubmit={addTask} className="stack planner-form">
          <label className="field">
            <span className="muted">Task</span>
            <input
              className="field"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What needs to be done?"
              aria-label="Task title"
              required
            />
          </label>
          <label className="field">
            <span className="muted">Due date &amp; time (optional)</span>
            <input
              className="field"
              type="datetime-local"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              aria-label="Due date and time"
            />
          </label>
          <div className="button-row">
            <button type="submit" className="action">Add task</button>
            <button type="button" className="secondary" onClick={clearCompleted} disabled={!tasks.some((t) => t.done)}>
              Clear completed
            </button>
            {desktop ? <button type="button" className="secondary" onClick={() => void remind('Test reminder', 'Reminders from Prism look like this.')}>Test reminder</button> : null}
          </div>
        </form>

        {notificationError ? <p className="muted" role="status">{notificationError}</p> : null}

        <div className="stack task-list">
          {sorted.length === 0 ? (
            <p className="muted">No tasks yet. Add one above.</p>
          ) : (
            sorted.map((task) => {
              const due = isDue(task.dueAt, nowMs);
              const dueLabel = formatDue(task.dueAt);
              return (
                <div
                  key={task.id}
                  className={`field task-row ${task.done ? 'done' : ''}`}
                >
                  <label>
                    <input
                      type="checkbox"
                      checked={task.done}
                      onChange={() => toggleDone(task.id)}
                      aria-label={`Mark ${task.title} ${task.done ? 'not done' : 'done'}`}
                    />
                    <div className="task-body">
                      <div className="task-title">
                        {task.title}
                      </div>
                      <div className="muted task-due">
                        <span className={!task.done && due ? 'overdue' : undefined}>
                          {!task.done && due ? 'Due now / overdue: ' : 'Due: '}
                          {dueLabel}
                        </span>
                        {task.remindedAt && !task.done ? <span> · reminder shown</span> : null}
                      </div>
                    </div>
                  </label>
                  <button type="button" className="secondary" onClick={() => removeTask(task.id)} aria-label={`Remove ${task.title}`}>
                    Remove
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
