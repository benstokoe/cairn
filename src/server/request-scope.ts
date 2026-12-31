import { AsyncLocalStorage } from 'node:async_hooks'

type RequestScope = {
  promises: Map<string, Promise<unknown>>
  waitUntil: ((promise: Promise<unknown>) => void) | null
}

export type RequestScopeOptions = {
  waitUntil?: (promise: Promise<unknown>) => void
}

const storage = new AsyncLocalStorage<RequestScope>()
const localFallback = new Map<string, Promise<unknown>>()

function isCloudflareWorkers(): boolean {
  return typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers'
}

export function runWithRequestScope<T>(fn: () => T, options: RequestScopeOptions = {}): T {
  const scope: RequestScope = {
    promises: new Map(),
    waitUntil: options.waitUntil ?? null,
  }
  return storage.run(scope, () => {
    let result: T
    try {
      result = fn()
    } catch (error) {
      scope.promises.clear()
      throw error
    }
    if (result && typeof (result as { then?: unknown }).then === 'function') {
      return (result as unknown as Promise<unknown>).finally(() => {
        scope.promises.clear()
      }) as T
    }
    scope.promises.clear()
    return result
  })
}

export function requestPromiseMap(): Map<string, Promise<unknown>> {
  const scope = storage.getStore()
  if (scope) return scope.promises
  if (isCloudflareWorkers()) return new Map()
  return localFallback
}

export function dedupeInRequest<T>(key: string, create: () => Promise<T>): Promise<T> {
  const inflight = requestPromiseMap()
  const existing = inflight.get(key)
  if (existing) return existing as Promise<T>
  const promise = create()
  inflight.set(key, promise)
  const cleanup = () => {
    if (inflight.get(key) === promise) inflight.delete(key)
  }
  void promise.then(cleanup, cleanup)
  return promise
}

export function scheduleBackground(promise: Promise<unknown>): void {
  const handled = promise.catch(() => {})
  const waitUntil = storage.getStore()?.waitUntil
  if (!waitUntil) return
  try {
    waitUntil(handled)
  } catch {
    // No active request to extend; the refresh settles or is dropped safely.
  }
}
