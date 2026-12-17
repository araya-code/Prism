import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';

type InlineStyle = { bold?: boolean; italics?: boolean; underline?: boolean };

// Browsers keep a placeholder <br> at the end of a block; it is not a visible line.
function trailingBreak(block: Node): Node | null {
  let node = block.lastChild;
  while (node && node.nodeName !== 'BR') node = node.lastChild;
  return node;
}

function collectRuns(node: Node, style: InlineStyle, skip: Node | null): TextRun[] {
  if (node === skip) return [];
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? '';
    if (!text) return [];
    const format = { bold: style.bold, italics: style.italics, underline: style.underline ? {} : undefined };
    // Newlines are visible line breaks in the editor (pre-wrap), but Word ignores them inside text.
    return text.split('\n').map((line, i) => new TextRun({ text: line, break: i ? 1 : undefined, ...format }));
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return [];
  const el = node as HTMLElement;
  const tag = el.tagName.toUpperCase();
  const next: InlineStyle = {
    bold: style.bold || tag === 'B' || tag === 'STRONG',
    italics: style.italics || tag === 'I' || tag === 'EM',
    underline: style.underline || tag === 'U',
  };
  if (tag === 'BR') return [new TextRun({ break: 1 })];
  const runs: TextRun[] = [];
  el.childNodes.forEach((child) => runs.push(...collectRuns(child, next, skip)));
  return runs;
}

function htmlToDocxParagraphs(html: string): Paragraph[] {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild as HTMLElement | null;
  if (!root) return [new Paragraph({ children: [new TextRun('')] })];

  const blocks: HTMLElement[] = [];
  const blockTags = new Set(['P', 'H1', 'H2', 'H3', 'LI']);
  let loose: Node[] = []; // consecutive text and inline nodes that have no block of their own
  const flush = () => {
    if (loose.some((n) => n.textContent?.trim() || n.nodeName === 'BR')) {
      const p = doc.createElement('p');
      p.append(...loose.map((n) => n.cloneNode(true)));
      blocks.push(p);
    }
    loose = [];
  };
  const walk = (el: HTMLElement) => {
    el.childNodes.forEach((child) => {
      const tag = child.nodeName.toUpperCase();
      const element = child.nodeType === Node.ELEMENT_NODE ? (child as HTMLElement) : null;
      if (element && blockTags.has(tag)) {
        flush();
        blocks.push(element);
      } else if (element && (['UL', 'OL', 'DIV'].includes(tag) || element.querySelector('p,h1,h2,h3,li,ul,ol,div'))) {
        flush();
        walk(element);
        flush();
      } else {
        loose.push(child);
      }
    });
  };
  walk(root);
  flush();
  if (blocks.length === 0) {
    const text = root.textContent?.trim() ?? '';
    return [new Paragraph({ children: [new TextRun(text)] })];
  }

  let orderedCounter = 0;
  let lastListParent: Element | null = null;
  return blocks.map((el) => {
    const tag = el.tagName.toUpperCase();
    const runs = collectRuns(el, {}, trailingBreak(el));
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

export async function exportDocx(html: string, title: string, style: { font: string; size: number }) {
  const paragraphs = htmlToDocxParagraphs(html);
  const doc = new Document({
    styles: { default: { document: { run: { font: style.font, size: style.size * 2 } } } }, // half points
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
  return Packer.toBlob(doc);
}
