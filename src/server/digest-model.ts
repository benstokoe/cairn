import type { NarrativePrompt } from '~/lib/digest-narrative'

export const WORKERS_AI_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast'

type AiBinding = {
  run(model: string, input: Record<string, unknown>): Promise<unknown>
}

function isAiBinding(value: unknown): value is AiBinding {
  return Boolean(value) && typeof (value as AiBinding).run === 'function'
}

async function aiBinding(): Promise<AiBinding | null> {
  try {
    const fromProcess = (process.env as Record<string, unknown> | undefined)?.AI
    if (isAiBinding(fromProcess)) return fromProcess
  } catch {
    // no process.env on Workers
  }
  try {
    const specifier = ['cloudflare', 'workers'].join(':')
    const mod = (await import(/* @vite-ignore */ specifier)) as { env?: Record<string, unknown> }
    const binding = mod.env?.AI
    if (isAiBinding(binding)) return binding
  } catch {
    // not running on Workers
  }
  return null
}

function contentText(content: unknown): string | null {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    const parts = content
      .map((part) => {
        if (typeof part === 'string') return part
        if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
          return (part as { text: string }).text
        }
        return ''
      })
      .join('')
    return parts || null
  }
  return null
}

export function extractNarrativeResponse(result: unknown): unknown {
  if (typeof result === 'string') return result
  if (!result || typeof result !== 'object') return null
  const value = result as Record<string, unknown>
  if (typeof value.response === 'string') return value.response
  if (Array.isArray(value.choices)) {
    const first = value.choices[0] as { message?: { content?: unknown }; text?: unknown } | undefined
    const content = contentText(first?.message?.content ?? first?.text)
    if (content) return content
  }
  if (typeof value.text === 'string') return value.text
  return null
}

export async function generateNarrativeWithAi(prompt: NarrativePrompt): Promise<unknown> {
  const ai = await aiBinding()
  if (!ai) return null
  const result = await ai.run(WORKERS_AI_MODEL, {
    messages: [
      { role: 'system', content: prompt.system },
      { role: 'user', content: prompt.user },
    ],
    max_tokens: 400,
    temperature: 0.4,
  })
  return extractNarrativeResponse(result)
}
