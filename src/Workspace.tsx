import { useEffect, useMemo, useRef, useState } from 'react';
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { jsPDF } from 'jspdf';
import { saveFile } from './platform';

type Tab = 'editor' | 'planner';

type PlannerTask = {
  id: string;
  title: string;
  dueAt: string; // local datetime-local value (YYYY-MM-DDTHH:mm) or ''
  done: boolean;
  remindedAt?: string; // ISO timestamp when reminder was surfaced
};

const DRAFT_KEY = 'prism.workspace.editorDraft.v1';
const TASKS_KEY = 'prism.workspace.plannerTasks.v1';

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

function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function loadString(key: string): string {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function saveString(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage failures (private mode/quota); app remains usable.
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

function htmlToPlainText(html: string): string {
  const doc = new DOMParser().parseFromString(`<div>${sanitizeHtml(html)}</div>`, 'text/html');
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

type InlineStyle = { bold?: boolean; italics?: boolean; underline?: boolean };

function collectRuns(node: Node, style: InlineStyle): TextRun[] {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? '';
    if (!text) return [];
    return [new TextRun({ text, bold: style.bold, italics: style.italics, underline: style.underline ? {} : undefined })];
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return [];
  const el = node as HTMLElement;
  const tag = el.tagName.toUpperCase();
  const next: InlineStyle = {
    bold: style.bold || tag === 'B' || tag === 'STRONG',
    italics: style.italics || tag === 'I' || tag === 'EM',
    underline: style.underline || tag === 'U',
  };
  if (tag === 'BR') return [new TextRun({ text: '\n', ...next, underline: next.underline ? {} : undefined })];
  const runs: TextRun[] = [];
  el.childNodes.forEach((child) => runs.push(...collectRuns(child, next)));
  return runs;
}

function htmlToDocxParagraphs(html: string): Paragraph[] {
  const doc = new DOMParser().parseFromString(`<div>${sanitizeHtml(html)}</div>`, 'text/html');
  const root = doc.body.firstElementChild as HTMLElement | null;
  if (!root) return [new Paragraph({ children: [new TextRun('')] })];

  const blocks: HTMLElement[] = [];
  const blockTags = new Set(['P', 'H1', 'H2', 'H3', 'LI']);
  const walk = (el: HTMLElement) => {
    el.childNodes.forEach((child) => {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const ce = child as HTMLElement;
        if (blockTags.has(ce.tagName.toUpperCase())) {
          blocks.push(ce);
        } else if (['UL', 'OL', 'DIV'].includes(ce.tagName.toUpperCase())) {
          walk(ce);
        } else {
          // inline-only container at top level
          if (el === root) blocks.push(ce);
          else walk(ce);
        }
      } else if (child.nodeType === Node.TEXT_NODE && child.textContent?.trim()) {
        // stray text node
        const p = doc.createElement('p');
        p.textContent = child.textContent;
        blocks.push(p);
      }
    });
  };
  walk(root);
  if (blocks.length === 0) {
    const text = root.textContent?.trim() ?? '';
    return [new Paragraph({ children: [new TextRun(text)] })];
  }

  let orderedCounter = 0;
  let lastListParent: Element | null = null;
  return blocks.map((el) => {
    const tag = el.tagName.toUpperCase();
    const runs = collectRuns(el, {});
    const safeRuns = runs.length ? runs : [new TextRun('')];
    if (tag === 'H1') return new Paragraph({ heading: HeadingLevel.HEADING_1, children: safeRuns });
    if (tag === 'H2') return new Paragraph({ heading: HeadingLevel.HEADING_2, children: safeRuns });
    if (tag === 'H3') return new Paragraph({ heading: HeadingLevel.HEADING_3, children: safeRuns });
    if (tag === 'LI') {
      const parent = el.parentElement;
      if (parent !== lastListParent) {
        orderedCounter = 0;
        lastListParent = parent;
      }
      if (parent?.tagName.toUpperCase() === 'OL') {
        orderedCounter += 1;
        // Use explicit numbering text for predictable export without doc numbering config.
        const textRuns = safeRuns;
        return new Paragraph({ children: [new TextRun(`${orderedCounter}. `), ...textRuns] });
      }
      return new Paragraph({ bullet: { level: 0 }, children: safeRuns });
    }
    return new Paragraph({ children: safeRuns });
  });
}

function loadTasks(): PlannerTask[] {
  try {
    const raw = localStorage.getItem(TASKS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: PlannerTask[] = [];
    for (const item of parsed) {
      if (!isRecord(item)) continue;
      const title = typeof item.title === 'string' ? item.title : '';
      if (!title.trim()) continue;
      const dueAt = typeof item.dueAt === 'string' ? item.dueAt : '';
      const done = typeof item.done === 'boolean' ? item.done : false;
      const remindedAt = typeof item.remindedAt === 'string' ? item.remindedAt : undefined;
      const id = typeof item.id === 'string' && item.id ? item.id : uid();
      out.push({ id, title, dueAt, done, remindedAt });
    }
    return out;
  } catch {
    return [];
  }
}

function saveTasks(tasks: PlannerTask[]): void {
  try {
    localStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
  } catch {
    // ignore
  }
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

function isDue(dueAt: string, nowMs: number): boolean {
  if (!dueAt) return false;
  const t = new Date(dueAt).getTime();
  return !Number.isNaN(t) && t <= nowMs;
}

function downloadBlob(name: string, blob: Blob): Promise<void> {
  return saveFile(name, blob);
}

export function Workspace({ tab }: { tab: Tab }): JSX.Element {
  return (
    <div className="stack" style={{ display: 'grid', gap: 16 }}>
      {tab === 'editor' ? <EditorView /> : <PlannerView />}
    </div>
  );
}

function EditorView(): JSX.Element {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const [html, setHtml] = useState<string>(() => sanitizeHtml(loadString(DRAFT_KEY)));
  const [title, setTitle] = useState<string>('Prism note');
  const [status, setStatus] = useState<string>('');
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
    saveString(DRAFT_KEY, html);
    setLastSavedAt(Date.now());
  }, [html]);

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
    try {
      const paragraphs = htmlToDocxParagraphs(html);
      const doc = new Document({
        sections: [
          {
            properties: {},
            children: [
              new Paragraph({
                heading: HeadingLevel.TITLE,
                children: [new TextRun({ text: title.trim() || 'Untitled', bold: true })],
              }),
              ...paragraphs,
            ],
          },
        ],
      });
      const blob = await Packer.toBlob(doc);
      const name = `${(title.trim() || 'note').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60)}.docx`;
      await downloadBlob(name, blob);
      setStatus('DOCX exported.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed';
      setStatus(`DOCX export failed: ${msg}`);
    }
  };

  const onExportPdf = async () => {
    setStatus('');
    try {
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      const margin = 48;
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const maxWidth = pageWidth - margin * 2;
      let y = margin;

      const writeLines = (text: string, opts: { fontSize: number; bold?: boolean; lineHeight: number; gapAfter?: number }) => {
        doc.setFont('helvetica', opts.bold ? 'bold' : 'normal');
        doc.setFontSize(opts.fontSize);
        const lines = doc.splitTextToSize(text || ' ', maxWidth) as string[];
        for (const line of lines) {
          if (y + opts.lineHeight > pageHeight - margin) {
            doc.addPage();
            y = margin;
          }
          doc.text(line, margin, y);
          y += opts.lineHeight;
        }
        y += opts.gapAfter ?? 0;
      };

      writeLines(title.trim() || 'Untitled', { fontSize: 18, bold: true, lineHeight: 22, gapAfter: 10 });

      const blocks = htmlToPlainTextBlocks(html);
      if (blocks.length === 0) {
        writeLines(' ', { fontSize: 11, lineHeight: 16 });
      } else {
        for (const block of blocks) {
          if (block.type === 'h1') {
            writeLines(block.text, { fontSize: 16, bold: true, lineHeight: 20, gapAfter: 6 });
          } else if (block.type === 'h2') {
            writeLines(block.text, { fontSize: 14, bold: true, lineHeight: 18, gapAfter: 5 });
          } else if (block.type === 'h3') {
            writeLines(block.text, { fontSize: 12, bold: true, lineHeight: 16, gapAfter: 4 });
          } else if (block.type === 'li') {
            writeLines(`• ${block.text}`, { fontSize: 11, lineHeight: 15, gapAfter: 2 });
          } else {
            writeLines(block.text, { fontSize: 11, lineHeight: 15, gapAfter: 6 });
          }
        }
      }

      const blob = doc.output('blob');
      const name = `${(title.trim() || 'note').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60)}.pdf`;
      await downloadBlob(name, blob);
      setStatus('PDF exported.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed';
      setStatus(`PDF export failed: ${msg}`);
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
      <div className="stack" style={{ display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: 0 }}>Editor</h2>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Local draft. Formatting is preserved in exports.
            </p>
          </div>
          <div className="muted" style={{ fontSize: 12 }}>
            {lastSavedAt ? `Saved ${new Date(lastSavedAt).toLocaleTimeString()}` : 'Not saved yet'}
          </div>
        </div>

        <label className="field" style={{ display: 'grid', gap: 6 }}>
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

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="secondary" onClick={() => exec('bold')} aria-label="Bold"><strong>B</strong></button>
          <button type="button" className="secondary" onClick={() => exec('italic')} aria-label="Italic"><em>I</em></button>
          <button type="button" className="secondary" onClick={() => exec('underline')} aria-label="Underline"><span style={{ textDecoration: 'underline' }}>U</span></button>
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
          className="field"
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="Document editor"
          onInput={syncFromDom}
          onBlur={syncFromDom}
          onPaste={onPaste}
          style={{
            minHeight: 260,
            padding: 12,
            lineHeight: 1.6,
            overflow: 'auto',
            outline: 'none',
            whiteSpace: 'pre-wrap',
          }}
        />

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" className="action" onClick={onExportDocx}>Export DOCX</button>
          <button type="button" className="action" onClick={onExportPdf}>Export PDF</button>
          <button type="button" className="secondary" onClick={onClear}>Clear draft</button>
          <span className="muted" style={{ fontSize: 12 }}>
            {plainText.length} chars
          </span>
        </div>

        {status ? <p className="muted" role="status" style={{ margin: 0 }}>{status}</p> : null}
      </div>
    </section>
  );
}

type PlainBlock = { type: 'p' | 'h1' | 'h2' | 'h3' | 'li'; text: string };

function htmlToPlainTextBlocks(html: string): PlainBlock[] {
  const doc = new DOMParser().parseFromString(`<div>${sanitizeHtml(html)}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return [];
  const blocks: PlainBlock[] = [];
  const push = (type: PlainBlock['type'], text: string | null | undefined) => {
    const t = (text ?? '').replace(/\s+/g, ' ').trim();
    if (t) blocks.push({ type, text: t });
  };
  const walk = (el: Element) => {
    el.childNodes.forEach((child) => {
      if (child.nodeType !== Node.ELEMENT_NODE) return;
      const ce = child as Element;
      const tag = ce.tagName.toUpperCase();
      if (tag === 'H1') push('h1', ce.textContent);
      else if (tag === 'H2') push('h2', ce.textContent);
      else if (tag === 'H3') push('h3', ce.textContent);
      else if (tag === 'LI') push('li', ce.textContent);
      else if (tag === 'P') push('p', ce.textContent);
      else if (tag === 'UL' || tag === 'OL' || tag === 'DIV') walk(ce);
    });
  };
  walk(root);
  if (blocks.length === 0) {
    const t = (root.textContent ?? '').trim();
    if (t) blocks.push({ type: 'p', text: t });
  }
  return blocks;
}

function PlannerView(): JSX.Element {
  const [tasks, setTasks] = useState<PlannerTask[]>(() => loadTasks());
  const [title, setTitle] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [notices, setNotices] = useState<string[]>([]);

  useEffect(() => {
    saveTasks(tasks);
  }, [tasks]);

  // Tick for due-state rendering and in-app reminders.
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // In-app due reminders (no OS notification API used; this is reliable without permissions).
  useEffect(() => {
    const dueNow = tasks.filter((t) => !t.done && isDue(t.dueAt, nowMs) && !t.remindedAt);
    if (dueNow.length === 0) return;
    const stamp = new Date().toISOString();
    setTasks((prev) =>
      prev.map((t) => (dueNow.some((d) => d.id === t.id) ? { ...t, remindedAt: stamp } : t)),
    );
    setNotices((prev) => {
      const next = [...prev];
      for (const t of dueNow) {
        next.unshift(`Due: ${t.title}${t.dueAt ? ` (${formatDue(t.dueAt)})` : ''}`);
      }
      return next.slice(0, 6);
    });
  }, [nowMs, tasks]);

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
      id: uid(),
      title: trimmed,
      dueAt: dueAt.trim(),
      done: false,
    };
    setTasks((prev) => [...prev, task]);
    setTitle('');
    setDueAt('');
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
      <div className="stack" style={{ display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: 0 }}>Planner</h2>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Tasks are stored locally. Due reminders appear in-app while this workspace is open.
            </p>
          </div>
          <div className="muted" style={{ fontSize: 12 }}>
            {tasks.length} task{tasks.length === 1 ? '' : 's'}{overdueCount ? ` · ${overdueCount} due` : ''}
          </div>
        </div>

        <form onSubmit={addTask} className="stack" style={{ display: 'grid', gap: 10 }}>
          <label className="field" style={{ display: 'grid', gap: 6 }}>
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
          <label className="field" style={{ display: 'grid', gap: 6 }}>
            <span className="muted">Due date &amp; time (optional)</span>
            <input
              className="field"
              type="datetime-local"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              aria-label="Due date and time"
            />
          </label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="submit" className="action">Add task</button>
            <button type="button" className="secondary" onClick={clearCompleted} disabled={!tasks.some((t) => t.done)}>
              Clear completed
            </button>
          </div>
        </form>

        {notices.length > 0 ? (
          <div className="field" style={{ padding: 10, display: 'grid', gap: 6 }} aria-live="polite">
            <strong style={{ fontSize: 13 }}>Reminders</strong>
            <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4 }}>
              {notices.map((n, i) => (
                <li key={`${i}-${n}`} className="muted" style={{ fontSize: 13 }}>{n}</li>
              ))}
            </ul>
            <span className="muted" style={{ fontSize: 12 }}>
              In-app reminders only (no OS notifications).
            </span>
          </div>
        ) : null}

        <div className="stack" style={{ display: 'grid', gap: 8 }}>
          {sorted.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>No tasks yet. Add one above.</p>
          ) : (
            sorted.map((task) => {
              const due = isDue(task.dueAt, nowMs);
              const dueLabel = formatDue(task.dueAt);
              return (
                <div
                  key={task.id}
                  className="field"
                  style={{
                    padding: 10,
                    display: 'flex',
                    gap: 10,
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    opacity: task.done ? 0.72 : 1,
                  }}
                >
                  <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flex: 1, minWidth: 0 }}>
                    <input
                      type="checkbox"
                      checked={task.done}
                      onChange={() => toggleDone(task.id)}
                      aria-label={`Mark ${task.title} ${task.done ? 'not done' : 'done'}`}
                      style={{ marginTop: 3 }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, wordBreak: 'break-word', textDecoration: task.done ? 'line-through' : 'none' }}>
                        {task.title}
                      </div>
                      <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                        <span style={{ color: !task.done && due ? '#b45309' : undefined }}>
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
