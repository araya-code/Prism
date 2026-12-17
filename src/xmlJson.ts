type XmlElement = {
  name: string
  attributes?: Record<string, string>
  children?: Array<XmlElement | string>
}

const LIMIT = 50_000
const validName = /^[\p{L}_][\p{L}\p{N}\p{M}_.:-]*$/u
const validXmlText = /^[\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]*$/u

function readXml(source: string): Document {
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(source)) throw new Error('XML with a document type or entity declaration is not supported.')
  const document = new DOMParser().parseFromString(source, 'application/xml')
  if (!document.documentElement || ['http://www.w3.org/1999/xhtml', 'http://www.mozilla.org/newlayout/xml/parsererror.xml']
    .some(namespace => document.getElementsByTagNameNS(namespace, 'parsererror').length > 0)) {
    throw new Error('This XML could not be read. Check the element names and closing tags.')
  }
  return document
}

export function xmlToJson(source: string): string {
  let nodes = 0
  const read = (element: Element, depth: number): XmlElement => {
    if (++nodes > LIMIT || depth > 64) throw new Error('The XML exceeds the size or nesting limit.')
    const attributes = Object.fromEntries(Array.from(element.attributes, attribute => [attribute.name, attribute.value]))
    const children: Array<XmlElement | string> = []
    for (const node of element.childNodes) {
      if (node.nodeType === Node.ELEMENT_NODE) children.push(read(node as Element, depth + 1))
      else if (node.nodeType === Node.TEXT_NODE || node.nodeType === Node.CDATA_SECTION_NODE) {
        children.push(node.nodeValue ?? '')
      }
    }
    return { name: element.tagName, ...(Object.keys(attributes).length ? { attributes } : {}), ...(children.length ? { children } : {}) }
  }
  return JSON.stringify(read(readXml(source).documentElement, 1), null, 2)
}

function escapeXml(text: string): string {
  if (!validXmlText.test(text)) throw new Error('The JSON contains a character that XML cannot represent.')
  return text.replace(/[&<>"\r]/g, value => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\r': '&#13;' })[value]!)
}

export function jsonToXml(source: string): string {
  let input: unknown
  try {
    input = JSON.parse(source)
  } catch {
    throw new Error('This file is not valid JSON.')
  }
  let nodes = 0
  const render = (value: unknown, depth: number): string => {
    if (++nodes > LIMIT || depth > 64) throw new Error('The JSON exceeds the size or nesting limit.')
    if (typeof value === 'string' && depth > 1) return escapeXml(value)
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Each XML element needs a name.')
    const { name, attributes, children } = value as Partial<XmlElement>
    if (typeof name !== 'string' || !validName.test(name)) throw new Error('Each XML element needs a valid name.')
    if (attributes !== undefined && (!attributes || typeof attributes !== 'object' || Array.isArray(attributes))) throw new Error('XML attributes must be an object.')
    if (children !== undefined && !Array.isArray(children)) throw new Error('XML children must be an array.')
    const attrs = Object.entries(attributes ?? {}).map(([key, value]) => {
      if (!validName.test(key) || typeof value !== 'string') throw new Error('XML attributes need valid names and string values.')
      return ` ${key}="${escapeXml(value).replace(/\n/g, '&#10;').replace(/\t/g, '&#9;')}"`
    }).join('')
    const content = (children ?? []).map(child => render(child, depth + 1)).join('')
    return content ? `<${name}${attrs}>${content}</${name}>` : `<${name}${attrs}/>`
  }
  const xml = render(input, 1)
  readXml(xml)
  return `<?xml version="1.0" encoding="UTF-8"?>\n${xml}\n`
}
