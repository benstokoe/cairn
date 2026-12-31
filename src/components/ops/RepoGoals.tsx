import { Link } from '@tanstack/react-router'
import { repoSlug } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import { goalMetricLabel, goalPeriodLabel, goalProgressCopy, type RepoGoalProgress } from '~/lib/goals'

function GoalTrack({ progress }: { progress: RepoGoalProgress }) {
  const target = Math.max(1, progress.goal.target)
  const current = progress.current
  const met = current >= target
  const overshoot = current > target
  const scale = Math.max(target, current)
  const fillPct = current / scale
  const goalPct = target / scale
  const periodText = goalPeriodLabel(progress.goal.period)
  return (
    <span
      className={`ops-goal-track${met ? ' is-met' : ''}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={scale}
      aria-valuenow={current}
      aria-label={`${progress.displayName} ${goalMetricLabel(progress.goal.metric)} goal this ${periodText}`}
    >
      <span className="ops-goal-fill" style={{ transform: `scaleX(${fillPct})` }} />
      {overshoot ? (
        <>
          <span className="ops-goal-over" style={{ left: `${goalPct * 100}%` }} />
          <span className="ops-goal-marker" style={{ left: `${goalPct * 100}%` }} aria-hidden="true" />
        </>
      ) : null}
    </span>
  )
}

function goalMeta(progress: RepoGoalProgress): string {
  return `${goalMetricLabel(progress.goal.metric)} · this ${goalPeriodLabel(progress.goal.period)}`
}

export function RepoGoalLine({
  progress,
  linkRepo = true,
}: {
  progress: RepoGoalProgress
  linkRepo?: boolean
}) {
  const met = progress.current >= Math.max(1, progress.goal.target)
  return (
    <li className={`ops-goal-item${met ? ' is-met' : ''}`}>
      <div className="ops-goal-row">
        <span className="ops-goal-item-label">
          {linkRepo ? (
            <Link className="ops-repo-link" to="/repo/$name" params={{ name: repoSlug(progress.repo) }}>
              {progress.displayName}
            </Link>
          ) : (
            <span>{progress.displayName}</span>
          )}
          <em>{goalMeta(progress)}</em>
        </span>
        <span className="ops-goal-count">{goalProgressCopy(progress)}</span>
      </div>
      <GoalTrack progress={progress} />
    </li>
  )
}

export function RepoGoalsCard({ goals }: { goals: RepoGoalProgress[] }) {
  return (
    <section className="ops-card ops-repo-goals" aria-label="Repo goals">
      <header className="ops-card-head">
        <h2>Repo goals</h2>
        <Link className="ops-inline-link" to="/settings">
          Set goals
        </Link>
      </header>
      {goals.length === 0 ? (
        <p className="ops-goals-empty">
          No repo goals yet. Pick a repo in Settings and set PRs or landed lines for the week or month.
        </p>
      ) : (
        <ul className="ops-goals-list">
          {goals.map((progress) => (
            <RepoGoalLine key={progress.repo} progress={progress} />
          ))}
        </ul>
      )}
    </section>
  )
}

export function RepoGoalCard({
  progress,
  repoName,
}: {
  progress: RepoGoalProgress | null
  repoName: string
}) {
  if (progress === null) {
    return (
      <section className="ops-card ops-repo-goal-card" aria-label="Repo goal">
        <header className="ops-card-head">
          <h2>Goal</h2>
          <Link className="ops-inline-link" to="/settings">
            Set a goal
          </Link>
        </header>
        <p className="ops-goals-empty">
          No goal for {repoName} yet. Set a weekly or monthly PR or landed-lines target in Settings.
        </p>
      </section>
    )
  }
  return (
    <section className="ops-card ops-repo-goal-card" aria-label="Repo goal">
      <header className="ops-card-head">
        <h2>Goal</h2>
        <span>{goalMeta(progress)}</span>
      </header>
      <div className="ops-repo-goal-body">
        <p className="ops-repo-goal-count">
          {progress.goal.metric === 'lines'
            ? `${formatNumber(progress.current)} of ${formatNumber(progress.goal.target)} lines`
            : `${formatNumber(progress.current)} of ${formatNumber(progress.goal.target)} ${
                progress.goal.target === 1 ? 'PR' : 'PRs'
              }`}
          {progress.current >= progress.goal.target ? ' · met' : ''}
        </p>
        <GoalTrack progress={progress} />
      </div>
    </section>
  )
}
