import { useEffect, useState } from 'react'
import type { DigestNarrative } from '~/server/digest-narrative'
import { refreshDigestNarrative } from '~/server/digest-refresh'

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

export function DigestNarrativeCard({ initial }: { initial: DigestNarrative }) {
  const [narrative, setNarrative] = useState(initial)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setNarrative(initial)
    setError(null)
  }, [initial])

  async function regenerate() {
    if (refreshing) return
    setRefreshing(true)
    setError(null)
    try {
      const result = await refreshDigestNarrative()
      if (result.error !== null) throw new Error(result.error)
      if (result.data === null) throw new Error('Session expired. Reload and sign in again.')
      setNarrative(result.data)
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <section
      className="ops-card ops-digest-narrative"
      aria-labelledby="digest-narrative-title"
      aria-busy={refreshing}
    >
      <header className="ops-card-head ops-narrative-head">
        <h2 id="digest-narrative-title">The week in a paragraph</h2>
        <div className="ops-narrative-tools">
          <span className={`ops-narrative-source${narrative.source === 'model' ? ' is-model' : ''}`}>
            {narrative.source === 'model' ? 'AI summary' : 'Plain summary'}
          </span>
          <button
            type="button"
            className="ops-ghost-btn ops-narrative-refresh"
            onClick={regenerate}
            disabled={refreshing}
          >
            {refreshing ? 'Regenerating...' : 'Regenerate'}
          </button>
        </div>
      </header>
      <div className="ops-narrative-body" aria-live="polite">
        <p className="ops-narrative-text">{narrative.paragraph}</p>
        <p className="ops-narrative-least">
          <span className="ops-narrative-least-label">What moved least:</span>
          {narrative.leastMoved.replace(/^What moved least:\s*/i, '')}
        </p>
      </div>
      {error ? (
        <p className="ops-narrative-error" role="alert">
          Could not regenerate the summary: {error}
        </p>
      ) : null}
    </section>
  )
}
