import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import { isExpiredSessionStatus } from '~/lib/auth'
import { normalizeGoal, type RepoGoal } from '~/lib/goals'
import { newRecords } from '~/lib/records'
import { type StreakConfig, validateStreakConfig } from '~/lib/streak'
import { clearAllTimeMemo, loadAllTime, loadDayDetail, loadDigest, loadRepoDetail } from './alltime'
import { clearDashboardMemo, clearDashboardSnapshot, type DashboardData, loadDashboard } from './dashboard'
import { loadDigestNarrative } from './digest-narrative'
import { loadFlow } from './flow'
import { GitHubApiError, listTrackedRepos, viewerLogin } from './github'
import { loadMilestones } from './milestones'
import { clearSessionCookie, currentSession, oauthConfig } from './session'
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

async function guarded<T>(load: (token: string) => Promise<T>): Promise<DashboardResultOf<T>> {
  const session = await currentSession()
  if (!session) return { data: null, error: null, unauthenticated: true, expired: false }
  try {
    return { data: await load(session.token), error: null, unauthenticated: false }
  } catch (error) {
    if (isSessionExpiredError(error)) {
      setResponseHeader('Set-Cookie', clearSessionCookie())
      return { data: null, error: null, unauthenticated: true, expired: true }
    }
    return { data: null, error: errorMessage(error), unauthenticated: false }
  }
}

export type DashboardResultOf<T> =
  | { data: T; error: null; unauthenticated: false }
  | { data: null; error: string; unauthenticated: false }
  | { data: null; error: null; unauthenticated: true; expired: boolean }

export const getDashboard = createServerFn({ method: 'GET' }).handler(async (): Promise<DashboardResult> => {
  return guarded((token) => loadDashboard(token))
})

export const getAllTime = createServerFn({ method: 'GET' }).handler(async () => {
  return guarded((token) => loadAllTime(token))
})

export const getRepoDetail = createServerFn({ method: 'GET' })
  .validator((input: { name: string }) => input)
  .handler(async ({ data }) => {
    return guarded((token) => loadRepoDetail(token, data.name))
  })

export const getDayDetail = createServerFn({ method: 'GET' })
  .validator((input: { day: string }) => input)
  .handler(async ({ data }) => {
    return guarded((token) => loadDayDetail(token, data.day))
  })

export const getDigest = createServerFn({ method: 'GET' }).handler(async () => {
  return guarded(async (token) => {
    const digest = await loadDigest(token)
    const narrative = await loadDigestNarrative(digest)
    return { ...digest, narrative }
  })
})

export const getYear = createServerFn({ method: 'GET' })
  .validator((input: { year: number }) => input)
  .handler(async ({ data }) => {
    return guarded((token) => loadYear(token, data.year))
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

async function loadSettings(token: string): Promise<SettingsData> {
  const now = new Date()
  const login = await viewerLogin(token)
  const [repos, store] = await Promise.all([
    listTrackedRepos(token, now, { includeHidden: true }),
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
  return guarded((token) => loadSettings(token))
})

export const saveRepoSettings = createServerFn({ method: 'POST' })
  .validator(
    (input: { fullName: string; hidden: boolean; displayName: string; goal?: RepoGoal | null }) => input,
  )
  .handler(async ({ data }) => {
    return guarded(async (token) => {
      const repos = await listTrackedRepos(token, new Date(), { includeHidden: true })
      const repo = repos.find((candidate) => candidate.fullName.toLowerCase() === data.fullName.toLowerCase())
      if (!repo) throw new Error(`${data.fullName} is not a tracked repo.`)
      const trimmed = data.displayName.trim()
      if (trimmed.length > 80) throw new Error('Display name must be 80 characters or fewer.')
      const displayName = trimmed === repo.name ? '' : trimmed
      const login = await viewerLogin(token)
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
      clearDashboardMemo()
      clearAllTimeMemo()
      clearYearMemo()
      await clearDashboardSnapshot()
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
    return guarded(async (token) => {
      const validation = validateStreakConfig(data)
      if (!validation.config) throw new Error(validation.error)
      const login = await viewerLogin(token)
      const config = await setStreakSettings(login, validation.config)
      clearDashboardMemo()
      clearAllTimeMemo()
      clearYearMemo()
      await clearDashboardSnapshot()
      return config
    })
  })

export type { SlackSettingsView }

export const getSlackSettings = createServerFn({ method: 'GET' }).handler(
  async (): Promise<DashboardResultOf<SlackSettingsView>> => {
    return guarded(() => readSlackSettingsView())
  },
)

export const saveSlackSettings = createServerFn({ method: 'POST' })
  .validator((input: SlackSettingsInput) => ({
    webhookUrl: typeof input?.webhookUrl === 'string' ? input.webhookUrl.slice(0, 500) : undefined,
    frequency: input?.frequency === 'weekly' ? ('weekly' as const) : ('daily' as const),
    enabled: Boolean(input?.enabled),
  }))
  .handler(async ({ data }) => {
    return guarded(() => persistSlackSettings(data))
  })

export const sendSlackTest = createServerFn({ method: 'POST' }).handler(async () => {
  return guarded((token) => sendSlackTestMessage(token))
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
  return guarded(async (token) => {
    const data = await loadAllTime(token)
    return { newRecords: newRecords(data) }
  })
})

export const getMilestones = createServerFn({ method: 'GET' }).handler(async () => {
  return guarded((token) => loadMilestones(token))
})

export const getFlow = createServerFn({ method: 'GET' }).handler(async () => {
  return guarded((token) => loadFlow(token))
})
