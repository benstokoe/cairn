import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import { isExpiredSessionStatus } from '~/lib/auth'
import { normalizeGoal, type RepoGoal } from '~/lib/goals'
import { newRecords } from '~/lib/records'
import { type StreakConfig, validateStreakConfig } from '~/lib/streak'
import { clearAllTimeMemo, loadAllTime, loadDayDetail, loadDigest, loadRepoDetail } from './alltime'
import { clearDashboardMemo, clearDashboardSnapshot, type DashboardData, loadDashboard } from './dashboard'
import { devFixture } from './dev-fixture'
import { loadDigestNarrative } from './digest-narrative'
import type { FixtureKind, FixtureParams } from './fixtures'
import { loadFlow } from './flow'
import { GitHubApiError, listTrackedRepos, redactToken } from './github'
import { loadMilestones } from './milestones'
import { clearSessionCookie, currentSession, oauthConfig } from './session'
import { resolveSessionLogin } from './session-login'
import {
  preferenceFor,
  type RepoPreference,
  readSettings,
  setRepoPreference,
  setStreakSettings,
  streakConfigFor,
} from './settings'
import {
  saveSlackSettings as persistSlackSettings,
  readSlackSettingsView,
  type SlackSettingsInput,
  type SlackSettingsView,
  sendSlackTestMessage,
} from './slack'
import { clearYearMemo, loadYear } from './year'

export type DashboardResult = DashboardResultOf<DashboardData>

export type AuthInfo = {
  authenticated: boolean
  configured: boolean
  missing: string[]
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

export function isSessionExpiredError(error: unknown): boolean {
  return error instanceof GitHubApiError && isExpiredSessionStatus(error.status)
}

async function guarded<T>(
  load: (token: string, login: string) => Promise<T>,
  fixture?: { kind: FixtureKind; params?: FixtureParams },
): Promise<DashboardResultOf<T>> {
  if (fixture) {
    const data = await devFixture<T>(fixture.kind, fixture.params)
    if (data !== null) return { data, error: null, unauthenticated: false }
  }
  const session = await currentSession()
  if (!session) return { data: null, error: null, unauthenticated: true, expired: false }
  try {
    const login = await resolveSessionLogin(session)
    return { data: await load(session.token, login), error: null, unauthenticated: false }
  } catch (error) {
    if (isSessionExpiredError(error)) {
      setResponseHeader('Set-Cookie', clearSessionCookie())
      return { data: null, error: null, unauthenticated: true, expired: true }
    }
    return { data: null, error: redactToken(errorMessage(error), session.token), unauthenticated: false }
  }
}

export type DashboardResultOf<T> =
  | { data: T; error: null; unauthenticated: false }
  | { data: null; error: string; unauthenticated: false }
  | { data: null; error: null; unauthenticated: true; expired: boolean }

export const getDashboard = createServerFn({ method: 'GET' }).handler(async (): Promise<DashboardResult> => {
  return guarded((token, login) => loadDashboard(token, new Date(), { login }), { kind: 'dashboard' })
})

export const getAllTime = createServerFn({ method: 'GET' }).handler(async () => {
  return guarded((token, login) => loadAllTime(token, new Date(), { login }), { kind: 'allTime' })
})

export const getRepoDetail = createServerFn({ method: 'GET' })
  .validator((input: { name: string }) => input)
  .handler(async ({ data }) => {
    return guarded((token, login) => loadRepoDetail(token, data.name, new Date(), { login }), {
      kind: 'repoDetail',
      params: { name: data.name },
    })
  })

export const getDayDetail = createServerFn({ method: 'GET' })
  .validator((input: { day: string }) => input)
  .handler(async ({ data }) => {
    return guarded((token, login) => loadDayDetail(token, data.day, new Date(), { login }), {
      kind: 'dayDetail',
      params: { day: data.day },
    })
  })

export const getDigest = createServerFn({ method: 'GET' }).handler(async () => {
  return guarded(
    async (token, login) => {
      const digest = await loadDigest(token, new Date(), { login })
      const narrative = await loadDigestNarrative(digest, { login })
      return { ...digest, narrative }
    },
    { kind: 'digest' },
  )
})

export const getYear = createServerFn({ method: 'GET' })
  .validator((input: { year: number }) => input)
  .handler(async ({ data }) => {
    return guarded((token, login) => loadYear(token, data.year, new Date(), { login }), {
      kind: 'year',
      params: { year: data.year },
    })
  })

export type RepoSetting = {
  fullName: string
  name: string
  displayName: string
  description: string
  hidden: boolean
  goal: RepoGoal | null
}

export type SettingsData = {
  repos: RepoSetting[]
  streak: StreakConfig
}

async function loadSettings(token: string, login: string): Promise<SettingsData> {
  const now = new Date()
  const [repos, store] = await Promise.all([
    listTrackedRepos(token, now, { includeHidden: true, login }),
    readSettings(login),
  ])
  return {
    streak: streakConfigFor(store),
    repos: repos.map((repo) => {
      const preference = preferenceFor(store, repo.fullName)
      return {
        fullName: repo.fullName,
        name: repo.name,
        displayName: preference.displayName ?? repo.name,
        description: repo.description,
        hidden: Boolean(preference.hidden),
        goal: preference.goal ?? null,
      }
    }),
  }
}

export const getSettings = createServerFn({ method: 'GET' }).handler(async () => {
  return guarded((token, login) => loadSettings(token, login), { kind: 'settings' })
})

export const saveRepoSettings = createServerFn({ method: 'POST' })
  .validator(
    (input: { fullName: string; hidden: boolean; displayName: string; goal?: RepoGoal | null }) => input,
  )
  .handler(async ({ data }) => {
    return guarded(async (token, login) => {
      const repos = await listTrackedRepos(token, new Date(), { includeHidden: true, login })
      const repo = repos.find((candidate) => candidate.fullName.toLowerCase() === data.fullName.toLowerCase())
      if (!repo) throw new Error(`${data.fullName} is not a tracked repo.`)
      const trimmed = data.displayName.trim()
      if (trimmed.length > 80) throw new Error('Display name must be 80 characters or fewer.')
      const displayName = trimmed === repo.name ? '' : trimmed
      const current = preferenceFor(await readSettings(login), repo.fullName)
      let goal: RepoGoal | undefined
      if (data.goal === undefined) {
        goal = current.goal
      } else if (data.goal === null) {
        goal = undefined
      } else {
        goal = normalizeGoal(data.goal)
        if (!goal) throw new Error('Goal target must be a whole number from 1 to 1000000.')
      }
      const preference: RepoPreference = { hidden: Boolean(data.hidden), displayName, goal }
      await setRepoPreference(login, repo.fullName, preference)
      clearDashboardMemo(login)
      clearAllTimeMemo(login)
      clearYearMemo(login)
      await clearDashboardSnapshot(login)
      return {
        fullName: repo.fullName,
        displayName: displayName || repo.name,
        hidden: Boolean(data.hidden),
        goal: goal ?? null,
      }
    })
  })

export const saveStreakSettings = createServerFn({ method: 'POST' })
  .validator(
    (input: { timeZone: string; restDays: number[]; graceDays: number; graceWindowDays: number }) => input,
  )
  .handler(async ({ data }) => {
    return guarded(async (_token, login) => {
      const validation = validateStreakConfig(data)
      if (!validation.config) throw new Error(validation.error)
      const config = await setStreakSettings(login, validation.config)
      clearDashboardMemo(login)
      clearAllTimeMemo(login)
      clearYearMemo(login)
      await clearDashboardSnapshot(login)
      return config
    })
  })

export type { SlackSettingsView }

export const getSlackSettings = createServerFn({ method: 'GET' }).handler(
  async (): Promise<DashboardResultOf<SlackSettingsView>> => {
    return guarded((_token, login) => readSlackSettingsView(login), { kind: 'slackSettings' })
  },
)

export const saveSlackSettings = createServerFn({ method: 'POST' })
  .validator((input: SlackSettingsInput) => ({
    webhookUrl: typeof input?.webhookUrl === 'string' ? input.webhookUrl.slice(0, 500) : undefined,
    frequency: input?.frequency === 'weekly' ? ('weekly' as const) : ('daily' as const),
    enabled: Boolean(input?.enabled),
  }))
  .handler(async ({ data }) => {
    return guarded((_token, login) => persistSlackSettings(data, new Date(), login))
  })

export const sendSlackTest = createServerFn({ method: 'POST' }).handler(async () => {
  return guarded((token, login) => sendSlackTestMessage(token, new Date(), { login }))
})
export const getAuthInfo = createServerFn({ method: 'GET' }).handler(async (): Promise<AuthInfo> => {
  const session = await currentSession()
  const config = oauthConfig()
  return {
    authenticated: Boolean(session),
    configured: config.missing.length === 0,
    missing: config.missing,
  }
})

export const getRecordHighlights = createServerFn({ method: 'GET' }).handler(async () => {
  return guarded(
    async (token, login) => {
      const data = await loadAllTime(token, new Date(), { login })
      return { newRecords: newRecords(data) }
    },
    { kind: 'recordHighlights' },
  )
})

export const getMilestones = createServerFn({ method: 'GET' }).handler(async () => {
  return guarded((token, login) => loadMilestones(token, new Date(), { login }), { kind: 'milestones' })
})

export const getFlow = createServerFn({ method: 'GET' }).handler(async () => {
  return guarded((token, login) => loadFlow(token, new Date(), { login }), { kind: 'flow' })
})
