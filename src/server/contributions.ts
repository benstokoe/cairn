import { countLandedLines, type RepoSource } from '~/lib/domain'

export type ContributedRepoInfo = {
  fullName: string
  name: string
  displayName: string
  description: string
  defaultBranch: string
  pushedAt: string
  source: RepoSource
  isPrivate: boolean
}

export type ContributedPull = {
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

export type Contributions = {
  repos: ContributedRepoInfo[]
  pulls: ContributedPull[]
}

export type GraphQLCaller = (
  operation: string,
  query: string,
  variables: Record<string, unknown>,
) => Promise<unknown>

type GqlFile = { path?: string; additions?: number }

type GqlContributionNode = {
  number?: number
  title?: string
  url?: string
  createdAt?: string | null
  mergedAt?: string | null
  additions?: number
  author?: { login?: string } | null
  repository?: {
    nameWithOwner?: string
    name?: string
    description?: string | null
    pushedAt?: string
    owner?: { login?: string } | null
    defaultBranchRef?: { name?: string } | null
    isPrivate?: boolean
  } | null
  files?: {
    pageInfo?: { hasNextPage?: boolean }
    nodes?: (GqlFile | null)[]
  } | null
}

type GqlPageInfo = { hasNextPage: boolean; endCursor: string | null }

type SearchData = {
  search?: {
    pageInfo: GqlPageInfo
    nodes: (GqlContributionNode | null)[]
  }
}

const CONTRIBUTIONS_QUERY = `
query ContributedWork($q: String!, $cursor: String) {
  search(query: $q, type: ISSUE, first: 100, after: $cursor) {
    pageInfo { hasNextPage endCursor }
    nodes {
      ... on PullRequest {
        number title url createdAt mergedAt additions author { login }
        repository { nameWithOwner name description pushedAt isPrivate owner { login } defaultBranchRef { name } }
        files(first: 100) { pageInfo { hasNextPage } nodes { path additions } }
      }
    }
  }
}`

const MAX_SEARCH_PAGES = 10

export function contributionSearchQuery(login: string): string {
  const user = login.trim()
  return `is:pr is:merged author:${user} -user:${user}`
}

export function pullIdentity(pull: { repo: string; number: number }): string {
  return `${pull.repo.toLowerCase()}#${pull.number}`
}

export function dedupePulls<T extends { repo: string; number: number }>(pulls: T[]): T[] {
  const seen = new Set<string>()
  const unique: T[] = []
  for (const pull of pulls) {
    const identity = pullIdentity(pull)
    if (seen.has(identity)) continue
    seen.add(identity)
    unique.push(pull)
  }
  return unique
}

export function contributionsFromNodes(nodes: (GqlContributionNode | null)[], login: string): Contributions {
  const user = login.trim().toLowerCase()
  const repos = new Map<string, ContributedRepoInfo>()
  const pulls: ContributedPull[] = []
  for (const node of nodes) {
    if (!node?.mergedAt || typeof node.number !== 'number' || !node.repository?.nameWithOwner) continue
    const fullName = node.repository.nameWithOwner
    const owner = (node.repository.owner?.login ?? fullName.split('/')[0] ?? '').trim().toLowerCase()
    if (!owner || owner === user) continue
    const authorLogin = node.author?.login?.trim() ?? ''
    if (authorLogin.toLowerCase() !== user) continue

    const name = node.repository.name ?? fullName.split('/')[1] ?? fullName
    const repoKey = fullName.toLowerCase()
    if (!repos.has(repoKey)) {
      repos.set(repoKey, {
        fullName,
        name,
        displayName: name,
        description: node.repository.description?.trim() ?? '',
        defaultBranch: node.repository.defaultBranchRef?.name ?? 'main',
        pushedAt: node.repository.pushedAt ?? node.mergedAt,
        source: 'contributed',
        isPrivate: node.repository.isPrivate !== false,
      })
    }

    const files = (node.files?.nodes ?? []).flatMap((file) =>
      file?.path && typeof file.additions === 'number'
        ? [{ filename: file.path, additions: file.additions }]
        : [],
    )
    const counted = countLandedLines(files)
    const truncated = node.files?.pageInfo?.hasNextPage ?? false
    const additions = typeof node.additions === 'number' ? node.additions : 0
    const landedLines = truncated ? Math.max(0, additions - counted.excludedLines) : counted.landedLines

    pulls.push({
      repo: fullName,
      repoName: name,
      number: node.number,
      title: node.title ?? '',
      url: node.url ?? `https://github.com/${fullName}/pull/${node.number}`,
      createdAt: node.createdAt ?? node.mergedAt,
      mergedAt: node.mergedAt,
      author: authorLogin,
      landedLines,
      source: 'contributed',
    })
  }
  return { repos: [...repos.values()], pulls: dedupePulls(pulls) }
}

export async function fetchContributions(login: string, call: GraphQLCaller): Promise<Contributions> {
  const query = contributionSearchQuery(login)
  const repos = new Map<string, ContributedRepoInfo>()
  const pulls: ContributedPull[] = []
  let cursor: string | null = null
  for (let page = 0; page < MAX_SEARCH_PAGES; page++) {
    const data = (await call('ContributedWork', CONTRIBUTIONS_QUERY, { q: query, cursor })) as SearchData
    const connection = data.search
    if (!connection) break
    const chunk = contributionsFromNodes(connection.nodes, login)
    for (const repo of chunk.repos) {
      const key = repo.fullName.toLowerCase()
      if (!repos.has(key)) repos.set(key, repo)
    }
    pulls.push(...chunk.pulls)
    if (!connection.pageInfo.hasNextPage) break
    cursor = connection.pageInfo.endCursor
  }
  return { repos: [...repos.values()], pulls: dedupePulls(pulls) }
}
