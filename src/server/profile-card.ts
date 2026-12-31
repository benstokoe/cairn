import { buildProfileCardSvg } from '~/lib/profile-card'
import { renderSharePng } from './share'

export async function handleProfileCardRequest(request: Request): Promise<Response | null> {
  const path = new URL(request.url).pathname
  const match = /^\/u\/([^/]+)\.png$/.exec(path)
  if (!match || request.method !== 'GET') return null
  let login: string
  try {
    login = decodeURIComponent(match[1])
  } catch {
    return new Response('Not found', { status: 404 })
  }
  const { loadPublicProfile } = await import('./profile')
  const result = await loadPublicProfile(login)
  if (result.status === 'not-found') return new Response('Not found', { status: 404 })
  if (result.status === 'cold') {
    return new Response('Open Cairn while signed in once to warm the public profile card.', { status: 404 })
  }
  if (result.profile.totals.landedWork === 0) {
    return new Response('Nothing public to show yet.', { status: 404 })
  }
  try {
    const png = await renderSharePng(buildProfileCardSvg(result.profile))
    return new Response(png as unknown as BodyInit, {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=300' },
    })
  } catch {
    return new Response('Could not render the profile share card.', { status: 502 })
  }
}
