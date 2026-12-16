import { invoke, isTauri } from '@tauri-apps/api/core'
import { save } from '@tauri-apps/plugin-dialog'
import { writeFile } from '@tauri-apps/plugin-fs'

export const desktop = isTauri()

export async function saveFile(name: string, blob: Blob) {
  if (desktop) {
    const path = await save({ defaultPath: name })
    if (path) await writeFile(path, new Uint8Array(await blob.arrayBuffer()))
    return
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export type EngineStatus = { qpdf: boolean; ffmpeg: boolean; tesseract: boolean; kiwix: boolean; ollama: boolean }

export async function checkEngines(): Promise<EngineStatus> {
  if (!desktop) return { qpdf: false, ffmpeg: false, tesseract: false, kiwix: false, ollama: false }
  return invoke('engine_status')
}

export async function nativeProcess(tool: string, file: File, params: Record<string,string>) {
  if (!desktop) throw new Error('This tool needs the Prism desktop app.')
  if (file.size > 150 * 1024 * 1024) throw new Error('Desktop engine inputs are limited to 150 MB.')
  const bytes = await invoke<ArrayBuffer>('process_file', new Uint8Array(await file.arrayBuffer()), {
    headers: { 'X-Prism-Tool': tool, 'X-Prism-Params': encodeURIComponent(JSON.stringify(params)) },
  })
  return new Blob([new Uint8Array(bytes)])
}

export type Message = { role: 'system' | 'user' | 'assistant'; content: string }
export function localChat(model: string, messages: Message[]) {
  if (!desktop) throw new Error('Open the Prism desktop app to use local AI.')
  return invoke<string>('local_chat', { model, messages })
}

export type KiwixHit = { title: string; text: string }
export async function lookupKiwix(archive: string, query: string) {
  return invoke<KiwixHit[]>('search_archive', { archive, query })
}
