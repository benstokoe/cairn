import { countLandedLines, type RepoSource } from '~/lib/domain'
import { cached, invalidatePersisted } from './cache'
import { readConfig } from './config'
import { type Contributions, dedupePulls, fetchContributions, type GraphQLCaller } from './contributions'
import { preferenceFor, readSettings } from './settings'
import { recordTrackedRepos } from './tracked-store'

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

export function redactToken(message: string, token: string): string {
  return token ? message.split(token).join('[redacted]') : message
}

export async function invalidateGitHubCachesForLogin(login: string, repoFullName?: string): Promise<void> {
  const user = login.trim().toLowerCase()
  if (!user) return
  const keys = [
    `repos:v3:${user}`,
    `contrib:v3:${user}`,
    `flow:reviews:v2:${user}`,
    `flow:open:v2:authored:${user}`,
    `flow:open:v2:review-requested:${user}`,
  ]
  if (repoFullName) {
    const repo = repoFullName.trim().toLowerCase()
    if (repo) keys.push(`repo:v3:${user}:${repo}`, `pulls:v3:${user}:${repo}`)
  }
  await Promise.all(keys.map((key) => invalidatePersisted(key)))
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
    const body = redactToken((await response.text()).slice(0, 300), token)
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

const viewerMemo = new Map<string, string>()

export async function viewerLogin(token: string): Promise<string> {
  const cachedLogin = viewerMemo.get(token)
  if (cachedLogin) return cachedLogin
  const data = await ghGraphQL<{ viewer: { login: string } }>(
    'Viewer',
    'query Viewer { viewer { login } }',
    {},
    token,
  )
  const login = data.viewer.login
  if (viewerMemo.size > 100) viewerMemo.clear()
  viewerMemo.set(token, login)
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

function loadContributions(user: string, token: string, forceRefresh = false): Promise<Contributions> {
  const call: GraphQLCaller = (operation, query, variables) => ghGraphQL(operation, query, variables, token)
  return cached(
    `contrib:v3:${user.trim().toLowerCase()}`,
    { ttlMs: REPO_TTL, staleWhileRevalidate: true, maxAgeMs: PERSISTENT_MAX_AGE, forceRefresh },
    () => fetchContributions(user, call),
  )
}

async function contributedOrEmpty(user: string, token: string, forceRefresh = false): Promise<Contributions> {
  try {
    return await loadContributions(user, token, forceRefresh)
  } catch (error) {
    const message = redactToken(error instanceof Error ? error.message : String(error), token)
    console.warn(`cairn: contributed repos could not be loaded: ${message}`)
    return EMPTY_CONTRIBUTIONS
  }
}

export async function listTrackedRepos(
  token: string,
  now = new Date(),
  options: { includeHidden?: boolean; login?: string; forceRefresh?: boolean } = {},
): Promise<RepoInfo[]> {
  const config = await readConfig()
  const login = (options.login ?? (await viewerLogin(token))).trim().toLowerCase()
  const forceRefresh = options.forceRefresh === true
  const owned = await cached(
    `repos:v3:${login}`,
    { ttlMs: REPO_TTL, staleWhileRevalidate: true, maxAgeMs: PERSISTENT_MAX_AGE, forceRefresh },
    () => fetchOwnedRepos(login, token),
  )
  const contributions = await contributedOrEmpty(login, token, forceRefresh)
  const cutoff = now.getTime() - config.trackedWindowDays * 24 * 60 * 60 * 1000
  const tracked = new Map<string, RepoInfo>()
  for (const repo of owned) {
    if (Date.parse(repo.pushedAt) >= cutoff) tracked.set(repo.fullName.toLowerCase(), repo)
  }
  for (const repo of contributions.repos) {
    const key = repo.fullName.toLowerCase()
    if (tracked.has(key)) continue
    if (sourceForOwner(repo.fullName, login) !== 'contributed') continue
    tracked.set(key, repo)
  }
  for (const pinned of config.pinnedRepos) {
    const fullName = pinned.includes('/') ? pinned : `${login}/${pinned}`
    const key = fullName.toLowerCase()
    if (tracked.has(key)) continue
    const source = sourceForOwner(fullName, login)
    try {
      const repo = await cached(
        `repo:v3:${login}:${key}`,
        { ttlMs: REPO_TTL, staleWhileRevalidate: true, maxAgeMs: PERSISTENT_MAX_AGE, forceRefresh },
        () => fetchRepo(fullName, token, source),
      )
      tracked.set(key, repo)
    } catch (error) {
      const message = redactToken(error instanceof Error ? error.message : String(error), token)
      console.warn(`cairn: pinned repo ${fullName} could not be loaded: ${message}`)
    }
  }
  await recordTrackedRepos(
    login,
    [...tracked.values()].map((repo) => repo.fullName),
    now,
  )
  const settings = await readSettings(login)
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
  createdAt: string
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
  createdAt: string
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
        number title url createdAt mergedAt additions author { login }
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
        createdAt: node.createdAt,
        mergedAt: node.mergedAt,
        author: node.author?.login ?? 'unknown',
        landedLines,
        source: repo.source,
      })
    }
    if (!connection.pageInfo.hasNextPage) break
    cursor = connection.pageInfo.endCursor
  }
  return pulls
}

function repoMergedPulls(
  repo: RepoInfo,
  token: string,
  login: string,
  forceRefresh = false,
): Promise<MergedPull[]> {
  return cached(
    `pulls:v3:${login}:${repo.fullName.toLowerCase()}`,
    { ttlMs: PULLS_TTL, staleWhileRevalidate: true, maxAgeMs: PERSISTENT_MAX_AGE, forceRefresh },
    () => fetchMergedPulls(repo, token),
  )
}

function namedFor(repo: RepoInfo, pulls: MergedPull[]): MergedPull[] {
  if (repo.displayName === repo.name) return pulls
  return pulls.map((pull) => ({ ...pull, repoName: repo.displayName }))
}

async function contributedRepoPulls(
  repo: RepoInfo,
  token: string,
  login: string,
  forceRefresh = false,
): Promise<MergedPull[]> {
  const contributions = await contributedOrEmpty(login, token, forceRefresh)
  const key = repo.fullName.toLowerCase()
  return dedupePulls(contributions.pulls.filter((pull) => pull.repo.toLowerCase() === key))
}

async function repoPulls(
  repo: RepoInfo,
  token: string,
  login: string,
  forceRefresh = false,
): Promise<MergedPull[]> {
  if (repo.source === 'contributed') return contributedRepoPulls(repo, token, login, forceRefresh)
  return dedupePulls(await repoMergedPulls(repo, token, login, forceRefresh))
}

async function resolveLogin(token: string, login?: string): Promise<string> {
  return (login ?? (await viewerLogin(token))).trim().toLowerCase()
}

export async function listMergedPrs(
  repo: RepoInfo,
  sinceIso: string,
  token: string,
  options: { login?: string; forceRefresh?: boolean } = {},
): Promise<MergedPull[]> {
  const login = await resolveLogin(token, options.login)
  const pulls = await repoPulls(repo, token, login, options.forceRefresh === true)
  return namedFor(
    repo,
    pulls.filter((pull) => pull.mergedAt >= sinceIso),
  )
}

export async function listAllMergedPrs(
  repo: RepoInfo,
  token: string,
  options: { login?: string; forceRefresh?: boolean } = {},
): Promise<MergedPull[]> {
  const login = await resolveLogin(token, options.login)
  return namedFor(repo, await repoPulls(repo, token, login, options.forceRefresh === true))
}

export async function listAllMergedPullDays(
  repo: RepoInfo,
  token: string,
  options: { login?: string; forceRefresh?: boolean } = {},
): Promise<string[]> {
  const login = await resolveLogin(token, options.login)
  const pulls = await repoPulls(repo, token, login, options.forceRefresh === true)
  return pulls.map((pull) => pull.mergedAt)
}

export type ReviewSearchEvent = {
  author: string
  createdAt: string
}

export type ReviewSearchPr = {
  repo: string
  number: number
  author: string
  reviews: ReviewSearchEvent[]
  comments: ReviewSearchEvent[]
}

export type OpenSearchPr = {
  repo: string
  repoName: string
  number: number
  title: string
  url: string
  createdAt: string
  isDraft: boolean
  author: string
}

const FLOW_SEARCH_PAGES = 3

type GqlAuthor = { login: string } | null
type GqlEventNode = { author: GqlAuthor; createdAt: string }
type GqlReviewSearchNode = {
  number: number
  author: GqlAuthor
  repository: { nameWithOwner: string } | null
  reviews: { nodes: (GqlEventNode | null)[] } | null
  comments: { nodes: (GqlEventNode | null)[] } | null
}
type GqlOpenSearchNode = {
  number: number
  title: string
  url: string
  createdAt: string
  isDraft: boolean
  author: GqlAuthor
  repository: { nameWithOwner: string } | null
}
type GqlSearchConnection<TNode> = {
  pageInfo: GqlPageInfo
  nodes: (TNode | null)[]
}
type GqlSearchData<TNode> = { search: GqlSearchConnection<TNode> }

const FLOW_REVIEWS_QUERY = `
query FlowReviews($search: String!, $cursor: String) {
  search(query: $search, type: ISSUE, first: 100, after: $cursor) {
    pageInfo { hasNextPage endCursor }
    nodes {
      ... on PullRequest {
        number author { login } repository { nameWithOwner }
        reviews(first: 50) { nodes { author { login } createdAt } }
        comments(first: 100) { nodes { author { login } createdAt } }
      }
    }
  }
}`

const FLOW_OPEN_QUERY = `
query FlowOpen($search: String!, $cursor: String) {
  search(query: $search, type: ISSUE, first: 100, after: $cursor) {
    pageInfo { hasNextPage endCursor }
    nodes {
      ... on PullRequest {
        number title url createdAt isDraft author { login } repository { nameWithOwner }
      }
    }
  }
}`

function searchEvents(nodes: (GqlEventNode | null)[] | null): ReviewSearchEvent[] {
  return (nodes ?? [])
    .filter((node): node is GqlEventNode => Boolean(node))
    .map((node) => ({ author: node.author?.login ?? '', createdAt: node.createdAt }))
}

async function fetchReviewSearch(
  login: string,
  qualifier: 'commenter' | 'reviewed-by',
  token: string,
): Promise<ReviewSearchPr[]> {
  const search = `is:pr ${qualifier}:${login} -author:${login}`
  const prs: ReviewSearchPr[] = []
  let cursor: string | null = null
  for (let page = 0; page < FLOW_SEARCH_PAGES; page++) {
    const data: GqlSearchData<GqlReviewSearchNode> = await ghGraphQL<GqlSearchData<GqlReviewSearchNode>>(
      'FlowReviews',
      FLOW_REVIEWS_QUERY,
      { search, cursor },
      token,
    )
    for (const node of data.search.nodes) {
      if (!node?.repository) continue
      prs.push({
        repo: node.repository.nameWithOwner,
        number: node.number,
        author: node.author?.login ?? '',
        reviews: searchEvents(node.reviews?.nodes ?? null),
        comments: searchEvents(node.comments?.nodes ?? null),
      })
    }
    if (!data.search.pageInfo.hasNextPage) break
    cursor = data.search.pageInfo.endCursor
  }
  return prs
}

export async function listReviewSearchPrs(
  login: string,
  token: string,
  options: { forceRefresh?: boolean } = {},
): Promise<ReviewSearchPr[]> {
  return cached(
    `flow:reviews:v2:${login.trim().toLowerCase()}`,
    {
      ttlMs: PULLS_TTL,
      staleWhileRevalidate: true,
      maxAgeMs: PERSISTENT_MAX_AGE,
      forceRefresh: options.forceRefresh === true,
    },
    async () => {
      const [commented, reviewed] = await Promise.all([
        fetchReviewSearch(login, 'commenter', token),
        fetchReviewSearch(login, 'reviewed-by', token),
      ])
      const merged = new Map<string, ReviewSearchPr>()
      for (const pr of [...commented, ...reviewed]) {
        merged.set(`${pr.repo.toLowerCase()}#${pr.number}`, pr)
      }
      return [...merged.values()]
    },
  )
}

async function fetchOpenSearch(
  login: string,
  kind: 'authored' | 'review-requested',
  token: string,
): Promise<OpenSearchPr[]> {
  const search =
    kind === 'authored' ? `is:pr is:open author:${login}` : `is:pr is:open review-requested:${login}`
  const prs: OpenSearchPr[] = []
  let cursor: string | null = null
  for (let page = 0; page < FLOW_SEARCH_PAGES; page++) {
    const data: GqlSearchData<GqlOpenSearchNode> = await ghGraphQL<GqlSearchData<GqlOpenSearchNode>>(
      'FlowOpen',
      FLOW_OPEN_QUERY,
      { search, cursor },
      token,
    )
    for (const node of data.search.nodes) {
      if (!node?.repository) continue
      prs.push({
        repo: node.repository.nameWithOwner,
        repoName: node.repository.nameWithOwner,
        number: node.number,
        title: node.title,
        url: node.url,
        createdAt: node.createdAt,
        isDraft: node.isDraft,
        author: node.author?.login ?? '',
      })
    }
    if (!data.search.pageInfo.hasNextPage) break
    cursor = data.search.pageInfo.endCursor
  }
  return prs
}

export async function listOpenSearchPrs(
  login: string,
  kind: 'authored' | 'review-requested',
  token: string,
  options: { forceRefresh?: boolean } = {},
): Promise<OpenSearchPr[]> {
  return cached(
    `flow:open:v2:${kind}:${login.trim().toLowerCase()}`,
    {
      ttlMs: PULLS_TTL,
      staleWhileRevalidate: true,
      maxAgeMs: PERSISTENT_MAX_AGE,
      forceRefresh: options.forceRefresh === true,
    },
    () => fetchOpenSearch(login, kind, token),
  )
}
