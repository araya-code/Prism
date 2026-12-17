import assert from 'node:assert/strict'
import test from 'node:test'
import { dailyQuestions, dayOf, emptyProgress, interviewReady, levelUnlocked, parseProgress, recordDaily, recordInterview, recordTopic, streak, topicKey } from '../src/learn/progress'
import { validateTrack, type Topic, type Track } from '../src/learn/types'

const topic = (id: string, answers = [0, 1, 2]): Topic => ({
  id, title: `Topic ${id}`, intro: 'Intro.', points: ['a', 'b', 'c'],
  example: { language: 'javascript', code: 'console.log(1)', output: '1' }, lines: [{ code: 'console.log(1)', explain: 'Prints 1.' }],
  mcq: answers.map((answer, i) => ({ q: `${id} q${i}`, options: ['w', 'x', 'y', 'z'], answer, why: 'Because.' })),
})
const track: Track = {
  id: 'javascript', title: 'JavaScript', blurb: 'Learn JS.',
  levels: {
    basic: { title: 'Basic', topics: ['a', 'b'].map(id => topic(id)), interview: [{ q: 'Q?', answer: 'A.' }] },
    medium: { title: 'Intermediate', topics: ['c'].map(id => topic(id)), interview: [{ q: 'Q?', answer: 'A.' }] },
  },
}
const now = new Date(2026, 11, 17, 21, 0)

test('medium unlocks only after the basic interview is passed', () => {
  let p = emptyProgress()
  assert.equal(levelUnlocked(track, 'basic', p), true)
  assert.equal(levelUnlocked(track, 'medium', p), false)
  p = recordTopic(p, topicKey('javascript', 'basic', 'a'), 3, 3, now)
  assert.equal(interviewReady(track, 'basic', p), false)
  p = recordTopic(p, topicKey('javascript', 'basic', 'b'), 2, 3, now)
  assert.equal(interviewReady(track, 'basic', p), true)
  p = recordInterview(p, 'javascript/basic', 6, 10, now)
  assert.equal(levelUnlocked(track, 'medium', p), false)
  p = recordInterview(p, 'javascript/basic', 7, 10, now)
  assert.equal(levelUnlocked(track, 'medium', p), true)
  p = recordInterview(p, 'javascript/basic', 2, 10, now)
  assert.equal(levelUnlocked(track, 'medium', p), true, 'a weaker retake must not re-lock medium')
})

test('a topic keeps its best score and a failed quiz does not pass it', () => {
  let p = recordTopic(emptyProgress(), 'k', 1, 3, now)
  assert.equal(interviewReady({ ...track, levels: { ...track.levels, basic: { ...track.levels.basic, topics: [topic('k')] } } }, 'basic', { ...p, topics: { 'javascript/basic/k': p.topics.k } }), false)
  p = recordTopic(p, 'k', 3, 3, now)
  p = recordTopic(p, 'k', 0, 3, now)
  assert.equal(p.topics.k.score, 3)
})

test('daily interview prefers today, never repeats a question and is stable within a day', () => {
  let p = emptyProgress()
  p = recordTopic(p, topicKey('javascript', 'basic', 'a'), 3, 3, new Date(2026, 11, 15))
  p = recordTopic(p, topicKey('javascript', 'basic', 'b'), 3, 3, now)
  const first = dailyQuestions([track], p, now, 4)
  assert.equal(first.length, 4)
  assert.match(first[0].q, /^b /)
  assert.equal(new Set(first.map(q => q.q)).size, 4)
  assert.deepEqual(dailyQuestions([track], p, now, 4), first)
  assert.equal(dailyQuestions([track], p, now, 20).length, 6, 'capped by available questions')
  assert.deepEqual(dailyQuestions([track], emptyProgress(), now), [])
})

test('streak counts consecutive days and survives a reload', () => {
  let p = emptyProgress()
  for (const day of [14, 15, 16]) p = recordDaily(p, 4, 6, new Date(2026, 11, day, 20))
  assert.equal(streak(p, now), 3, 'yesterday still counts before today is taken')
  p = recordDaily(p, 5, 6, now)
  assert.equal(streak(p, now), 4)
  const reloaded = parseProgress(JSON.stringify(p))
  assert.equal(streak(reloaded, now), 4)
  assert.equal(reloaded.daily.at(-1)?.date, dayOf(now))
  assert.deepEqual(parseProgress('not json'), emptyProgress())
})

test('the validator catches broken content', () => {
  const broken = structuredClone(track)
  broken.levels.basic.topics[0].mcq[0].answer = 7
  broken.levels.basic.topics[0].lines[0].code = 'console.log(2)'
  const errors = validateTrack(broken).join('\n')
  assert.match(errors, /answer must be 0-3/)
  assert.match(errors, /lines\[\]\.code must equal/)
  assert.match(errors, /needs 8-16 topics/)
})
