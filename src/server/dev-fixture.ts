import { getRequestHeaders } from '@tanstack/react-start/server'
import type { FixtureKind, FixtureMode, FixtureParams } from './fixtures'

export async function devFixture<T>(kind: FixtureKind, params?: FixtureParams): Promise<T | null> {
  if (!import.meta.env.DEV) return null
  const cookie = getRequestHeaders().get('cookie')
  const match = cookie ? /(?:^|;\s*)cairn_data=(demo|worst|empty|one)(?:;|$)/.exec(cookie) : null
  if (!match) return null
  const fixtures = await import('./fixtures')
  return fixtures.fixtureFor(kind, match[1] as FixtureMode, params) as T
}
