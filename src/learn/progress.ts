// Learn progress: pure functions over a small JSON state kept in localStorage. No UI here, so it is unit-tested.
import { LEVELS, type LevelId, type Mcq, type Track } from './types'

export const PASS_TOPIC = 2        // of 3 MCQs
export const PASS_INTERVIEW = 0.7  // share of interview questions the student knew
export const DAILY_SIZE = 6

export type TopicRecord = { score: number; total: number; at: string }
export type InterviewRecord = { known: number; total: number; at: string; passed: boolean }
export type DailyRecord = { date: string; score: number; total: number }
export type Progress = {
  topics: Record<string, TopicRecord>        // key: track/level/topic
  interviews: Record<string, InterviewRecord> // key: track/level
  daily: DailyRecord[]
  last?: { track: string; level: LevelId; topic: string }
}

export const emptyProgress = (): Progress => ({ topics: {}, interviews: {}, daily: [] })
export const topicKey = (track: string, level: LevelId, topic: string) => `${track}/${level}/${topic}`
export const levelKey = (track: string, level: LevelId) => `${track}/${level}`

/** Local calendar date, YYYY-MM-DD, so "today" matches the student's clock rather than UTC. */
export function dayOf(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function parseProgress(raw: string | null): Progress {
  if (!raw) return emptyProgress()
  try {
    const value = JSON.parse(raw) as Partial<Progress>
    return {
      topics: value.topics && typeof value.topics === 'object' ? value.topics : {},
      interviews: value.interviews && typeof value.interviews === 'object' ? value.interviews : {},
      daily: Array.isArray(value.daily) ? value.daily.filter(item => item && typeof item.date === 'string') : [],
      last: value.last,
    }
  } catch { return emptyProgress() }
}

export const topicPassed = (progress: Progress, key: string) => (progress.topics[key]?.score ?? 0) >= PASS_TOPIC

/** Keeps the best score, but always moves the timestamp so today's study counts toward the daily interview. */
export function recordTopic(progress: Progress, key: string, score: number, total: number, now: Date): Progress {
  const previous = progress.topics[key]
  const best = previous && previous.score > score ? previous.score : score
  return { ...progress, topics: { ...progress.topics, [key]: { score: best, total, at: now.toISOString() } } }
}

export function recordInterview(progress: Progress, key: string, known: number, total: number, now: Date): Progress {
  const passed = total > 0 && known / total >= PASS_INTERVIEW
  const previous = progress.interviews[key]
  if (previous?.passed && !passed) return progress // a weaker retake never re-locks the next level
  return { ...progress, interviews: { ...progress.interviews, [key]: { known, total, at: now.toISOString(), passed } } }
}

export function recordDaily(progress: Progress, score: number, total: number, now: Date): Progress {
  const date = dayOf(now)
  const daily = progress.daily.filter(item => item.date !== date).concat({ date, score, total })
  return { ...progress, daily: daily.slice(-60) }
}

export function levelStats(track: Track, level: LevelId, progress: Progress) {
  const topics = track.levels[level].topics
  const done = topics.filter(topic => topicPassed(progress, topicKey(track.id, level, topic.id))).length
  return { done, total: topics.length, interview: progress.interviews[levelKey(track.id, level)] }
}

/** Basic is always open. Intermediate opens after the Basic interview is passed. */
export function levelUnlocked(track: Track, level: LevelId, progress: Progress) {
  const index = LEVELS.indexOf(level)
  if (index <= 0) return true
  return progress.interviews[levelKey(track.id, LEVELS[index - 1])]?.passed === true
}

/** The level interview opens once every topic in the level is passed. */
export const interviewReady = (track: Track, level: LevelId, progress: Progress) => {
  const stats = levelStats(track, level, progress)
  return stats.done === stats.total
}

/** Consecutive days, ending today or yesterday, with a daily interview taken. */
export function streak(progress: Progress, now: Date) {
  const days = new Set(progress.daily.map(item => item.date))
  const cursor = new Date(now)
  if (!days.has(dayOf(cursor))) cursor.setDate(cursor.getDate() - 1)
  let count = 0
  while (days.has(dayOf(cursor))) { count++; cursor.setDate(cursor.getDate() - 1) }
  return count
}

export type DailyQuestion = Mcq & { source: string; example: string }

function seeded(seed: string) {
  let h = 2166136261
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296 }
}

/**
 * The end-of-day interview: questions from topics studied today first, then from the most recently studied topics.
 * The same day always gives the same questions, so reopening the screen does not reshuffle them.
 */
export function dailyQuestions(tracks: Track[], progress: Progress, now: Date, size = DAILY_SIZE): DailyQuestion[] {
  const today = dayOf(now)
  const studied: { at: string; today: boolean; mcq: Mcq[]; source: string; example: string }[] = []
  for (const track of tracks) for (const level of LEVELS) for (const topic of track.levels[level].topics) {
    const record = progress.topics[topicKey(track.id, level, topic.id)]
    if (!record) continue
    studied.push({ at: record.at, today: dayOf(new Date(record.at)) === today, mcq: topic.mcq, source: `${track.title} · ${topic.title}`, example: topic.example.code })
  }
  studied.sort((a, b) => Number(b.today) - Number(a.today) || b.at.localeCompare(a.at))
  const random = seeded(today)
  // One fixed question order per topic, so no topic repeats a question.
  const orders = studied.map(item => item.mcq.map((_, i) => i).map(i => ({ i, r: random() })).sort((a, b) => a.r - b.r).map(x => x.i))
  const picked: DailyQuestion[] = []
  // Round-robin across topics so one topic cannot fill the whole interview.
  for (let round = 0; round < 3 && picked.length < size; round++) {
    for (const [index, item] of studied.entries()) {
      if (picked.length >= size) break
      const mcq = item.mcq[orders[index][round]]
      if (mcq) picked.push({ ...mcq, source: item.source, example: item.example })
    }
  }
  return picked
}
