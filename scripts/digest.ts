import { formatDayLabel, plural, timeZoneLabel } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import { streakConfigCopy } from '~/lib/streak'
import { type DigestData, loadDigest } from '~/server/alltime'

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function renderDigestText(digest: DigestData): string {
  const zone = digest.timeZoneLabel?.trim() || timeZoneLabel(digest.timeZone)
  const range = `${formatDayLabel(digest.weekStart)} – ${formatDayLabel(digest.weekEnd)} · ${zone}`
  const lines = [
    `CAIRN WEEKLY DIGEST`,
    range,
    '',
    `PRs merged:   ${formatNumber(digest.landedWork)}`,
    `Landed lines: ${formatNumber(digest.landedLines)}`,
    `Repos:        ${digest.repos.length}`,
    `Streak:       ${digest.streak} ${plural(digest.streak, 'day')}`,
    `Streak rules: ${streakConfigCopy(digest.streakConfig)}`,
    `Best day:     ${
      digest.bestDay
        ? `${formatDayLabel(digest.bestDay.day)} — ${digest.bestDay.landedWork} ${plural(digest.bestDay.landedWork, 'PR')}, ${formatNumber(digest.bestDay.landedLines)} lines`
        : 'quiet week — nothing landed'
    }`,
    '',
    'Day by day:',
    ...digest.days.map(
      (day) =>
        `  ${formatDayLabel(day.day).padEnd(12)} ${String(day.landedWork).padStart(3)} PRs  ${formatNumber(day.landedLines).padStart(6)} lines`,
    ),
    '',
    digest.repos.length ? 'By repo:' : 'By repo: quiet week — nothing landed.',
    ...digest.repos.map(
      (repo) =>
        `  ${repo.repoName.padEnd(20)} ${String(repo.landedWork).padStart(3)} PRs  ${formatNumber(repo.landedLines).padStart(6)} lines`,
    ),
  ]
  return lines.join('\n')
}

export function renderDigestHtml(digest: DigestData): string {
  const range = `${formatDayLabel(digest.weekStart)} – ${formatDayLabel(digest.weekEnd)}`
  const zone = digest.timeZoneLabel?.trim() || timeZoneLabel(digest.timeZone)
  const base = (process.env.VITE_CAIRN_PUBLIC_URL || 'http://127.0.0.1:5173').replace(/\/$/, '')
  const repoRows = digest.repos
    .map(
      (repo) =>
        `<tr><td style="padding:8px 0;border-bottom:1px solid #23262a;color:#f1ede6;font-weight:600">${escapeHtml(repo.repoName)}</td><td style="padding:8px 0;border-bottom:1px solid #23262a;text-align:right;color:#d2cdc5">${repo.landedWork}</td><td style="padding:8px 0;border-bottom:1px solid #23262a;text-align:right;color:#d2cdc5">${formatNumber(repo.landedLines)}</td></tr>`,
    )
    .join('')
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cairn weekly digest</title></head>
<body style="margin:0;background:#0b0c0e;color:#f4efe6;font-family:Gabarito,ui-sans-serif,sans-serif">
  <div style="max-width:560px;margin:0 auto;padding:32px 24px">
    <p style="margin:0 0 6px;font-size:20px;font-weight:700;color:#f4efe6">Cairn weekly digest</p>
    <p style="margin:0 0 24px;font-size:13px;color:#9a958d">${escapeHtml(range)} · ${escapeHtml(zone)}</p>
    <div style="background:#15171a;border:1px solid rgba(255,255,255,0.08);border-radius:20px;padding:24px">
      <p style="margin:0;font-size:13px;color:#b3aea6">PRs merged</p>
      <p style="margin:2px 0 18px;font-size:56px;font-weight:760;letter-spacing:-2px;color:#ff8a54">${formatNumber(digest.landedWork)}</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        <tr><td style="padding:8px 0;border-bottom:1px solid #23262a;color:#9a958d">Landed lines</td><td style="padding:8px 0;border-bottom:1px solid #23262a;text-align:right;color:#f1ede6;font-weight:600">${formatNumber(digest.landedLines)}</td></tr>
        <tr><td style="padding:8px 0;border-bottom:1px solid #23262a;color:#9a958d">Repos</td><td style="padding:8px 0;border-bottom:1px solid #23262a;text-align:right;color:#f1ede6;font-weight:600">${digest.repos.length}</td></tr>
        <tr><td style="padding:8px 0;border-bottom:1px solid #23262a;color:#9a958d">Streak</td><td style="padding:8px 0;border-bottom:1px solid #23262a;text-align:right;color:#f1ede6;font-weight:600">${digest.streak} ${plural(digest.streak, 'day')}</td></tr>
        <tr><td colspan="2" style="padding:0 0 8px;border-bottom:1px solid #23262a;font-size:12px;color:#9a958d">Active days only · ${escapeHtml(streakConfigCopy(digest.streakConfig))}</td></tr>
        <tr><td style="padding:8px 0;color:#9a958d">Best day</td><td style="padding:8px 0;text-align:right;color:#f1ede6;font-weight:600">${digest.bestDay ? `${escapeHtml(formatDayLabel(digest.bestDay.day))} — ${digest.bestDay.landedWork} PRs` : 'quiet week'}</td></tr>
      </table>
    </div>
    ${
      repoRows
        ? `<div style="background:#15171a;border:1px solid rgba(255,255,255,0.08);border-radius:20px;padding:20px 24px;margin-top:14px"><p style="margin:0 0 10px;font-size:15px;font-weight:700">By repo</p><table style="width:100%;border-collapse:collapse;font-size:14px"><tr><th style="text-align:left;padding:0 0 8px;font-size:12px;color:#9a958d;font-weight:600">Repo</th><th style="text-align:right;padding:0 0 8px;font-size:12px;color:#9a958d;font-weight:600">PRs</th><th style="text-align:right;padding:0 0 8px;font-size:12px;color:#9a958d;font-weight:600">Lines</th></tr>${repoRows}</table></div>`
        : ''
    }
    <p style="margin:20px 0 0;font-size:12px;color:#6f6a63">Cairn · <a href="${base}/digest" style="color:#ffb07c">Open the digest</a></p>
  </div>
</body></html>`
}

async function sendResend(html: string, text: string, digest: DigestData): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY as string
  const to = process.env.DIGEST_TO
  if (!to) {
    console.error('cairn digest: DIGEST_TO is not set — printing instead of sending.')
    return
  }
  const from = process.env.DIGEST_FROM || 'Cairn <onboarding@resend.dev>'
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: `Cairn weekly digest — ${formatDayLabel(digest.weekStart)} – ${formatDayLabel(digest.weekEnd)}`,
      html,
      text,
    }),
  })
  if (!response.ok) {
    const body = (await response.text()).slice(0, 300)
    throw new Error(`Resend ${response.status}: ${body}`)
  }
  console.log(`cairn digest: sent to ${to}`)
}

async function main(): Promise<void> {
  const token = process.env.GITHUB_TOKEN?.trim()
  if (!token) {
    console.error('cairn digest: GITHUB_TOKEN is not set. Set a read-only token for the CLI digest.')
    process.exitCode = 1
    return
  }
  const digest = await loadDigest(token)
  const text = renderDigestText(digest)
  const html = renderDigestHtml(digest)
  if (process.argv.includes('--html')) {
    console.log(html)
    return
  }
  if (process.env.RESEND_API_KEY) {
    await sendResend(html, text, digest)
    return
  }
  console.log(text)
}

if (import.meta.main) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
