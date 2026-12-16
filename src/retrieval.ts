export type Chunk = {
  id: string
  source: string
  page?: number
  text: string
  tokens: string[]
}

export type Hit = { chunk: Chunk; score: number }

const STOP = new Set(['the','a','an','and','or','but','if','then','so','to','of','in','on','for','with','by','as','at','is','are','was','were','be','been','it','its','this','that','these','those','from','into','about','over','under','than','can','could','should','would','may','might','do','does','did','not','no','we','you','they','their','our','your','i','he','she','them','us','what','which','who','when','where','why','how'])

export function tokenize(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(t => t.length > 1 && !STOP.has(t))
}

export function chunkText(source: string, text: string, page?: number, max = 900): Chunk[] {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const parts: string[] = []
  let rest = clean
  while (rest.length > max) {
    let cut = rest.lastIndexOf('. ', max)
    if (cut < max * 0.45) cut = rest.lastIndexOf(' ', max)
    if (cut < max * 0.45) cut = max
    parts.push(rest.slice(0, cut + 1).trim())
    rest = rest.slice(cut + 1).trim()
  }
  if (rest) parts.push(rest)
  return parts.map((text, i) => ({
    id: `${source}:${page ?? 0}:${i}:${text.slice(0, 24)}`,
    source,
    page,
    text,
    tokens: tokenize(text),
  }))
}

export function search(chunks: Chunk[], query: string, k = 6): Hit[] {
  const q = tokenize(query)
  if (!q.length) return chunks.slice(0, k).map(chunk => ({ chunk, score: 0 }))
  const df = new Map<string, number>()
  for (const c of chunks) for (const t of new Set(c.tokens)) df.set(t, (df.get(t) || 0) + 1)
  const n = Math.max(chunks.length, 1)
  const scored = chunks.map(chunk => {
    const tf = new Map<string, number>()
    for (const t of chunk.tokens) tf.set(t, (tf.get(t) || 0) + 1)
    let score = 0
    for (const t of q) {
      const f = tf.get(t) || 0
      if (!f) continue
      const idf = Math.log(1 + n / (1 + (df.get(t) || 0)))
      score += (f / Math.sqrt(chunk.tokens.length || 1)) * idf
      if (chunk.text.toLowerCase().includes(t)) score += 0.05
    }
    // small phrase bonus
    const ql = query.toLowerCase().trim()
    if (ql.length > 3 && chunk.text.toLowerCase().includes(ql)) score += 1.5
    return { chunk, score }
  }).filter(h => h.score > 0)
  scored.sort((a, b) => b.score - a.score || a.chunk.id.localeCompare(b.chunk.id))
  return scored.slice(0, k)
}

export function label(chunk: Chunk) {
  return chunk.page ? `${chunk.source} p.${chunk.page}` : chunk.source
}

export function excerpt(text: string, max = 280) {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  return clean.slice(0, max).replace(/\s+\S*$/, '') + '…'
}
