import { advanceTimer, phaseNames, restoreTimer, type TimerState } from './timerState'
import { dueForReminder, getTasks, newId, updateTasks } from './plannerStore'
import { desktop, errorMessage, showNotification } from './platform'

export type Notice = { id: string; title: string; body: string }

const TIMER_KEY = 'prism.focusTimer.v1'
/** A phase that ended long ago, while Prism was closed, is not worth announcing. */
const STALE = 10 * 60_000

let timer: TimerState | undefined
let notices: Notice[] = []
let notificationError = ''
const listeners = new Set<() => void>()
const changed = () => listeners.forEach(listener => listener())

export function subscribeReminders(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export function getTimer() {
  if (!timer) {
    let saved: unknown
    try { saved = JSON.parse(localStorage.getItem(TIMER_KEY) ?? 'null') } catch { /* start with a fresh timer */ }
    timer = restoreTimer(saved, Date.now())
  }
  return timer
}
export function setTimer(next: TimerState) {
  if (next === timer) return
  timer = next
  try { localStorage.setItem(TIMER_KEY, JSON.stringify(next)) } catch { /* the timer still works until Prism closes */ }
  changed()
}
export const getNotices = () => notices
export const getNotificationError = () => notificationError
export function dismissNotice(id: string) {
  notices = notices.filter(notice => notice.id !== id)
  changed()
}

/** Shows a message inside Prism and as a Windows notification. The message inside Prism never depends on Windows settings. */
export async function remind(title: string, body: string) {
  notices = [...notices, { id: newId(), title, body }].slice(-4)
  changed()
  if (!desktop) return
  try {
    await showNotification(title, body)
    notificationError = ''
  } catch (error) {
    notificationError = errorMessage(error, 'Windows could not show the notification.')
  }
  changed()
}

export function checkReminders(now = Date.now()) {
  const before = getTimer()
  const { state, finished } = advanceTimer(before, now)
  setTimer(state)
  if (finished && now - before.endsAt! < STALE) {
    void remind(`${phaseNames[finished]} finished`, `Next: ${phaseNames[state.phase]}, ${state.settings[state.phase]} min. Start it when you are ready.`)
  }
  const due = dueForReminder(getTasks(), now)
  if (!due.length) return
  const ids = new Set(due.map(task => task.id))
  const remindedAt = new Date(now).toISOString()
  updateTasks(tasks => tasks.map(task => ids.has(task.id) ? { ...task, remindedAt } : task))
  const listed = due.slice(0, 3).map(task => task.title).join(', ')
  void remind(due.length === 1 ? 'Task due' : `${due.length} tasks due`, due.length > 3 ? `${listed} and ${due.length - 3} more` : listed)
}

/** Keeps the timer and planner reminders going on every screen. Returns a stop function. */
export function startReminders() {
  const worker = new Worker(new URL('./ticker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = () => checkReminders()
  checkReminders()
  return () => worker.terminate()
}
