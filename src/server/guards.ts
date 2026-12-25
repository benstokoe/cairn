import { redirect } from '@tanstack/react-router'
import { getAllTime, getDayDetail, getDigest, getRepoDetail } from './fns'

export async function requireAllTime() {
  const result = await getAllTime()
  if (result.unauthenticated) throw redirect({ to: '/login' })
  return result
}

export async function requireRepoDetail(name: string) {
  const result = await getRepoDetail({ data: { name } })
  if (result.unauthenticated) throw redirect({ to: '/login' })
  return result
}

export async function requireDayDetail(day: string) {
  const result = await getDayDetail({ data: { day } })
  if (result.unauthenticated) throw redirect({ to: '/login' })
  return result
}

export async function requireDigest() {
  const result = await getDigest()
  if (result.unauthenticated) throw redirect({ to: '/login' })
  return result
}
