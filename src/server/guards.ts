import { redirect } from '@tanstack/react-router'
import { SESSION_EXPIRED_ERROR } from '~/lib/auth'
import {
  getAllTime,
  getDayDetail,
  getDigest,
  getFlow,
  getMilestones,
  getRecordHighlights,
  getRepoDetail,
  getSettings,
  getSlackSettings,
  getYear,
} from './fns'

export function redirectToLogin(expired: boolean) {
  if (!expired) return redirect({ to: '/login' })
  return redirect({ to: '/login', search: { error: SESSION_EXPIRED_ERROR } })
}

export async function requireAllTime() {
  const result = await getAllTime()
  if (result.unauthenticated) throw redirectToLogin(result.expired)
  return result
}

export async function requireRepoDetail(name: string) {
  const result = await getRepoDetail({ data: { name } })
  if (result.unauthenticated) throw redirectToLogin(result.expired)
  return result
}

export async function requireDayDetail(day: string) {
  const result = await getDayDetail({ data: { day } })
  if (result.unauthenticated) throw redirectToLogin(result.expired)
  return result
}

export async function requireSettings() {
  const result = await getSettings()
  if (result.unauthenticated) throw redirectToLogin(result.expired)
  return result
}

export async function requireSlackSettings() {
  const result = await getSlackSettings()
  if (result.unauthenticated) throw redirectToLogin(result.expired)
  return result
}

export async function requireDigest() {
  const result = await getDigest()
  if (result.unauthenticated) throw redirectToLogin(result.expired)
  return result
}

export async function requireRecordHighlights() {
  const result = await getRecordHighlights()
  if (result.unauthenticated) throw redirectToLogin(result.expired)
  return result
}

export async function requireYear(year: number) {
  const result = await getYear({ data: { year } })
  if (result.unauthenticated) throw redirectToLogin(result.expired)
  return result
}

export async function requireMilestones() {
  const result = await getMilestones()
  if (result.unauthenticated) throw redirectToLogin(result.expired)
  return result
}

export async function requireFlow() {
  const result = await getFlow()
  if (result.unauthenticated) throw redirectToLogin(result.expired)
  return result
}
