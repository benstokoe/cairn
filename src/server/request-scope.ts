import { AsyncLocalStorage } from 'node:async_hooks'

export const DEFAULT_SUBREQUEST_BUDGET = 44

export class SubrequestBudgetError extends Error {
  constructor(message = 'Subrequest budget exhausted for this invocation.') {
    super(message)
    this.name = 'SubrequestBudgetError'
  }
}

type RequestScope = {
  promises: Map<string, Promise<unknown>>
  waitUntil: ((promise: Promise<unknown>) => void) | null
  subrequests: { used: number; limit: number }
}

export type RequestScopeOptions = {
  waitUntil?: (promise: Promise<unknown>) => void
  subrequestLimit?: number
}

function configuredSubrequestLimit(): number {
  const raw = Number(process.env.CAIRN_SUBREQUEST_BUDGET)
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : DEFAULT_SUBREQUEST_BUDGET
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
    subrequests: { used: 0, limit: options.subrequestLimit ?? configuredSubrequestLimit() },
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

export function reserveSubrequest(): boolean {
  const scope = storage.getStore()
  if (!scope) return true
  if (scope.subrequests.used >= scope.subrequests.limit) return false
  scope.subrequests.used += 1
  return true
}

export function remainingSubrequests(): number {
  const scope = storage.getStore()
  if (!scope) return Number.POSITIVE_INFINITY
  return Math.max(0, scope.subrequests.limit - scope.subrequests.used)
}

export function subrequestCount(): number {
  return storage.getStore()?.subrequests.used ?? 0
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
