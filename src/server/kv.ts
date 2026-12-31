export type KvStore = {
  get(key: string): Promise<string | null>
  put(key: string, value: string): Promise<void>
  delete?(key: string): Promise<void>
  list?(prefix?: string): Promise<{ keys: { name: string }[] }>
}

export function isKv(value: unknown): value is KvStore {
  return (
    Boolean(value) &&
    typeof (value as KvStore).get === 'function' &&
    typeof (value as KvStore).put === 'function'
  )
}

export async function kvStore(): Promise<KvStore | null> {
  try {
    const fromProcess = (process.env as Record<string, unknown> | undefined)?.CAIRN_KV
    if (isKv(fromProcess)) return fromProcess
  } catch {
    // no process.env on Workers
  }
  try {
    const specifier = ['cloudflare', 'workers'].join(':')
    const mod = (await import(/* @vite-ignore */ specifier)) as { env?: Record<string, unknown> }
    const binding = mod.env?.CAIRN_KV
    if (isKv(binding)) return binding
  } catch {
    // not running on Workers
  }
  return null
}
