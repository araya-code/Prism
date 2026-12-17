export type Phase = 'focus' | 'short' | 'long'
export type TimerSettings = Record<Phase, number> // minutes
export type TimerState = {
  settings: TimerSettings
  phase: Phase
  /** Milliseconds left while paused. */
  remaining: number
  /** Clock time when a running phase ends; null while paused. */
  endsAt: number | null
  /** Focus sessions finished since the last long break. */
  streak: number
  day: string
  completedToday: number
}

export const phaseNames: Record<Phase, string> = { focus: 'Focus', short: 'Short break', long: 'Long break' }
export const settingLimits: Record<Phase, number> = { focus: 180, short: 60, long: 60 }
const defaultSettings: TimerSettings = { focus: 25, short: 5, long: 15 }
const MINUTE = 60_000

export const dayOf = (now: number) => {
  const date = new Date(now)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const whole = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : fallback

/** Rebuilds the timer from saved data, replacing anything missing or damaged. */
export function restoreTimer(saved: unknown, now: number): TimerState {
  const raw = (saved && typeof saved === 'object' ? saved : {}) as Partial<TimerState>
  const given = (raw.settings && typeof raw.settings === 'object' ? raw.settings : {}) as Partial<TimerSettings>
  const settings = { ...defaultSettings }
  for (const key of ['focus', 'short', 'long'] as const) settings[key] = whole(given[key], 1, settingLimits[key], settings[key])
  const phase: Phase = raw.phase === 'short' || raw.phase === 'long' ? raw.phase : 'focus'
  const length = settings[phase] * MINUTE
  const remaining = typeof raw.remaining === 'number' && raw.remaining > 0 && raw.remaining <= length ? raw.remaining : length
  // A clock change could otherwise leave a phase that takes hours to end.
  const endsAt = typeof raw.endsAt === 'number' && raw.endsAt - now <= length ? raw.endsAt : null
  const day = dayOf(now)
  return { settings, phase, remaining, endsAt, streak: whole(raw.streak, 0, 3, 0), day, completedToday: raw.day === day ? whole(raw.completedToday, 0, 1000, 0) : 0 }
}

export const timeLeft = (state: TimerState, now: number) => state.endsAt === null ? state.remaining : Math.max(0, state.endsAt - now)
export const startTimer = (state: TimerState, now: number): TimerState => state.endsAt === null ? { ...state, endsAt: now + state.remaining } : state
export const pauseTimer = (state: TimerState, now: number): TimerState => state.endsAt === null ? state : { ...state, remaining: Math.max(1, timeLeft(state, now)), endsAt: null }
export const choosePhase = (state: TimerState, phase: Phase): TimerState => ({ ...state, phase, remaining: state.settings[phase] * MINUTE, endsAt: null })

/** Changes a length. A phase that has not started yet takes the new length at once. */
export function changeSetting(state: TimerState, key: Phase, minutes: number): TimerState {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > settingLimits[key]) {
    throw new Error(`${phaseNames[key]} must be a whole number from 1 to ${settingLimits[key]} minutes.`)
  }
  const settings = { ...state.settings, [key]: minutes }
  if (key !== state.phase || state.endsAt !== null) return { ...state, settings }
  const untouched = state.remaining === state.settings[key] * MINUTE
  return { ...state, settings, remaining: untouched ? minutes * MINUTE : Math.min(state.remaining, minutes * MINUTE) }
}

/** Moves to the next phase once the running one has ended. The next phase waits for the user to start it. */
export function advanceTimer(state: TimerState, now: number): { state: TimerState; finished?: Phase } {
  const day = dayOf(now)
  const current = state.day === day ? state : { ...state, day, completedToday: 0 }
  if (current.endsAt === null || now < current.endsAt) return { state: current }
  if (current.phase !== 'focus') return { state: choosePhase(current, 'focus'), finished: current.phase }
  const long = current.streak >= 3
  // A session that ended on an earlier day, while Prism was closed, does not count for today.
  const counts = dayOf(current.endsAt) === day
  return {
    state: { ...choosePhase(current, long ? 'long' : 'short'), streak: long ? 0 : current.streak + 1, completedToday: current.completedToday + (counts ? 1 : 0) },
    finished: 'focus',
  }
}

export const clockText = (milliseconds: number) => {
  const seconds = Math.ceil(milliseconds / 1000)
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}
