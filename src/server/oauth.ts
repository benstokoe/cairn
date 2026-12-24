export type ExchangeInput = {
  code: string
  redirectUri: string
  clientId: string
  clientSecret: string
  oauthBase: string
}

export async function exchangeCodeForToken(input: ExchangeInput): Promise<string | null> {
  const response = await fetch(`${input.oauthBase}/login/oauth/access_token`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': 'cairn-dashboard',
    },
    body: JSON.stringify({
      client_id: input.clientId,
      client_secret: input.clientSecret,
      code: input.code,
      redirect_uri: input.redirectUri,
    }),
  })
  if (!response.ok) return null
  const payload = (await response.json()) as { access_token?: string; error?: string }
  if (payload.error || !payload.access_token) return null
  return payload.access_token
}
