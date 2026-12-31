import { createFileRoute } from '@tanstack/react-router'
import { useId, useRef, useState } from 'react'
import { OpsError, OpsLoading, OpsShell } from '~/components/ops/OpsShell'
import type { GoalMetric, GoalPeriod, RepoGoal } from '~/lib/goals'
import { shareMeta } from '~/lib/meta'
import {
  type DashboardResultOf,
  errorMessage,
  type RepoSetting,
  type SettingsData,
  saveRepoSettings,
} from '~/server/fns'
import { requireSettings } from '~/server/guards'
import goalsCss from '~/styles/goals.css?url'
import opsCss from '~/styles/ops.css?url'

export const Route = createFileRoute('/settings')({
  head: () => ({
    meta: shareMeta(
      'Settings',
      'Choose which repositories appear in Cairn, what they are called, and their goals.',
    ),
    links: [
      { rel: 'stylesheet', href: opsCss },
      { rel: 'stylesheet', href: goalsCss },
    ],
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
  const goalCount = repos.filter((repo) => repo.goal !== null).length

  return (
    <OpsShell active="settings">
      <header className="ops-head">
        <div className="ops-title-wrap ops-title-inline">
          <h1 className="ops-title">Settings</h1>
          <span className="ops-date">
            {repos.length - hiddenCount} shown · {hiddenCount} hidden · {goalCount}{' '}
            {goalCount === 1 ? 'goal' : 'goals'}
          </span>
        </div>
      </header>
      <p className="ops-settings-lede">
        Hidden repos drop out of Today, History, all-time, the weekly digest and totals. A display name
        replaces the GitHub repo name everywhere it appears. A goal sets a PR or landed-lines target per week
        or month for that repo, shown on Today and the repo page.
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
  const metricId = useId()
  const periodId = useId()
  const targetId = useId()
  const [name, setName] = useState(repo.displayName)
  const [hidden, setHidden] = useState(repo.hidden)
  const [goal, setGoal] = useState<RepoGoal | null>(repo.goal)
  const [metric, setMetric] = useState<GoalMetric>(repo.goal?.metric ?? 'prs')
  const [period, setPeriod] = useState<GoalPeriod>(repo.goal?.period ?? 'week')
  const [target, setTarget] = useState(repo.goal ? String(repo.goal.target) : '')
  const [goalError, setGoalError] = useState<string | null>(null)
  const [state, setState] = useState<SaveState>('idle')
  const [error, setError] = useState<string | null>(null)
  const skipBlurCommit = useRef(false)

  async function persist(nextName: string, nextHidden: boolean, nextGoal: RepoGoal | null) {
    setState('saving')
    setError(null)
    try {
      const result = await saveRepoSettings({
        data: { fullName: repo.fullName, hidden: nextHidden, displayName: nextName, goal: nextGoal },
      })
      if (result.error !== null) throw new Error(result.error)
      if (result.data === null) throw new Error('Not signed in.')
      setName(result.data.displayName)
      setHidden(result.data.hidden)
      setGoal(result.data.goal)
      setMetric(result.data.goal?.metric ?? metric)
      setPeriod(result.data.goal?.period ?? period)
      setTarget(result.data.goal ? String(result.data.goal.target) : '')
      onChange(repo.fullName, {
        displayName: result.data.displayName,
        hidden: result.data.hidden,
        goal: result.data.goal,
      })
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
    void persist(name, nextHidden, goal)
  }

  function commitName() {
    if (state === 'saving') return
    const trimmed = name.trim()
    if (trimmed === repo.displayName && hidden === repo.hidden) return
    void persist(trimmed, hidden, goal)
  }

  function commitGoal(nextMetric = metric, nextPeriod = period, nextTarget = target) {
    if (state === 'saving') return
    const trimmed = nextTarget.trim()
    if (trimmed === '') {
      setGoalError(null)
      if (goal === null) return
      void persist(name, hidden, null)
      return
    }
    if (!/^\d+$/.test(trimmed)) {
      setGoalError('Goal target must be a whole number above 0.')
      return
    }
    const value = Number(trimmed)
    if (value < 1 || value > 1_000_000) {
      setGoalError('Goal target must be between 1 and 1000000.')
      return
    }
    const next: RepoGoal = { metric: nextMetric, period: nextPeriod, target: value }
    if (goal && goal.metric === next.metric && goal.period === next.period && goal.target === next.target) {
      setGoalError(null)
      return
    }
    setGoalError(null)
    void persist(name, hidden, next)
  }

  function clearGoal() {
    if (goal === null || state === 'saving') return
    setTarget('')
    setGoalError(null)
    void persist(name, hidden, null)
  }

  const resetLocked = name === repo.name || state === 'saving'
  const note =
    goalError ??
    (state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : state === 'error' ? error : '')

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
                void persist(repo.name, hidden, goal)
              }}
            >
              {name === repo.name ? 'Use GitHub name' : 'Reset to GitHub name'}
            </button>
          </div>
        </div>
        <div className="ops-setting-goal">
          <span className="ops-field-label">Goal</span>
          <div className="ops-goal-fields">
            <div className="ops-goal-field">
              <label className="ops-field-label" htmlFor={metricId}>
                Measure
              </label>
              <select
                id={metricId}
                className="ops-select"
                value={metric}
                onChange={(event) => {
                  const next = event.target.value as GoalMetric
                  setMetric(next)
                  if (goal || target.trim() !== '') commitGoal(next, period, target)
                }}
              >
                <option value="prs">PRs merged</option>
                <option value="lines">Landed lines</option>
              </select>
            </div>
            <div className="ops-goal-field">
              <label className="ops-field-label" htmlFor={periodId}>
                Period
              </label>
              <select
                id={periodId}
                className="ops-select"
                value={period}
                onChange={(event) => {
                  const next = event.target.value as GoalPeriod
                  setPeriod(next)
                  if (goal || target.trim() !== '') commitGoal(metric, next, target)
                }}
              >
                <option value="week">Per week</option>
                <option value="month">Per month</option>
              </select>
            </div>
            <div className="ops-goal-field">
              <label className="ops-field-label" htmlFor={targetId}>
                Target
              </label>
              <input
                id={targetId}
                className="ops-input ops-goal-target"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={target}
                placeholder="No goal"
                autoComplete="off"
                aria-label={`Goal target for ${repo.displayName}`}
                onChange={(event) => setTarget(event.target.value.replace(/[^0-9]/g, '').slice(0, 7))}
                onBlur={() => commitGoal()}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    event.currentTarget.blur()
                  }
                  if (event.key === 'Escape') {
                    setTarget(goal ? String(goal.target) : '')
                    setGoalError(null)
                    event.currentTarget.blur()
                  }
                }}
              />
            </div>
          </div>
          <div>
            <button
              className="ops-ghost-btn"
              type="button"
              aria-disabled={goal === null || state === 'saving'}
              onClick={clearGoal}
            >
              Clear goal
            </button>
          </div>
        </div>
        <p className="ops-setting-note" role="status">
          {note}
        </p>
      </div>
    </li>
  )
}
