// Content format for the Learn section (W3Schools-style courses). One JSON file per track in src/learn/tracks.
export type LevelId = 'basic' | 'medium'
export const LEVELS: LevelId[] = ['basic', 'medium']

export type FlowKind = 'start' | 'end' | 'step' | 'input' | 'output' | 'decision'
/** One box in a top-to-bottom flowchart. A decision shows its yes/no outcomes as short labels. */
export type FlowNode = { kind: FlowKind; text: string; yes?: string; no?: string }

export type Mcq = { q: string; options: string[]; answer: number; why: string }

export type Topic = {
  id: string
  title: string
  /** Chapter heading shown in the lesson list (format 2). Lessons in the same chapter sit together. */
  group?: string
  /** One or two plain-English sentences: what this is and why it matters. */
  intro: string
  /** Three to six short key points. */
  points: string[]
  /** A complete, runnable example and the exact output it produces ('' if it only renders, e.g. HTML). */
  example: { language: string; code: string; output: string; previewHtml?: string }
  /** Line-by-line explanation. `code` values, in order, are exactly the non-blank lines of example.code. */
  lines: { code: string; explain: string }[]
  /** Optional flowchart of the example's logic (conditions, loops, functions, queries). */
  flow?: FlowNode[]
  tip?: string
  /** Exactly three multiple-choice questions, four options each. */
  mcq: Mcq[]
}

export type Interview = { q: string; answer: string }
export type Level = { title: string; topics: Topic[]; interview: Interview[] }
/** `format: 2` marks a course already split into small, one-idea lessons; it is checked against the stricter rules below. */
export type Track = { id: string; title: string; blurb: string; format?: 2; levels: Record<LevelId, Level> }

export const TRACK_IDS = ['html', 'css', 'javascript', 'python', 'java', 'c', 'cpp', 'react', 'sql', 'excel'] as const
export type TrackId = (typeof TRACK_IDS)[number]

/** Extra rules for a small, one-idea lesson (format 2): one-sentence intro, 4-5 short points, a short example. */
function validateSmallLesson(topic: Topic, where: string, at: (where: string, message: string) => void) {
  const sentences = (topic.intro ?? '').split(/[.!?](?:\s|$)/).filter(part => part.trim()).length
  if (topic.intro.length > 170 || sentences > 1) at(where, `intro must be ONE short sentence (max 170 chars), got ${topic.intro.length} chars and ${sentences} sentences`)
  if (topic.points.length < 4 || topic.points.length > 5) at(where, 'needs 4-5 key points')
  topic.points.forEach(point => { if (point.length > 110) at(where, `point too long (${point.length} chars, max 110): ${point.slice(0, 40)}...`) })
  if (!topic.group?.trim()) at(where, 'group (chapter heading) is required')
  const code = (topic.example?.code ?? '').split('\n').filter(line => line.trim()).length
  const limit = ['java', 'c', 'cpp'].includes(topic.example?.language) ? 14 : ['html', 'css', 'react', 'sql', 'excel'].includes(topic.example?.language) ? 12 : 10
  if (code > limit) at(where, `example has ${code} lines; a small lesson allows at most ${limit}`)
  ;(topic.mcq ?? []).forEach((mcq, i) => {
    if (mcq.q.length > 150) at(`${where} mcq ${i + 1}`, 'question too long (max 150 chars)')
    if ((mcq.options ?? []).some(option => option.length > 70)) at(`${where} mcq ${i + 1}`, 'an option is too long (max 70 chars)')
  })
}

/** Returns a list of problems; empty means the track is valid. */
export function validateTrack(track: Track, expectedId?: string): string[] {
  const errors: string[] = []
  const at = (where: string, message: string) => errors.push(`${track?.id ?? '?'}: ${where}: ${message}`)
  const text = (value: unknown) => typeof value === 'string' && value.trim().length > 0
  if (expectedId && track.id !== expectedId) at('id', `expected ${expectedId}`)
  if (!text(track.title) || !text(track.blurb)) at('track', 'title and blurb are required')
  const keys = Object.keys(track.levels ?? {})
  if (keys.join(',') !== LEVELS.join(',')) at('levels', `must be exactly basic, medium (got ${keys.join(', ')})`)
  const ids = new Set<string>()
  for (const levelId of LEVELS) {
    const level = track.levels?.[levelId]
    if (!level) continue
    if (!text(level.title)) at(levelId, 'title is required')
    const [lowest, highest] = track.format === 2 ? (levelId === 'basic' ? [20, 45] : [14, 35]) : [8, 16]
    if (level.topics.length < lowest || level.topics.length > highest) at(levelId, `needs ${lowest}-${highest} topics (has ${level.topics.length})`)
    if (level.interview.length < 8) at(levelId, `needs at least 8 interview questions (has ${level.interview.length})`)
    level.interview.forEach((item, i) => { if (!text(item.q) || !text(item.answer)) at(`${levelId} interview ${i + 1}`, 'question and answer are required') })
    const answers = level.topics.flatMap(topic => (topic.mcq ?? []).map(mcq => mcq.answer))
    const most = Math.max(0, ...[0, 1, 2, 3].map(n => answers.filter(a => a === n).length))
    if (answers.length && most / answers.length > 0.4) at(levelId, 'correct answers must be spread across options A-D (no letter over 40%)')
    for (const topic of level.topics) {
      const where = `${levelId}/${topic.id}`
      if (!/^[a-z0-9-]+$/.test(topic.id ?? '')) at(where, 'id must be lowercase-kebab')
      if (ids.has(topic.id)) at(where, 'duplicate id')
      ids.add(topic.id)
      if (!text(topic.title) || !text(topic.intro)) at(where, 'title and intro are required')
      if (!Array.isArray(topic.points) || topic.points.length < 3 || topic.points.length > 6 || !topic.points.every(text)) at(where, 'needs 3-6 key points')
      if (track.format === 2) validateSmallLesson(topic, where, at)
      if (!text(topic.example?.code) || !text(topic.example?.language) || typeof topic.example?.output !== 'string') at(where, 'example needs language, code and output')
      if (topic.example?.previewHtml !== undefined && !text(topic.example.previewHtml)) at(where, 'example.previewHtml must be a non-empty string if provided')
      const codeLines = (topic.example?.code ?? '').split('\n').map(line => line.replace(/\s+$/, '')).filter(line => line.trim())
      const explained = (topic.lines ?? []).map(line => line.code.replace(/\s+$/, ''))
      if (codeLines.length > 30) at(where, `example is too long (${codeLines.length} lines, max 30)`)
      if (codeLines.join('\n') !== explained.join('\n')) at(where, 'lines[].code must equal the non-blank lines of example.code, in order')
      if (!(topic.lines ?? []).every(line => text(line.explain))) at(where, 'every line needs an explanation')
      if (topic.flow) {
        if (topic.flow.length < 3 || topic.flow.length > 10) at(where, 'flow needs 3-10 nodes')
        if (topic.flow[0]?.kind !== 'start' || topic.flow[topic.flow.length - 1]?.kind !== 'end') at(where, 'flow must begin with start and finish with end')
        for (const node of topic.flow) {
          if (!['start', 'end', 'step', 'input', 'output', 'decision'].includes(node.kind) || !text(node.text)) at(where, `bad flow node ${JSON.stringify(node)}`)
          if (node.kind === 'decision' && (!text(node.yes) || !text(node.no))) at(where, 'decision nodes need yes and no labels')
        }
      }
      if (!Array.isArray(topic.mcq) || topic.mcq.length !== 3) at(where, 'needs exactly 3 MCQs')
      ;(topic.mcq ?? []).forEach((mcq, i) => {
        const options = mcq.options ?? []
        if (!text(mcq.q) || !text(mcq.why)) at(`${where} mcq ${i + 1}`, 'question and why are required')
        if (options.length !== 4 || !options.every(text)) at(`${where} mcq ${i + 1}`, 'needs 4 non-empty options')
        if (new Set(options.map(option => option.trim().toLowerCase())).size !== options.length) at(`${where} mcq ${i + 1}`, 'options must be different')
        if (!Number.isInteger(mcq.answer) || mcq.answer < 0 || mcq.answer > 3) at(`${where} mcq ${i + 1}`, 'answer must be 0-3')
      })
    }
  }
  return errors
}
