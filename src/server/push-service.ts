import { loadAllTime } from './alltime'
import { apnsCredentials, sendApnsNotification } from './apns'
import { loadDashboard } from './dashboard'
import { loadMilestones } from './milestones'
import { detectPushEvents } from './push-events'
import { listPushLogins, markEventsSent, readPushRegistration, removePushDevices } from './push-store'

export type PushLoginSummary = {
  login: string
  configured: boolean
  skipped?: 'not-configured' | 'no-devices' | 'no-token'
  events: number
  sent: number
  deliveredKeys: string[]
  removedDevices: number
  errors: string[]
}

export type PushRunSummary = {
  configured: boolean
  logins: number
  sent: number
  results: PushLoginSummary[]
}

export async function evaluatePushForLogin(login: string, now: Date = new Date()): Promise<PushLoginSummary> {
  const credentials = apnsCredentials()
  if (!credentials) {
    return {
      login,
      configured: false,
      skipped: 'not-configured',
      events: 0,
      sent: 0,
      deliveredKeys: [],
      removedDevices: 0,
      errors: [],
    }
  }

  const summary: PushLoginSummary = {
    login,
    configured: true,
    events: 0,
    sent: 0,
    deliveredKeys: [],
    removedDevices: 0,
    errors: [],
  }

  const registration = await readPushRegistration(login)
  if (!registration || registration.devices.length === 0) {
    summary.skipped = 'no-devices'
    return summary
  }
  if (!registration.githubToken) {
    summary.skipped = 'no-token'
    return summary
  }

  const [dashboard, allTime] = await Promise.all([
    loadDashboard(registration.githubToken, now),
    loadAllTime(registration.githubToken, now),
  ])
  const milestones = await loadMilestones(registration.githubToken, now)
  const detected = detectPushEvents({ now, dashboard, allTime, milestones })
  const pending = detected.filter((event) => !registration.sent[event.key])
  summary.events = pending.length
  if (pending.length === 0) return summary

  const deadDeviceIds = new Set<string>()
  const deliveredKeys = new Set<string>()

  for (const device of registration.devices) {
    for (const event of pending) {
      const result = await sendApnsNotification({
        device: { token: device.token, environment: device.environment },
        notification: {
          title: event.title,
          body: event.body,
          deeplink: event.deeplink,
          kind: event.kind,
        },
        credentials,
        nowMs: now.getTime(),
      })
      if (result.ok) {
        summary.sent += 1
        deliveredKeys.add(event.key)
      } else if (result.unregistered) {
        deadDeviceIds.add(device.deviceId)
        break
      } else if (!result.skipped && result.reason) {
        const message = `${device.deviceId}: ${result.reason}`
        if (!summary.errors.includes(message)) summary.errors.push(message)
      }
    }
  }

  if (deadDeviceIds.size > 0) {
    await removePushDevices(login, [...deadDeviceIds])
    summary.removedDevices = deadDeviceIds.size
  }
  summary.deliveredKeys = [...deliveredKeys]
  if (summary.deliveredKeys.length > 0) await markEventsSent(login, summary.deliveredKeys, now)
  return summary
}

export async function runPushChecks(now: Date = new Date()): Promise<PushRunSummary> {
  const credentials = apnsCredentials()
  const logins = await listPushLogins()
  const results: PushLoginSummary[] = []
  if (!credentials) {
    return { configured: false, logins: logins.length, sent: 0, results }
  }
  for (const login of logins) {
    try {
      results.push(await evaluatePushForLogin(login, now))
    } catch (error) {
      results.push({
        login,
        configured: true,
        events: 0,
        sent: 0,
        deliveredKeys: [],
        removedDevices: 0,
        errors: [(error as Error).message],
      })
    }
  }
  return {
    configured: true,
    logins: logins.length,
    sent: results.reduce((total, result) => total + result.sent, 0),
    results,
  }
}
