import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, CircleHelp, Flame, GraduationCap, ListChecks, Loader2, Lock, Play, RotateCcw, Sparkles, Trophy, X } from 'lucide-react'
import { errorMessage, localChat } from './platform'
import {
  dailyQuestions, dayOf, interviewReady, levelKey, levelStats, levelUnlocked, parseProgress, PASS_INTERVIEW, PASS_TOPIC,
  recordDaily, recordInterview, recordTopic, streak, topicKey, topicPassed, type DailyQuestion, type Progress,
} from './learn/progress'
import { LEVELS, TRACK_IDS, type FlowNode, type LevelId, type Mcq, type Topic, type Track, type TrackId } from './learn/types'
import { DEFAULT_CSS_SAMPLE, previewPage } from './learn/preview'
import './learn/learn.css'

const STORE = 'prism.learn.v1'
const loaders = import.meta.glob<{ default: Track }>('./learn/tracks/*.json')
const loaderFor = (id: string) => loaders[`./learn/tracks/${id}.json`]
const available = TRACK_IDS.filter(id => loaderFor(id))

const META: Record<TrackId, { title: string; badge: string; tint: string; blurb: string }> = {
  html: { title: 'HTML', badge: '</>', tint: 'rose', blurb: 'Build the structure of web pages.' },
  css: { title: 'CSS', badge: '#', tint: 'sky', blurb: 'Style pages with colour, layout and spacing.' },
  javascript: { title: 'JavaScript', badge: 'JS', tint: 'amber', blurb: 'Make pages interactive and learn programming logic.' },
  python: { title: 'Python', badge: 'Py', tint: 'emerald', blurb: 'The friendliest first language, used everywhere.' },
  java: { title: 'Java', badge: 'Jv', tint: 'rose', blurb: 'Object-oriented programming for placements.' },
  c: { title: 'C', badge: 'C', tint: 'sky', blurb: 'The foundation: memory, pointers and logic.' },
  cpp: { title: 'C++', badge: 'C++', tint: 'violet', blurb: 'C with classes, the STL and DSA practice.' },
  react: { title: 'React', badge: '⚛', tint: 'sky', blurb: 'Build modern user interfaces with components.' },
  sql: { title: 'SQL & MySQL', badge: 'SQL', tint: 'amber', blurb: 'Store, query and join data in databases.' },
  excel: { title: 'Excel', badge: 'XL', tint: 'emerald', blurb: 'Formulas, lookups, charts and pivot tables.' },
}
/** Saved ids stay 'basic' and 'medium' so progress and course files keep working; this is the only place the label lives. */
const LEVEL_NAME: Record<LevelId, string> = { basic: 'Basic', medium: 'Intermediate' }

const cache = new Map<string, Track>()
async function loadTrack(id: string) {
  const hit = cache.get(id)
  if (hit) return hit
  const loader = loaderFor(id)
  if (!loader) throw new Error(`The ${id} course is not installed.`)
  const track = (await loader()).default
  cache.set(id, track)
  return track
}

type Screen =
  | { kind: 'home' }
  | { kind: 'track'; id: string; level: LevelId; topic: string | null }
  | { kind: 'interview'; id: string; level: LevelId }
  | { kind: 'daily' }

type Props = { model: string; hasModel?: boolean; defaultLanguage?: string; onOpenSettings?: () => void; onActivity?: (busy: boolean) => void }

export function Learn({ model, hasModel = true, defaultLanguage = 'html', onOpenSettings, onActivity }: Props) {
  const [progress, setProgress] = useState<Progress>(() => parseProgress(localStorage.getItem(STORE)))
  const [screen, setScreen] = useState<Screen>({ kind: 'home' })
  const [track, setTrack] = useState<Track | null>(null)
  const [error, setError] = useState('')

  useEffect(() => { localStorage.setItem(STORE, JSON.stringify(progress)) }, [progress])
  useLayoutEffect(() => { window.scrollTo(0, 0) }, [screen])

  const trackId = screen.kind === 'track' || screen.kind === 'interview' ? screen.id : null
  useEffect(() => {
    if (!trackId) return
    let live = true
    setError('')
    loadTrack(trackId).then(value => { if (live) setTrack(value) }, reason => { if (live) setError(errorMessage(reason, 'This course could not be opened.')) })
    return () => { live = false }
  }, [trackId])

  const open = (next: Screen) => {
    setScreen(next)
    if (next.kind === 'track' && next.topic) setProgress(current => ({ ...current, last: { track: next.id, level: next.level, topic: next.topic! } }))
  }

  const ready = track && trackId === track.id ? track : null
  return <section className="learn" aria-label="Learn to code">
    {error && <p className="error" role="alert">{error}</p>}
    {screen.kind === 'home' && <Home progress={progress} defaultLanguage={defaultLanguage} open={open} />}
    {screen.kind === 'daily' && <Daily progress={progress} model={model} hasModel={hasModel} onOpenSettings={onOpenSettings} onActivity={onActivity} onBack={() => open({ kind: 'home' })} onFinish={(score, total) => setProgress(current => recordDaily(current, score, total, new Date()))} />}
    {screen.kind === 'track' && (ready ? <TrackView track={ready} level={screen.level} topicId={screen.topic} progress={progress} model={model} hasModel={hasModel} onOpenSettings={onOpenSettings} onActivity={onActivity} open={open}
      onQuiz={(key, score, total) => setProgress(current => recordTopic(current, key, score, total, new Date()))} /> : !error && <Loading />)}
    {screen.kind === 'interview' && (ready ? <InterviewView track={ready} level={screen.level} model={model} hasModel={hasModel} onOpenSettings={onOpenSettings} onActivity={onActivity}
      onBack={() => open({ kind: 'track', id: screen.id, level: screen.level, topic: null })}
      onFinish={(known, total) => setProgress(current => recordInterview(current, levelKey(screen.id, screen.level), known, total, new Date()))} /> : !error && <Loading />)}
  </section>
}

const Loading = () => <p className="muted learn-loading"><Loader2 size={16} className="spin" /> Opening course…</p>

function countPassed(progress: Progress, id: string, level?: LevelId) {
  const prefix = level ? `${id}/${level}/` : `${id}/`
  return Object.entries(progress.topics).filter(([key, record]) => key.startsWith(prefix) && record.score >= PASS_TOPIC).length
}

function Home({ progress, defaultLanguage, open }: { progress: Progress; defaultLanguage: string; open: (screen: Screen) => void }) {
  const now = new Date()
  const days = streak(progress, now)
  const todayDone = progress.daily.find(item => item.date === dayOf(now))
  const last = progress.last && loaderFor(progress.last.track) ? progress.last : undefined
  return <div className="learn-home stack">
    <div className="page-heading"><div className="tool-icon violet"><GraduationCap size={24} /></div><div><h1>Learn to code</h1><p>Pick a language and learn it in small steps, from Basic to Intermediate. Every lesson is short: one idea, one example, and a quick question.</p></div></div>
    <div className="learn-summary">
      <div className="panel learn-daily">
        <div className="learn-daily-head"><Flame size={20} /><div><strong>Today's interview</strong><span>{todayDone ? `Done today: ${todayDone.score}/${todayDone.total}` : 'Up to six questions from the topics you studied.'}</span></div></div>
        <div className="learn-daily-foot"><span className="learn-streak">{days}-day streak</span><button type="button" className="action" onClick={() => open({ kind: 'daily' })}><Trophy size={16} /> {todayDone ? 'Retake' : 'Start'}</button></div>
      </div>
      {last && <div className="panel learn-continue">
        <span className="muted">Continue where you left off</span>
        <strong>{META[last.track as TrackId]?.title} · {LEVEL_NAME[last.level]}</strong>
        <button type="button" className="secondary" onClick={() => open({ kind: 'track', id: last.track, level: last.level, topic: last.topic })}>Continue <ArrowRight size={15} /></button>
      </div>}
    </div>
    <div className="learn-grid">
      {available.map(id => {
        const meta = META[id]
        const basic = progress.interviews[levelKey(id, 'basic')]?.passed
        const medium = progress.interviews[levelKey(id, 'medium')]?.passed
        const passed = countPassed(progress, id)
        return <button type="button" key={id} className={`tool-card learn-card ${id === defaultLanguage ? 'highlighted' : ''}`} onClick={() => open({ kind: 'track', id, level: basic && !medium ? 'medium' : 'basic', topic: null })}>
          <div className="card-top"><span className={`learn-badge ${meta.tint}`}>{meta.badge}</span><div className="button-row">{id === defaultLanguage && <span className="status-badge ok">Your start</span>}<ArrowRight size={16} className="card-arrow" /></div></div>
          <strong>{meta.title}</strong><span>{meta.blurb}</span>
          <span className="learn-card-state">{medium ? <><Check size={13} /> Intermediate complete</> : basic ? <><Check size={13} /> Basic complete</> : passed ? `${passed} topic${passed === 1 ? '' : 's'} passed` : 'Not started'}</span>
        </button>
      })}
    </div>
  </div>
}

function TrackView({ track, level, topicId, progress, model, hasModel, onOpenSettings, onActivity, open, onQuiz }: {
  track: Track; level: LevelId; topicId: string | null; progress: Progress; model: string; hasModel: boolean; onOpenSettings?: () => void; onActivity?: (busy: boolean) => void
  open: (screen: Screen) => void; onQuiz: (key: string, score: number, total: number) => void
}) {
  const [showTopics, setShowTopics] = useState(false)
  const topics = track.levels[level].topics
  const index = topics.findIndex(topic => topic.id === topicId)
  const topic = index >= 0 ? topics[index] : null
  const stats = levelStats(track, level, progress)
  const go = (next: Partial<{ level: LevelId; topic: string | null }>) => {
    setShowTopics(false)
    open({ kind: 'track', id: track.id, level: next.level ?? level, topic: next.topic === undefined ? topicId : next.topic })
  }
  return <div className="learn-track">
    <div className="learn-track-head">
      <button type="button" className="text-button" onClick={() => open({ kind: 'home' })}><ArrowLeft size={15} /> All courses</button>
      <div className="learn-title"><span className={`learn-badge ${META[track.id as TrackId]?.tint ?? 'violet'}`}>{META[track.id as TrackId]?.badge ?? track.title[0]}</span><div><h1>{track.title}</h1><p>{track.blurb}</p></div></div>
      <div className="segmented learn-levels" role="tablist" aria-label="Level">
        {LEVELS.map(id => {
          const unlocked = levelUnlocked(track, id, progress)
          return <button type="button" role="tab" key={id} aria-selected={id === level} className={id === level ? 'selected' : ''} disabled={!unlocked}
            title={unlocked ? undefined : 'Pass the Basic interview to unlock Intermediate'} onClick={() => go({ level: id, topic: null })}>
            {!unlocked && <Lock size={13} />} {LEVEL_NAME[id]}</button>
        })}
      </div>
    </div>
    <div className="learn-body">
      <nav className="panel learn-topics" aria-label={`${LEVEL_NAME[level]} topics`} data-collapsed={topic && !showTopics ? 'true' : undefined}>
        <div className="learn-meter" aria-label={`${stats.done} of ${stats.total} topics passed`}><span style={{ width: `${(stats.done / stats.total) * 100}%` }} /></div>
        <small className="muted">{stats.done} of {stats.total} topics passed</small>
        {topic && <button type="button" className="secondary learn-topics-toggle" aria-expanded={showTopics} aria-controls="learn-topic-list" onClick={() => setShowTopics(!showTopics)}>{showTopics ? 'Hide topics' : 'Show topics'}</button>}
        <ol id="learn-topic-list">{topics.map((item, i) => {
          const done = topicPassed(progress, topicKey(track.id, level, item.id))
          const heading = item.group && item.group !== topics[i - 1]?.group
          return <li key={item.id}>{heading && <span className="learn-group-title">{item.group}</span>}<button type="button" className={item.id === topicId ? 'current' : ''} aria-current={item.id === topicId ? 'page' : undefined} onClick={() => go({ topic: item.id })}>
            <span className={`learn-dot ${done ? 'done' : ''}`}>{done ? <Check size={12} /> : i + 1}</span>{item.title}</button></li>
        })}</ol>
        <button type="button" className={`learn-interview-link ${interviewReady(track, level, progress) ? 'ready' : ''}`} onClick={() => go({ topic: null })}><ListChecks size={15} /> {LEVEL_NAME[level]} interview</button>
      </nav>
      <div className="learn-main">
        {topic ? <TopicView key={`${track.id}/${level}/${topic.id}`} track={track} topic={topic} model={model} hasModel={hasModel} onOpenSettings={onOpenSettings} onActivity={onActivity}
          passed={topicPassed(progress, topicKey(track.id, level, topic.id))}
          onQuiz={(score, total) => onQuiz(topicKey(track.id, level, topic.id), score, total)}
          prev={index > 0 ? () => go({ topic: topics[index - 1].id }) : undefined}
          next={index < topics.length - 1 ? () => go({ topic: topics[index + 1].id }) : () => go({ topic: null })}
          nextLabel={index < topics.length - 1 ? topics[index + 1].title : `${LEVEL_NAME[level]} interview`} />
          : <LevelOverview track={track} level={level} progress={progress} open={open} start={() => go({ topic: topics[0].id })} />}
      </div>
    </div>
  </div>
}

function LevelOverview({ track, level, progress, open, start }: { track: Track; level: LevelId; progress: Progress; open: (screen: Screen) => void; start: () => void }) {
  const stats = levelStats(track, level, progress)
  const ready = stats.done === stats.total
  const result = stats.interview
  const nextLevel = LEVELS[LEVELS.indexOf(level) + 1]
  return <div className="panel stack learn-overview">
    <h2>{track.title} · {LEVEL_NAME[level]}</h2>
    <p>{stats.total} topics. Pass each topic quiz ({PASS_TOPIC} of 3 correct), then take the {LEVEL_NAME[level]} interview: {track.levels[level].interview.length} questions that real interviewers ask at this level.</p>
    {stats.done === 0 && <button type="button" className="action" onClick={start}><Play size={16} /> Start with topic 1</button>}
    {stats.done > 0 && !ready && <p className="muted">{stats.total - stats.done} topic{stats.total - stats.done === 1 ? '' : 's'} left before the interview opens.</p>}
    <div className={`learn-gate ${ready ? 'open' : ''}`}>
      <div><strong>{LEVEL_NAME[level]} interview</strong>
        <span>{result ? `Last result: knew ${result.known} of ${result.total}${result.passed ? ' · passed' : ` · need ${Math.ceil(result.total * PASS_INTERVIEW)} to pass`}` : ready ? 'All topics passed. You are ready.' : 'Opens when every topic quiz is passed.'}</span></div>
      <button type="button" className="action" disabled={!ready} onClick={() => open({ kind: 'interview', id: track.id, level })}>{ready ? <ListChecks size={16} /> : <Lock size={16} />} {result ? 'Retake interview' : 'Start interview'}</button>
    </div>
    {result?.passed && nextLevel && <button type="button" className="secondary" onClick={() => open({ kind: 'track', id: track.id, level: nextLevel, topic: null })}>Go to {LEVEL_NAME[nextLevel]} <ArrowRight size={15} /></button>}
    {result?.passed && !nextLevel && <p className="learn-done"><Trophy size={16} /> You finished the {track.title} course. Keep your streak going with the daily interview.</p>}
  </div>
}

type TutorQuestion = { prompt: string; lessonNote?: string }

type Step = 'learn' | 'example' | 'flow' | 'quiz'
const STEP_LABEL: Record<Step, string> = { learn: 'Learn', example: 'Example', flow: 'Flow', quiz: 'Question' }

function TopicView({ track, topic, model, hasModel, onOpenSettings, onActivity, passed, onQuiz, prev, next, nextLabel }: {
  track: Track; topic: Topic; model: string; hasModel: boolean; onOpenSettings?: () => void; onActivity?: (busy: boolean) => void; passed: boolean
  onQuiz: (score: number, total: number) => void; prev?: () => void; next: () => void; nextLabel: string
}) {
  const [line, setLine] = useState<number | null>(null)
  const [explainAll, setExplainAll] = useState(false)
  const [ask, setAsk] = useState<TutorQuestion>()
  const steps: Step[] = topic.flow ? ['learn', 'example', 'flow', 'quiz'] : ['learn', 'example', 'quiz']
  const [step, setStep] = useState<Step>('learn')
  const at = steps.indexOf(step)
  const live = topic.example.language === 'html' || topic.example.language === 'css'
  const go = (id: Step) => { setStep(id); document.getElementById('lesson-top')?.scrollIntoView({ block: 'nearest' }) }
  return <article className="lesson" id="lesson-top">
    <header className="lesson-head">
      <div>{topic.group && <span className="lesson-group">{topic.group}</span>}<h2>{topic.title}</h2></div>
      {passed && <span className="learn-pill ok"><Check size={13} /> Passed</span>}
    </header>
    <ol className="lesson-steps" aria-label="Lesson steps">{steps.map((id, i) => <li key={id}>
      <button type="button" className={`${id === step ? 'current' : ''} ${i < at ? 'seen' : ''}`} aria-current={id === step ? 'step' : undefined} onClick={() => go(id)}>
        <span>{i + 1}</span>{STEP_LABEL[id]}</button></li>)}</ol>

    {step === 'learn' && <section className="lesson-card" aria-label="Learn">
      <p className="lesson-intro">{topic.intro}</p>
      <ul className="lesson-points">{topic.points.map(point => <li key={point}><Check size={16} />{point}</li>)}</ul>
      {topic.tip && <p className="learn-tip"><CircleHelp size={16} /> {topic.tip}</p>}
    </section>}

    {step === 'example' && <section className="lesson-card" aria-label="Example">
      <div className="panel-head"><span className="panel-title">Example · {line === null && !explainAll ? 'tap a line to see what it does' : 'what each line does'}</span>
        <button type="button" className="text-button" aria-pressed={explainAll} onClick={() => setExplainAll(!explainAll)}>{explainAll ? 'Hide' : 'Explain'} every line</button></div>
      <ol className="learn-code" aria-label="Example code. Choose a line to explain it.">
        {topic.lines.map((item, i) => <li key={i} className={line === i ? 'current' : ''}>
          <button type="button" onClick={() => setLine(line === i ? null : i)} aria-expanded={line === i}><code>{item.code || ' '}</code></button>
          {(explainAll || line === i) && <div className="learn-explain"><span>{item.explain}</span>
            <button type="button" className="text-button" onClick={() => setAsk({
              prompt: `Explain this ${track.title} line in more detail: ${item.code.trim()}`,
              lessonNote: item.explain,
            })}><Sparkles size={13} /> Ask AI</button></div>}
        </li>)}
      </ol>
      {topic.example.output && <div className="learn-output"><span className="panel-title">Output</span><pre>{topic.example.output}</pre></div>}
      {live && <TryIt key={topic.id} code={topic.example.code} language={topic.example.language} sampleHtml={topic.example.previewHtml} />}
    </section>}

    {step === 'flow' && topic.flow && <section className="lesson-card" aria-label="Flowchart">
      <div className="panel-head"><span className="panel-title">How the example thinks, step by step</span></div>
      <Flowchart nodes={topic.flow} />
    </section>}

    {step === 'quiz' && <section className="lesson-card" aria-label="Quiz">
      <Quiz questions={topic.mcq} onDone={onQuiz} doneLabel={`Next lesson: ${nextLabel}`} onNext={next} onAsk={question => setAsk({ prompt: quizPrompt(question), lessonNote: question.why })} />
    </section>}

    {step !== 'quiz' && <div className="lesson-nav">
      {at > 0 ? <button type="button" className="secondary" onClick={() => go(steps[at - 1])}><ArrowLeft size={15} /> Back</button> : prev ? <button type="button" className="secondary" onClick={prev}><ArrowLeft size={15} /> Previous lesson</button> : <span />}
      <button type="button" className="action" onClick={() => go(steps[at + 1])}>{steps[at + 1] === 'quiz' ? 'Answer a question' : `Next: ${STEP_LABEL[steps[at + 1]]}`} <ArrowRight size={15} /></button>
    </div>}
    {step === 'quiz' && <div className="lesson-nav">
      <button type="button" className="secondary" onClick={() => go(steps[at - 1])}><ArrowLeft size={15} /> Back</button>
      <button type="button" className="text-button" onClick={next}>Skip to {nextLabel} <ArrowRight size={15} /></button>
    </div>}

    <details className="lesson-ask" open={ask ? true : undefined}><summary><Sparkles size={15} /> Stuck? Ask the AI about this lesson</summary>
      <AskAi key={topic.id} context={`Course: ${track.title}. Topic: ${topic.title}.\nExample code:\n${topic.example.code.slice(0, 1500)}`} model={model} hasModel={hasModel} onOpenSettings={onOpenSettings} onActivity={onActivity} seed={ask} /></details>
  </article>
}

function TryIt({ code, language, sampleHtml }: { code: string; language: string; sampleHtml?: string }) {
  // A CSS lesson edits CSS against a page of HTML; an HTML lesson edits the page itself, with an optional CSS area.
  const cssLesson = language === 'css' && !/^\s*</.test(code)
  const startHtml = cssLesson ? (sampleHtml ?? DEFAULT_CSS_SAMPLE) : code
  const startCss = cssLesson ? code : ''
  const [html, setHtml] = useState(startHtml)
  const [css, setCss] = useState(startCss)
  const [shown, setShown] = useState(() => previewPage(startHtml, startCss))
  useEffect(() => {
    const timer = window.setTimeout(() => setShown(previewPage(html, css)), 350)
    return () => window.clearTimeout(timer)
  }, [html, css])
  const changed = html !== startHtml || css !== startCss
  const reset = () => { setHtml(startHtml); setCss(startCss); setShown(previewPage(startHtml, startCss)) }
  const editor = (label: string, value: string, set: (text: string) => void) => <label className="learn-try-editor"><span className="learn-try-label">{label}</span>
    <textarea aria-label={`${label} code`} spellCheck={false} value={value} onChange={event => set(event.target.value)} rows={Math.min(14, Math.max(5, value.split('\n').length + 1))} /></label>
  return <div className="learn-try">
    <div className="panel-head"><span className="panel-title">Try it yourself</span>
      <span className="learn-try-actions">{changed && <button type="button" className="text-button" onClick={reset}><RotateCcw size={13} /> Reset</button>}
        <button type="button" className="secondary" onClick={() => setShown(previewPage(html, css))}><Play size={14} /> Run</button></span></div>
    <p className="muted learn-try-note">{cssLesson ? 'Edit the HTML page and the CSS, and the preview updates as you type.' : 'Edit the code and the preview updates as you type.'} Scripts and other local files do not run here.</p>
    <div className="learn-try-editors">
      {editor('HTML', html, setHtml)}
      {cssLesson ? editor('CSS', css, setCss) : <details className="learn-try-css" open={css.trim() ? true : undefined}><summary>Add CSS (optional)</summary>{editor('CSS', css, setCss)}</details>}
    </div>
    {/* No allow-scripts: the preview renders HTML and CSS only, isolated from the app. */}
    <iframe className="learn-preview" title="Result of your code" sandbox="" srcDoc={shown} />
  </div>
}

function Flowchart({ nodes }: { nodes: FlowNode[] }) {
  return <ol className="learn-flow" aria-label="Flowchart, top to bottom">
    {nodes.map((node, i) => <li key={i} className={`flow-${node.kind}`}>
      <div className="flow-box"><span className="sr-only">{node.kind}: </span>{node.text}</div>
      {node.kind === 'decision' && <div className="flow-branches"><span className="flow-yes">Yes → {node.yes}</span><span className="flow-no">No → {node.no}</span></div>}
    </li>)}
  </ol>
}

function quizPrompt(question: Mcq) {
  return `Explain the answer to this question: ${question.q}\nCorrect answer: ${question.options[question.answer]}\nReason: ${question.why}`
}

function Quiz({ questions, onDone, doneLabel, onNext, onAsk }: { questions: (Mcq & { source?: string; example?: string })[]; onDone: (score: number, total: number) => void; doneLabel?: string; onNext?: () => void; onAsk: (question: Mcq) => void }) {
  const [index, setIndex] = useState(0)
  const [chosen, setChosen] = useState<(number | null)[]>(() => questions.map(() => null))
  const [finished, setFinished] = useState(false)
  const letters = 'ABCD'
  const question = questions[index]
  const picked = chosen[index]
  const answered = picked !== null
  const score = chosen.filter((value, i) => value === questions[i].answer).length
  const choose = (option: number) => { if (!answered) setChosen(current => current.map((value, i) => i === index ? option : value)) }
  const advance = () => {
    if (index < questions.length - 1) setIndex(index + 1)
    else { setFinished(true); onDone(score, questions.length) }
  }
  const restart = () => { setChosen(questions.map(() => null)); setIndex(0); setFinished(false) }
  if (finished) return <div className={`learn-score ${score >= Math.min(PASS_TOPIC, questions.length) ? 'ok' : 'bad'}`} role="status">
    <strong>{score} of {questions.length} correct.</strong>
    {onNext && <span>{score >= PASS_TOPIC ? 'Lesson passed. Well done!' : `You need ${PASS_TOPIC} to pass. Read the explanations and try again.`}</span>}
    <span className="learn-score-actions"><button type="button" className="secondary" onClick={restart}><RotateCcw size={14} /> Try again</button>
      {onNext && doneLabel && score >= PASS_TOPIC && <button type="button" className="action" onClick={onNext}>{doneLabel} <ArrowRight size={15} /></button>}</span>
  </div>
  return <div className="stack learn-quiz">
    <div className="quiz-progress" aria-label={`Question ${index + 1} of ${questions.length}`}>{questions.map((_, i) => <span key={i} className={`${i === index ? 'now' : ''} ${chosen[i] === null ? '' : chosen[i] === questions[i].answer ? 'right' : 'wrong'}`} />)}<small className="muted">Question {index + 1} of {questions.length}</small></div>
    <fieldset className="learn-mcq" key={index}>
      <legend><span className="learn-qn">{index + 1}</span>{question.q}{question.source && <small className="muted">{question.source}</small>}</legend>
      {/* Outside its lesson, a question such as "What does the example print?" needs the example beside it. */}
      {question.example && <details className="learn-context"><summary>Show the lesson example</summary><pre>{question.example}</pre></details>}
      {question.options.map((option, oi) => {
        const state = !answered ? '' : oi === question.answer ? 'right' : picked === oi ? 'wrong' : ''
        return <label key={oi} className={`learn-option ${picked === oi ? 'chosen' : ''} ${state}`}>
          <input type="radio" name={`q${index}-${question.q.slice(0, 24)}`} checked={picked === oi} disabled={answered} onChange={() => choose(oi)} />
          <span className="learn-letter">{letters[oi]}</span><span className="learn-option-text">{option}</span>
          {state === 'right' && <Check size={15} />}{state === 'wrong' && <X size={15} />}
        </label>
      })}
      {answered && <div className={`learn-why ${picked === question.answer ? 'ok' : 'bad'}`}>
        <p>{picked === question.answer ? 'Correct! ' : `Not quite. The answer is ${letters[question.answer]}. `}{question.why}</p>
        <button type="button" className="text-button" onClick={() => onAsk(question)}><Sparkles size={13} /> Ask AI</button>
      </div>}
    </fieldset>
    {answered && <button type="button" className="action quiz-next" autoFocus onClick={advance}>{index < questions.length - 1 ? 'Next question' : 'See my result'} <ArrowRight size={15} /></button>}
  </div>
}

const TUTOR = 'You are the coding tutor inside Prism, an offline study app for Indian Computer Science students. Explain in simple English, step by step, in under 180 words. Use a tiny code snippet only if it helps. Be accurate; if you are not sure, say so.'

function useTutor(model: string, hasModel: boolean, onActivity?: (busy: boolean) => void) {
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const clear = () => { setAnswer(''); setError('') }
  const run = async (system: string, user: string) => {
    clear()
    if (!hasModel) {
      setError('Install an AI model in Settings > Content & models.')
      return
    }
    setBusy(true); onActivity?.(true)
    try {
      const reply = (await localChat(model, [{ role: 'system', content: system }, { role: 'user', content: user }])).trim()
      if (!reply) throw new Error('The local AI returned an empty answer. Try asking again.')
      setAnswer(reply)
    } catch (reason) { setError(errorMessage(reason, 'The local AI could not answer. Check the AI model in Settings.')) }
    finally { setBusy(false); onActivity?.(false) }
  }
  return { answer, busy, error, run, clear }
}

function AskAi({ context, model, hasModel, onOpenSettings, onActivity, seed }: { context: string; model: string; hasModel: boolean; onOpenSettings?: () => void; onActivity?: (busy: boolean) => void; seed?: TutorQuestion }) {
  const [question, setQuestion] = useState('')
  const tutor = useTutor(model, hasModel, onActivity)
  useEffect(() => { if (seed) { setQuestion(seed.prompt); document.getElementById('learn-ask')?.focus() } }, [seed])
  const submit = () => {
    const q = question.trim()
    if (!q || tutor.busy) return
    const note = q === seed?.prompt ? seed.lessonNote : undefined
    const system = note ? `${TUTOR} Use this verified lesson explanation as the basis for your answer and keep its facts unchanged.\n${note}` : TUTOR
    tutor.run(system, `${context}\n\nStudent question: ${q}`)
  }
  return <section className="panel stack learn-ask" aria-label="Ask AI">
    <div className="panel-head"><span className="panel-title"><Sparkles size={15} /> Ask AI</span><span className="muted">Runs on this PC</span></div>
    {!hasModel && (
      <div className="missing-banner" role="status">
        <span>Install an AI model in Settings &gt; Content &amp; models.</span>
        {onOpenSettings && <button type="button" className="secondary" onClick={onOpenSettings}>Open Settings</button>}
      </div>
    )}
    <div className="learn-ask-row">
      <input id="learn-ask" aria-label="Your question" placeholder="What would you like explained?" value={question}
        onChange={event => setQuestion(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') submit() }} />
      <button type="button" className="action" disabled={!question.trim() || tutor.busy} onClick={submit}>{tutor.busy ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />} {tutor.busy ? 'Thinking…' : 'Ask'}</button>
    </div>
    {tutor.error && <p className="error" role="alert">{tutor.error}</p>}
    {tutor.answer && <div className="learn-answer" role="status">{tutor.answer}</div>}
  </section>
}

function InterviewView({ track, level, model, hasModel, onOpenSettings, onActivity, onBack, onFinish }: {
  track: Track; level: LevelId; model: string; hasModel: boolean; onOpenSettings?: () => void; onActivity?: (busy: boolean) => void; onBack: () => void; onFinish: (known: number, total: number) => void
}) {
  const questions = track.levels[level].interview
  const [index, setIndex] = useState(0)
  const [draft, setDraft] = useState('')
  const [revealed, setRevealed] = useState(false)
  const [marks, setMarks] = useState<boolean[]>([])
  const tutor = useTutor(model, hasModel, onActivity)
  const finished = marks.length === questions.length
  const known = marks.filter(Boolean).length
  const passed = known / questions.length >= PASS_INTERVIEW
  const item = questions[index]
  const mark = (knew: boolean) => {
    tutor.clear()
    const next = [...marks, knew]
    setMarks(next)
    if (next.length === questions.length) onFinish(next.filter(Boolean).length, questions.length)
    else { setIndex(index + 1); setDraft(''); setRevealed(false) }
  }
  const restart = () => { setIndex(0); setDraft(''); setRevealed(false); setMarks([]) }
  return <div className="stack learn-interview">
    <button type="button" className="text-button" onClick={onBack}><ArrowLeft size={15} /> {track.title} · {LEVEL_NAME[level]}</button>
    <div className="page-heading"><div className="tool-icon violet"><ListChecks size={24} /></div><div><h1>{LEVEL_NAME[level]} interview</h1><p>Answer like you would in a real interview, then compare with the model answer and mark yourself honestly. Know {Math.ceil(questions.length * PASS_INTERVIEW)} of {questions.length} to pass.</p></div></div>
    {!finished ? <div className="panel stack">
      <div className="learn-meter" aria-label={`Question ${index + 1} of ${questions.length}`}><span style={{ width: `${(index / questions.length) * 100}%` }} /></div>
      <small className="muted">Question {index + 1} of {questions.length}</small>
      <h2 className="learn-interview-q">{item.q}</h2>
      <textarea aria-label="Your answer" placeholder="Type your answer (optional), or say it out loud." value={draft} onChange={event => setDraft(event.target.value)} rows={4} disabled={revealed} />
      {!revealed ? <button type="button" className="action" onClick={() => setRevealed(true)}>Show model answer</button> : <>
        <div className="learn-model-answer"><span className="panel-title">Model answer</span><p>{item.answer}</p></div>
        <div className="stack">
          <button type="button" className="secondary" disabled={tutor.busy} onClick={() => {
            const prompt = `Interview question (${track.title}, ${LEVEL_NAME[level]}): ${item.q}\nModel answer: ${item.answer}`
            const student = draft.trim().slice(0, 1500)
            tutor.run(TUTOR, student
              ? `${prompt}\nStudent answer: ${student}\n\nCompare the student's answer with the model answer. Say what is right, what is missing or wrong, and give one tip. Be kind and brief.`
              : `${prompt}\n\nExplain the model answer in simple terms and include a small example.`)
          }}>
            {tutor.busy ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />} {tutor.busy ? 'Thinking…' : draft.trim() ? 'Ask AI to check my answer' : 'Ask AI to explain'}</button>
          {!hasModel && (
            <div className="missing-banner" role="status">
              <span>Install an AI model in Settings &gt; Content &amp; models.</span>
              {onOpenSettings && <button type="button" className="secondary" onClick={onOpenSettings}>Open Settings</button>}
            </div>
          )}
          {tutor.error && <p className="error" role="alert">{tutor.error}</p>}
          {tutor.answer && <div className="learn-answer" role="status">{tutor.answer}</div>}
        </div>
        <div className="learn-mark"><span>Did you know this?</span>
          <button type="button" className="secondary" disabled={tutor.busy} onClick={() => mark(false)}><X size={15} /> Need practice</button>
          <button type="button" className="action" disabled={tutor.busy} onClick={() => mark(true)}><Check size={15} /> I knew it</button></div>
      </>}
    </div> : <div className={`panel stack learn-result ${passed ? 'ok' : 'bad'}`} role="status">
      <h2>{passed ? <><Trophy size={20} /> Interview passed</> : 'Not yet. Keep practising.'}</h2>
      <p>You knew {known} of {questions.length}. {passed ? (LEVELS.indexOf(level) < LEVELS.length - 1 ? 'The Intermediate level is now unlocked.' : `You finished ${track.title}.`) : `You need ${Math.ceil(questions.length * PASS_INTERVIEW)} to pass. Revise these, then retake the interview:`}</p>
      {marks.some(value => !value) && <ul className="learn-revise">{questions.filter((_, i) => !marks[i]).map(question => <li key={question.q}>{question.q}</li>)}</ul>}
      <div className="learn-score-actions"><button type="button" className="secondary" onClick={restart}><RotateCcw size={14} /> Retake</button><button type="button" className="action" onClick={onBack}>Back to topics <ArrowRight size={15} /></button></div>
    </div>}
  </div>
}

function Daily({ progress, model, hasModel, onOpenSettings, onActivity, onBack, onFinish }: { progress: Progress; model: string; hasModel: boolean; onOpenSettings?: () => void; onActivity?: (busy: boolean) => void; onBack: () => void; onFinish: (score: number, total: number) => void }) {
  const [questions, setQuestions] = useState<DailyQuestion[] | null>(null)
  const [error, setError] = useState('')
  const [ask, setAsk] = useState<TutorQuestion>()
  const studiedTracks = useMemo(() => [...new Set(Object.keys(progress.topics).map(key => key.split('/')[0]))].filter(id => loaderFor(id)), [progress.topics])
  useEffect(() => {
    let live = true
    Promise.all(studiedTracks.map(loadTrack))
      .then(tracks => { if (live) setQuestions(dailyQuestions(tracks, progress, new Date())) }, reason => { if (live) setError(errorMessage(reason, 'The daily interview could not be prepared.')) })
    return () => { live = false }
    // Build once per visit; recording today's score must not reshuffle the questions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const history = progress.daily.slice(-7).reverse()
  return <div className="stack learn-daily-view">
    <button type="button" className="text-button" onClick={onBack}><ArrowLeft size={15} /> All courses</button>
    <div className="page-heading"><div className="tool-icon violet"><Flame size={24} /></div><div><h1>Today's interview</h1><p>A short end-of-day check on what you studied. Topics from today come first.</p></div></div>
    {error && <p className="error" role="alert">{error}</p>}
    {!questions && !error && <Loading />}
    {questions && questions.length === 0 && <p className="panel empty">Finish at least one topic quiz first. Your daily interview is built from what you studied.</p>}
    {questions && questions.length > 0 && <div className="panel"><Quiz questions={questions} onDone={onFinish} onAsk={question => setAsk({ prompt: quizPrompt(question), lessonNote: question.why })} /></div>}
    {ask && <AskAi context="Today's interview" model={model} hasModel={hasModel} onOpenSettings={onOpenSettings} onActivity={onActivity} seed={ask} />}
    {history.length > 0 && <div className="panel stack"><span className="panel-title">Your last {history.length} day{history.length === 1 ? '' : 's'}</span>
      <ul className="learn-history">{history.map(item => <li key={item.date}><span>{item.date}</span><span className="learn-history-bar"><span style={{ width: `${(item.score / Math.max(1, item.total)) * 100}%` }} /></span><strong>{item.score}/{item.total}</strong></li>)}</ul></div>}
  </div>
}
