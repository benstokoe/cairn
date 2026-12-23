export function ErrorPanel({ message }: { message: string }) {
  const tokenMissing = message.includes('GITHUB_TOKEN')
  return (
    <div className="error-panel">
      <h1 className="error-title">
        {tokenMissing ? 'Cairn needs a GitHub token' : 'Cairn could not load GitHub data'}
      </h1>
      <p className="error-message">{message}</p>
      {tokenMissing ? (
        <p className="error-hint">
          Start the server with <code>GITHUB_TOKEN=ghp_… pnpm dev</code>. The token stays on the server and
          never reaches the browser.
        </p>
      ) : null}
    </div>
  )
}
