import { countLandedLines } from '~/lib/domain'
import { cached } from './cache'
import { readConfig } from './config'

function apiBase(): string {
  return (process.env.GITHUB_API_URL?.trim() || 'https://api.github.com').replace(/\/$/, '')
}

export class GitHubApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'GitHubApiError'
    this.status = status
  }
}

async function ghFetch<T>(apiPath: string, token: string): Promise<T> {
  const response = await fetch(`${apiBase()}${apiPath}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'cairn-dashboard',
    },
  })
  if (!response.ok) {
    const body = (await response.text()).slice(0, 300)
    const hint =
      response.status === 401
        ? ' The GitHub sign-in token was rejected — sign in again.'
        : response.status === 403 || response.status === 429
          ? ' GitHub rate limit or permission problem.'
          : ''
    throw new GitHubApiError(
      response.status,
      `GitHub ${response.status} on ${apiPath}.${hint} ${body}`.trim(),
    )
  }
  return (await response.json()) as T
}

export type RepoInfo = {
  fullName: string
  name: string
  defaultBranch: string
  pushedAt: string
}

type ApiRepo = {
  full_name: string
  name: string
  owner: { login: string }
  default_branch: string
  pushed_at: string
}

const REPO_TTL = 60 * 60 * 1000
const PULLS_TTL = 5 * 60 * 1000
const PERSISTENT_TTL = 365 * 24 * 60 * 60 * 1000

async function fetchOwnedRepos(user: string, token: string): Promise<RepoInfo[]> {
  const all: RepoInfo[] = []
  for (let page = 1; page <= 10; page++) {
    const batch = await ghFetch<ApiRepo[]>(
      `/user/repos?affiliation=owner&visibility=all&sort=pushed&direction=desc&per_page=100&page=${page}`,
      token,
    )
    for (const repo of batch) {
      if (repo.owner.login.toLowerCase() !== user.toLowerCase()) continue
      all.push({
        fullName: repo.full_name,
        name: repo.name,
        defaultBranch: repo.default_branch,
        pushedAt: repo.pushed_at,
      })
    }
    if (batch.length < 100) break
  }
  return all
}

async function fetchRepo(fullName: string, token: string): Promise<RepoInfo> {
  const repo = await ghFetch<ApiRepo>(`/repos/${fullName}`, token)
  return {
    fullName: repo.full_name,
    name: repo.name,
    defaultBranch: repo.default_branch,
    pushedAt: repo.pushed_at,
  }
}

export async function listTrackedRepos(token: string, now = new Date()): Promise<RepoInfo[]> {
  const config = await readConfig()
  const owned = await cached(
    `repos:${config.githubUser}`,
    { ttlMs: REPO_TTL, staleWhileRevalidate: true, maxAgeMs: 24 * 60 * 60 * 1000 },
    () => fetchOwnedRepos(config.githubUser, token),
  )
  const cutoff = now.getTime() - config.trackedWindowDays * 24 * 60 * 60 * 1000
  const tracked = new Map<string, RepoInfo>()
  for (const repo of owned) {
    if (Date.parse(repo.pushedAt) >= cutoff) tracked.set(repo.fullName.toLowerCase(), repo)
  }
  for (const pinned of config.pinnedRepos) {
    const fullName = pinned.includes('/') ? pinned : `${config.githubUser}/${pinned}`
    const key = fullName.toLowerCase()
    if (tracked.has(key)) continue
    try {
      const repo = await cached(
        `repo:${key}`,
        { ttlMs: REPO_TTL, staleWhileRevalidate: true, maxAgeMs: 24 * 60 * 60 * 1000 },
        () => fetchRepo(fullName, token),
      )
      tracked.set(key, repo)
    } catch (error) {
      console.warn(`cairn: pinned repo ${fullName} could not be loaded: ${(error as Error).message}`)
    }
  }
  return [...tracked.values()]
}

export type MergedPull = {
  repo: string
  repoName: string
  number: number
  title: string
  url: string
  mergedAt: string
  author: string
  landedLines: number
}

type ApiPull = {
  number: number
  title: string
  html_url: string
  merged_at: string | null
  updated_at: string
  user: { login: string } | null
  base: { ref: string }
}

type ApiPullFile = { filename: string; additions: number }

export async function listMergedPrs(repo: RepoInfo, sinceIso: string, token: string): Promise<MergedPull[]> {
  const pulls = await cached(
    `pulls:${repo.fullName}:${sinceIso.slice(0, 10)}`,
    { ttlMs: PULLS_TTL, staleWhileRevalidate: true, maxAgeMs: 24 * 60 * 60 * 1000 },
    async () => {
      const found: ApiPull[] = []
      for (let page = 1; page <= 20; page++) {
        const batch = await ghFetch<ApiPull[]>(
          `/repos/${repo.fullName}/pulls?state=closed&base=${encodeURIComponent(repo.defaultBranch)}&sort=updated&direction=desc&per_page=100&page=${page}`,
          token,
        )
        let passedSince = false
        for (const pull of batch) {
          if (pull.merged_at && pull.merged_at >= sinceIso && pull.base.ref === repo.defaultBranch) {
            found.push(pull)
          }
          if (pull.updated_at < sinceIso) passedSince = true
        }
        if (batch.length < 100 || passedSince) break
      }
      return found
    },
  )

  return mapPool(pulls, 8, async (pull) => {
    const stats = await getPrLineStats(repo.fullName, pull.number, token)
    return {
      repo: repo.fullName,
      repoName: repo.name,
      number: pull.number,
      title: pull.title,
      url: pull.html_url,
      mergedAt: pull.merged_at as string,
      author: pull.user?.login ?? 'unknown',
      landedLines: stats.landedLines,
    } satisfies MergedPull
  })
}

async function getPrLineStats(
  fullName: string,
  number: number,
  token: string,
): Promise<{ landedLines: number }> {
  return cached(
    `files:${fullName}#${number}`,
    { ttlMs: PERSISTENT_TTL, maxAgeMs: 3650 * 24 * 60 * 60 * 1000 },
    async () => {
      const files: ApiPullFile[] = []
      for (let page = 1; page <= 30; page++) {
        const batch = await ghFetch<ApiPullFile[]>(
          `/repos/${fullName}/pulls/${number}/files?per_page=100&page=${page}`,
          token,
        )
        files.push(...batch)
        if (batch.length < 100) break
      }
      return { landedLines: countLandedLines(files).landedLines }
    },
  )
}

async function fetchAllMergedPullHeaders(repo: RepoInfo, token: string): Promise<ApiPull[]> {
  return cached(
    `pulls-all:${repo.fullName}`,
    { ttlMs: PULLS_TTL, staleWhileRevalidate: true, maxAgeMs: 24 * 60 * 60 * 1000 },
    async () => {
      const found: ApiPull[] = []
      for (let page = 1; page <= 50; page++) {
        const batch = await ghFetch<ApiPull[]>(
          `/repos/${repo.fullName}/pulls?state=closed&base=${encodeURIComponent(repo.defaultBranch)}&sort=updated&direction=desc&per_page=100&page=${page}`,
          token,
        )
        for (const pull of batch) {
          if (pull.merged_at && pull.base.ref === repo.defaultBranch) found.push(pull)
        }
        if (batch.length < 100) break
      }
      return found
    },
  )
}

export async function listAllMergedPrs(repo: RepoInfo, token: string): Promise<MergedPull[]> {
  const pulls = await fetchAllMergedPullHeaders(repo, token)
  return mapPool(pulls, 8, async (pull) => {
    const stats = await getPrLineStats(repo.fullName, pull.number, token)
    return {
      repo: repo.fullName,
      repoName: repo.name,
      number: pull.number,
      title: pull.title,
      url: pull.html_url,
      mergedAt: pull.merged_at as string,
      author: pull.user?.login ?? 'unknown',
      landedLines: stats.landedLines,
    } satisfies MergedPull
  })
}

export async function listAllMergedPullDays(repo: RepoInfo, token: string): Promise<string[]> {
  const pulls = await fetchAllMergedPullHeaders(repo, token)
  return pulls.map((pull) => pull.merged_at as string)
}

export async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await fn(items[index])
    }
  })
  await Promise.all(workers)
  return results
}
