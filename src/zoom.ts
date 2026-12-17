import { getCurrentWebview } from '@tauri-apps/api/webview'
import { desktop } from './platform'

/** Whole-app zoom, changed with Ctrl + Plus and Ctrl + Minus and remembered for next time. */
export const ZOOM_STEPS = [0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3]
const KEY = 'prism.zoom'

export function nextZoom(current: number, direction: 1 | -1): number {
  const index = ZOOM_STEPS.reduce((best, step, i) => Math.abs(step - current) < Math.abs(ZOOM_STEPS[best] - current) ? i : best, 0)
  return ZOOM_STEPS[Math.max(0, Math.min(ZOOM_STEPS.length - 1, index + direction))]
}

/** Maps a key press to a zoom direction: Ctrl + Plus (also Ctrl + =, numpad +) zooms in, Ctrl + Minus zooms out. */
export function zoomDirection(event: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'key' | 'code'>): 1 | -1 | 0 {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return 0
  if (event.key === '+' || event.key === '=' || event.code === 'NumpadAdd' || event.code === 'Equal') return 1
  if (event.key === '-' || event.key === '_' || event.code === 'NumpadSubtract' || event.code === 'Minus') return -1
  return 0
}

export function savedZoom(): number {
  try {
    const value = Number(localStorage.getItem(KEY))
    return value >= ZOOM_STEPS[0] && value <= ZOOM_STEPS[ZOOM_STEPS.length - 1] ? value : 1
  } catch { return 1 }
}

export async function applyZoom(factor: number): Promise<void> {
  try { localStorage.setItem(KEY, String(factor)) } catch { /* private mode: zoom still applies for this session */ }
  if (desktop) await getCurrentWebview().setZoom(factor)
  else (document.documentElement.style as CSSStyleDeclaration & { zoom: string }).zoom = String(factor)
}
