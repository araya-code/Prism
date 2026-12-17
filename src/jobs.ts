import type { Output } from './engines'
import type { EngineStatus } from './platform'
import type { Plan } from './router'

export const engineNames = { ffmpeg: 'FFmpeg', qpdf: 'qpdf', tesseract: 'Tesseract', kiwix: 'Kiwix', ollama: 'Local AI' } as const

function nextInputs(output: Output): File[] {
  if (output.files) return output.files.map(({ name, blob }) => new File([blob], name, { type: blob.type }))
  return output.text === undefined ? [] : [new File([output.text], 'result.txt', { type: 'text/plain' })]
}

export async function executePlan({ steps }: Plan, files: File[], status?: EngineStatus): Promise<Output> {
  if (!steps.length) throw new Error('Choose a tool to run.')
  for (const [index, { tool }] of steps.entries()) {
    if (tool.engine && !status?.[tool.engine]) {
      throw new Error(`Step ${index + 1}, ${tool.name}. The ${engineNames[tool.engine]} engine is missing.`)
    }
  }

  const { runTool } = await import('./engines')
  let result: Output | undefined
  for (const [index, { tool, params }] of steps.entries()) {
    try {
      const inputs = tool.accept ? (result ? nextInputs(result) : files) : []
      result = await runTool(tool, inputs, params)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      throw new Error(`Step ${index + 1}, ${tool.name}. ${message}`)
    }
  }
  return result!
}
