import { countLandedLines, type RepoSource } from '~/lib/domain'
import { cached } from './cache'
import { readConfig } from './config'
import { type Contributions, dedupePulls, fetchContributions, type GraphQLCaller } from './contributions'
import { preferenceFor, readSettings } from './settings'

export type { RepoSource } from '~/lib/domain'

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

function errorHint(status: number): string {
  if (status === 401) return ' The GitHub sign-in token was rejected — sign in again.'
  if (status === 403 || status === 429) return ' GitHub rate limit or permission problem.'
  return ''
}

type GqlError = { message: string; type?: string }
type GqlPayload<T> = { data?: T; errors?: GqlError[] }

async function ghGraphQL<T>(
  operation: string,
  query: string,
  variables: Record<string, unknown>,
  token: string,
): Promise<T> {
  console.log(`cairn: github POST /graphql ${operation}`)
  const response = await fetch(`${apiBase()}/graphql`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'cairn-dashboard',
    },
    body: JSON.stringify({ query, variables }),
  })
  if (!response.ok) {
    const body = (await response.text()).slice(0, 300)
    throw new GitHubApiError(
      response.status,
      `GitHub ${response.status} on /graphql.${errorHint(response.status)} ${body}`.trim(),
    )
  }
  const payload = (await response.json()) as GqlPayload<T>
  if (payload.errors?.length) {
    const limited = payload.errors.some((error) => error.type === 'RATE_LIMITED')
    throw new GitHubApiError(
      502,
      `GitHub GraphQL error on ${operation}.${limited ? ' GitHub rate limit.' : ''} ${payload.errors
        .map((error) => error.message)
        .join('; ')}`.trim(),
    )
  }
  if (!payload.data) throw new GitHubApiError(502, `GitHub GraphQL returned no data for ${operation}.`)
  return payload.data
}

export type RepoInfo = {
  fullName: string
  name: string
  displayName: string
  description: string
  defaultBranch: string
  pushedAt: string
  source: RepoSource
  isPrivate: boolean
}

type GqlPageInfo = { hasNextPage: boolean; endCursor: string | null }
type GqlRepoNode = {
  nameWithOwner: string
  name: string
  description: string | null
  pushedAt: string
  isPrivate?: boolean
  owner: { login: string }
  defaultBranchRef: { name: string } | null
}

const REPOS_QUERY = `
query OwnedRepos($cursor: String) {
  viewer {
    repositories(first: 100, after: $cursor, affiliations: OWNER, ownerAffiliations: OWNER, orderBy: { field: PUSHED_AT, direction: DESC }) {
      pageInfo { hasNextPage endCursor }
      nodes { nameWithOwner name description pushedAt isPrivate owner { login } defaultBranchRef { name } }
    }
  }
}`

type OwnedReposData = {
  viewer: { repositories: { pageInfo: GqlPageInfo; nodes: (GqlRepoNode | null)[] } }
}

const REPO_QUERY = `
query Repo($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    nameWithOwner name description pushedAt isPrivate owner { login } defaultBranchRef { name }
  }
}`

type RepoData = { repository: GqlRepoNode | null }

function toRepoInfo(repo: GqlRepoNode, source: RepoSource): RepoInfo {
  return {
    fullName: repo.nameWithOwner,
    name: repo.name,
    displayName: repo.name,
    description: repo.description?.trim() ?? '',
    defaultBranch: repo.defaultBranchRef?.name ?? 'main',
    pushedAt: repo.pushedAt,
    source,
    isPrivate: repo.isPrivate !== false,
  }
}

let viewerMemo: { token: string; login: string } | null = null

export async function viewerLogin(token: string): Promise<string> {
  if (viewerMemo?.token === token) return viewerMemo.login
  const data = await ghGraphQL<{ viewer: { login: string } }>(
    'Viewer',
    'query Viewer { viewer { login } }',
    {},
    token,
  )
  const login = data.viewer.login
  viewerMemo = { token, login }
  return login
}

const REPO_TTL = 60 * 60 * 1000
const PULLS_TTL = 5 * 60 * 1000
const PERSISTENT_MAX_AGE = 24 * 60 * 60 * 1000

async function fetchOwnedRepos(user: string, token: string): Promise<RepoInfo[]> {
  const all: RepoInfo[] = []
  let cursor: string | null = null
  for (let page = 0; page < 10; page++) {
    const data: OwnedReposData = await ghGraphQL<OwnedReposData>('OwnedRepos', REPOS_QUERY, { cursor }, token)
    const connection: OwnedReposData['viewer']['repositories'] = data.viewer.repositories
    for (const repo of connection.nodes) {
      if (!repo) continue
      if (repo.owner.login.toLowerCase() !== user.toLowerCase()) continue
      all.push(toRepoInfo(repo, 'owned'))
    }
    if (!connection.pageInfo.hasNextPage) break
    cursor = connection.pageInfo.endCursor
  }
  return all
}

async function fetchRepo(fullName: string, token: string, source: RepoSource): Promise<RepoInfo> {
  const [owner, name] = fullName.split('/')
  const data = await ghGraphQL<RepoData>('Repo', REPO_QUERY, { owner, name }, token)
  if (!data.repository) throw new GitHubApiError(404, `GitHub repo ${fullName} not found.`)
  return toRepoInfo(data.repository, source)
}

function sourceForOwner(fullName: string, user: string): RepoSource {
  const owner = fullName.split('/')[0]?.trim().toLowerCase() ?? ''
  return owner === user.trim().toLowerCase() ? 'owned' : 'contributed'
}

const EMPTY_CONTRIBUTIONS: Contributions = { repos: [], pulls: [] }

function loadContributions(user: string, token: string): Promise<Contributions> {
  const call: GraphQLCaller = (operation, query, variables) => ghGraphQL(operation, query, variables, token)
  return cached(
    `contrib:v2:${user.trim().toLowerCase()}`,
    { ttlMs: REPO_TTL, staleWhileRevalidate: true, maxAgeMs: PERSISTENT_MAX_AGE },
    () => fetchContributions(user, call),
  )
}

async function contributedOrEmpty(user: string, token: string): Promise<Contributions> {
  try {
    return await loadContributions(user, token)
  } catch (error) {
    console.warn(`cairn: contributed repos could not be loaded: ${(error as Error).message}`)
    return EMPTY_CONTRIBUTIONS
  }
}

export async function listTrackedRepos(
  token: string,
  now = new Date(),
  options: { includeHidden?: boolean } = {},
): Promise<RepoInfo[]> {
  const config = await readConfig()
  const owned = await cached(
    `repos:v2:${config.githubUser}`,
    { ttlMs: REPO_TTL, staleWhileRevalidate: true, maxAgeMs: PERSISTENT_MAX_AGE },
    () => fetchOwnedRepos(config.githubUser, token),
  )
  const contributions = await contributedOrEmpty(config.githubUser, token)
  const cutoff = now.getTime() - config.trackedWindowDays * 24 * 60 * 60 * 1000
  const tracked = new Map<string, RepoInfo>()
  for (const repo of owned) {
    if (Date.parse(repo.pushedAt) >= cutoff) tracked.set(repo.fullName.toLowerCase(), repo)
  }
  for (const repo of contributions.repos) {
    const key = repo.fullName.toLowerCase()
    if (tracked.has(key)) continue
    if (sourceForOwner(repo.fullName, config.githubUser) !== 'contributed') continue
    tracked.set(key, repo)
  }
  for (const pinned of config.pinnedRepos) {
    const fullName = pinned.includes('/') ? pinned : `${config.githubUser}/${pinned}`
    const key = fullName.toLowerCase()
    if (tracked.has(key)) continue
    const source = sourceForOwner(fullName, config.githubUser)
    try {
      const repo = await cached(
        `repo:v2:${key}`,
        { ttlMs: REPO_TTL, staleWhileRevalidate: true, maxAgeMs: PERSISTENT_MAX_AGE },
        () => fetchRepo(fullName, token, source),
      )
      tracked.set(key, repo)
    } catch (error) {
      console.warn(`cairn: pinned repo ${fullName} could not be loaded: ${(error as Error).message}`)
    }
  }
  const settings = await readSettings(await viewerLogin(token))
  const repos: RepoInfo[] = []
  for (const repo of tracked.values()) {
    const preference = preferenceFor(settings, repo.fullName)
    if (preference.hidden && !options.includeHidden) continue
    repos.push({
      ...repo,
      description: repo.description ?? '',
      displayName: preference.displayName ?? repo.name,
    })
  }
  return repos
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
  source: RepoSource
}

type GqlFile = { path: string; additions: number }
type GqlFilesConnection = { pageInfo: GqlPageInfo; nodes: (GqlFile | null)[] }
type GqlPullNode = {
  number: number
  title: string
  url: string
  mergedAt: string | null
  additions: number
  author: { login: string } | null
  files: GqlFilesConnection | null
}

const PULLS_QUERY = `
query MergedPulls($owner: String!, $name: String!, $cursor: String) {
  repository(owner: $owner, name: $name) {
    pullRequests(states: MERGED, first: 100, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number title url mergedAt additions author { login }
        files(first: 100) { pageInfo { hasNextPage } nodes { path additions } }
      }
    }
  }
}`

type PullsConnection = { pageInfo: GqlPageInfo; nodes: (GqlPullNode | null)[] }
type PullsData = { repository: { pullRequests: PullsConnection } | null }

function collectFiles(connection: GqlFilesConnection | null): { files: GqlFile[]; truncated: boolean } {
  const files = (connection?.nodes ?? []).filter((file): file is GqlFile => Boolean(file))
  return { files, truncated: connection?.pageInfo.hasNextPage ?? false }
}

async function fetchMergedPulls(repo: RepoInfo, token: string): Promise<MergedPull[]> {
  const [owner, name] = repo.fullName.split('/')
  const pulls: MergedPull[] = []
  let cursor: string | null = null
  for (let page = 0; page < 50; page++) {
    const data: PullsData = await ghGraphQL<PullsData>(
      'MergedPulls',
      PULLS_QUERY,
      { owner, name, cursor },
      token,
    )
    const connection: PullsConnection | null = data.repository?.pullRequests ?? null
    if (!connection) break
    for (const node of connection.nodes) {
      if (!node?.mergedAt) continue
      const { files, truncated } = collectFiles(node.files)
      const counted = countLandedLines(
        files.map((file) => ({ filename: file.path, additions: file.additions })),
      )
      const landedLines = truncated
        ? Math.max(0, node.additions - counted.excludedLines)
        : counted.landedLines
      pulls.push({
        repo: repo.fullName,
        repoName: repo.name,
        number: node.number,
        title: node.title,
        url: node.url,
        mergedAt: node.mergedAt,
        author: node.author?.login ?? 'unknown',
        landedLines,
        source: 'owned',
      })
    }
    if (!connection.pageInfo.hasNextPage) break
    cursor = connection.pageInfo.endCursor
  }
  return pulls
}

function repoMergedPulls(repo: RepoInfo, token: string): Promise<MergedPull[]> {
  return cached(
    `pulls:${repo.fullName}`,
    { ttlMs: PULLS_TTL, staleWhileRevalidate: true, maxAgeMs: PERSISTENT_MAX_AGE },
    () => fetchMergedPulls(repo, token),
  )
}

function namedFor(repo: RepoInfo, pulls: MergedPull[]): MergedPull[] {
  if (repo.displayName === repo.name) return pulls
  return pulls.map((pull) => ({ ...pull, repoName: repo.displayName }))
}

async function contributedRepoPulls(repo: RepoInfo, token: string): Promise<MergedPull[]> {
  const config = await readConfig()
  const contributions = await contributedOrEmpty(config.githubUser, token)
  const key = repo.fullName.toLowerCase()
  return dedupePulls(contributions.pulls.filter((pull) => pull.repo.toLowerCase() === key))
}

async function repoPulls(repo: RepoInfo, token: string): Promise<MergedPull[]> {
  if (repo.source === 'contributed') return contributedRepoPulls(repo, token)
  return dedupePulls(await repoMergedPulls(repo, token))
}

export async function listMergedPrs(repo: RepoInfo, sinceIso: string, token: string): Promise<MergedPull[]> {
  const pulls = await repoPulls(repo, token)
  return namedFor(
    repo,
    pulls.filter((pull) => pull.mergedAt >= sinceIso),
  )
}

export async function listAllMergedPrs(repo: RepoInfo, token: string): Promise<MergedPull[]> {
  return namedFor(repo, await repoPulls(repo, token))
}

export async function listAllMergedPullDays(repo: RepoInfo, token: string): Promise<string[]> {
  const pulls = await repoPulls(repo, token)
  return pulls.map((pull) => pull.mergedAt)
}
