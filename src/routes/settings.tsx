import { createFileRoute } from '@tanstack/react-router'
import { useId, useRef, useState } from 'react'
import { OpsError, OpsLoading, OpsShell } from '~/components/ops/OpsShell'
import { TIME_ZONE } from '~/lib/domain'
import type { GoalMetric, GoalPeriod, RepoGoal } from '~/lib/goals'
import { shareMeta } from '~/lib/meta'
import type { SlackFrequency } from '~/lib/slack'
import {
  DEFAULT_STREAK_CONFIG,
  GRACE_DAYS_MAX,
  GRACE_WINDOW_MAX,
  GRACE_WINDOW_MIN,
  type StreakConfig,
  streakConfigCopy,
  streakConfigSignature,
  TIME_ZONE_ERROR,
  validateStreakConfig,
  WEEKDAY_LABELS,
} from '~/lib/streak'
import {
  type DashboardResultOf,
  errorMessage,
  type RepoSetting,
  type SettingsData,
  type SlackSettingsView,
  saveRepoSettings,
  saveSlackSettings,
  saveStreakSettings,
  sendSlackTest,
} from '~/server/fns'
import { requireSettings, requireSlackSettings } from '~/server/guards'
import goalsCss from '~/styles/goals.css?url'
import opsCss from '~/styles/ops.css?url'
import slackCss from '~/styles/slack.css?url'

export const Route = createFileRoute('/settings')({
  head: () => ({
    meta: shareMeta(
      'Settings',
      'Choose which repositories appear in Cairn, what they are called, their goals, how streaks are counted and your Slack digest.',
    ),
    links: [
      { rel: 'stylesheet', href: opsCss },
      { rel: 'stylesheet', href: goalsCss },
      { rel: 'stylesheet', href: slackCss },
    ],
  }),
  loader: async () => {
    const [settings, slack] = await Promise.all([requireSettings(), requireSlackSettings()])
    return { settings, slack }
  },
  pendingMs: 150,
  pendingMinMs: 300,
  pendingComponent: () => <OpsLoading active="settings" variant="settings" />,
  component: SettingsPage,
})

function SettingsPage() {
  const result = Route.useLoaderData() as {
    settings: DashboardResultOf<SettingsData>
    slack: DashboardResultOf<SlackSettingsView>
  }
  const failure = result.settings.error ?? result.slack.error
  if (failure !== null || result.settings.data === null || result.slack.data === null) {
    return <OpsError message={failure ?? 'Not signed in'} active="settings" />
  }
  return (
    <SettingsView
      initial={result.settings.data.repos}
      initialStreak={result.settings.data.streak}
      slack={result.slack.data}
    />
  )
}

function SettingsView({
  initial,
  initialStreak,
  slack,
}: {
  initial: RepoSetting[]
  initialStreak: StreakConfig
  slack: SlackSettingsView
}) {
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
        or month for that repo, shown on Today and the repo page. Streak fairness sets the day boundary, rest
        days and grace days used everywhere a streak appears.
      </p>
      <StreakSettings initial={initialStreak} />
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
      <SlackCard initial={slack} />
    </OpsShell>
  )
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error'

const lastSentFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

function lastSentCopy(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return lastSentFormatter.format(date)
}

function SlackCard({ initial }: { initial: SlackSettingsView }) {
  const titleId = useId()
  const webhookId = useId()
  const frequencyId = useId()
  const [saved, setSaved] = useState(initial)
  const [webhook, setWebhook] = useState('')
  const [frequency, setFrequency] = useState<SlackFrequency>(initial.frequency)
  const [enabled, setEnabled] = useState(initial.enabled)
  const [state, setState] = useState<SaveState>('idle')
  const [testing, setTesting] = useState(false)
  const [testSent, setTestSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dirty = webhook.trim() !== '' || frequency !== saved.frequency || enabled !== saved.enabled
  const busy = state === 'saving' || testing
  const canSave = dirty && !busy && (saved.configured || webhook.trim() !== '')
  const canTest = saved.configured && !dirty && !busy
  const testHint = !saved.configured
    ? 'Save a webhook first'
    : dirty
      ? 'Save changes before sending a test'
      : 'Send a test message with the saved settings'

  function touch() {
    setError(null)
    setState('idle')
    setTestSent(false)
  }

  async function save() {
    if (!canSave) return
    setState('saving')
    setError(null)
    setTestSent(false)
    try {
      const result = await saveSlackSettings({
        data: { webhookUrl: webhook, frequency, enabled },
      })
      if (result.error !== null) throw new Error(result.error)
      if (result.data === null) throw new Error('Not signed in.')
      setSaved(result.data)
      setWebhook('')
      setFrequency(result.data.frequency)
      setEnabled(result.data.enabled)
      setState('saved')
    } catch (cause) {
      setError(errorMessage(cause))
      setState('error')
    }
  }

  async function test() {
    if (!canTest) return
    setTesting(true)
    setError(null)
    setTestSent(false)
    try {
      const result = await sendSlackTest()
      if (result.error !== null) throw new Error(result.error)
      if (result.data === null) throw new Error('Not signed in.')
      setTestSent(true)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setTesting(false)
    }
  }

  const note =
    error ??
    (state === 'saving'
      ? 'Saving…'
      : testing
        ? 'Sending test…'
        : testSent
          ? 'Test message sent to Slack.'
          : state === 'saved'
            ? 'Saved'
            : dirty
              ? saved.configured
                ? 'Unsaved changes. Save before sending a test.'
                : 'Add a webhook URL to turn on the digest.'
              : saved.configured
                ? ''
                : 'Add a webhook URL to turn on the digest.')

  return (
    <section className="ops-card ops-slack-card" aria-labelledby={titleId}>
      <div className="ops-card-head">
        <h2 id={titleId}>Slack digest</h2>
        <span className="ops-slack-hint">
          {saved.configured ? `Saved webhook ${saved.webhookHint}` : 'No webhook saved'}
        </span>
      </div>
      <p className="ops-slack-lede">
        Send a digest to Slack every morning at 08:00 UTC. Daily covers yesterday; weekly covers the last full
        Monday to Sunday week and sends on Mondays. Paste an incoming webhook from Slack admin → Apps →
        Incoming Webhooks. The URL is stored on the server and only its last four characters are shown back.
      </p>
      <div className="ops-slack-fields">
        <div className="ops-slack-field">
          <label className="ops-field-label" htmlFor={webhookId}>
            Webhook URL
          </label>
          <input
            id={webhookId}
            className="ops-input ops-slack-webhook"
            type="password"
            value={webhook}
            placeholder={
              saved.configured
                ? 'Saved — paste a new webhook to replace it'
                : 'https://hooks.slack.com/services/…'
            }
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            onChange={(event) => {
              setWebhook(event.target.value)
              touch()
            }}
          />
        </div>
        <div className="ops-slack-row">
          <div className="ops-slack-field ops-slack-frequency">
            <label className="ops-field-label" htmlFor={frequencyId}>
              Frequency
            </label>
            <select
              id={frequencyId}
              className="ops-select"
              value={frequency}
              onChange={(event) => {
                setFrequency(event.target.value as SlackFrequency)
                touch()
              }}
            >
              <option value="daily">Daily · every morning</option>
              <option value="weekly">Weekly · Mondays</option>
            </select>
          </div>
          <label className="ops-switch ops-slack-switch">
            <input
              type="checkbox"
              checked={enabled}
              aria-label="Send scheduled Slack digests"
              onChange={(event) => {
                setEnabled(event.target.checked)
                touch()
              }}
            />
            <span className="ops-switch-track" aria-hidden="true">
              <span className="ops-switch-thumb" />
            </span>
            <span className="ops-switch-label">{enabled ? 'Scheduled' : 'Paused'}</span>
          </label>
        </div>
      </div>
      <div className="ops-slack-actions">
        <button className="ops-btn" type="button" disabled={!canSave} onClick={() => void save()}>
          Save
        </button>
        <button
          className="ops-ghost-btn"
          type="button"
          disabled={!canTest}
          title={testHint}
          onClick={() => void test()}
        >
          {testing ? 'Sending test…' : 'Send test'}
        </button>
      </div>
      <p className="ops-setting-note ops-slack-note" role="status">
        {note}
      </p>
      <p className="ops-slack-last">
        {saved.lastSentAt
          ? `Last sent ${lastSentCopy(saved.lastSentAt)}${saved.lastSentPeriod ? ` · ${saved.lastSentPeriod}` : ''}`
          : 'No digest sent yet.'}
      </p>
    </section>
  )
}

function StreakSettings({ initial }: { initial: StreakConfig }) {
  const headingId = useId()
  const zoneId = useId()
  const zoneHintId = useId()
  const restHintId = useId()
  const graceId = useId()
  const graceHintId = useId()
  const windowId = useId()
  const windowHintId = useId()
  const noteId = useId()
  const [saved, setSaved] = useState(initial)
  const [timeZone, setTimeZone] = useState(initial.timeZone)
  const [restDays, setRestDays] = useState(initial.restDays)
  const [graceDays, setGraceDays] = useState(initial.graceDays)
  const [graceWindow, setGraceWindow] = useState(String(initial.graceWindowDays))
  const [state, setState] = useState<SaveState>('idle')
  const [error, setError] = useState<string | null>(null)

  const trimmedWindow = graceWindow.trim()
  const draft = {
    timeZone,
    restDays,
    graceDays,
    graceWindowDays: /^\d+$/.test(trimmedWindow) ? Number(trimmedWindow) : Number.NaN,
  }
  const validation = validateStreakConfig(draft)
  const draftConfig = validation.config
  const dirty = draftConfig === null || streakConfigSignature(draftConfig) !== streakConfigSignature(saved)
  const atDefaults =
    timeZone.trim() === DEFAULT_STREAK_CONFIG.timeZone &&
    restDays.length === DEFAULT_STREAK_CONFIG.restDays.length &&
    DEFAULT_STREAK_CONFIG.restDays.every((day) => restDays.includes(day)) &&
    graceDays === DEFAULT_STREAK_CONFIG.graceDays &&
    trimmedWindow === String(DEFAULT_STREAK_CONFIG.graceWindowDays)
  const note =
    state === 'saving'
      ? 'Saving…'
      : state === 'error'
        ? error
        : (validation.error ?? (state === 'saved' && !dirty ? 'Saved' : ''))
  const noteIsAlert = Boolean(note) && note !== 'Saving…' && note !== 'Saved'

  function touch() {
    if (state !== 'idle') setState('idle')
    if (error !== null) setError(null)
  }

  function toggleDay(day: number) {
    touch()
    setRestDays((current) =>
      current.includes(day)
        ? current.filter((candidate) => candidate !== day)
        : [...current, day].sort((a, b) => a - b),
    )
  }

  function resetToDefaults() {
    touch()
    setTimeZone(DEFAULT_STREAK_CONFIG.timeZone)
    setRestDays([...DEFAULT_STREAK_CONFIG.restDays])
    setGraceDays(DEFAULT_STREAK_CONFIG.graceDays)
    setGraceWindow(String(DEFAULT_STREAK_CONFIG.graceWindowDays))
  }

  function apply(config: StreakConfig) {
    setSaved(config)
    setTimeZone(config.timeZone)
    setRestDays(config.restDays)
    setGraceDays(config.graceDays)
    setGraceWindow(String(config.graceWindowDays))
  }

  async function save() {
    if (!draftConfig || state === 'saving' || !dirty) return
    setState('saving')
    setError(null)
    try {
      const result = await saveStreakSettings({ data: draftConfig })
      if (result.error !== null) throw new Error(result.error)
      if (result.data === null) throw new Error('Not signed in.')
      apply(result.data)
      setState('saved')
    } catch (cause) {
      setError(errorMessage(cause))
      setState('error')
    }
  }

  return (
    <form
      className="ops-card ops-streak-card"
      aria-labelledby={headingId}
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <header className="ops-streak-head">
        <div>
          <h2 id={headingId} className="ops-streak-title">
            Streak fairness
          </h2>
          <p className="ops-streak-intro">
            One rule set for every streak in Cairn. Rest days pause the streak without counting as active, and
            grace days bridge a quiet non-rest day without counting as active.
          </p>
        </div>
        <span className="ops-streak-badge">Active days only</span>
      </header>
      <div className="ops-streak-grid">
        <div className="ops-streak-field ops-streak-zone">
          <label className="ops-field-label" htmlFor={zoneId}>
            Time zone
          </label>
          <input
            id={zoneId}
            className="ops-input ops-streak-input"
            type="text"
            value={timeZone}
            placeholder="Europe/London"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={validation.error === TIME_ZONE_ERROR ? true : undefined}
            aria-describedby={`${zoneHintId} ${noteId}`}
            onChange={(event) => {
              touch()
              setTimeZone(event.target.value)
            }}
          />
          <p id={zoneHintId} className="ops-streak-hint">
            IANA name such as Europe/London or America/New_York. The day boundary is midnight here.
          </p>
        </div>
        <fieldset className="ops-streak-field ops-streak-days-field" aria-describedby={restHintId}>
          <legend className="ops-field-label">Rest days</legend>
          <div className="ops-streak-days">
            {WEEKDAY_LABELS.map((label, day) => {
              const selected = restDays.includes(day)
              return (
                <button
                  key={label}
                  type="button"
                  className={`ops-streak-day${selected ? ' is-on' : ''}`}
                  aria-pressed={selected}
                  onClick={() => toggleDay(day)}
                >
                  {label}
                </button>
              )
            })}
          </div>
          <p id={restHintId} className="ops-streak-hint">
            Skipped without breaking the streak. Working a rest day still counts as active.
          </p>
        </fieldset>
        <div className="ops-streak-field ops-streak-grace">
          <label className="ops-field-label" htmlFor={graceId}>
            Grace days
          </label>
          <select
            id={graceId}
            className="ops-select ops-streak-select"
            value={graceDays}
            aria-describedby={`${graceHintId} ${noteId}`}
            onChange={(event) => {
              touch()
              setGraceDays(Number(event.target.value))
            }}
          >
            {Array.from({ length: GRACE_DAYS_MAX + 1 }, (_, value) => (
              <option key={value} value={value}>
                {value === 0 ? '0 · none' : `${value} ${value === 1 ? 'day' : 'days'}`}
              </option>
            ))}
          </select>
          <p id={graceHintId} className="ops-streak-hint">
            Quiet non-rest days allowed per window. Grace keeps the streak alive and never counts as active.
          </p>
        </div>
        <div className="ops-streak-field ops-streak-window">
          <label className="ops-field-label" htmlFor={windowId}>
            Grace window
          </label>
          <input
            id={windowId}
            className="ops-input ops-streak-input"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            value={graceWindow}
            placeholder={String(DEFAULT_STREAK_CONFIG.graceWindowDays)}
            autoComplete="off"
            aria-invalid={
              validation.error !== null && validation.error !== TIME_ZONE_ERROR ? true : undefined
            }
            aria-describedby={`${windowHintId} ${noteId}`}
            onChange={(event) => {
              touch()
              setGraceWindow(event.target.value.replace(/[^0-9]/g, '').slice(0, 2))
            }}
          />
          <p id={windowHintId} className="ops-streak-hint">
            {GRACE_WINDOW_MIN} to {GRACE_WINDOW_MAX} days, Monday-anchored. Each window gets a fresh grace
            budget.
          </p>
        </div>
      </div>
      <div className="ops-streak-foot">
        <p className="ops-streak-preview">
          <span className="ops-streak-preview-label">Streak rule</span>
          <span>Active days only · {streakConfigCopy(draftConfig ?? saved)}</span>
        </p>
        <div className="ops-streak-actions">
          <button
            className="ops-ghost-btn ops-streak-reset"
            type="button"
            disabled={atDefaults || state === 'saving'}
            onClick={resetToDefaults}
          >
            Reset to defaults
          </button>
          <button
            className="ops-streak-save"
            type="submit"
            disabled={draftConfig === null || !dirty || state === 'saving'}
          >
            Save streak rules
          </button>
        </div>
      </div>
      <p
        id={noteId}
        className={`ops-setting-note ops-streak-note${noteIsAlert ? ' is-error' : ''}`}
        role={noteIsAlert ? 'alert' : 'status'}
      >
        {note}
      </p>
    </form>
  )
}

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
