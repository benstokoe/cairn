import { toDayString } from '~/lib/domain'
import {
  ageDays,
  agingDistribution,
  type FlowBucket,
  type FlowWeek,
  flowWindow,
  flowWindowPulls,
  reviewSummary,
  type SizeDistribution,
  sizeDistribution,
  type TimeToMergeStats,
  timeToMergeStats,
  weeklyMerges,
} from '~/lib/flow'
import {
  listAllMergedPrs,
  listOpenSearchPrs,
  listReviewSearchPrs,
  listTrackedRepos,
  type OpenSearchPr,
  redactToken,
  viewerLogin,
} from './github'

export type FlowOpenItem = {
  repo: string
  repoName: string
  number: number
  title: string
  url: string
  createdAt: string
  isDraft: boolean
  ageDays: number | null
}

export type FlowWaitingItem = {
  repo: string
  repoName: string
  number: number
  title: string
  url: string
  author: string
  createdAt: string
  ageDays: number | null
}

export type FlowData = {
  today: string
  startDay: string
  endDay: string
  generatedAt: string
  merged: {
    unavailable: boolean
    weeks: FlowWeek[]
    allTime: TimeToMergeStats
    windowMerged: number
    totalMerged: number
    sizes: SizeDistribution
  }
  reviews: {
    unavailable: boolean
    prsReviewed: number
    reviews: number
    comments: number
    total: number
    weekly: { startDay: string; count: number }[]
  }
  open: {
    unavailable: boolean
    total: number
    buckets: FlowBucket[]
    prs: FlowOpenItem[]
  }
  waiting: {
    unavailable: boolean
    total: number
    prs: FlowWaitingItem[]
  }
}

function emptyMerged(today: string, unavailable: boolean): FlowData['merged'] {
  return {
    unavailable,
    weeks: weeklyMerges([], today),
    allTime: timeToMergeStats([]),
    windowMerged: 0,
    totalMerged: 0,
    sizes: sizeDistribution([]),
  }
}

function emptyReviews(today: string, unavailable: boolean): FlowData['reviews'] {
  return { unavailable, ...reviewSummary([], '', today) }
}

function emptyOpen(now: Date, unavailable: boolean): FlowData['open'] {
  return {
    unavailable,
    total: 0,
    buckets: agingDistribution([], now).buckets,
    prs: [],
  }
}

function emptyWaiting(unavailable: boolean): FlowData['waiting'] {
  return { unavailable, total: 0, prs: [] }
}

function shortRepoName(fullName: string, login: string): string {
  const parts = fullName.split('/')
  if (parts.length === 2 && parts[0].toLowerCase() === login.toLowerCase()) return parts[1]
  return fullName
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function openItem(pr: OpenSearchPr, login: string, now: Date): FlowOpenItem {
  return {
    repo: pr.repo,
    repoName: shortRepoName(pr.repoName, login),
    number: pr.number,
    title: pr.title,
    url: pr.url,
    createdAt: pr.createdAt,
    isDraft: pr.isDraft,
    ageDays: ageDays(pr.createdAt, now),
  }
}

function waitingItem(pr: OpenSearchPr, login: string, now: Date): FlowWaitingItem {
  return {
    repo: pr.repo,
    repoName: shortRepoName(pr.repoName, login),
    number: pr.number,
    title: pr.title,
    url: pr.url,
    author: pr.author,
    createdAt: pr.createdAt,
    ageDays: ageDays(pr.createdAt, now),
  }
}

async function loadMerged(
  token: string,
  now: Date,
  today: string,
  options: { login?: string; forceRefresh?: boolean } = {},
): Promise<FlowData['merged']> {
  try {
    const repos = await listTrackedRepos(token, now, options)
    const lists = await Promise.all(repos.map((repo) => listAllMergedPrs(repo, token, options)))
    const pulls = lists.flat()
    const windowPulls = flowWindowPulls(pulls, today)
    return {
      unavailable: false,
      weeks: weeklyMerges(pulls, today),
      allTime: timeToMergeStats(pulls),
      windowMerged: windowPulls.length,
      totalMerged: pulls.length,
      sizes: sizeDistribution(windowPulls),
    }
  } catch (error) {
    console.warn(`cairn: flow merged metrics unavailable: ${redactToken(errorText(error), token)}`)
    return emptyMerged(today, true)
  }
}

async function loadReviews(
  login: string,
  token: string,
  today: string,
  options: { forceRefresh?: boolean } = {},
): Promise<FlowData['reviews']> {
  try {
    const prs = await listReviewSearchPrs(login, token, options)
    return { unavailable: false, ...reviewSummary(prs, login, today) }
  } catch (error) {
    console.warn(`cairn: flow review metrics unavailable: ${redactToken(errorText(error), token)}`)
    return emptyReviews(today, true)
  }
}

async function loadOpen(
  login: string,
  token: string,
  now: Date,
  options: { forceRefresh?: boolean } = {},
): Promise<FlowData['open']> {
  try {
    const searchPrs = await listOpenSearchPrs(login, 'authored', token, options)
    const prs = searchPrs
      .map((pr) => openItem(pr, login, now))
      .sort((a, b) => (b.ageDays ?? -1) - (a.ageDays ?? -1) || a.number - b.number)
    const aging = agingDistribution(searchPrs, now)
    return { unavailable: false, total: prs.length, buckets: aging.buckets, prs }
  } catch (error) {
    console.warn(`cairn: flow open PRs unavailable: ${redactToken(errorText(error), token)}`)
    return emptyOpen(now, true)
  }
}

async function loadWaiting(
  login: string,
  token: string,
  now: Date,
  options: { forceRefresh?: boolean } = {},
): Promise<FlowData['waiting']> {
  try {
    const searchPrs = await listOpenSearchPrs(login, 'review-requested', token, options)
    const prs = searchPrs
      .map((pr) => waitingItem(pr, login, now))
      .sort((a, b) => (b.ageDays ?? -1) - (a.ageDays ?? -1) || a.number - b.number)
    return { unavailable: false, total: prs.length, prs }
  } catch (error) {
    console.warn(`cairn: flow review requests unavailable: ${redactToken(errorText(error), token)}`)
    return emptyWaiting(true)
  }
}

export async function loadFlow(
  token: string,
  now = new Date(),
  options: { login?: string; forceRefresh?: boolean } = {},
): Promise<FlowData> {
  const today = toDayString(now)
  const window = flowWindow(today)
  const forceRefresh = options.forceRefresh === true
  let login: string | null = options.login?.trim().toLowerCase() || null
  if (!login) {
    try {
      login = await viewerLogin(token)
    } catch (error) {
      console.warn(`cairn: flow viewer unavailable: ${redactToken(errorText(error), token)}`)
    }
  }
  const [merged, reviews, open, waiting] = await Promise.all([
    loadMerged(token, now, today, { login: login ?? undefined, forceRefresh }),
    login ? loadReviews(login, token, today, { forceRefresh }) : Promise.resolve(emptyReviews(today, true)),
    login ? loadOpen(login, token, now, { forceRefresh }) : Promise.resolve(emptyOpen(now, true)),
    login ? loadWaiting(login, token, now, { forceRefresh }) : Promise.resolve(emptyWaiting(true)),
  ])
  return {
    today,
    startDay: window.startDay,
    endDay: window.endDay,
    generatedAt: now.toISOString(),
    merged,
    reviews,
    open,
    waiting,
  }
}
