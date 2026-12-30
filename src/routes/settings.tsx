import { createFileRoute } from '@tanstack/react-router'
import { useId, useRef, useState } from 'react'
import { OpsError, OpsLoading, OpsShell } from '~/components/ops/OpsShell'
import { shareMeta } from '~/lib/meta'
import {
  type DashboardResultOf,
  errorMessage,
  type RepoSetting,
  type SettingsData,
  saveRepoSettings,
} from '~/server/fns'
import { requireSettings } from '~/server/guards'
import opsCss from '~/styles/ops.css?url'

export const Route = createFileRoute('/settings')({
  head: () => ({
    meta: shareMeta('Settings', 'Choose which repositories appear in Cairn and what they are called.'),
    links: [{ rel: 'stylesheet', href: opsCss }],
  }),
  loader: () => requireSettings(),
  pendingMs: 150,
  pendingMinMs: 300,
  pendingComponent: () => <OpsLoading active="settings" variant="settings" />,
  component: SettingsPage,
})

function SettingsPage() {
  const result = Route.useLoaderData() as DashboardResultOf<SettingsData>
  if (result.error !== null || result.data === null) {
    return <OpsError message={result.error ?? 'Not signed in'} active="settings" />
  }
  return <SettingsView initial={result.data.repos} />
}

function SettingsView({ initial }: { initial: RepoSetting[] }) {
  const [repos, setRepos] = useState(initial)
  const update = (fullName: string, patch: Partial<RepoSetting>) => {
    setRepos((current) => current.map((repo) => (repo.fullName === fullName ? { ...repo, ...patch } : repo)))
  }
  const hiddenCount = repos.filter((repo) => repo.hidden).length

  return (
    <OpsShell active="settings">
      <header className="ops-head">
        <div className="ops-title-wrap ops-title-inline">
          <h1 className="ops-title">Settings</h1>
          <span className="ops-date">
            {repos.length - hiddenCount} shown · {hiddenCount} hidden
          </span>
        </div>
      </header>
      <p className="ops-settings-lede">
        Hidden repos drop out of Today, History, all-time, the weekly digest and totals. A display name
        replaces the GitHub repo name everywhere it appears.
      </p>
      {repos.length === 0 ? (
        <section className="ops-card ops-quiet ops-quiet-page">
          <p className="ops-quiet-title">No tracked repos</p>
          <p className="ops-quiet-sub">Push to a repo in the tracked window and it will show up here.</p>
        </section>
      ) : (
        <section className="ops-card ops-settings-card" aria-label="Tracked repos">
          <ul className="ops-settings-list">
            {repos.map((repo) => (
              <RepoRow key={repo.fullName} repo={repo} onChange={update} />
            ))}
          </ul>
        </section>
      )}
    </OpsShell>
  )
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error'

function RepoRow({
  repo,
  onChange,
}: {
  repo: RepoSetting
  onChange: (fullName: string, patch: Partial<RepoSetting>) => void
}) {
  const inputId = useId()
  const [name, setName] = useState(repo.displayName)
  const [hidden, setHidden] = useState(repo.hidden)
  const [state, setState] = useState<SaveState>('idle')
  const [error, setError] = useState<string | null>(null)
  const skipBlurCommit = useRef(false)

  async function persist(nextName: string, nextHidden: boolean) {
    setState('saving')
    setError(null)
    try {
      const result = await saveRepoSettings({
        data: { fullName: repo.fullName, hidden: nextHidden, displayName: nextName },
      })
      if (result.error !== null) throw new Error(result.error)
      if (result.data === null) throw new Error('Not signed in.')
      setName(result.data.displayName)
      setHidden(result.data.hidden)
      onChange(repo.fullName, { displayName: result.data.displayName, hidden: result.data.hidden })
      setState('saved')
    } catch (cause) {
      setError(errorMessage(cause))
      setState('error')
    }
  }

  function toggle(shown: boolean) {
    const nextHidden = !shown
    setHidden(nextHidden)
    onChange(repo.fullName, { hidden: nextHidden })
    void persist(name, nextHidden)
  }

  function commitName() {
    if (state === 'saving') return
    const trimmed = name.trim()
    if (trimmed === repo.displayName && hidden === repo.hidden) return
    void persist(trimmed, hidden)
  }

  const resetLocked = name === repo.name || state === 'saving'

  return (
    <li className={`ops-setting${hidden ? ' is-hidden' : ''}`}>
      <div className="ops-setting-main">
        <div className="ops-setting-title">
          <span className="ops-setting-name">{repo.displayName}</span>
          <span className="ops-setting-slug">{repo.fullName}</span>
        </div>
        {repo.description ? <p className="ops-setting-desc">{repo.description}</p> : null}
      </div>
      <div className="ops-setting-controls">
        <label className="ops-switch">
          <input
            type="checkbox"
            checked={!hidden}
            aria-label={`Show ${repo.displayName} in Cairn`}
            onChange={(event) => toggle(event.target.checked)}
          />
          <span className="ops-switch-track" aria-hidden="true">
            <span className="ops-switch-thumb" />
          </span>
          <span className="ops-switch-label">{hidden ? 'Hidden' : 'Shown'}</span>
        </label>
        <div className="ops-setting-rename">
          <label className="ops-field-label" htmlFor={inputId}>
            Display name
          </label>
          <div className="ops-setting-rename-row">
            <input
              id={inputId}
              className="ops-input"
              type="text"
              value={name}
              maxLength={80}
              placeholder={repo.name}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setName(event.target.value)}
              onBlur={() => {
                if (skipBlurCommit.current) {
                  skipBlurCommit.current = false
                  return
                }
                commitName()
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  event.currentTarget.blur()
                }
                if (event.key === 'Escape') {
                  skipBlurCommit.current = true
                  setName(repo.displayName)
                  event.currentTarget.blur()
                }
              }}
            />
            <button
              className="ops-ghost-btn"
              type="button"
              aria-disabled={resetLocked}
              title={`Reset the display name to ${repo.name}`}
              onClick={() => {
                if (resetLocked) return
                setName(repo.name)
                void persist(repo.name, hidden)
              }}
            >
              {name === repo.name ? 'Use GitHub name' : 'Reset to GitHub name'}
            </button>
          </div>
        </div>
        <p className="ops-setting-note" role="status">
          {state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : state === 'error' ? error : ''}
        </p>
      </div>
    </li>
  )
}
