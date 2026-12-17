export type PlannerTask = {
  id: string
  title: string
  dueAt: string // local datetime-local value (YYYY-MM-DDTHH:mm) or ''
  done: boolean
  remindedAt?: string // ISO timestamp when the reminder was shown
}

const TASKS_KEY = 'prism.workspace.plannerTasks.v1'
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`

export function parseTasks(raw: string | null): PlannerTask[] {
  let saved: unknown
  try { saved = JSON.parse(raw ?? '[]') } catch { return [] }
  if (!Array.isArray(saved)) return []
  return saved.flatMap((item: Partial<PlannerTask> | null) => {
    if (!item || typeof item !== 'object' || typeof item.title !== 'string' || !item.title.trim()) return []
    return [{
      id: typeof item.id === 'string' && item.id ? item.id : newId(),
      title: item.title,
      dueAt: typeof item.dueAt === 'string' ? item.dueAt : '',
      done: item.done === true,
      remindedAt: typeof item.remindedAt === 'string' ? item.remindedAt : undefined,
    }]
  })
}

export function isDue(dueAt: string, now: number) {
  const time = dueAt ? new Date(dueAt).getTime() : NaN
  return time <= now // false when there is no valid date
}

export const dueForReminder = (tasks: PlannerTask[], now: number) => tasks.filter(task => !task.done && !task.remindedAt && isDue(task.dueAt, now))

// One list shared by the planner screen and the reminder loop, which runs on every screen.
let tasks: PlannerTask[] | undefined
const listeners = new Set<() => void>()
export function getTasks() {
  if (!tasks) {
    try { tasks = parseTasks(localStorage.getItem(TASKS_KEY)) } catch { tasks = [] }
  }
  return tasks
}
export function updateTasks(change: (tasks: PlannerTask[]) => PlannerTask[]) {
  tasks = change(getTasks())
  try { localStorage.setItem(TASKS_KEY, JSON.stringify(tasks)) } catch { /* the list still works until Prism closes */ }
  listeners.forEach(listener => listener())
}
export function subscribeTasks(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
