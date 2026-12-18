import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Brain,
  CalendarDays,
  Check,
  Cpu,
  Download,
  FileText,
  GraduationCap,
  HardDrive,
  LayoutGrid,
  Sparkles,
  Timer,
  TriangleAlert,
} from 'lucide-react'
import { formatBytes, packTotalBytes, type ContentManifest, type ContentPack } from './contentManifest'
import type { ContentState, DownloadTarget } from './contentClient'
import {
  buildTourPlan,
  fieldItems,
  initialTourChoices,
  interestGroups,
  modelShortName,
  packBlurb,
  ramLabel,
  recommendedModelForPc,
  switchField,
  tierTooHeavy,
  TIER_WORDS,
  TOUR_STEPS,
  WELCOME_SLIDES,
  type TourStep,
} from './tourFlow'
import { Logo } from './Logo'

type TutorialProps = {
  manifest: ContentManifest
  state: ContentState
  startStep: TourStep
  /** A download is already running (only possible when the tour is replayed). */
  downloading: boolean
  onSkip: () => void
  onFinish: (targets: DownloadTarget[], prefs: { selectedModelId: string | null; selectedFieldIds: string[] }) => void
}

const STEP_NAMES: Record<TourStep, string> = {
  welcome: 'Welcome',
  model: 'AI model',
  field: 'Your field',
  interests: 'Interests',
  finish: 'Finish',
}

/** Shorter, friendlier names for the field cards. */
const FIELD_NAMES: Record<string, string> = { general: 'General / other' }

const SLIDES: Array<{ icon: ReactNode; tone: string; title: string; text: string; chips: string[]; where: string }> = [
  {
    icon: <LayoutGrid size={34} />,
    tone: 'sky',
    title: '51 file tools that work offline',
    text: 'Join or split PDFs, cut videos, resize photos, turn a photo into text and convert files. Your files never leave this PC.',
    chips: ['Merge PDF', 'Trim Media', 'Resize Images', 'Photo to Text (OCR)', 'CSV ↔ Excel', 'Compress Video'],
    where: 'Tools hub',
  },
  {
    icon: <GraduationCap size={34} />,
    tone: 'emerald',
    title: 'Learn to code',
    text: 'Ten beginner courses are already inside Prism, with small lessons, examples and quizzes. Nothing to download.',
    chips: ['HTML', 'CSS', 'JavaScript', 'Python', 'Java', 'C', 'C++', 'SQL', 'React', 'Excel'],
    where: 'Learn to code',
  },
  {
    icon: <BookOpen size={34} />,
    tone: 'violet',
    title: 'Study with AI',
    text: 'Ask a question. The AI answers from your notes, your PDFs and the libraries you download. It works with Wi-Fi off. You pick the AI model in the next step.',
    chips: ['Ask about your notes', 'Explain a topic', 'Check your answer'],
    where: 'Study tutor',
  },
  {
    icon: <CalendarDays size={34} />,
    tone: 'rose',
    title: 'Write, plan and focus',
    text: 'Write notes and reports in the Document editor, plan your day with reminders, and study in short focus sessions.',
    chips: ['Document editor', 'Daily planner', 'Focus timer'],
    where: 'Document editor · Daily planner · Focus timer',
  },
]

const SLIDE_SMALL_ICONS = [LayoutGrid, GraduationCap, BookOpen, FileText]

export function Tutorial({ manifest, state, startStep, downloading, onSkip, onFinish }: TutorialProps) {
  // Choices are read once when the tour opens; later state changes must not reset what the user ticked.
  const [initial] = useState(() => initialTourChoices(manifest, state))
  const [step, setStep] = useState<TourStep>(startStep)
  const [slide, setSlide] = useState(0)
  const [modelId, setModelId] = useState(initial.modelId)
  const [fieldId, setFieldId] = useState<string | null>(initial.fieldId)
  const [picked, setPicked] = useState<string[]>(initial.packIds)
  const heading = useRef<HTMLHeadingElement>(null)
  const body = useRef<HTMLDivElement>(null)

  const stepIndex = TOUR_STEPS.indexOf(step)
  const installedPacks = useMemo(() => new Set(state.installedPacks.map(p => p.id)), [state.installedPacks])
  const installedModels = useMemo(() => new Set(state.installedModels.map(m => m.id)), [state.installedModels])
  const recommended = recommendedModelForPc(manifest, state.totalRamBytes)
  const plan = useMemo(() => buildTourPlan(manifest, state, modelId, picked), [manifest, state, modelId, picked])
  const items = useMemo(() => fieldItems(manifest, fieldId), [manifest, fieldId])
  const groups = useMemo(() => interestGroups(manifest, fieldId), [manifest, fieldId])

  useEffect(() => {
    body.current?.scrollTo?.(0, 0)
    heading.current?.focus()
  }, [step, slide])

  const go = (next: TourStep) => setStep(next)
  const back = () => {
    if (step === 'welcome') setSlide(s => Math.max(0, s - 1))
    else go(TOUR_STEPS[stepIndex - 1])
  }
  const next = () => {
    if (step === 'welcome' && slide < WELCOME_SLIDES - 1) setSlide(s => s + 1)
    else if (stepIndex < TOUR_STEPS.length - 1) go(TOUR_STEPS[stepIndex + 1])
  }
  const toggle = (id: string) => setPicked(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]))
  const chooseField = (id: string) => {
    setPicked(prev => switchField(manifest, prev, fieldId, id))
    setFieldId(id)
  }
  const finish = () =>
    onFinish(plan.targets, { selectedModelId: modelId || null, selectedFieldIds: fieldId ? [fieldId] : [] })

  const packRow = (pack: ContentPack) => {
    const installed = installedPacks.has(pack.id)
    const checked = installed || picked.includes(pack.id)
    return (
      <label key={pack.id} className={`tour-item ${checked ? 'checked' : ''}`} data-pack-id={pack.id}>
        <input type="checkbox" checked={checked} disabled={installed} onChange={() => toggle(pack.id)} />
        <span className="tour-item-copy">
          <span className="tour-item-top">
            <strong>{pack.label}</strong>
            {installed ? <span className="status-badge ok"><Check size={12} /> Installed</span> : <span className="size-pill">{formatBytes(packTotalBytes(pack))}</span>}
          </span>
          <small className="muted">{packBlurb(pack)}</small>
        </span>
      </label>
    )
  }

  const pickedOf = (list: ContentPack[]) => list.filter(p => picked.includes(p.id) && !installedPacks.has(p.id))
  const bytesOf = (list: ContentPack[]) => list.reduce((sum, p) => sum + packTotalBytes(p), 0)

  let content: ReactNode
  if (step === 'welcome') {
    const s = SLIDES[slide]
    content = (
      <div className="tour-slide" data-slide={slide + 1}>
        <div className={`tour-slide-icon tool-icon ${s.tone}`}>{s.icon}</div>
        <p className="tour-kicker">{slide === 0 ? 'Welcome to Prism' : `What Prism can do · ${slide + 1} of ${WELCOME_SLIDES}`}</p>
        <h1 ref={heading} tabIndex={-1}>{s.title}</h1>
        <p className="tour-lead">{s.text}</p>
        <div className="tour-chips">{s.chips.map(c => <span key={c} className="tour-chip">{c}</span>)}</div>
        <p className="tour-where">
          <span>Try it later:</span> find <strong>{s.where}</strong> in the menu on the left.
        </p>
        <div className="tour-slide-dots" aria-label={`Slide ${slide + 1} of ${WELCOME_SLIDES}`}>
          {SLIDES.map((_, i) => {
            const Icon = SLIDE_SMALL_ICONS[i]
            return (
              <button
                key={i}
                type="button"
                className={i === slide ? 'active' : ''}
                aria-label={`Show slide ${i + 1}`}
                aria-current={i === slide ? 'step' : undefined}
                onClick={() => setSlide(i)}
              >
                <Icon size={14} />
              </button>
            )
          })}
        </div>
      </div>
    )
  } else if (step === 'model') {
    content = (
      <div className="tour-step stack">
        <div className="tour-step-head">
          <h1 ref={heading} tabIndex={-1}>Choose your AI model</h1>
          <p className="tour-lead">
            The AI model answers your questions in Study, Learn and AI writing. <strong>Bigger</strong> = better answers but slower.{' '}
            <strong>Smaller</strong> = faster, simpler answers.
          </p>
          <span className="size-pill tour-ram"><Cpu size={12} /> {ramLabel(state.totalRamBytes)}</span>
        </div>
        <div className="tour-model-grid" role="radiogroup" aria-label="AI model">
          {manifest.models.map(model => {
            const words = TIER_WORDS[model.tier]
            const heavy = tierTooHeavy(model.tier, state.totalRamBytes)
            const selected = modelId === model.id
            return (
              <label key={model.id} className={`tour-model ${selected ? 'checked' : ''}`} data-model-id={model.id}>
                <input type="radio" name="tour-model" checked={selected} onChange={() => setModelId(model.id)} />
                <span className="tour-model-copy">
                  <span className="tour-item-top">
                    <strong>{words.title}</strong>
                    {model.id === recommended && <span className="status-badge ok">Recommended for this PC</span>}
                    {installedModels.has(model.id) && <span className="status-badge ok"><Check size={12} /> Installed</span>}
                  </span>
                  <small className="muted">Model: {modelShortName(model.label)}</small>
                  <span className="tour-model-facts">
                    <span><Brain size={13} /> {words.quality}</span>
                    <span><Timer size={13} /> {words.speed}</span>
                    <span><Download size={13} /> {formatBytes(model.bytes)} download</span>
                    <span><Cpu size={13} /> {words.ram}</span>
                  </span>
                  <span className="tour-stars" aria-label={`Answer quality ${words.stars} of 3`}>
                    <small className="muted" aria-hidden="true">Answer quality</small>
                    {[1, 2, 3].map(n => <i key={n} className={n <= words.stars ? 'on' : ''} />)}
                  </span>
                  {heavy && (
                    <span className="tour-warn"><TriangleAlert size={13} /> This PC has less memory than this needs. It may be very slow.</span>
                  )}
                </span>
              </label>
            )
          })}
          <label className={`tour-model ${modelId === '' ? 'checked' : ''}`} data-model-id="none">
            <input type="radio" name="tour-model" checked={modelId === ''} onChange={() => setModelId('')} />
            <span className="tour-model-copy">
              <span className="tour-item-top"><strong>No AI for now</strong></span>
              <small className="muted">Nothing to download</small>
              <span className="tour-model-facts">
                <span><Check size={13} /> Tools and Learn still work</span>
                <span><Sparkles size={13} /> Add an AI model later in Capabilities</span>
              </span>
            </span>
          </label>
        </div>
      </div>
    )
  } else if (step === 'field') {
    const all = [...items.libraries, ...items.topics]
    content = (
      <div className="tour-step stack">
        <div className="tour-step-head">
          <h1 ref={heading} tabIndex={-1}>What do you study?</h1>
          <p className="tour-lead">Pick your subject. We will tick the offline libraries that help with it. Untick anything you don't want.</p>
        </div>
        <div className="tour-field-grid" role="radiogroup" aria-label="Your field">
          {manifest.fields.map(field => (
            <label key={field.id} className={`tour-field ${fieldId === field.id ? 'checked' : ''}`} data-field-id={field.id}>
              <input type="radio" name="tour-field" checked={fieldId === field.id} onChange={() => chooseField(field.id)} />
              <strong>{FIELD_NAMES[field.id] ?? field.label}</strong>
            </label>
          ))}
        </div>
        {fieldId ? (
          <div className="stack tour-field-items">
            {items.libraries.length > 0 && (
              <div className="tour-group" role="group" aria-label="Libraries for your field">
                <div className="tour-group-head">
                  <span className="library-subject">Libraries for your field</span>
                  <span className="muted">{formatBytes(bytesOf(pickedOf(items.libraries)))} ticked</span>
                </div>
                <div className="tour-item-grid">{items.libraries.map(packRow)}</div>
              </div>
            )}
            {items.topics.length > 0 && (
              <div className="tour-group" role="group" aria-label="Wikipedia study topics">
                <div className="tour-group-head">
                  <span className="library-subject">Wikipedia study topics</span>
                  <span className="muted">{formatBytes(bytesOf(pickedOf(items.topics)))} ticked</span>
                </div>
                <div className="tour-item-grid">{items.topics.map(packRow)}</div>
              </div>
            )}
            <p className="muted tour-small">
              {pickedOf(all).length} of {all.length} items ticked · {formatBytes(bytesOf(pickedOf(all)))}
            </p>
          </div>
        ) : (
          <p className="muted tour-small">Not sure? Pick “General / other”. You can also press Next and choose later.</p>
        )}
      </div>
    )
  } else if (step === 'interests') {
    const sections: Array<[string, ContentPack[]]> = [
      ['Hobbies & interests', groups.interests],
      ['General knowledge & nature', groups.general],
      ['More school subjects', groups.moreStudy],
    ]
    content = (
      <div className="tour-step stack">
        <div className="tour-step-head">
          <h1 ref={heading} tabIndex={-1}>Your hobbies & interests</h1>
          <p className="tour-lead">Add Wikipedia topics you enjoy. Each one works offline once it is downloaded. Pick as few or as many as you like.</p>
        </div>
        <div className="tour-banner" role="note">
          <Sparkles size={16} /> <span>The AI learns from every topic you download — it gives more accurate answers about it.</span>
        </div>
        {sections.map(([title, list]) =>
          list.length ? (
            <div key={title} className="tour-group" role="group" aria-label={title}>
              <div className="tour-group-head">
                <span className="library-subject">{title}</span>
                <span className="muted">{formatBytes(bytesOf(pickedOf(list)))} ticked</span>
              </div>
              <div className="tour-item-grid">{list.map(packRow)}</div>
            </div>
          ) : null,
        )}
      </div>
    )
  } else {
    const modelLine = plan.model
      ? `${TIER_WORDS[plan.model.tier].title} (${modelShortName(plan.model.label)})`
      : 'No AI model for now'
    content = (
      <div className="tour-step stack">
        <div className="tour-step-head">
          <h1 ref={heading} tabIndex={-1}>All set? Here is your plan</h1>
          <p className="tour-lead">Check your choices. Press Back to change anything.</p>
        </div>
        <div className="tour-summary panel" aria-label="Your choices">
          <div className="wizard-totals tour-totals">
            <div><Download size={15} /> <span className="muted">To download</span> <strong>{formatBytes(plan.downloadBytes)}</strong></div>
            <div><HardDrive size={15} /> <span className="muted">Free on this PC</span> <strong>{formatBytes(state.freeDiskBytes)}</strong></div>
          </div>
          <div className="tour-summary-row">
            <span className="plan-label">AI model</span>
            <span className="tour-summary-value">
              <strong>{modelLine}</strong>
              {plan.model && (
                <span className="size-pill">{plan.modelInstalled ? 'Installed' : formatBytes(plan.model.bytes)}</span>
              )}
            </span>
          </div>
          <div className="tour-summary-row">
            <span className="plan-label">Your field</span>
            <span className="tour-summary-value">
              <strong>{fieldId ? FIELD_NAMES[fieldId] ?? manifest.fields.find(f => f.id === fieldId)?.label : 'Not chosen'}</strong>
            </span>
          </div>
          <div className="tour-summary-row tour-summary-list">
            <span className="plan-label">Libraries and topics ({plan.packs.length})</span>
            {plan.packs.length === 0 ? (
              <span className="muted">Nothing ticked.</span>
            ) : (
              <ul className="plan-list">
                {plan.packs.map(p => (
                  <li key={p.id}>
                    <span>{p.label}</span>
                    <span className="size-pill">{installedPacks.has(p.id) ? 'Installed' : formatBytes(packTotalBytes(p))}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        {!plan.fits && (
          <p className="error" role="alert">
            Not enough free space: you need {formatBytes(plan.downloadBytes)} and this PC has {formatBytes(state.freeDiskBytes)} free.
            Press Back and untick something, or choose a smaller AI model.
          </p>
        )}
        {downloading && (
          <p className="missing-banner" role="status">A download is already running. Wait for it to finish, or pause it in Capabilities.</p>
        )}
        <ul className="tour-notes">
          <li>Downloads need the internet once. After that everything works with Wi-Fi off.</li>
          <li>Downloads keep going in the background while you use Prism.</li>
          <li>You can pause, add or remove anything later in <strong>Capabilities</strong>.</li>
        </ul>
      </div>
    )
  }

  const isLast = step === 'finish'
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label="Prism setup">
      <div className="tour-frame">
        <header className="tour-header">
          <div className="tour-brand">
            <span className="brand-mark"><Logo /></span>
            <span><strong>Prism setup</strong><small>Step {stepIndex + 1} of {TOUR_STEPS.length}: {STEP_NAMES[step]}</small></span>
          </div>
          <ol className="tour-dots" aria-label="Setup steps">
            {TOUR_STEPS.map((s, i) => (
              <li key={s} className={i === stepIndex ? 'active' : i < stepIndex ? 'done' : ''} aria-current={i === stepIndex ? 'step' : undefined}>
                <i>{i < stepIndex ? <Check size={11} /> : i + 1}</i>
                <span>{STEP_NAMES[s]}</span>
              </li>
            ))}
          </ol>
          <button type="button" className="text-button tour-skip" onClick={onSkip}>Skip setup</button>
        </header>
        <div className="tour-body" ref={body}>{content}</div>
        <footer className="tour-footer">
          <button type="button" className="secondary" onClick={back} disabled={step === 'welcome' && slide === 0}>
            <ArrowLeft size={15} /> Back
          </button>
          <span className="tour-footer-note muted">
            {step === 'welcome'
              ? 'You can change all of this later.'
              : `${isLast ? '' : 'So far: '}${plan.targets.length} item${plan.targets.length === 1 ? '' : 's'} · ${formatBytes(plan.downloadBytes)} to download`}
          </span>
          {isLast ? (
            <button type="button" className="action" onClick={finish} disabled={!plan.fits || (downloading && plan.targets.length > 0)}>
              {plan.targets.length > 0 ? <><Download size={15} /> Start downloads</> : <><Check size={15} /> Finish</>}
            </button>
          ) : (
            <button type="button" className="action" onClick={next}>
              Next <ArrowRight size={15} />
            </button>
          )}
        </footer>
      </div>
    </div>
  )
}
